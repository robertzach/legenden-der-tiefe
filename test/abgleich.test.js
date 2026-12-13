import test from 'node:test';
import assert from 'node:assert/strict';
import * as a from '../src/abgleich.js';
import { neuesProfil } from '../src/regeln.js';
import { Speicher } from '../src/speicher.js';

const ablage = () => {
  const daten = {};
  return { getItem: (k) => daten[k] ?? null, setItem: (k, v) => (daten[k] = v) };
};
const stand = (profile = {}) => ({ version: 1, profile, einstellungen: {} });

test('neues und geändertes Profil geht zum Server, unverändertes nicht', () => {
  const s = stand({ abcd1: neuesProfil('Ben') });
  assert.equal(a.stempeln(s, 1000), true);
  assert.deepEqual(a.ausstehend(s).map((z) => [z.profil, z.name, z.geaendert]), [['abcd1', 'Ben', 1000]]);
  a.bestaetigen(s, a.ausstehend(s));
  assert.equal(a.ausstehend(s).length, 0);
  s.profile.abcd1.zuletzt = 5; // nur geöffnet: keine Änderung
  assert.equal(a.stempeln(s, 2000), false);
  s.profile.abcd1.muenzen += 10;
  assert.equal(a.stempeln(s, 3000), true);
  const [z] = a.ausstehend(s);
  assert.equal(z.geaendert, 3000);
  assert.equal(z.stand.muenzen, neuesProfil('x').muenzen + 10);
  assert.equal('name' in z.stand, false);
  assert.equal('zuletzt' in z.stand, false);
});

test('der neuere Stand gewinnt in beide Richtungen', () => {
  const s = stand({ abcd1: neuesProfil('Ben') });
  a.stempeln(s, 1000);
  const offen = s.profile.abcd1;
  // Server ist neuer: wird übernommen, am selben Gegenstand
  const raus = a.zusammenfuehren(s, [{ profil: 'abcd1', name: 'Ben', stand: { ...neuesProfil('Ben'), muenzen: 999 }, geaendert: 2000, geloescht: false }]);
  assert.equal(raus.length, 0);
  assert.equal(s.profile.abcd1, offen);
  assert.equal(offen.muenzen, 999);
  assert.equal(offen.name, 'Ben');
  // Gerät ist neuer: älterer Serverstand wird ignoriert und der eigene hochgeschickt
  offen.muenzen = 5;
  a.stempeln(s, 3000);
  const raus2 = a.zusammenfuehren(s, [{ profil: 'abcd1', name: 'Ben', stand: { muenzen: 1 }, geaendert: 2000, geloescht: false }]);
  assert.equal(offen.muenzen, 5);
  assert.deepEqual(raus2.map((z) => z.geaendert), [3000]);
});

test('Profile von einem anderen Gerät kommen dazu', () => {
  const s = stand();
  a.zusammenfuehren(s, [{ profil: 'zzzz9', name: 'Lea', stand: neuesProfil('Lea'), geaendert: 50, geloescht: false }]);
  assert.equal(s.profile.zzzz9.name, 'Lea');
  assert.equal(a.ausstehend(s).length, 0);
});

test('Löschen wird als Grabstein weitergegeben und kommt von anderen Geräten an', () => {
  const s = stand({ abcd1: neuesProfil('Ben'), abcd2: neuesProfil('Lea') });
  a.stempeln(s, 1000);
  a.bestaetigen(s, a.ausstehend(s));
  a.begraben(s, 'abcd1', 2000);
  assert.deepEqual(a.ausstehend(s).map((z) => [z.profil, z.geloescht]), [['abcd1', true]]);
  // ein alter Stand vom Server holt das gelöschte Profil nicht zurück
  a.zusammenfuehren(s, [{ profil: 'abcd1', name: 'Ben', stand: neuesProfil('Ben'), geaendert: 1000, geloescht: false }]);
  assert.equal(s.profile.abcd1, undefined);
  // ein anderes Gerät hat Lea gelöscht
  a.zusammenfuehren(s, [{ profil: 'abcd2', name: '-', stand: {}, geaendert: 3000, geloescht: true }]);
  assert.equal(s.profile.abcd2, undefined);
});

test('Zeiten laufen nie rückwärts, auch wenn die Uhr des Geräts nachgeht', () => {
  const s = stand({ abcd1: neuesProfil('Ben') });
  a.stempeln(s, 5000);
  s.profile.abcd1.ep = 7;
  a.stempeln(s, 100);
  assert.equal(s.meta.abcd1.geaendert, 5001);
});

test('Kontowechsel: anonyme Profile wandern mit, E-Mail-Profile bleiben beim Konto', () => {
  const s = stand({ abcd1: neuesProfil('Ben') });
  a.stempeln(s, 1000);
  assert.equal(a.kontoWechseln(s, 'anon-1', true), true);
  a.bestaetigen(s, a.ausstehend(s));
  // Wechsel von anonym zu E-Mail-Konto: Ben wird dort neu hochgeladen
  a.kontoWechseln(s, 'mail-1', false);
  assert.deepEqual(a.ausstehend(s).map((z) => z.profil), ['abcd1']);
  // Gleiches Konto: nichts passiert
  assert.equal(a.kontoWechseln(s, 'mail-1', false), false);
  // Ein anderes E-Mail-Konto sieht Bens Profil nicht
  a.kontoWechseln(s, 'mail-2', false);
  assert.deepEqual(s.profile, {});
});

test('Geräteart grob', () => {
  assert.equal(a.geraetArt({ breite: 390, hoehe: 844, beruehrung: true }), 'handy');
  assert.equal(a.geraetArt({ breite: 820, hoehe: 1180, beruehrung: true }), 'tablet');
  assert.equal(a.geraetArt({ breite: 1920, hoehe: 1080, beruehrung: false }), 'computer');
});

test('Statistik: Sitzung und Ereignisse werden einmal gesendet', () => {
  const st = a.neueStatistik();
  a.sitzungBeginnen(st, { id: 's1', profil: 'abcd1', jetzt: 1000, geraet: 'handy' });
  a.ereignisMerken(st, { id: 'e1', sitzung: 's1', profil: 'abcd1', zeit: 2000, art: 'fang', fisch: 'barsch', kg: 0.5, platz: 'teich-steg', ausgang: 'verkauft' });
  a.sitzungVerlaengern(st, 's1', 60000);
  let p = a.statistikPaket(st);
  assert.equal(p.sitzungen.length, 1);
  assert.equal(p.sitzungen[0].ende, new Date(60000).toISOString());
  assert.equal(p.ereignisse[0].zeit, new Date(2000).toISOString());
  a.statistikGesendet(st, p);
  p = a.statistikPaket(st);
  assert.equal(p.sitzungen.length + p.ereignisse.length, 0);
  // Ende nachtragen und schließen: wird noch einmal gesendet, dann vergessen
  a.sitzungVerlaengern(st, 's1', 90000, true);
  p = a.statistikPaket(st);
  assert.equal(p.sitzungen.length, 1);
  a.statistikGesendet(st, p);
  assert.deepEqual(st.sitzungen, {});
});

test('Statistik: eine Sitzung dauert nie einen Tag oder länger', () => {
  const st = a.neueStatistik();
  a.sitzungBeginnen(st, { id: 's1', profil: 'p', jetzt: 0, geraet: 'computer' });
  a.sitzungVerlaengern(st, 's1', 48 * 3600e3);
  assert.ok(st.sitzungen.s1.ende < 24 * 3600e3);
});

test('Speicher meldet Änderungen und Löschungen', () => {
  const sp = new Speicher(ablage());
  let meldungen = 0;
  sp.beiAenderung = () => meldungen++;
  const { id } = sp.anlegen('Ben');
  assert.equal(meldungen, 1);
  sp.oeffnen(id);
  assert.equal(meldungen, 1);
  sp.loeschen(id);
  assert.equal(meldungen, 2);
  assert.ok(sp.stand.geloescht[id]);
  assert.match(id, /^[a-z0-9]{4,24}$/);
});
