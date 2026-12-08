// Geräusche, Umgebung und Musik. Startet erst nach dem ersten Tippen, das verlangen die Browser.
import klaenge from './daten/klaenge.json' with { type: 'json' };
import { verstaerkung } from './pegel.js';

const alle = { ...klaenge.geraeusche, ...klaenge.umgebung, ...klaenge.musik };
const datei = (name) => `${import.meta.env.BASE_URL}audio/${alle[name].platzhalter ?? `${name}.mp3`}`;

export class Ton {
  constructor(einstellungen) {
    this.an = einstellungen;
    this.puffer = {};
    this.schleifen = {};
    this.soll = {};
    const start = () => this.starten();
    for (const e of ['pointerup', 'touchend', 'keydown']) addEventListener(e, start);
    document.addEventListener('visibilitychange', () => (document.hidden ? this.ctx?.suspend() : this.ctx?.resume()));
  }

  starten() {
    if (this.ctx) {
      if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume();
      return;
    }
    const K = window.AudioContext ?? window.webkitAudioContext;
    if (!K) return;
    const ctx = (this.ctx = new K());
    // Fängt Spitzen ab, wenn mehrere Klänge zusammenkommen.
    const ausgang = ctx.createDynamicsCompressor();
    ausgang.threshold.value = -6;
    ausgang.ratio.value = 20;
    ausgang.connect(ctx.destination);
    this.kanal = Object.fromEntries(
      ['ton', 'musik'].map((k) => {
        const g = ctx.createGain();
        g.gain.value = this.an[k] ? 1 : 0;
        g.connect(ausgang);
        return [k, g];
      }),
    );
    ctx.resume();
    for (const n of Object.keys(klaenge.geraeusche)) this.laden(n);
    for (const [n, v] of Object.entries(this.soll)) this.schleife(n, v);
  }

  laden(name) {
    return (this.puffer[name] ??= fetch(datei(name))
      .then((r) => {
        if (!r.ok) throw new Error(`${name}: ${r.status}`);
        return r.arrayBuffer();
      })
      .then((b) => new Promise((ok, f) => this.ctx.decodeAudioData(b, ok, f)))
      .then((b) => {
        const faktor = name in klaenge.musik ? 1 : verstaerkung(b.getChannelData(0), b.sampleRate, alle[name].schleife);
        for (let k = 0; faktor !== 1 && k < b.numberOfChannels; k++) {
          const w = b.getChannelData(k);
          for (let i = 0; i < w.length; i++) w[i] *= faktor;
        }
        return b;
      })
      .catch((e) => {
        // Ohne Klang weiterspielen, beim nächsten Mal neu versuchen.
        console.warn('Klang nicht geladen', e);
        delete this.puffer[name];
        return null;
      }));
  }

  async spiele(name, laut = 1) {
    if (!this.ctx || !this.an.ton) return;
    const b = await this.laden(name);
    if (!b) return;
    const q = this.ctx.createBufferSource(), g = this.ctx.createGain();
    q.buffer = b;
    q.playbackRate.value = 0.95 + Math.random() * 0.1;
    g.gain.value = laut;
    q.connect(g).connect(this.kanal.ton);
    q.start();
  }

  /** Lautstärke einer Dauerschleife; 0 blendet aus. */
  async schleife(name, laut, blende = 0.6) {
    this.soll[name] = laut;
    if (!this.ctx) return;
    let s = this.schleifen[name];
    if (!s) {
      if (!laut) return;
      const musik = name in klaenge.musik;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      g.connect(this.kanal[musik ? 'musik' : 'ton']);
      s = this.schleifen[name] = { g };
      const b = await this.laden(name);
      if (!b) {
        delete this.schleifen[name];
        return;
      }
      const q = this.ctx.createBufferSource();
      q.buffer = b;
      q.loop = true;
      // MP3 hat am Rand kurze Stille, die würde in der Schleife knacken.
      q.loopStart = 0.03;
      q.loopEnd = b.duration - 0.05;
      q.connect(g);
      q.start(0, 0.03);
      s.bereit = true;
    }
    if (s.bereit && s.laut !== this.soll[name]) {
      s.laut = this.soll[name];
      s.g.gain.setTargetAtTime(s.laut, this.ctx.currentTime, blende / 3);
    }
  }

  schalten(kanal) {
    this.an[kanal] = !this.an[kanal];
    if (this.ctx) this.kanal[kanal].gain.setTargetAtTime(this.an[kanal] ? 1 : 0, this.ctx.currentTime, 0.05);
  }
}
