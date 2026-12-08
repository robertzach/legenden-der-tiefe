import test from 'node:test';
import assert from 'node:assert/strict';
import { verstaerkung } from '../src/pegel.js';

const ton = (laut, n = 8000) => Float32Array.from({ length: n }, (_, i) => laut * Math.sin(i / 3));

test('leise und laute Klänge werden gleich laut', () => {
  for (const schleife of [true, false]) {
    const leise = 0.01 * verstaerkung(ton(0.01), 8000, schleife);
    const laut = 0.6 * verstaerkung(ton(0.6), 8000, schleife);
    assert.ok(Math.abs(leise - laut) < 0.001);
  }
});

test('einzelne Spitzen übersteuern nicht, Stille bleibt Stille', () => {
  const w = ton(0.001);
  w[100] = 0.5;
  assert.ok(0.5 * verstaerkung(w, 8000, true) <= 0.7001);
  assert.equal(verstaerkung(new Float32Array(100), 8000, false), 1);
  assert.equal(verstaerkung(new Float32Array(0), 8000, false), 1);
});
