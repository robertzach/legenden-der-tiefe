import test from 'node:test';
import assert from 'node:assert/strict';
import { gehen, lenken, schnurHoehen, wasserweite, ziehen, zugkraft } from '../src/bewegung.js';

const steg = (x, z) => (Math.abs(x) < 1 && z > -5.9 ? 0.55 : -Infinity);

test('die Schnur geht nie durch den Steg, egal wo der Fisch ist', () => {
  for (let x = -8; x <= 8; x += 0.5)
    for (const z of [-6.2, -7.8, -12, -26]) {
      const a = { x: 0.3, y: 1.7, z: -3.2 }, b = { x, y: -0.05, z };
      const h = schnurHoehen(a, b, 0.5, steg);
      assert.equal(h.length, 49);
      assert.equal(h[0], a.y);
      assert.equal(h[48], b.y);
      h.slice(0, 48).forEach((y, i) => {
        const px = a.x + ((b.x - a.x) * i) / 48, pz = a.z + ((b.z - a.z) * i) / 48;
        assert.ok(y > steg(px, pz), `x ${x} z ${z} Punkt ${i}`);
      });
    }
});

test('ohne Hindernis hängt die Schnur durch', () => {
  const h = schnurHoehen({ x: 0, y: 2, z: 0 }, { x: 0, y: 0, z: -10 }, 0.5, () => -Infinity);
  assert.ok(Math.abs(h[24] - 0.5) < 1e-9);
});

test('der Fisch zieht das Boot und dreht den Bug, es bleibt aber in der Nähe', () => {
  const boot = { x: 0, z: 0, w: 0, v: 0 };
  let winkel = 0.8, weiteste = 0;
  for (let i = 0; i < 30 * 300; i++) {
    winkel = lenken(winkel, boot, 7, 1 / 30);
    ziehen(boot, winkel, zugkraft(80, 'ruderboot', true, 0.8), () => true, 1 / 30);
    if (i === 90) assert.ok(boot.x > 0.5 && boot.z < -0.5 && boot.w > 0.2);
    weiteste = Math.max(weiteste, Math.hypot(boot.x, boot.z));
  }
  assert.ok(weiteste < 14, `${weiteste}`);
});

test('schwere Fische ziehen stärker, am Ufer ist Schluss', () => {
  assert.ok(zugkraft(300, 'hochseeboot', false, 0.5) > 2 * zugkraft(1, 'hochseeboot', false, 0.5));
  const boot = { x: 0, z: 0, w: 0, v: 0 };
  for (let i = 0; i < 900; i++) ziehen(boot, 0, 2, (x, z) => z > -10, 1 / 30);
  assert.ok(boot.z < -5 && boot.z > -6.2);
  assert.equal(wasserweite(0, 0, 0, 3, 20, (x, z) => z > -10), 9.5);
  assert.equal(wasserweite(0, 0, 0, 3, 20, () => true), 20);
  // Steg vor dem Spieler: das Wasser beginnt erst dahinter
  assert.equal(wasserweite(0, 0, 0, 3, 20, (x, z) => z < -6 && z > -10), 9.5);
  assert.equal(wasserweite(0, 0, 0, 3, 20, () => false), 3);
});

test('gehen: vorwärts, drehen, an Kanten entlang rutschen, nie ins Verbotene', () => {
  const darf = (x, z) => z > -5 && Math.hypot(x, z) < 10 && Math.hypot(x - 3, z + 2) > 1;
  const lage = { x: 0, z: 0, w: 0 };
  for (let i = 0; i < 60; i++) gehen(lage, { vor: 1 }, 1 / 30, darf);
  assert.ok(Math.abs(lage.z + 3.6) < 0.01 && lage.x === 0);
  for (let i = 0; i < 300; i++) gehen(lage, { vor: 1, dreh: i < 12 ? 1 : 0 }, 1 / 30, darf);
  assert.ok(lage.z > -5 && lage.x > 0.5, JSON.stringify(lage)); // am Wasser entlang nach rechts
  for (let i = 0; i < 3000; i++) {
    gehen(lage, { vor: Math.sin(i * 0.05), dreh: Math.cos(i * 0.031) }, 1 / 30, darf);
    assert.ok(darf(lage.x, lage.z));
  }
});
