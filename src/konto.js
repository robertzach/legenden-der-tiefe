// Konto und Abgleich mit Supabase. Ergänzt den Speicher im Browser: Ohne Netz läuft alles weiter,
// beim nächsten Abgleich holt der Server auf. Nur der öffentliche Publishable-Key steht im Spiel.
import { createClient } from '@supabase/supabase-js';
import * as a from './abgleich.js';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const STATISTIK = 'legenden-der-tiefe-statistik';
const PAUSE_NEUE_SITZUNG = 5 * 60e3;

const uuid = () => crypto.randomUUID();

export class Konto {
  constructor(speicher, ablage) {
    this.speicher = speicher;
    this.ablage = ablage;
    this.vorhanden = Boolean(URL && KEY);
    this.sitzung = null; // Supabase-Sitzung (Anmeldung), nicht die Spielsitzung
    this.spielsitzung = null;
    this.beiWechsel = null;
    try {
      this.statistik = JSON.parse(ablage.getItem(STATISTIK) ?? 'null') ?? a.neueStatistik();
    } catch {
      this.statistik = a.neueStatistik();
    }
  }

  get angemeldet() {
    return Boolean(this.sitzung);
  }

  get anonym() {
    return Boolean(this.sitzung?.user?.is_anonymous);
  }

  get email() {
    return this.sitzung?.user?.email ?? null;
  }

  /** Muss der Startbildschirm fragen, wie gespielt wird? */
  get mussFragen() {
    return this.vorhanden && !this.sitzung && !this.speicher.stand.anmeldung;
  }

  async starten() {
    if (!this.vorhanden) return;
    this.db = createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    try {
      const { data } = await this.db.auth.getSession();
      this.#setze(data.session);
    } catch {
      // Ohne Netz: später nochmal
    }
    this.db.auth.onAuthStateChange((_ereignis, sitzung) => {
      const vorher = this.sitzung?.user?.id;
      this.#setze(sitzung);
      if (sitzung && sitzung.user.id !== vorher) setTimeout(() => this.abgleichen(), 0);
      this.beiWechsel?.();
    });
    // Wer „ohne Konto“ gewählt hat, aber offline war, bekommt das anonyme Konto nachgeholt.
    if (!this.sitzung && this.speicher.stand.anmeldung === 'ohne') this.ohneKonto();
    this.speicher.beiAenderung = () => this.#bald();
    addEventListener('online', () => this.abgleichen());
    document.addEventListener('visibilitychange', () => this.#sichtbar());
    setInterval(() => this.#puls(), 30e3);
    this.abgleichen();
  }

  #setze(sitzung) {
    this.sitzung = sitzung ?? null;
    if (!sitzung) return;
    const wechsel = a.kontoWechseln(this.speicher.stand, sitzung.user.id, Boolean(sitzung.user.is_anonymous));
    if (wechsel) this.speicher.sichern();
  }

  /** A) Ohne Konto: still ein anonymes Konto. Klappt es nicht (offline), wird später nachgeholt. */
  async ohneKonto() {
    this.speicher.stand.anmeldung = 'ohne';
    this.speicher.sichern();
    if (!this.vorhanden || this.sitzung) return;
    try {
      const { data, error } = await this.db.auth.signInAnonymously();
      if (error) throw error;
      this.#setze(data.session);
    } catch (e) {
      console.warn('Anonym anmelden ging nicht:', e.message);
    }
  }

  /**
   * B) Mit E-Mail: Link per E-Mail. Ist das Gerät schon anonym angemeldet, wird dieses Konto zum
   * E-Mail-Konto (der Spielstand bleibt). Sonst Anmeldung bzw. neues Konto.
   */
  async mitEmail(email) {
    const adresse = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adresse)) return { fehler: 'Diese E-Mail-Adresse stimmt nicht.' };
    const zurueck = location.origin + location.pathname;
    try {
      const { error } = this.anonym
        ? await this.db.auth.updateUser({ email: adresse }, { emailRedirectTo: zurueck })
        : await this.db.auth.signInWithOtp({ email: adresse, options: { emailRedirectTo: zurueck, shouldCreateUser: true } });
      if (error) throw error;
      this.speicher.stand.anmeldung = 'email';
      this.speicher.sichern();
      return { ok: true };
    } catch (e) {
      const text = /already|registered|exists/i.test(e.message)
        ? 'Diese E-Mail hat schon ein Konto. Melde dich zuerst ab und dann mit ihr an.'
        : navigator.onLine ? 'Das hat nicht geklappt. Probier es später noch einmal.' : 'Kein Internet. Probier es später noch einmal.';
      return { fehler: text };
    }
  }

  /** Abmelden: Die Profile bleiben beim Konto auf dem Server und verschwinden vom Gerät. */
  async abmelden() {
    await this.abgleichen();
    this.sitzungBeenden();
    try {
      await this.db.auth.signOut();
    } catch {
      // offline: Sitzung wird trotzdem lokal gelöscht
    }
    const s = this.speicher.stand;
    if (!s.kontoAnonym) Object.assign(s, { profile: {}, meta: {}, geloescht: {} });
    delete s.anmeldung;
    delete s.konto;
    delete s.kontoAnonym;
    this.sitzung = null;
    this.speicher.sichern();
  }

  #bald() {
    clearTimeout(this.uhr);
    this.uhr = setTimeout(() => this.abgleichen(), 4000);
  }

  /** Spielstand und Statistik mit dem Server abgleichen. Fehler (etwa offline) werden still übergangen. */
  async abgleichen() {
    if (!this.sitzung || this.laeuft) return;
    this.laeuft = true;
    clearTimeout(this.uhr);
    try {
      const stand = this.speicher.stand;
      const { data, error } = await this.db.from('spielstaende').select('profil, name, stand, geaendert, geloescht');
      if (error) throw error;
      const vorher = JSON.stringify(stand.profile);
      const raus = a.zusammenfuehren(stand, data);
      if (raus.length) {
        const { error: e2 } = await this.db.from('spielstaende').upsert(raus, { onConflict: 'konto,profil' });
        if (e2) throw e2;
        a.bestaetigen(stand, raus);
      }
      this.speicher.schreiben();
      if (JSON.stringify(stand.profile) !== vorher) this.beiWechsel?.();
      await this.#statistikSenden();
      this.letzterAbgleich = Date.now();
    } catch (e) {
      console.warn('Abgleich später:', e.message ?? e);
    } finally {
      this.laeuft = false;
    }
  }

  async #statistikSenden() {
    const paket = a.statistikPaket(this.statistik);
    if (paket.sitzungen.length) {
      const { error } = await this.db.from('sitzungen').upsert(paket.sitzungen, { onConflict: 'id' });
      if (error) throw error;
    }
    if (paket.ereignisse.length) {
      const { error } = await this.db.from('ereignisse').upsert(paket.ereignisse, { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw error;
    }
    a.statistikGesendet(this.statistik, paket);
    this.#statistikSichern();
  }

  #statistikSichern() {
    try {
      this.ablage.setItem(STATISTIK, JSON.stringify(this.statistik));
    } catch {
      // voll oder gesperrt: dann eben nicht
    }
  }

  // --- Statistik ---

  sitzungBeginnen(profil) {
    this.sitzungBeenden();
    const geraet = a.geraetArt({ breite: screen.width, hoehe: screen.height, beruehrung: navigator.maxTouchPoints > 0 });
    this.spielsitzung = a.sitzungBeginnen(this.statistik, { id: uuid(), profil, jetzt: Date.now(), geraet });
    this.#statistikSichern();
  }

  sitzungBeenden() {
    if (!this.spielsitzung) return;
    a.sitzungVerlaengern(this.statistik, this.spielsitzung.id, Date.now(), true);
    this.spielsitzung = null;
    this.#statistikSichern();
    this.#bald();
  }

  /** Fang (verkauft/freigelassen), Schnurriss oder ins Wasser gefallen. */
  ereignis(art, { fisch, kg, platz, ausgang } = {}) {
    const s = this.spielsitzung;
    if (!s) return;
    a.sitzungVerlaengern(this.statistik, s.id, Date.now());
    a.ereignisMerken(this.statistik, {
      id: uuid(), sitzung: s.id, profil: s.profil, zeit: Date.now(), art,
      fisch: fisch ?? null, kg: kg === undefined ? null : Math.round(kg * 100) / 100, platz: platz ?? null, ausgang: ausgang ?? null,
    });
    this.#statistikSichern();
    this.#bald();
  }

  #puls() {
    if (!this.spielsitzung || document.hidden) return;
    a.sitzungVerlaengern(this.statistik, this.spielsitzung.id, Date.now());
    this.#statistikSichern();
    if (Date.now() - (this.letzterAbgleich ?? 0) > 120e3) this.abgleichen();
  }

  #sichtbar() {
    const s = this.spielsitzung;
    if (document.hidden) {
      if (s) a.sitzungVerlaengern(this.statistik, s.id, Date.now());
      this.#statistikSichern();
      this.abgleichen();
    } else if (s && Date.now() - this.statistik.sitzungen[s.id].ende > PAUSE_NEUE_SITZUNG) {
      // Gerät war lange weggelegt: das zählt als neue Sitzung.
      const profil = s.profil;
      a.sitzungVerlaengern(this.statistik, s.id, this.statistik.sitzungen[s.id].ende, true);
      this.spielsitzung = null;
      this.sitzungBeginnen(profil);
    }
  }
}
