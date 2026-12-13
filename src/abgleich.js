// Abgleich zwischen dem Spielstand im Browser und dem Server. Reine Logik ohne Netz, damit sie testbar ist.
//
// Jedes Profil hat im Browser eine Zeit der letzten Änderung (geaendert) und merkt sich, welche Zeit der
// Server schon kennt (gesendet). Beim Abgleich gewinnt der neuere Stand. Gelöschte Profile bleiben als
// Grabstein stehen, bis der Server davon weiß, damit andere Geräte sie auch löschen.

/** Kurzer Fingerabdruck eines Profils, ohne die Zeit des letzten Öffnens. */
export function fingerabdruck(profil) {
  const { zuletzt, ...rest } = profil;
  const text = JSON.stringify(rest);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}.${text.length}`;
}

function vorbereiten(stand) {
  stand.meta ??= {};
  stand.geloescht ??= {};
  return stand;
}

/** Nach jeder Änderung: geänderte Profile bekommen die neue Zeit. Zeiten laufen nie rückwärts. */
export function stempeln(stand, jetzt) {
  const { meta } = vorbereiten(stand);
  let geaendert = false;
  for (const [id, profil] of Object.entries(stand.profile)) {
    const fp = fingerabdruck(profil);
    const m = meta[id];
    if (m?.fp === fp) continue;
    meta[id] = { geaendert: Math.max(jetzt, (m?.geaendert ?? 0) + 1), fp, gesendet: m?.gesendet ?? 0 };
    geaendert = true;
  }
  for (const id of Object.keys(meta)) if (!stand.profile[id]) delete meta[id];
  return geaendert;
}

/** Ein Profil löschen und einen Grabstein setzen. */
export function begraben(stand, id, jetzt) {
  const { meta, geloescht } = vorbereiten(stand);
  geloescht[id] = { geaendert: Math.max(jetzt, (meta[id]?.geaendert ?? 0) + 1), gesendet: 0 };
  delete stand.profile[id];
  delete meta[id];
}

/** Profil für den Server: Name extra, ohne die Zeit des letzten Öffnens. */
export function zeile(id, profil, geaendert) {
  const { name, zuletzt, ...rest } = profil;
  return { profil: id, name, stand: rest, geaendert, geloescht: false };
}

/**
 * Zeilen vom Server einarbeiten. Ändert stand und gibt die Zeilen zurück, die zum Server müssen.
 * Ein offenes Profil wird an Ort und Stelle ersetzt, damit das laufende Spiel denselben Gegenstand behält.
 */
export function zusammenfuehren(stand, zeilen = []) {
  const { meta, geloescht } = vorbereiten(stand);
  for (const z of zeilen) {
    const id = z.profil;
    const hier = meta[id]?.geaendert ?? geloescht[id]?.geaendert ?? 0;
    if (z.geaendert < hier) continue;
    if (z.geaendert === hier) {
      if (meta[id]) meta[id].gesendet = z.geaendert;
      if (geloescht[id]) geloescht[id].gesendet = z.geaendert;
      continue;
    }
    if (z.geloescht) {
      delete stand.profile[id];
      delete meta[id];
      geloescht[id] = { geaendert: z.geaendert, gesendet: z.geaendert };
      continue;
    }
    const neu = { ...z.stand, name: z.name };
    const alt = stand.profile[id];
    if (alt) {
      neu.zuletzt = alt.zuletzt;
      for (const k of Object.keys(alt)) delete alt[k];
      Object.assign(alt, neu);
    } else stand.profile[id] = neu;
    delete geloescht[id];
    meta[id] = { geaendert: z.geaendert, fp: fingerabdruck(stand.profile[id]), gesendet: z.geaendert };
  }
  return ausstehend(stand);
}

/** Zeilen, die der Server noch nicht kennt. */
export function ausstehend(stand) {
  const { meta, geloescht } = vorbereiten(stand);
  const raus = [];
  for (const [id, profil] of Object.entries(stand.profile)) {
    const m = meta[id];
    if (m && m.geaendert > m.gesendet) raus.push(zeile(id, profil, m.geaendert));
  }
  for (const [id, g] of Object.entries(geloescht)) {
    if (g.geaendert > g.gesendet) raus.push({ profil: id, name: '-', stand: {}, geaendert: g.geaendert, geloescht: true });
  }
  return raus;
}

/** Nach erfolgreichem Senden merken, was der Server jetzt kennt. */
export function bestaetigen(stand, gesendet) {
  const { meta, geloescht } = vorbereiten(stand);
  for (const z of gesendet) {
    const ziel = z.geloescht ? geloescht[z.profil] : meta[z.profil];
    if (ziel && ziel.geaendert === z.geaendert) ziel.gesendet = z.geaendert;
  }
}

/**
 * Ein anderes Konto meldet sich an. Profile eines anonymen Kontos (oder noch ohne Konto) wandern mit;
 * Profile eines E-Mail-Kontos bleiben bei ihm auf dem Server und verschwinden vom Gerät.
 */
export function kontoWechseln(stand, konto, anonym) {
  const { meta } = vorbereiten(stand);
  if (stand.konto === konto) {
    stand.kontoAnonym = anonym;
    return false;
  }
  if (stand.konto && !stand.kontoAnonym) {
    stand.profile = {};
    stand.meta = {};
  } else for (const m of Object.values(meta)) m.gesendet = 0;
  stand.geloescht = {};
  stand.konto = konto;
  stand.kontoAnonym = anonym;
  return true;
}

/** Grobe Geräteart, ohne Kennung: nur aus Bildschirmgröße und Berührung. */
export function geraetArt({ breite, hoehe, beruehrung }) {
  if (!beruehrung) return 'computer';
  return Math.min(breite, hoehe) < 600 ? 'handy' : 'tablet';
}

// --- Statistik: Warteschlange im Browser, die beim nächsten Abgleich zum Server geht ---

export function neueStatistik() {
  return { sitzungen: {}, ereignisse: [] };
}

export function sitzungBeginnen(st, { id, profil, jetzt, geraet }) {
  st.sitzungen[id] = { id, profil, beginn: jetzt, ende: jetzt, geraet, offen: true, gesendet: null };
  return st.sitzungen[id];
}

/** Das Ende nachtragen. Länger als ein Tag gibt es nicht. */
export function sitzungVerlaengern(st, id, jetzt, schliessen = false) {
  const s = st.sitzungen[id];
  if (!s) return;
  s.ende = Math.min(Math.max(s.beginn, jetzt), s.beginn + 23 * 3600e3);
  if (schliessen) s.offen = false;
}

export function ereignisMerken(st, e) {
  st.ereignisse.push(e);
  if (st.ereignisse.length > 2000) st.ereignisse.splice(0, st.ereignisse.length - 2000);
}

/** Was zum Server muss: Sitzungen mit neuem Ende, dann alle Ereignisse. */
export function statistikPaket(st) {
  const sitzungen = Object.values(st.sitzungen)
    .filter((s) => s.gesendet !== s.ende)
    .map((s) => ({ id: s.id, profil: s.profil, beginn: new Date(s.beginn).toISOString(), ende: new Date(s.ende).toISOString(), geraet: s.geraet }));
  const ereignisse = st.ereignisse.map((e) => ({ ...e, zeit: new Date(e.zeit).toISOString() }));
  return { sitzungen, ereignisse };
}

/** Gesendetes abhaken. Geschlossene, fertig gesendete Sitzungen fliegen raus. */
export function statistikGesendet(st, paket) {
  for (const s of paket.sitzungen) {
    const hier = st.sitzungen[s.id];
    if (!hier) continue;
    hier.gesendet = Date.parse(s.ende);
    if (!hier.offen && hier.gesendet === hier.ende) delete st.sitzungen[s.id];
  }
  const weg = new Set(paket.ereignisse.map((e) => e.id));
  st.ereignisse = st.ereignisse.filter((e) => !weg.has(e.id));
}
