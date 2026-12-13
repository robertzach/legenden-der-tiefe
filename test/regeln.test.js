import test from 'node:test';
import assert from 'node:assert/strict';
import * as r from '../src/regeln.js';
import { Speicher } from '../src/speicher.js';

function zufallVon(saat) {
  let s = saat;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const passend = {
  0: { rute: 'anfaengerrute', schnur: 'schnur1', rolle: 'rolle1' },
  1: { rute: 'spinnrute', schnur: 'schnur2', rolle: 'rolle2' },
  2: { rute: 'welsrute', schnur: 'schnur3', rolle: 'rolle3' },
  3: { rute: 'hochseerute', schnur: 'schnur4', rolle: 'rolle4' },
};
// Reagiert wie ein Kind: lässt spät los und wartet, bis es wieder grün ist.
function spiele(fisch, ausruestung, saat, { immer = false } = {}) {
  const zufall = zufallVon(saat);
  const kg = fisch.gewicht[0] + (fisch.gewicht[1] - fisch.gewicht[0]) * zufall();
  const k = new r.Kampf({ fisch, kg, ausruestung, weite: 20, zufall });
  let kurbelt = true;
  let reaktion = 0;
  while (!k.ergebnis && k.zeit < 400) {
    const will = immer || (kurbelt ? k.spannung < 0.75 : k.spannung < 0.35);
    reaktion = will === kurbelt ? 0 : reaktion + 1 / 30;
    if (reaktion > 0.3) kurbelt = will;
    k.schritt(1 / 30, kurbelt);
  }
  return k;
}
const serie = (f, a, o) => Array.from({ length: 60 }, (_, i) => spiele(f, a, i * 7919 + 13, o));
const quote = (l) => l.filter((k) => k.ergebnis === 'gefangen').length / l.length;

test('Fischdaten sind vollständig und verweisen auf Bekanntes', () => {
  assert.equal(r.fische.length, 30);
  for (const f of r.fische) {
    for (const feld of ['name', 'gewaesser', 'gewicht', 'seltenheit', 'kampf', 'koeder', 'beisszeit', 'wetter', 'preis', 'ep', 'aussehen'])
      assert.ok(f[feld] !== undefined, `${f.id}: ${feld}`);
    for (const k of Object.keys(f.koeder)) assert.ok(r.ware.koeder[k], `${f.id}: ${k}`);
    for (const p of f.plaetze) assert.ok(f.gewaesser.includes(r.platzNachId[p]?.gewaesser), `${f.id}: ${p}`);
    assert.ok(f.aussehen.bau || r.formen[f.aussehen.form], f.id);
  }
});

test('mit passender Ausrüstung ist jeder Fisch fangbar, stärkere dauern länger', () => {
  const dauer = {};
  for (const f of r.fische) {
    const l = serie(f, passend[f.rute]);
    dauer[f.id] = l.reduce((s, k) => s + k.zeit, 0) / l.length;
    assert.ok(quote(l) > 0.8, `${f.id}: ${quote(l)}`);
    assert.ok(dauer[f.id] < 110, `${f.id}: ${dauer[f.id]} s`);
  }
  if (process.env.ZEIGEN) console.table(dauer);
  assert.ok(dauer.barsch < dauer.hecht && dauer.hecht < dauer['weisser-hai']);
});

test('mit falscher Rute reißt die Schnur fast sicher', () => {
  for (const f of r.fische.filter((f) => f.rute > 0)) {
    const q = quote(serie(f, { ...passend[f.rute], rute: passend[f.rute - 1].rute }));
    assert.ok(q < 0.1, `${f.id}: ${q}`);
  }
});

test('dauernd kurbeln reicht nur beim Barsch, nicht bei starken Fischen', () => {
  assert.ok(quote(serie(r.fischNachId.barsch, passend[0], { immer: true })) > 0.95);
  for (const id of ['wels', 'thunfisch', 'weisser-hai']) {
    const f = r.fischNachId[id];
    assert.ok(quote(serie(f, passend[f.rute], { immer: true })) < 0.1, id);
  }
});

test('feste Schnur und starker Fisch: wer nicht loslässt, fällt ins Wasser statt dass die Schnur reißt', () => {
  for (const id of ['wels', 'thunfisch', 'weisser-hai']) {
    const f = r.fischNachId[id];
    const l = serie(f, passend[f.rute], { immer: true });
    assert.ok(l.filter((k) => k.ergebnis === 'reingefallen').length / l.length > 0.9, id);
  }
  // schwache Schnur: sie reißt wie bisher
  const hecht = serie(r.fischNachId.hecht, passend[1], { immer: true });
  assert.ok(hecht.every((k) => k.ergebnis !== 'reingefallen'));
  // kleine Fische ziehen niemanden ins Wasser, auch mit fester Schnur
  const barsch = serie(r.fischNachId.barsch, passend[3], { immer: true });
  assert.ok(barsch.every((k) => k.ergebnis !== 'reingefallen'));
  // Loslassen, sobald es zieht, rettet einen
  const k = new r.Kampf({ fisch: r.fischNachId.wels, kg: 80, ausruestung: passend[2], weite: 20, zufall: zufallVon(5) });
  let warZug = false, kurbeln = true;
  while (!k.ergebnis && k.zeit < 400) {
    if (k.zug > 0.25) kurbeln = false;
    else if (k.spannung < 0.4) kurbeln = true;
    k.schritt(1 / 30, kurbeln);
    warZug ||= k.zug > 0.25;
  }
  assert.ok(warZug);
  assert.equal(k.ergebnis, 'gefangen');
});

test('Köder, Tageszeit und Wetter bestimmen den Biss', () => {
  assert.equal(r.naechsterBiss({ platz: 'meer-hochsee', koeder: 'mais', stunde: 12, wetter: 'sonne' }), null);
  const g = (o) => r.beissliste({ platz: 'fluss-ufer', koeder: 'wurm', stunde: 12, wetter: 'sonne', ...o }).find((e) => e.fisch.id === 'bachforelle').gewicht;
  assert.ok(g({ stunde: 7 }) > g({}));
  assert.ok(g({ wetter: 'regen' }) > g({}));
  const z = zufallVon(5);
  for (let i = 0; i < 300; i++) {
    const { fisch, kg } = r.naechsterBiss({ platz: 'teich-steg', koeder: 'wurm', stunde: 7, wetter: 'sonne' }, z);
    assert.ok(fisch.koeder.wurm && kg >= fisch.gewicht[0] && kg <= fisch.gewicht[1]);
  }
});

test('an jedem Platz beißt zu jeder Zeit mit mindestens einem Köder etwas', () => {
  for (const p of r.plaetze)
    for (const stunde of [7, 12, 19, 1])
      for (const wetter of ['sonne', 'wolken', 'regen'])
        assert.ok(Object.keys(r.ware.koeder).some((koeder) => r.beissliste({ platz: p.id, koeder, stunde, wetter }).length), p.id);
});

test('kaufen, verkaufen, freilassen und Freischalten', () => {
  const p = r.neuesProfil('Test');
  assert.equal(r.kaufen(p, 'rute', 'spinnrute'), false);
  p.muenzen = 250;
  assert.equal(r.kaufen(p, 'rute', 'spinnrute'), true);
  assert.equal(r.kaufen(p, 'rute', 'spinnrute'), false);
  assert.deepEqual([p.muenzen, p.gewaehlt.rute], [50, 'spinnrute']);
  const hecht = r.fischNachId.hecht;
  const ep = p.ep;
  assert.equal(p.muenzen + r.verkaufspreis(hecht, 10), (r.verkaufen(p, hecht, 10), p.muenzen));
  assert.equal(p.ep, ep);
  assert.deepEqual(r.platzStatus(p, r.platzNachId['fluss-mitte']), { offen: false, level: 3 });
  p.ep = 79;
  assert.equal(r.freilassen(p, hecht, 10).aufgestiegen, true);
  assert.deepEqual(r.platzStatus(p, r.platzNachId['fluss-mitte']), { offen: false, boot: 'ruderboot' });
  assert.deepEqual(r.insAlbum(p, hecht, 10), { neu: true, rekord: false });
  assert.deepEqual(r.insAlbum(p, hecht, 12), { neu: false, rekord: true });
  assert.deepEqual(p.album.hecht, { anzahl: 2, rekord: 12 });
});

test('Profile bleiben getrennt und überstehen einen Neustart', () => {
  const daten = new Map();
  const ablage = { getItem: (k) => daten.get(k) ?? null, setItem: (k, v) => daten.set(k, v) };
  const s = new Speicher(ablage);
  const a = s.anlegen('  Anna ');
  const b = s.anlegen('Ben');
  assert.ok(s.anlegen('anna').fehler && s.anlegen(' ').fehler);
  s.oeffnen(a.id).muenzen = 99;
  s.sichern();
  const neu = new Speicher(ablage);
  assert.equal(neu.oeffnen(a.id).muenzen, 99);
  assert.equal(neu.oeffnen(b.id).muenzen, r.konfig.startMuenzen);
  neu.loeschen(a.id);
  assert.equal(new Speicher(ablage).profile.length, 1);
  daten.set('legenden-der-tiefe', '{kaputt');
  assert.equal(new Speicher(ablage).profile.length, 0);
});

test('Geheimcode: alles besitzen und alle Plätze offen, Münzen und Level bleiben', () => {
  const p = r.neuesProfil('Kind');
  r.allesFreischalten(p);
  for (const liste of Object.values(r.konfig.ausruestung)) for (const w of liste) assert.ok(p.besitz.includes(w.id), w.id);
  for (const platz of r.plaetze) assert.ok(r.platzStatus(p, platz).offen, platz.id);
  assert.equal(p.muenzen, r.konfig.startMuenzen);
  assert.equal(p.ep, 0);
  assert.equal(new Set(p.besitz).size, p.besitz.length);
});

test('erster Spieler ohne Namensfrage, später umbenennen', () => {
  const ablage = new Map();
  const sp = new Speicher({ getItem: (k) => ablage.get(k) ?? null, setItem: (k, v) => ablage.set(k, v) });
  const a = sp.ersterSpieler();
  const b = sp.ersterSpieler();
  assert.deepEqual(sp.profile.map((p) => p.name).sort(), ['Angler', 'Angler 2']);
  assert.deepEqual(sp.umbenennen(a, '  Benedikt  '), {});
  assert.equal(sp.stand.profile[a].name, 'Benedikt');
  assert.ok(sp.umbenennen(b, 'benedikt').fehler);
  assert.ok(sp.umbenennen(b, '   ').fehler);
  assert.deepEqual(sp.umbenennen(a, 'Benedikt'), {});
});
