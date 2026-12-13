import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { Konto } from './konto.js';
import { Speicher } from './speicher.js';
import { Spiel } from './spiel.js';
import { Ton } from './ton.js';
import { UI } from './ui.js';
import { Welt } from './welt/welt.js';

const leinwand = document.getElementById('welt');

function ablage() {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => { throw new Error('kein Speicher'); } };
  }
}

async function start() {
  const speicher = new Speicher(ablage());
  const ton = new Ton(speicher.stand.einstellungen);
  let welt;
  const ui = new UI(document.getElementById('ui'), null);
  try {
    welt = new Welt(leinwand);
  } catch (e) {
    console.error(e);
    ui.fehler('Dieses Gerät kann die 3D-Grafik nicht anzeigen. Bitte probiere einen anderen Browser.');
    return;
  }
  const spiel = new Spiel(welt, speicher, ton);
  spiel.ui = ui;
  ui.spiel = spiel;
  const konto = new Konto(speicher, ablage());
  spiel.konto = konto;
  // Neue Daten vom Server oder ein anderes Konto: im Startbildschirm neu zeichnen.
  // Erst nach dem Laden, sonst verdeckt die Spielerauswahl den Ladebalken.
  let gestartet = false;
  konto.beiWechsel = () => gestartet && spiel.phase === 'menue' && !ui.wurzel.querySelector('input') && ui.profile(speicher);
  const kontoBereit = konto.starten().catch((e) => console.warn(e));

  const fortschritt = ui.ladebild();
  const BILDER = 53;
  // Zwischen den Bildern kurz Luft lassen, damit der Balken sichtbar läuft.
  const luft = () => new Promise((ok) => setTimeout(ok, 0));
  let n = 0;
  for (const [id, bild] of welt.bilder()) {
    ui.bilder[id] = bild;
    fortschritt(++n / BILDER);
    await luft();
  }
  const erstes = speicher.profile[0]?.gewaehlt;
  welt.ort(erstes?.platz ?? 'teich-steg');
  welt.ausruesten(erstes ?? { rute: 'anfaengerrute', rolle: 'rolle1', schnur: 'schnur1' });
  await luft();
  // Höchstens kurz auf das Konto warten; ohne Netz geht es gleich weiter und es wird nachgeholt.
  await Promise.race([kontoBereit, new Promise((ok) => setTimeout(ok, 4000))]);
  // Gleich losspielen: mit dem zuletzt gespielten Spieler, beim ersten Mal mit einem neuen
  spiel.anmelden(speicher.profile[0]?.id ?? speicher.ersterSpieler());
  gestartet = true;

  eingabe(spiel);
  let vorher = performance.now();
  const bild = (jetzt) => {
    const dt = (jetzt - vorher) / 1000;
    vorher = jetzt;
    spiel.schritt(Math.min(0.1, Math.max(0, dt)));
    welt.zeichnen(dt);
    requestAnimationFrame(bild);
  };
  requestAnimationFrame(bild);
  if (import.meta.env.DEV) window.spiel = spiel;
}

/** Auf dem Wasser: wischen oder tippen wirft aus, im Kampf zählt Drücken überall als Kurbeln. */
function eingabe(spiel) {
  let ab = null;
  leinwand.addEventListener('pointerdown', (e) => {
    if (spiel.phase === 'bereit') ab = { x: e.clientX, y: e.clientY, letztes: e.clientX, drehen: false };
    else if (spiel.phase === 'biss' || spiel.phase === 'kampf') spiel.druecken();
  });
  // Seitlich wischen oder mit der Maus ziehen dreht die Sicht
  addEventListener('pointermove', (e) => {
    if (!ab || spiel.phase !== 'bereit') return;
    const dx = e.clientX - ab.x, dy = ab.y - e.clientY;
    if (!ab.drehen && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy)) ab.drehen = true;
    if (ab.drehen) {
      spiel.welt.drehen(((e.clientX - ab.letztes) / innerWidth) * Math.PI * 0.9);
      ab.letztes = e.clientX;
    }
  });
  addEventListener('pointerup', (e) => {
    if (ab && !ab.drehen && spiel.phase === 'bereit') {
      const dy = ab.y - e.clientY, dx = e.clientX - ab.x;
      const ort = (e.clientX / innerWidth) * 2 - 1;
      if (dy > 30) spiel.auswerfen(dy / (innerHeight * 0.55), dx / (innerWidth * 0.25));
      else if (Math.hypot(dx, dy) < 15) spiel.auswerfen(0.55, ort);
    }
    ab = null;
    spiel.loslassen();
  });
  addEventListener('pointercancel', () => {
    ab = null;
    spiel.loslassen();
  });
  addEventListener('blur', () => spiel.loslassen());
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || e.target.matches?.('input, button:not(.aktion)') || !spiel.profil || spiel.ui.offen) return;
    e.preventDefault();
    spiel.druecken();
  });
  addEventListener('keyup', (e) => e.code === 'Space' && spiel.loslassen());

  // Pfeiltasten oder WASD: gehen und drehen
  const unten = new Set();
  const TASTEN = { ArrowUp: 'vor', KeyW: 'vor', ArrowDown: 'zurueck', KeyS: 'zurueck', ArrowLeft: 'links', KeyA: 'links', ArrowRight: 'rechts', KeyD: 'rechts' };
  const steuern = () => {
    const h = (k) => [...unten].some((c) => TASTEN[c] === k);
    spiel.steuer.vor = h('vor') - h('zurueck');
    spiel.steuer.dreh = h('rechts') - h('links');
  };
  addEventListener('keydown', (e) => {
    if (!TASTEN[e.code] || e.target.matches?.('input') || !spiel.profil) return;
    e.preventDefault();
    unten.add(e.code);
    steuern();
  });
  addEventListener('keyup', (e) => {
    if (unten.delete(e.code)) steuern();
  });
  addEventListener('blur', () => {
    unten.clear();
    steuern();
  });
}

start();
