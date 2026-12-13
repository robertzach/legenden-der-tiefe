// Spielstand im Browser: mehrere Profile und die Ton-Einstellungen.
import { neuesProfil } from './regeln.js';
import { begraben, stempeln } from './abgleich.js';

const SCHLUESSEL = 'legenden-der-tiefe';

export class Speicher {
  constructor(ablage) {
    this.ablage = ablage;
    this.funktioniert = true;
    this.stand = { version: 1, profile: {}, einstellungen: { ton: true, musik: true } };
    try {
      const roh = JSON.parse(ablage.getItem(SCHLUESSEL) ?? 'null');
      if (roh?.version === 1) this.stand = { ...this.stand, ...roh };
    } catch {
      // Kein oder beschädigter Spielstand: neu beginnen.
    }
  }

  get profile() {
    return Object.entries(this.stand.profile)
      .map(([id, p]) => ({ id, ...p }))
      .sort((a, b) => (b.zuletzt ?? 0) - (a.zuletzt ?? 0));
  }

  anlegen(name) {
    const sauber = name.trim().replace(/\s+/g, ' ').slice(0, 14);
    if (!sauber) return { fehler: 'Bitte gib einen Namen ein.' };
    if (this.profile.some((p) => p.name.toLowerCase() === sauber.toLowerCase())) return { fehler: 'Diesen Namen gibt es schon.' };
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    this.stand.profile[id] = neuesProfil(sauber);
    this.sichern();
    return { id };
  }

  oeffnen(id) {
    const profil = this.stand.profile[id];
    profil.zuletzt = Date.now();
    this.sichern();
    return profil;
  }

  loeschen(id) {
    begraben(this.stand, id, Date.now());
    this.sichern();
    this.beiAenderung?.();
  }

  sichern() {
    const geaendert = stempeln(this.stand, Date.now());
    this.schreiben();
    if (geaendert) this.beiAenderung?.();
  }

  /** Nur in den Browser schreiben, ohne Zeiten zu stempeln (nach dem Abgleich). */
  schreiben() {
    try {
      this.ablage.setItem(SCHLUESSEL, JSON.stringify(this.stand));
      this.funktioniert = true;
    } catch {
      this.funktioniert = false;
    }
  }
}
