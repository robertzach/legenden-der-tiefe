// Spielablauf: auswerfen, warten, anschlagen, kämpfen, verkaufen oder freilassen.
import * as r from './regeln.js';

const { konfig } = r;
const WOLKEN = { sonne: 0.22, wolken: 0.72, regen: 0.98 };
const naehern = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class Spiel {
  constructor(welt, speicher, ton) {
    Object.assign(this, { welt, speicher, ton });
    this.profil = null;
    this.phase = 'menue';
    this.stunde = konfig.tag.startStunde;
    this.wetter = 'sonne';
    this.wolken = WOLKEN.sonne;
    this.regen = 0;
    this.wetterUhr = 100;
    this.gedrueckt = false;
    this.steuer = { vor: 0, dreh: 0 };
  }

  // --- Profil ---

  anmelden(id) {
    // Ein laufender Wurf (etwa beim Konto löschen) gehört nicht zum neuen Spieler
    this.welt.einholen();
    this.profil = this.speicher.oeffnen(id);
    this.konto?.sitzungBeginnen(id);
    const g = this.profil.gewaehlt;
    this.welt.ort(g.platz);
    this.welt.ausruesten(g);
    this.ui.ansicht();
    this.setze('bereit');
    if (!this.speicher.funktioniert) this.ui.meldung('Dieser Browser kann den Spielstand nicht speichern.', 6);
    else if (!Object.keys(this.profil.album).length) this.ui.meldung('Tippe auf „Auswerfen“!', 5);
  }

  abmelden() {
    if (['kampf', 'ergebnis', 'faellt', 'nass'].includes(this.phase)) return;
    this.welt.einholen();
    this.speicher.sichern();
    this.konto?.sitzungBeenden();
    this.profil = null;
    this.setze('menue');
    this.ui.profile(this.speicher);
  }

  tonSchalten(kanal) {
    this.ton.schalten(kanal);
    this.speicher.sichern();
    this.ui.tonAnzeige();
  }

  // --- Auswahl ---

  reisen(platz, ankunft) {
    this.profil.gewaehlt.platz = platz;
    this.speicher.sichern();
    this.welt.ort(platz, ankunft);
    this.ui.schliessen();
    this.setze('bereit');
  }

  /** Am Anleger ins Boot steigen. Ohne Boot geht es in den Laden. */
  einsteigen(bootId) {
    const anleger = this.welt.anlegerHier();
    if (this.phase !== 'bereit' || !anleger) return;
    if (!this.profil.besitz.includes(bootId) && !this.profil.allesOffen) {
      this.ui.laden('boot');
      return;
    }
    const ziel = anleger.boote[bootId];
    const s = r.platzStatus(this.profil, r.platzNachId[ziel]);
    if (!s.offen) {
      this.ui.meldung(`Lass Fische frei, bis du Level ${s.level} hast.`, 3);
      return;
    }
    this.ui.blende(() => this.reisen(ziel));
  }

  /** Mit dem Boot zurück zum Anleger. */
  aussteigen() {
    if (this.phase !== 'bereit' || !this.welt.platz.boot) return;
    const vom = this.welt.platz.id;
    const ufer = r.plaetze.find((p) => p.gewaesser === this.welt.platz.gewaesser && !p.boot);
    this.ui.blende(() => this.reisen(ufer.id, { vom }));
  }

  waehlen(art, id) {
    this.profil.gewaehlt[art] = id;
    this.speicher.sichern();
    this.welt.ausruesten(this.profil.gewaehlt);
    this.ton.spiele('tippen', 0.6);
  }

  allesFrei() {
    r.allesFreischalten(this.profil);
    this.speicher.sichern();
    this.welt.ausruesten(this.profil.gewaehlt);
    this.ton.spiele('level');
    this.ui.stand();
    this.ui.meldung('Alles freigeschaltet!', 3);
  }

  kaufen(art, id) {
    if (!r.kaufen(this.profil, art, id)) return;
    this.speicher.sichern();
    this.ton.spiele('muenzen');
    this.welt.ausruesten(this.profil.gewaehlt);
    this.ui.stand();
  }

  // --- Eingabe ---

  druecken() {
    if (this.gedrueckt) return;
    this.gedrueckt = true;
    if (this.phase === 'bereit') this.auswerfen(0.55, 0);
    else if (this.phase === 'warten') this.ui.meldung('Noch nicht! Warte, bis die Pose untergeht.', 1.8);
    else if (this.phase === 'biss') this.anschlagen();
  }

  loslassen() {
    this.gedrueckt = false;
  }

  /** kraft 0..1, seite -1..1 */
  auswerfen(kraft, seite) {
    if (this.phase !== 'bereit') return;
    const [min, max] = konfig.kampf.wurfweite;
    this.weite = min + (max - min) * Math.min(1, Math.max(0, kraft));
    const uhr = this.welt.werfen(this.weite, Math.min(1, Math.max(-1, seite)));
    if (uhr === null) {
      this.ui.meldung('Dreh dich zum Wasser!', 2);
      return;
    }
    this.uhr = uhr;
    this.ton.spiele('auswerfen');
    this.ui.meldungWeg();
    this.setze('wurf');
  }

  einholen() {
    if (this.phase !== 'warten') return;
    this.welt.einholen();
    this.setze('bereit');
  }

  anschlagen() {
    const { fisch, kg } = this.biss;
    this.kampf = new r.Kampf({ fisch, kg, ausruestung: this.profil.gewaehlt, weite: this.weite, kescher: this.profil.besitz.includes('kescher') });
    this.welt.kampfStart(fisch, kg);
    this.ui.kampfFisch();
    this.warFlucht = false;
    // Erst loslassen und neu drücken wäre für Kinder verwirrend: Gedrückt halten kurbelt sofort weiter.
    this.setze('kampf');
  }

  entscheiden(wie) {
    if (this.phase !== 'ergebnis') return;
    const { fisch, kg } = this.biss;
    this.konto?.ereignis('fang', { fisch: fisch.id, kg, platz: this.profil.gewaehlt.platz, ausgang: wie === 'verkaufen' ? 'verkauft' : 'freigelassen' });
    if (wie === 'verkaufen') {
      this.ton.spiele('muenzen');
      this.ui.meldung(`+${r.verkaufen(this.profil, fisch, kg)} Münzen`, 1.8);
    } else {
      const e = r.freilassen(this.profil, fisch, kg);
      this.ton.spiele('freilassen');
      if (e.aufgestiegen) {
        const neu = r.gewaesser.find((g) => g.level === e.level);
        this.ton.spiele('level');
        this.ui.meldung(neu ? `Level ${e.level}! ${neu.name} ist jetzt offen.` : `Level ${e.level}!`, 4);
      } else this.ui.meldung(`+${e.punkte} Erfahrung`, 1.8);
    }
    this.speicher.sichern();
    this.welt.einholen();
    this.ui.stand();
    this.setze('bereit');
  }

  setze(phase) {
    this.phase = phase;
    if (phase !== 'menue') this.ui.phase(phase);
    if (phase !== 'kampf') this.ui.hud?.classList.remove('gefahr', 'zieht');
  }

  // --- Jedes Bild ---

  schritt(dt) {
    this.#himmel(dt);
    this.#klang();
    const { welt } = this;
    if (this.phase === 'bereit' && !this.ui.offen) {
      welt.bewegen(dt, this.steuer);
      // Beim Gehen kommt man zum nächsten Platz
      const hier = welt.naechsterPlatz();
      if (hier !== this.profil.gewaehlt.platz) {
        this.profil.gewaehlt.platz = hier;
        this.speicher.sichern();
        this.ui.meldung(r.platzNachId[hier].name, 2);
      }
      this.ui.anleger(welt.anlegerHier(), welt.platz.boot);
    }
    if (this.phase === 'wurf' && (this.uhr -= dt) <= 0) {
      this.ton.spiele('platsch');
      this.#warten();
    } else if (this.phase === 'warten') this.#wartenSchritt(dt);
    else if (this.phase === 'biss' && (this.uhr -= dt) <= 0) {
      this.ui.meldung('Zu spät, der Fisch ist weg.', 2);
      welt.versunken = 0;
      welt.bissZug = null;
      welt.unterwasser.entkommen();
      this.#warten();
    } else if (this.phase === 'kampf') this.#kampfSchritt(dt);
    welt.schritt(dt, { stunde: this.stunde, wolken: this.wolken, regen: this.regen });
    if (this.profil) this.ui.wetter(this.stunde, this.wetter);
  }

  #warten() {
    const g = this.profil.gewaehlt;
    this.biss = r.naechsterBiss({ platz: g.platz, koeder: g.koeder, stunde: this.stunde, wetter: this.wetter });
    this.uhr = this.biss?.warten ?? konfig.biss.ohneInteresseSekunden;
    this.zupfUhr = this.uhr * (0.35 + Math.random() * 0.25);
    this.naht = false;
    this.setze('warten');
  }

  #wartenSchritt(dt) {
    if (this.ui.offen) return; // Im Fenster läuft die Zeit nicht weiter
    this.uhr -= dt;
    if (this.biss && this.zupfUhr && this.uhr < this.zupfUhr) {
      this.zupfUhr = 0;
      this.welt.zupfen(0.3);
    }
    if (this.biss && !this.naht && this.uhr < konfig.biss.unterwasserSekunden) {
      this.naht = true;
      this.welt.fischNaht(this.biss.fisch, this.biss.kg, this.profil.gewaehlt.koeder, this.uhr);
    }
    if (this.uhr > 0) return;
    if (!this.biss) {
      this.ui.meldung('Den Köder mag hier keiner. Nimm einen anderen!', 4);
      this.welt.einholen();
      this.setze('bereit');
      return;
    }
    this.uhr = r.anschlagZeit(this.biss.fisch);
    this.welt.biss();
    this.welt.unterwasser.zugebissen();
    this.welt.spritzen(this.welt.ziel, 18, 0.7);
    this.ton.spiele('biss');
    navigator.vibrate?.([60, 40, 90]);
    this.gedrueckt = false;
    this.setze('biss');
  }

  #kampfSchritt(dt) {
    const k = this.kampf;
    const ergebnis = k.schritt(dt, this.gedrueckt);
    if (k.flucht && !this.warFlucht && Math.random() < (this.biss.fisch.aussehen.springt ? 0.7 : 0.25)) {
      this.welt.springen();
      this.ton.spiele('kampfplatschen', 0.9);
    }
    this.warFlucht = k.flucht;
    this.welt.kampfBild(dt, k, this.gedrueckt);
    this.ui.kampf(k);
    if (k.spannung > 0.85 || k.zug > 0) navigator.vibrate?.(k.zug > 0 ? 40 : 20);
    if (ergebnis === 'reingefallen') return this.#reinfallen();
    if (ergebnis === 'gerissen') {
      this.konto?.ereignis('schnurriss', { fisch: this.biss.fisch.id, kg: this.biss.kg, platz: this.profil.gewaehlt.platz });
      this.ton.spiele('schnurriss');
      if (k.ruteZuSchwach) {
        const rute = konfig.ausruestung.rute[this.biss.fisch.rute];
        this.ui.meldung(`Zu stark! Dafür brauchst du die ${rute.name}.`, 4.5, rute.id);
      } else this.ui.meldung('Die Schnur ist gerissen. Lass bei Rot kurz los!', 3.5);
      this.welt.einholen();
      this.gedrueckt = false;
      this.setze('bereit');
    } else if (ergebnis === 'gefangen') {
      this.ton.spiele('fang');
      const album = r.insAlbum(this.profil, this.biss.fisch, this.biss.kg);
      this.speicher.sichern();
      this.gedrueckt = false;
      this.welt.zeigen();
      this.setze('ergebnis');
      this.ui.ergebnis({ ...this.biss, ...album });
    }
  }

  /** Der Fisch war zu stark: Platsch. Fisch und Köder sind weg, die Rute bleibt. */
  #reinfallen() {
    this.gedrueckt = false;
    this.konto?.ereignis('reingefallen', { fisch: this.biss.fisch.id, kg: this.biss.kg, platz: this.profil.gewaehlt.platz });
    this.ton.spiele('kampfplatschen');
    this.welt.reinfallen();
    this.setze('faellt');
    setTimeout(() => this.phase === 'faellt' && this.setze('nass'), 480);
    const g = this.profil.gewaehlt;
    const koeder = r.ware.koeder[g.koeder];
    const verloren = koeder.preis > 0;
    if (verloren) {
      this.profil.besitz = this.profil.besitz.filter((id) => id !== g.koeder);
      g.koeder = 'wurm';
    }
    this.speicher.sichern();
    setTimeout(() => this.ton.spiele('platsch'), 550);
    setTimeout(() => {
      this.welt.einholen();
      this.ui.stand();
      this.setze('bereit');
      this.ui.meldung(verloren ? `Platsch! Der Fisch und dein ${koeder.name} sind weg.` : 'Platsch! Du bist ins Wasser gefallen.', 4, verloren ? koeder.id : undefined);
    }, 2600);
  }

  #himmel(dt) {
    this.stunde = (this.stunde + (dt * 24) / konfig.tag.dauerSekunden) % 24;
    if ((this.wetterUhr -= dt) <= 0) {
      const [a, b] = konfig.tag.wetterSekunden;
      this.wetterUhr = a + Math.random() * (b - a);
      const moeglich = { sonne: ['wolken'], wolken: ['sonne', 'regen'], regen: ['wolken', 'sonne'] }[this.wetter];
      this.wetter = moeglich[Math.floor(Math.random() * moeglich.length)];
    }
    this.wolken = naehern(this.wolken, WOLKEN[this.wetter], 0.25, dt);
    this.regen = naehern(this.regen, this.wetter === 'regen' ? 1 : 0, this.wetter === 'regen' ? 0.15 : 0.4, dt);
  }

  #klang() {
    const t = this.ton, kampf = this.phase === 'kampf';
    const ort = this.welt.platz?.gewaesser;
    const nacht = r.tageszeit(this.stunde) === 'nacht';
    const rund = (x) => Math.round(x * 20) / 20;
    const soll = {
      'umgebung-teich': ort === 'teich' ? (nacht ? 0.15 : 0.5) : 0,
      'umgebung-fluss': ort === 'fluss' ? 0.5 : 0,
      'umgebung-meer': ort === 'meer' ? 0.55 : 0,
      nacht: nacht && ort !== 'meer' ? 0.4 : 0,
      regen: rund(this.regen * 0.6),
      wind: rund(Math.max(0, this.wolken - 0.5) * (ort === 'meer' ? 0.7 : 0.4)),
      'musik-ruhig': kampf ? 0 : 0.28,
      'musik-kampf': kampf ? 0.42 : 0,
      kurbeln: kampf && this.gedrueckt ? 0.55 : 0,
      bremse: kampf && !this.gedrueckt && this.kampf.flucht ? 0.45 : 0,
    };
    for (const [n, v] of Object.entries(soll)) if (t.soll[n] !== v) t.schleife(n, v, n === 'kurbeln' || n === 'bremse' ? 0.12 : 1.5);
  }
}
