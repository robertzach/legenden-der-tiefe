// Reine Spielregeln ohne Grafik. Alle Zahlen stehen in src/daten/konfiguration.json und fische.json.
import konfig from './daten/konfiguration.json' with { type: 'json' };
import fischdaten from './daten/fische.json' with { type: 'json' };
import orte from './daten/orte.json' with { type: 'json' };

export const { fische, formen } = fischdaten;
export const { gewaesser, plaetze } = orte;
export { konfig };

const nachId = (liste) => Object.fromEntries(liste.map((e) => [e.id, e]));
export const fischNachId = nachId(fische);
export const platzNachId = nachId(plaetze);
export const gewaesserNachId = nachId(gewaesser);
export const ware = Object.fromEntries(Object.entries(konfig.ausruestung).map(([k, l]) => [k, nachId(l)]));

const zwischen = ([a, b], q) => a + (b - a) * q;

export function tageszeit(stunde) {
  if (stunde >= 5 && stunde < 9) return 'morgen';
  if (stunde >= 9 && stunde < 17) return 'tag';
  if (stunde >= 17 && stunde < 21) return 'abend';
  return 'nacht';
}

export function levelVon(ep) {
  return konfig.levelGrenzen.filter((g) => ep >= g).length;
}

export function levelFortschritt(ep) {
  const l = levelVon(ep);
  const von = konfig.levelGrenzen[l - 1];
  const bis = konfig.levelGrenzen[l];
  return bis === undefined ? 1 : (ep - von) / (bis - von);
}

export function platzStatus(profil, platz) {
  if (profil.allesOffen) return { offen: true };
  const g = gewaesserNachId[platz.gewaesser];
  if (levelVon(profil.ep) < g.level) return { offen: false, level: g.level };
  if (platz.boot && !profil.besitz.includes(platz.boot)) return { offen: false, boot: platz.boot };
  return { offen: true };
}

/** Wie gern jeder Fisch gerade anbeißt. Fische mit Wert 0 fehlen in der Liste. */
export function beissliste({ platz, koeder, stunde, wetter }) {
  const zeit = tageszeit(stunde);
  return fische
    .filter((f) => f.plaetze.includes(platz))
    .map((fisch) => ({
      fisch,
      gewicht:
        konfig.seltenheitGewicht[fisch.seltenheit] * (fisch.koeder[koeder] ?? 0) * fisch.beisszeit[zeit] * fisch.wetter[wetter],
    }))
    .filter((e) => e.gewicht > 0);
}

/** Wählt Fisch, Gewicht und Wartezeit. null: Mit diesem Köder beißt hier nichts. */
export function naechsterBiss(lage, zufall = Math.random) {
  const liste = beissliste(lage);
  const summe = liste.reduce((s, e) => s + e.gewicht, 0);
  if (!summe) return null;
  let z = zufall() * summe;
  const { fisch } = liste.find((e) => (z -= e.gewicht) < 0) ?? liste.at(-1);
  const kg = zwischen(fisch.gewicht, zufall() ** 2.2);
  // Morgens und abends sowie mit gutem Köder geht es schneller.
  const stimmung = Math.min(1.5, fisch.beisszeit[tageszeit(lage.stunde)] * (0.5 + 0.5 * fisch.koeder[lage.koeder]));
  const warten = zwischen(konfig.biss.warteSekunden, zufall()) / Math.max(0.6, stimmung);
  return { fisch, kg: Math.round(kg * 100) / 100, warten };
}

export function anschlagZeit(fisch) {
  return zwischen([konfig.biss.anschlagSekunden, konfig.biss.anschlagSekundenSelten], (fisch.seltenheit - 1) / 4);
}

const groesse = (fisch, kg) => (kg - fisch.gewicht[0]) / (fisch.gewicht[1] - fisch.gewicht[0]);

export function verkaufspreis(fisch, kg) {
  const v = konfig.verkauf;
  return Math.max(1, Math.round(fisch.preis * zwischen([v.kleinsterFaktor, v.groessterFaktor], groesse(fisch, kg))));
}

export function erfahrung(fisch, kg) {
  return Math.max(1, Math.round(fisch.ep * zwischen([0.8, 1.4], groesse(fisch, kg))));
}

export function laengeCm(fisch, kg) {
  return Math.round(fisch.laenge * 100 * Math.cbrt(kg / fisch.gewicht[1]));
}

/** Der Kampf: spannung 0..1, ab 1 reißt die Schnur nach kurzer Toleranz. */
export class Kampf {
  constructor({ fisch, kg, ausruestung, weite, kescher = false, zufall = Math.random }) {
    const rute = ware.rute[ausruestung.rute];
    const k = konfig.kampf;
    this.zufall = zufall;
    this.fischkraft = fisch.kampf * zwischen([0.88, 1.12], groesse(fisch, kg));
    this.ruteZuSchwach = rute.stufe < fisch.rute;
    const kraft = rute.kraft + ware.schnur[ausruestung.schnur].kraft;
    this.last = (this.fischkraft / kraft) * (this.ruteZuSchwach ? k.falscheRuteFaktor : 1);
    this.tempo = (k.kurbelTempo * ware.rolle[ausruestung.rolle].tempo) / (1 + this.fischkraft ** 1.5 * 0.2);
    this.ziel = kescher ? k.kescherMeter : 1.5;
    this.start = weite;
    this.distanz = weite;
    this.spannung = 0.25;
    this.ausdauer = 1;
    this.flucht = false;
    this.wechselIn = 1.5;
    this.ueberlast = 0;
    // Hält die Schnur, zieht ein starker Fisch einen stattdessen ins Wasser
    this.schnurHaelt = !this.ruteZuSchwach && ware.schnur[ausruestung.schnur].kraft >= k.festeSchnur && this.fischkraft >= k.ziehtAbKampf;
    this.zug = 0;
    this.zeit = 0;
    this.ergebnis = null;
  }

  schritt(dt, kurbelt) {
    if (this.ergebnis) return this.ergebnis;
    this.zeit += dt;
    this.wechselIn -= dt;
    if (this.wechselIn <= 0) {
      this.flucht = !this.flucht;
      this.wechselIn = this.flucht
        ? (0.7 + this.zufall() * 1.1) * (0.5 + 0.5 * this.ausdauer) * (0.8 + this.fischkraft * 0.06)
        : 1.6 + this.zufall() * 2.2 + (1 - this.ausdauer);
    }
    this.ausdauer = Math.max(0.25, this.ausdauer - dt / (12 + this.fischkraft * 5));

    const wild = this.flucht ? 0.6 + 0.4 * this.ausdauer : 0;
    let ziel = kurbelt ? 0.33 + 0.5 * this.last + 0.9 * this.last * wild : 0.08;
    // Ist das Gerät viel zu schwach, reißt die Schnur auch ohne Kurbeln.
    if (!kurbelt && this.last > 1.25) ziel += (this.last - 1.25) * 2.2 * wild;
    const traegheit = ziel > this.spannung ? 0.75 + 0.35 * this.last : 1.9;
    this.spannung += (Math.min(ziel, 1.6) - this.spannung) * (1 - Math.exp(-traegheit * dt));

    if (kurbelt) this.distanz -= this.tempo * (this.flucht ? 0.25 : 1) * dt;
    else if (this.flucht) this.distanz += (0.4 + this.fischkraft * 0.06) * this.ausdauer * dt;
    this.distanz = Math.min(this.distanz, this.start * 1.6);

    const k = konfig.kampf;
    this.ueberlast = this.spannung >= 1 ? this.ueberlast + dt : 0;
    if (this.schnurHaelt && this.spannung >= 0.98) this.zug += dt / k.reinfallSekunden;
    else if (this.spannung < 0.75) this.zug = Math.max(0, this.zug - dt * 0.25);
    if (this.zug >= 1) this.ergebnis = 'reingefallen';
    else if (!this.schnurHaelt && this.ueberlast > k.reissToleranzSekunden) this.ergebnis = 'gerissen';
    else if (this.distanz <= this.ziel) this.ergebnis = 'gefangen';
    return this.ergebnis;
  }

  get fortschritt() {
    return Math.min(1, Math.max(0, 1 - (this.distanz - this.ziel) / (this.start - this.ziel)));
  }
}

// --- Änderungen am Profil ---

/** Geheimcode: alles aus dem Laden besitzen und alle Plätze offen. Münzen, Level und Album bleiben. */
export function allesFreischalten(profil) {
  for (const liste of Object.values(konfig.ausruestung)) for (const w of liste) if (!profil.besitz.includes(w.id)) profil.besitz.push(w.id);
  for (const art of ['schnur', 'rolle']) profil.gewaehlt[art] = konfig.ausruestung[art].at(-1).id;
  profil.allesOffen = true;
}

export function neuesProfil(name) {
  return {
    name,
    muenzen: konfig.startMuenzen,
    ep: 0,
    besitz: Object.values(konfig.ausruestung).flatMap((l) => l.filter((w) => w.preis === 0).map((w) => w.id)),
    gewaehlt: { platz: 'teich-steg', koeder: 'wurm', rute: 'anfaengerrute', schnur: 'schnur1', rolle: 'rolle1' },
    album: {},
  };
}

export function insAlbum(profil, fisch, kg) {
  const alt = profil.album[fisch.id];
  profil.album[fisch.id] = { anzahl: (alt?.anzahl ?? 0) + 1, rekord: Math.max(alt?.rekord ?? 0, kg) };
  return { neu: !alt, rekord: Boolean(alt) && kg > alt.rekord };
}

export function verkaufen(profil, fisch, kg) {
  const betrag = verkaufspreis(fisch, kg);
  profil.muenzen += betrag;
  return betrag;
}

export function freilassen(profil, fisch, kg) {
  const vorher = levelVon(profil.ep);
  const punkte = erfahrung(fisch, kg);
  profil.ep += punkte;
  const level = levelVon(profil.ep);
  return { punkte, level, aufgestiegen: level > vorher };
}

export function kaufen(profil, art, id) {
  const w = ware[art]?.[id];
  if (!w || profil.besitz.includes(id) || profil.muenzen < w.preis) return false;
  profil.muenzen -= w.preis;
  profil.besitz.push(id);
  const stelle = (x) => konfig.ausruestung[art].findIndex((e) => e.id === x);
  // Schnur und Rolle: immer die beste verwenden, auch wenn später eine einfachere gekauft wird.
  const besser = !['schnur', 'rolle'].includes(art) || stelle(id) > stelle(profil.gewaehlt[art]);
  if (art in profil.gewaehlt && besser) profil.gewaehlt[art] = id;
  return true;
}
