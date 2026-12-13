// Oberfläche: Anzeigen, große Tasten und die Fenster für Orte, Koffer, Laden und Album.
import * as r from './regeln.js';
import { symbol } from './symbole.js';

export function el(art, eigenschaften = {}, ...kinder) {
  const [tag, ...klassen] = art.split('.');
  const e = document.createElement(tag || 'div');
  if (klassen.length) e.className = klassen.join(' ');
  for (const [k, v] of Object.entries(eigenschaften)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'stil') e.style.cssText = v;
    else if (k.startsWith('aria-')) e.setAttribute(k, v);
    else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  if (tag === 'button') e.type = 'button';
  e.append(...kinder.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return e;
}

const kg = (w) => `${w.toLocaleString('de-AT', { maximumFractionDigits: w < 10 ? 2 : w < 100 ? 1 : 0 })} kg`;
const zahl = (n) => n.toLocaleString('de-AT');
const KATEGORIEN = { koeder: 'Köder', rute: 'Ruten', schnur: 'Schnüre', rolle: 'Rollen', zubehoer: 'Zubehör', boot: 'Boote' };
const von = () => el('p.von', {}, 'produced by David and Benedikt Zach');
const betrag = (n) => el('span.betrag', {}, symbol('muenze'), zahl(n));

export class UI {
  constructor(wurzel, spiel) {
    this.wurzel = wurzel;
    this.spiel = spiel;
    this.bilder = {};
  }

  bild(id, alt = '', klasse = '') {
    return el(`img${klasse && `.${klasse}`}`, { src: this.bilder[id], alt, draggable: 'false' });
  }

  ladebild() {
    const balken = el('.ladebalken', {}, el('i'));
    this.wurzel.replaceChildren(el('.start', {}, el('h1', {}, 'Legenden der Tiefe'), von(), balken));
    return (q) => (balken.firstChild.style.width = `${q * 100}%`);
  }

  fehler(text) {
    this.wurzel.replaceChildren(el('.start', {}, el('h1', {}, 'Legenden der Tiefe'), el('p', { role: 'alert' }, text)));
  }

  // --- Profile ---

  profile(speicher) {
    const { spiel } = this;
    const { konto } = spiel;
    const liste = speicher.profile;
    // Das Personen-Symbol oben rechts öffnet das Konto
    const kontoKnopf = () => (konto?.vorhanden ? el('button.rund.kontoknopf', { 'aria-label': 'Konto', onclick: () => this.konto(speicher) }, symbol('person')) : null);
    const zeigeListe = () => {
      this.wurzel.replaceChildren(
        el('.start', {}, el('h1', {}, 'Legenden der Tiefe'), von(), el('p', {}, 'Wer angelt heute?'),
          el('.profile', {},
            liste.map((p) =>
              el('.profil', {},
                el('button.karte', { onclick: () => spiel.anmelden(p.id) },
                  symbol('person'), el('strong', {}, p.name), el('span', {}, `Level ${r.levelVon(p.ep)}`), betrag(p.muenzen)),
                el('button.klein', { 'aria-label': `${p.name} löschen`, onclick: () => frage(p) }, symbol('muell')))),
            el('button.karte.neu', { onclick: zeigeNeu }, symbol('plus'), el('strong', {}, 'Neuer Spieler'))),
          kontoKnopf()),
      );
    };
    const frage = (p) =>
      this.wurzel.replaceChildren(
        el('.start', {}, el('h1', {}, `${p.name} löschen?`), el('p', {}, 'Münzen, Ausrüstung und Album sind dann für immer weg.'),
          el('.reihe', {},
            el('button.gross', { onclick: () => this.profile(speicher) }, 'Behalten'),
            el('button.gross.gefahr', { onclick: () => (speicher.loeschen(p.id), this.profile(speicher)) }, 'Löschen'))),
      );
    const zeigeNeu = () => {
      const hinweis = el('p.hinweis', { role: 'alert' });
      const feld = el('input', { type: 'text', maxlength: 14, placeholder: 'Dein Name', 'aria-label': 'Dein Name', autocomplete: 'off', enterkeyhint: 'go', spellcheck: 'false' });
      const form = el('form', {
        onsubmit: (e) => {
          e.preventDefault();
          const { id, fehler } = speicher.anlegen(feld.value);
          if (fehler) hinweis.textContent = fehler;
          else {
            feld.blur();
            spiel.anmelden(id);
          }
        },
      }, feld, el('button.gross.haupt', {}, 'Los geht’s'));
      form.lastChild.type = 'submit';
      this.wurzel.replaceChildren(el('.start', {}, el('h1', {}, 'Wie heißt du?'), form, hinweis, liste.length ? el('button.gross', { onclick: zeigeListe }, 'Zurück') : von(), kontoKnopf()));
      feld.focus();
    };
    liste.length ? zeigeListe() : zeigeNeu();
  }

  // --- Konto: hinter dem Personen-Symbol ---

  /** Konto-Fenster. Im Spiel als Fenster über der Szene, sonst im Startbildschirm. */
  konto(speicher, imSpiel = false) {
    const { spiel } = this, { konto } = spiel;
    const zeigen = (titel, ...inhalt) =>
      imSpiel
        ? this.oeffnen(titel, el('.kontofenster', {}, ...inhalt))
        : this.wurzel.replaceChildren(el('.start', {}, el('h1', {}, titel), ...inhalt, el('button.gross', { onclick: () => this.profile(speicher) }, 'Zurück')));
    const status = konto.angemeldet && !konto.anonym
      ? el('p.klein', {}, 'Angemeldet als ', el('b', {}, konto.email ?? 'E-Mail-Konto'), '. Dein Spielstand ist auf allen Geräten gleich.')
      : el('p.klein', {}, 'Du spielst ohne Konto. Dein Spielstand ist nur auf diesem Gerät.');
    const knopf = (sym, text, onclick, art = '') => el(`button.gross${art}`, { onclick }, symbol(sym), el('span', {}, text));
    zeigen('Konto', status,
      el('.wahl', {},
        imSpiel ? knopf('stern', 'Name ändern', () => this.name(speicher)) : null,
        imSpiel ? knopf('person', 'Spieler wechseln', () => (this.schliessen(), spiel.abmelden())) : null,
        ...(konto.angemeldet && !konto.anonym
          ? [knopf('zu', 'Abmelden', async () => (await konto.abmelden(), imSpiel ? (this.schliessen(), spiel.abmelden()) : this.profile(speicher)))]
          : [
              knopf('plus', 'Registrieren', () => this.email(speicher, 'registrieren', imSpiel), '.haupt'),
              knopf('haken', 'Ich habe schon ein Konto', () => this.email(speicher, 'anmelden', imSpiel)),
            ])),
      konto.angemeldet ? el('button.leise.loeschen', { onclick: () => this.kontoLoeschen(speicher, imSpiel) }, 'Konto löschen') : null);
  }

  /** Für Eltern: Konto und alle Daten löschen, mit Rückfrage. */
  kontoLoeschen(speicher, imSpiel) {
    const { spiel } = this, { konto } = spiel;
    const zeigen = (titel, ...inhalt) =>
      imSpiel ? this.oeffnen(titel, el('.kontofenster', {}, ...inhalt)) : this.wurzel.replaceChildren(el('.start', {}, el('h1', {}, titel), ...inhalt));
    const hinweis = el('p.hinweis', { role: 'alert' });
    const ja = el('button.gross.gefahr', {
      onclick: async () => {
        ja.disabled = true;
        const { fehler } = await konto.loeschen();
        ja.disabled = false;
        if (fehler) return (hinweis.textContent = fehler);
        // Alles ist weg: neu beginnen wie auf einem neuen Gerät
        if (imSpiel) this.schliessen();
        spiel.profil = null;
        spiel.anmelden(speicher.ersterSpieler());
        this.meldung('Das Konto ist gelöscht.', 3);
      },
    }, 'Ja, alles löschen');
    zeigen('Konto löschen?',
      el('p.klein', {}, 'Für Eltern: Alle Spieler, Münzen, Fänge und die Statistik werden auf allen Geräten gelöscht. Das lässt sich nicht rückgängig machen.'),
      el('.reihe', {}, el('button.gross', { onclick: () => this.konto(speicher, imSpiel) }, 'Behalten'), ja),
      hinweis);
  }

  name(speicher) {
    const { spiel } = this;
    const hinweis = el('p.hinweis', { role: 'alert' });
    const feld = el('input', { type: 'text', maxlength: 14, value: spiel.profil.name, 'aria-label': 'Dein Name', autocomplete: 'off', enterkeyhint: 'done', spellcheck: 'false' });
    const knopf = el('button.gross.haupt', {}, 'Fertig');
    knopf.type = 'submit';
    const form = el('form.emailform', {
      onsubmit: (e) => {
        e.preventDefault();
        const id = Object.entries(speicher.stand.profile).find(([, p]) => p === spiel.profil)?.[0];
        const { fehler } = speicher.umbenennen(id, feld.value);
        if (fehler) return (hinweis.textContent = fehler);
        feld.blur();
        this.schliessen();
      },
    }, feld, knopf);
    this.oeffnen('Wie heißt du?', el('.kontofenster', {}, form, hinweis, el('button.gross', { onclick: () => this.konto(speicher, true) }, 'Zurück')));
    feld.select();
  }

  email(speicher, art, imSpiel) {
    const { konto } = this.spiel;
    const zeigen = (titel, ...inhalt) =>
      imSpiel
        ? this.oeffnen(titel, el('.kontofenster', {}, ...inhalt))
        : this.wurzel.replaceChildren(el('.start', {}, el('h1', {}, titel), ...inhalt));
    const zurueck = el('button.gross', { onclick: () => this.konto(speicher, imSpiel) }, 'Zurück');
    const hinweis = el('p.hinweis', { role: 'alert' });
    const feld = el('input', { type: 'email', placeholder: 'E-Mail', 'aria-label': 'E-Mail-Adresse', autocomplete: 'email', enterkeyhint: 'send', spellcheck: 'false', inputmode: 'email' });
    const knopf = el('button.gross.haupt', {}, 'Link schicken');
    knopf.type = 'submit';
    const form = el('form.emailform', {
      onsubmit: async (e) => {
        e.preventDefault();
        knopf.disabled = true;
        const { fehler } = await konto.mitEmail(feld.value, art);
        knopf.disabled = false;
        if (fehler) return (hinweis.textContent = fehler);
        zeigen('Schau ins Postfach!', el('p', {}, 'Tippe dort auf den Link. Dann geht es hier weiter.'),
          el('button.gross', { onclick: () => (imSpiel ? this.schliessen() : this.profile(speicher)) }, 'Weiterspielen'));
      },
    }, feld, knopf);
    zeigen(art === 'registrieren' ? 'Registrieren' : 'Anmelden',
      el('p.klein', {}, art === 'registrieren' ? 'Für Eltern: Wir schicken einen Link. Dein Spielstand bleibt erhalten.' : 'Für Eltern: Wir schicken einen Link zu deinem Konto.'),
      form, hinweis, zurueck);
    feld.focus();
  }

  // --- Spielansicht ---

  ansicht() {
    const { spiel } = this;
    const t = (this.t = {});
    const runde = (name, bez, onclick) => el('button.rund', { 'aria-label': bez, onclick }, symbol(name));
    const platte = (kind, text, onclick) => el('button.platte', { onclick }, kind, el('span', {}, text));
    t.name = el('strong');
    t.level = el('b');
    // Geheim: 7-mal schnell auf den Stern tippen schaltet alles frei
    let tipps = [];
    t.stern = el('span.levelstern', {
      onpointerdown: () => {
        const jetzt = performance.now();
        tipps = [...tipps.filter((z) => jetzt - z < 3000), jetzt];
        if (tipps.length >= 7) {
          tipps = [];
          spiel.allesFrei();
        }
      },
    }, symbol('stern'), t.level);
    t.ep = el('i');
    t.muenzen = el('span.betrag');
    t.wetter = el('span.wetter');
    t.ton = runde('ton', 'Geräusche', () => spiel.tonSchalten('ton'));
    t.musik = runde('musik', 'Musik', () => spiel.tonSchalten('musik'));
    t.koederBild = el('span.koederbild');
    t.tasten = el('.tasten', {},
      platte(symbol('karte'), 'Orte', () => this.orte()),
      platte(t.koederBild, 'Köder', () => this.koffer()),
      platte(symbol('laden'), 'Laden', () => this.laden()),
      platte(symbol('buch'), 'Album', () => this.album()));
    t.aktion = el('button.aktion', { 'aria-live': 'off' });
    t.einholen = el('button.gross.einholen', { onclick: () => spiel.einholen() }, 'Einholen');
    t.zeiger = el('i.zeiger');
    t.fisch = el('span.strecke-fisch');
    t.warnung = el('.warnung', {}, 'Loslassen!');
    t.nass = el('.nass', { 'aria-hidden': 'true' }, el('b', {}, 'Platsch!'), ...Array.from({ length: 14 }, (_, i) => el('i', { stil: `left:${(i * 37) % 100}%;animation-delay:${(i % 5) * 0.18}s;width:${8 + (i % 4) * 6}px;height:${8 + (i % 4) * 6}px` })));
    t.kampf = el('.kampf', {}, el('.spannung', { role: 'img', 'aria-label': 'Spannung der Schnur' }, t.zeiger), el('.strecke', {}, t.fisch), t.warnung);
    t.meldung = el('.meldung', { role: 'status' });
    t.ergebnis = el('.ergebnis');
    t.fenster = el('.fenster', { hidden: true });
    t.knopf = el('i');
    t.joystick = el('.joystick', { role: 'img', 'aria-label': 'Joystick: nach oben gehen, zur Seite drehen' }, t.knopf);
    t.hilfe = el('.hilfe');
    t.boote = el('.boote');
    this.hud = el('.hud', {},
      el('.oben', {},
        el('.spieler', {}, t.stern, el('div', {}, t.name, el('.ep', {}, t.ep)), t.muenzen),
        el('.rechts', {}, t.wetter, t.ton, t.musik, runde('person', 'Konto und Spieler', () => (spiel.konto?.vorhanden ? this.konto(spiel.speicher, true) : spiel.abmelden())))),
      t.kampf, t.nass, t.meldung, t.tasten, t.joystick, t.hilfe, t.boote, t.einholen, t.aktion, t.ergebnis);
    this.wurzel.replaceChildren(this.hud, t.fenster);

    // Die große Taste reagiert beim Drücken, nicht erst beim Loslassen.
    const runter = (e) => {
      e.preventDefault();
      spiel.druecken();
      try {
        t.aktion.setPointerCapture(e.pointerId);
      } catch {
        // Loslassen kommt dann über pointerup
      }
    };
    t.aktion.addEventListener('pointerdown', runter);
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) t.aktion.addEventListener(n, () => spiel.loslassen());
    this.#joystick();
    this.stand();
    this.tonAnzeige();
  }

  /** Am Anleger: Knöpfe zum Einsteigen. Im Boot: zurück ans Ufer. */
  anleger(anleger, imBoot) {
    const kennung = imBoot ? 'boot' : anleger ? `${anleger.name}/${this.spiel.profil.besitz.length}/${this.spiel.profil.allesOffen}` : '';
    if (this.anlegerKennung === kennung) return;
    this.anlegerKennung = kennung;
    const p = this.spiel.profil;
    if (imBoot) {
      this.t.boote.replaceChildren(el('button.gross.einsteigen', { onclick: () => this.spiel.aussteigen() }, symbol('karte'), el('span', {}, 'Ans Ufer')));
      return;
    }
    this.t.boote.replaceChildren(
      ...(anleger
        ? Object.keys(anleger.boote).map((id) => {
            const hat = p.besitz.includes(id) || p.allesOffen;
            return el(`button.gross.einsteigen${hat ? '' : '.zu'}`, { onclick: () => this.spiel.einsteigen(id) }, this.bild(id), el('span', {}, r.ware.boot[id].name), hat ? null : symbol('schloss'));
          })
        : []),
    );
  }

  /** Kurz schwarz überblenden, etwa beim Einsteigen. */
  blende(dann) {
    const b = el('.blende');
    document.body.append(b);
    requestAnimationFrame(() => b.classList.add('an'));
    setTimeout(() => {
      dann();
      b.classList.remove('an');
      setTimeout(() => b.remove(), 450);
    }, 420);
  }

  /** Daumen-Joystick: nach oben gehen, nach unten zurück, zur Seite drehen. */
  #joystick() {
    const { joystick: j, knopf } = this.t, steuer = this.spiel.steuer;
    let id = null;
    const setze = (e) => {
      const b = j.getBoundingClientRect(), R = b.width / 2;
      let dx = e.clientX - b.left - R, dy = e.clientY - b.top - R;
      const l = Math.hypot(dx, dy), max = R * 0.62;
      if (l > max) [dx, dy] = [(dx / l) * max, (dy / l) * max];
      knopf.style.transform = `translate(${dx}px, ${dy}px)`;
      const tot = (v) => (Math.abs(v) < 0.18 ? 0 : v);
      steuer.vor = tot(-dy / max);
      steuer.dreh = tot(dx / max) * 0.8;
    };
    const los = () => {
      id = null;
      knopf.style.transform = '';
      steuer.vor = steuer.dreh = 0;
    };
    j.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      setze(e);
      try {
        j.setPointerCapture(id);
      } catch {
        // ohne Festhalten geht es auch, solange der Finger auf dem Joystick bleibt
      }
    });
    j.addEventListener('pointermove', (e) => e.pointerId === id && setze(e));
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) j.addEventListener(n, los);
  }

  stand() {
    const { t, spiel: { profil: p } } = this;
    t.name.textContent = p.name;
    t.level.textContent = r.levelVon(p.ep);
    t.ep.style.width = `${r.levelFortschritt(p.ep) * 100}%`;
    t.muenzen.replaceChildren(symbol('muenze'), zahl(p.muenzen));
    t.koederBild.replaceChildren(this.bild(p.gewaehlt.koeder));
  }

  tonAnzeige() {
    const { an } = this.spiel.ton;
    for (const k of ['ton', 'musik']) {
      this.t[k].replaceChildren(symbol(an[k] ? k : `${k}Aus`));
      this.t[k].setAttribute('aria-pressed', an[k]);
    }
  }

  wetter(stunde, wetter) {
    const nacht = r.tageszeit(stunde) === 'nacht';
    const text = `${String(Math.floor(stunde)).padStart(2, '0')}:${String(Math.floor((stunde % 1) * 6) * 10).padStart(2, '0')}`;
    const kennung = text + wetter;
    if (this.wetterKennung === kennung && this.t.wetter.firstChild) return;
    this.wetterKennung = kennung;
    this.t.wetter.replaceChildren(symbol(wetter === 'sonne' ? (nacht ? 'mond' : 'sonne') : wetter), text);
  }

  phase(phase) {
    this.hud.dataset.phase = phase;
    const boot = Boolean(this.spiel.welt.platz?.boot);
    this.hud.dataset.ort = boot ? 'boot' : 'ufer';
    const taste = (t) => el('kbd', {}, t);
    this.t.hilfe.replaceChildren(
      ...(boot ? [] : [el('span', {}, taste('↑'), taste('↓'), 'gehen')]),
      el('span', {}, taste('←'), taste('→'), 'drehen'),
      el('span', {}, el('b', {}, 'Maus ziehen'), 'umsehen'),
      el('span', {}, taste('Leertaste'), 'auswerfen'),
    );
    const a = { bereit: ['werfen', 'Auswerfen'], wurf: ['warten', 'Warten'], warten: ['warten', 'Warten'], biss: ['haken', 'Jetzt!'], kampf: ['kurbel', 'Kurbeln'] }[phase];
    if (a) this.t.aktion.replaceChildren(symbol(a[0]), el('span', {}, a[1]));
    if (phase !== 'ergebnis') this.t.ergebnis.replaceChildren();
  }

  kampf(k) {
    const { t } = this;
    const s = Math.min(1, k.spannung);
    t.zeiger.style.transform = `translateX(${s * 100}%)`;
    t.fisch.style.left = `${k.fortschritt * 100}%`;
    this.hud.classList.toggle('gefahr', s > 0.78 || k.zug > 0);
    this.hud.classList.toggle('zieht', k.zug > 0.05);
    t.warnung.textContent = k.zug > 0.05 ? 'Halt dich fest! Loslassen!' : 'Loslassen!';
  }

  kampfFisch() {
    // Welcher Fisch es ist, bleibt bis zum Fang geheim.
    this.t.fisch.replaceChildren(this.bild(this.spiel.biss.fisch.id, '', 'schatten'));
  }

  meldung(text, dauer = 2.6, bild) {
    this.t.meldung.replaceChildren(...[bild && this.bild(bild), el('span', {}, text)].filter(Boolean));
    this.t.meldung.classList.add('da');
    clearTimeout(this.meldungUhr);
    this.meldungUhr = setTimeout(() => this.t.meldung.classList.remove('da'), dauer * 1000);
  }

  meldungWeg() {
    this.t.meldung.classList.remove('da');
  }

  ergebnis({ fisch, kg: w, neu, rekord }) {
    this.t.ergebnis.replaceChildren(
      neu ? el('span.marke', {}, 'Neu im Album') : rekord ? el('span.marke', {}, 'Neuer Rekord') : '',
      el('h2', {}, fisch.name),
      el('p.masse', {}, el('b', {}, kg(w)), el('span', {}, `${zahl(r.laengeCm(fisch, w))} cm`)),
      el('button.gross.verkaufen', { onclick: () => this.spiel.entscheiden('verkaufen') }, symbol('muenze'), el('span', {}, 'Verkaufen'), el('b', {}, `+${zahl(r.verkaufspreis(fisch, w))}`)),
      el('button.gross.freilassen', { onclick: () => this.spiel.entscheiden('freilassen') }, symbol('stern'), el('span', {}, 'Freilassen'), el('b', {}, `+${zahl(r.erfahrung(fisch, w))}`)),
    );
  }

  // --- Fenster ---

  oeffnen(titel, ...inhalt) {
    const { fenster } = this.t;
    if (this.fensterTitel !== titel || fenster.hidden) this.meldungWeg();
    const rollen = this.fensterTitel === titel && !fenster.hidden ? fenster.querySelector('.inhalt').scrollTop : 0;
    this.fensterTitel = titel;
    fenster.replaceChildren(
      el('header', {}, el('h2', {}, titel), betrag(this.spiel.profil.muenzen), el('button.rund.schliessen', { 'aria-label': 'Schließen', onclick: () => this.schliessen() }, symbol('zu'))),
      el('.inhalt', {}, ...inhalt));
    fenster.hidden = false;
    fenster.querySelector('.inhalt').scrollTop = rollen;
  }

  schliessen() {
    this.t.fenster.hidden = true;
    this.stand();
  }

  get offen() {
    return !this.t || !this.t.fenster.hidden;
  }

  orte() {
    const { profil: p } = this.spiel;
    this.oeffnen('Orte', el('.landkarte', {},
      r.gewaesser.map((g) =>
        el('section.gewaesser', { 'data-art': g.id }, el('h3', {}, g.name),
          el('.plaetze', {},
            r.plaetze.filter((x) => x.gewaesser === g.id).map((platz) => {
              const s = r.platzStatus(p, platz);
              const gewaehlt = p.gewaehlt.platz === platz.id;
              return el(`button.karte.ort${gewaehlt ? '.gewaehlt' : ''}${s.offen ? '' : '.zu'}`, {
                'aria-pressed': gewaehlt,
                onclick: () => {
                  if (s.offen) this.spiel.reisen(platz.id);
                  else if (s.boot) this.laden('boot');
                  else this.meldung(`Lass Fische frei, bis du Level ${s.level} hast.`);
                },
              },
                s.offen ? (platz.boot ? this.bild(platz.boot) : symbol('welle')) : symbol('schloss'),
                el('strong', {}, platz.name),
                s.level ? el('span.braucht', {}, symbol('stern'), `Level ${s.level}`) : s.boot ? el('span.braucht', {}, this.bild(s.boot), r.ware.boot[s.boot].name) : null);
            }))))));
  }

  koffer() {
    const { profil: p } = this.spiel;
    const hier = r.fische.filter((f) => f.plaetze.includes(p.gewaehlt.platz));
    const wahl = (art) =>
      el('.raster', {},
        r.konfig.ausruestung[art].filter((w) => p.besitz.includes(w.id)).map((w) =>
          el(`button.karte${p.gewaehlt[art] === w.id ? '.gewaehlt' : ''}`, {
            'aria-pressed': p.gewaehlt[art] === w.id,
            onclick: () => {
              this.spiel.waehlen(art, w.id);
              this.koffer();
            },
          }, this.bild(w.id), el('strong', {}, w.name))));
    this.oeffnen('Köder und Rute',
      el('.beisst', {}, el('h3', {}, 'Das beißt hier mit diesem Köder'),
        el('.fischreihe', {}, hier.map((f) => {
          const mag = f.koeder[p.gewaehlt.koeder] ?? 0;
          const bekannt = p.album[f.id];
          return el(`figure${mag ? '' : '.nein'}`, { title: bekannt ? f.name : 'Unbekannt' },
            this.bild(f.id, bekannt ? f.name : 'Unbekannter Fisch', bekannt ? '' : 'schatten'), el('figcaption', {}, mag >= 0.7 ? 'sehr gern' : mag ? 'manchmal' : 'nie'));
        }))),
      el('h3', {}, 'Köder'), wahl('koeder'), el('h3', {}, 'Rute'), wahl('rute'));
  }

  laden(zuerst) {
    const { profil: p } = this.spiel;
    this.reiter = zuerst ?? this.reiter ?? 'koeder';
    this.oeffnen('Laden',
      el('nav.reiter', {}, Object.entries(KATEGORIEN).map(([k, n]) => el('button', { 'aria-pressed': k === this.reiter, onclick: () => ((this.reiter = k), this.laden()) }, n))),
      el('.raster', {},
        r.konfig.ausruestung[this.reiter].map((w) => {
          const hat = p.besitz.includes(w.id);
          const reicht = p.muenzen >= w.preis;
          return el(`button.karte.ware${hat ? '.besitz' : reicht ? '' : '.teuer'}`, {
            disabled: hat,
            onclick: () => (reicht ? this.kaufFrage(w) : this.meldung(`Dir fehlen noch ${zahl(w.preis - p.muenzen)} Münzen.`)),
          }, this.bild(w.id), el('strong', {}, w.name), this.nutzen(w), hat ? el('span.hast', {}, symbol('haken'), 'Hast du') : betrag(w.preis));
        })));
  }

  nutzen(w) {
    const punkte = (n) => el('span.punkte', { role: 'img', 'aria-label': `Stärke ${n} von 4` }, [1, 2, 3, 4].map((i) => el(`i${i <= n ? '.voll' : ''}`)));
    if (['rute', 'schnur', 'rolle'].includes(this.reiter)) return punkte(r.konfig.ausruestung[this.reiter].indexOf(w) + 1);
    if (this.reiter === 'boot') return el('span.info', {}, r.plaetze.filter((x) => x.boot === w.id).map((x) => x.name).join(', '));
    if (w.id === 'kescher') return el('span.info', {}, 'Fische früher landen');
    return null;
  }

  kaufFrage(w) {
    this.oeffnen('Kaufen?',
      el('.frage', {}, this.bild(w.id), el('div', {}, el('h3', {}, w.name), betrag(w.preis),
        el('.reihe', {}, el('button.gross', { onclick: () => this.laden() }, 'Nein'),
          el('button.gross.haupt', { onclick: () => (this.spiel.kaufen(this.reiter, w.id), this.laden()) }, 'Ja, kaufen')))));
  }

  album() {
    const { album } = this.spiel.profil;
    this.oeffnen('Album',
      el('p.gesammelt', {}, `${Object.keys(album).length} von ${r.fische.length} Arten gefangen`),
      el('.raster.fische', {},
        r.fische.map((f) => {
          const e = album[f.id];
          const wo = f.gewaesser.map((g) => r.gewaesserNachId[g].name).join(', ');
          return el(`.karte.eintrag${e ? '' : '.unbekannt'}`, {}, this.bild(f.id, e ? f.name : 'Noch nicht gefangen', e ? '' : 'schatten'),
            el('strong', {}, e ? f.name : '?'), e ? el('span', {}, `${kg(e.rekord)} · ${e.anzahl}× gefangen`) : el('span', {}, wo));
        })),
      el('p.dank', {}, 'Geräusche erzeugt mit ElevenLabs (elevenlabs.io).'));
  }
}
