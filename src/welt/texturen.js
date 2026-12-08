// Alle Texturen werden beim Start gemalt, es werden keine Bilddateien geladen.
import * as THREE from 'three';

export function zufallVon(saat) {
  let s = saat >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gitter = (() => {
  const z = zufallVon(99);
  return Float32Array.from({ length: 65536 }, z);
})();

/** Weiches Rauschen 0..1, wiederholt sich nach `periode` Einheiten (Standard 256). */
export function rauschen(x, y, periode = 256) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const m = (n) => ((n % periode) + periode) % periode;
  const g = (a, b) => gitter[m(a) + m(b) * 256];
  const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, y, oktaven = 4, periode = 256) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oktaven; i++) {
    s += a * rauschen(x, y, periode);
    n += a;
    x *= 2; y *= 2; a *= 0.5;
    periode = Math.min(256, periode * 2);
  }
  return s / n;
}

export function leinwand(b, h) {
  const c = document.createElement('canvas');
  c.width = b;
  c.height = h;
  return [c, c.getContext('2d')];
}

export function textur(c, { wiederholen = false, farbe = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (farbe) t.colorSpace = THREE.SRGBColorSpace;
  if (wiederholen) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function pixel(groesse, fn) {
  const [c, x] = leinwand(groesse, groesse);
  const bild = x.createImageData(groesse, groesse);
  for (let j = 0, i = 0; j < groesse; j++)
    for (let k = 0; k < groesse; k++, i += 4) {
      const [r, g, b] = fn(k / groesse, j / groesse);
      bild.data[i] = r;
      bild.data[i + 1] = g;
      bild.data[i + 2] = b;
      bild.data[i + 3] = 255;
    }
  x.putImageData(bild, 0, 0);
  return [c, x];
}

export function wellenNormalen() {
  const n = 256;
  const hoehe = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let k = 0; k < n; k++) {
      const u = k / n, v = j / n;
      const grat = 1 - Math.abs(fbm(u * 8, v * 8, 4, 8) * 2 - 1);
      hoehe[j * n + k] = grat * 0.6 + fbm(u * 16 + 3, v * 16, 3, 16) * 0.5;
    }
  const h = (a, b) => hoehe[((b + n) % n) * n + ((a + n) % n)];
  const [c] = pixel(n, (u, v) => {
    const k = Math.round(u * n), j = Math.round(v * n);
    const dx = (h(k - 1, j) - h(k + 1, j)) * 7, dy = (h(k, j - 1) - h(k, j + 1)) * 7;
    const l = Math.hypot(dx, dy, 1);
    return [127.5 + (127.5 * dx) / l, 127.5 + (127.5 * dy) / l, 127.5 + 127.5 / l];
  });
  return textur(c, { wiederholen: true, farbe: false });
}

/** Graustufen-Struktur, die mit den Farben im Gelände multipliziert wird. */
export function bodenTextur() {
  const [c, x] = pixel(512, (u, v) => {
    const w = 165 + (fbm(u * 8, v * 8, 5, 8) - 0.5) * 150;
    return [w, w, w];
  });
  const z = zufallVon(4);
  for (let i = 0; i < 9000; i++) {
    const a = z() * 512, b = z() * 512, hell = z() > 0.5;
    x.strokeStyle = hell ? `rgba(255,255,235,${z() * 0.28})` : `rgba(20,25,10,${z() * 0.3})`;
    x.lineWidth = 0.6 + z();
    x.beginPath();
    x.moveTo(a, b);
    x.lineTo(a + (z() - 0.5) * 7, b - 3 - z() * 8);
    x.stroke();
  }
  return textur(c, { wiederholen: true });
}

export function holzTextur(grund = [128, 104, 78], bretter = 1) {
  const [c, x] = pixel(256, (u, v) => {
    const maser = fbm(u * 4, v * 64, 3, 64);
    const ring = Math.sin((v * 22 + fbm(u * 2 + 5, v * 4, 2, 4) * 5) * 6.28) * 0.06;
    const f = 0.62 + maser * 0.6 + ring;
    return grund.map((g) => g * f);
  });
  x.fillStyle = 'rgba(18,12,8,.85)';
  for (let i = 0; i < bretter; i++) x.fillRect(0, (i * 256) / bretter, 256, 3);
  return textur(c, { wiederholen: true });
}

export function steinTextur() {
  const [c] = pixel(256, (u, v) => {
    const f = 0.45 + fbm(u * 8, v * 8, 5, 8) * 0.9 - (Math.abs(fbm(u * 4 + 9, v * 4, 4, 4) - 0.5) < 0.012 ? 0.25 : 0);
    return [150 * f, 146 * f, 138 * f];
  });
  return textur(c, { wiederholen: true });
}

const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

/** Fichte, als Bild auf gekreuzten Flächen verwendet. */
export function fichte(saat) {
  const [c, x] = leinwand(256, 512);
  const z = zufallVon(saat);
  x.fillStyle = '#3b2c20';
  x.fillRect(124, 40, 8, 472);
  for (let y = 12; y < 480; y += 3.2) {
    const t = y / 480;
    const weite = (8 + t * 108) * (0.72 + 0.28 * Math.sin(y * 0.33 + saat)) * (0.85 + z() * 0.2);
    for (const seite of [-1, 1]) {
      const l = weite * (0.75 + z() * 0.35);
      const haengt = 10 + t * 24;
      for (let i = 0; i < l; i += 2.1) {
        const q = i / l;
        const px = 128 + seite * i, py = y + haengt * q * q + (1 - q) * 3;
        const licht = 5 + (1 - t) * 4 + q * 9 + (seite < 0 ? 3 : 0) + z() * 8;
        x.strokeStyle = hsl(95 + z() * 45, 14 + z() * 14, licht, 0.95);
        x.lineWidth = 1 + z();
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(px + seite * (2 + z() * 5), py + 3 + z() * 9 * (1 - q * 0.5));
        x.stroke();
      }
    }
  }
  return c;
}

export function laubbaum(saat) {
  const [c, x] = leinwand(512, 512);
  const z = zufallVon(saat);
  // Stamm mit Ästen
  x.lineCap = 'round';
  const ast = (px, py, w, l, d) => {
    const ex = px + Math.cos(w) * l, ey = py + Math.sin(w) * l;
    x.strokeStyle = hsl(30, 12, 10 + z() * 9);
    x.lineWidth = d;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(ex, ey);
    x.stroke();
    if (l > 26) for (let i = 0; i < 3; i++) ast(ex, ey, w + (i - 1) * 0.5 + (z() - 0.5) * 0.5, l * 0.68, d * 0.6);
  };
  ast(256, 512, -Math.PI / 2 + (z() - 0.5) * 0.1, 120, 17);
  // Krone aus vielen unregelmäßigen Laubbüscheln, die fast bis zum Boden reichen
  const bueschel = [];
  for (let i = 0; i < 120; i++) {
    const h = z() ** 0.8;
    const weit = Math.sin(Math.min(1, h * 0.86 + 0.16) * Math.PI) ** 0.6 * (150 + 60 * z());
    bueschel.push([256 + (z() * 2 - 1) * weit, 450 - h * 385, 20 + z() * 30]);
  }
  bueschel.sort((a, b) => a[1] - b[1]);
  const ton = 68 + z() * 24;
  for (const [bx, by, br] of bueschel) {
    const tiefe = z() * 5;
    for (let i = 0; i < br * 7; i++) {
      const w = z() * 6.28, r = Math.sqrt(z()) * br;
      const a = bx + Math.cos(w) * r * 1.25, b = by + Math.sin(w) * r * 0.75;
      if (a < 4 || a > 508 || b < 4) continue;
      // Oben hell, unten im Schatten: gibt der Krone Tiefe
      const h = 11 + tiefe - Math.sin(w) * (r / br) * 8 - Math.cos(w) * (r / br) * 2 + z() * 7;
      x.fillStyle = hsl(ton + z() * 22, 18 + z() * 16, Math.max(4, h), 0.95);
      x.beginPath();
      x.ellipse(a, b, 1.6 + z() * 2.4, 1 + z() * 1.4, z() * 3.14, 0, 6.3);
      x.fill();
    }
  }
  return c;
}

export function schilf(saat, kolben = true) {
  const [c, x] = leinwand(256, 256);
  const z = zufallVon(saat);
  const n = kolben ? 46 : 110;
  for (let i = 0; i < n; i++) {
    const px = 30 + z() * 196, h = (kolben ? 130 : 60) + z() * (kolben ? 115 : 130), n2 = (z() - 0.5) * (kolben ? 60 : 110);
    const trocken = z() > 0.8;
    const b = 1.6 + z() * 2.6;
    const g = x.createLinearGradient(0, 256, 0, 256 - h);
    const ton = trocken ? 46 : 74 + z() * 26;
    g.addColorStop(0, hsl(ton, 34, 11));
    g.addColorStop(1, hsl(ton, 38, 30 + z() * 16));
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(px - b, 256);
    x.quadraticCurveTo(px, 256 - h * 0.6, px + n2, 256 - h);
    x.quadraticCurveTo(px + b, 256 - h * 0.55, px + b, 256);
    x.fill();
    if (kolben && i % 6 === 0) {
      const hy = 256 - h * 0.97;
      x.strokeStyle = '#6f6b3c';
      x.lineWidth = 1.6;
      x.beginPath();
      x.moveTo(px, 256);
      x.lineTo(px + 4, hy - 12);
      x.stroke();
      x.fillStyle = '#4c2f1a';
      x.beginPath();
      x.roundRect(px + 0.5, hy, 7, 30, 3.5);
      x.fill();
    }
  }
  return c;
}

export function seerose() {
  const [c, x] = leinwand(128, 128);
  const z = zufallVon(8);
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, '#8a9a4c');
  g.addColorStop(0.15, '#4d6a2c');
  g.addColorStop(1, '#2f4a20');
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(64, 64);
  x.arc(64, 64, 61, 0.22, 6.06);
  x.fill();
  x.strokeStyle = 'rgba(160,180,100,.35)';
  for (let i = 1; i < 18; i++) {
    x.beginPath();
    x.moveTo(64, 64);
    x.lineTo(64 + Math.cos(0.22 + i * 0.324) * 58, 64 + Math.sin(0.22 + i * 0.324) * 58);
    x.stroke();
  }
  for (let i = 0; i < 30; i++) {
    x.fillStyle = `rgba(90,70,30,${z() * 0.4})`;
    x.fillRect(z() * 128, z() * 128, 2, 2);
  }
  x.globalCompositeOperation = 'destination-out';
  x.beginPath();
  x.moveTo(60, 64);
  x.arc(64, 64, 70, -0.22, 0.22);
  x.fill();
  return textur(c);
}

/** Flossenhaut mit Strahlen, hell, wird eingefärbt. */
export function flossenTextur() {
  const [c, x] = leinwand(128, 64);
  const g = x.createLinearGradient(0, 64, 0, 0);
  g.addColorStop(0, 'rgb(225,225,225)');
  g.addColorStop(1, 'rgb(150,150,150)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 128; i += 5) {
    x.fillStyle = 'rgba(255,255,255,.6)';
    x.fillRect(i, 0, 1.4, 64);
    x.fillStyle = 'rgba(0,0,0,.28)';
    x.fillRect(i + 1.5, 0, 1.2, 64);
  }
  return textur(c, { wiederholen: true });
}
