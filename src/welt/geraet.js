// Rute, Rolle, Köder, Pose, Kescher und Boote. Alles wird auch für die Bilder im Shop verwendet.
import * as THREE from 'three';
import { ware } from '../regeln.js';
import { fischModell } from './fisch.js';
import { holzTextur } from './texturen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const stoff = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
const metall = (color = '#c9ccce') => stoff(color, { metalness: 0.75, roughness: 0.28 });
const netz = (g, m, x = 0, y = 0, z = 0) => {
  const n = new THREE.Mesh(g, m);
  n.position.set(x, y, z);
  return n;
};
const gruppe = (...teile) => {
  const g = new THREE.Group();
  if (teile.length) g.add(...teile);
  return g;
};
const rohr = (punkte, r, m, seg = 24) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(punkte), seg, r, 8), m);

export function rolle(id) {
  const farbe = ware.rolle[id].farbe;
  const g = new THREE.Group();
  const m = stoff(farbe, { metalness: 0.6, roughness: 0.32 });
  g.add(netz(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8), m, 0, -0.03, 0));
  g.add(netz(new THREE.SphereGeometry(0.026, 16, 12).scale(0.8, 1, 1.1), m, 0, -0.07, 0));
  const spule = new THREE.Group();
  spule.position.set(0, -0.07, -0.05);
  spule.add(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.032, 18).rotateX(Math.PI / 2), stoff('#dfe3dc', { roughness: 0.7 })));
  for (const z of [-0.018, 0.018]) spule.add(netz(new THREE.CylinderGeometry(0.03, 0.03, 0.005, 20).rotateX(Math.PI / 2), metall(), 0, 0, z));
  const buegel = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0022, 6, 18, Math.PI), metall());
  buegel.rotation.x = 0.5;
  spule.add(buegel);
  const kurbel = new THREE.Group();
  kurbel.position.set(-0.03, -0.07, 0.005);
  kurbel.add(netz(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 8).rotateZ(Math.PI / 2), metall(), -0.015, 0, 0));
  kurbel.add(netz(new THREE.BoxGeometry(0.006, 0.06, 0.01), metall(), -0.034, 0.025, 0));
  kurbel.add(netz(new THREE.CapsuleGeometry(0.0095, 0.02, 4, 10).rotateZ(Math.PI / 2), stoff('#17181a', { roughness: 0.8 }), -0.054, 0.052, 0));
  g.add(spule, kurbel);
  g.userData = { spule, kurbel };
  return g;
}

/** Biegsame Rute: zeigt entlang -z, die Spitze biegt sich zum Ziel. */
export class Rute {
  constructor(ruteId, rolleId) {
    const w = ware.rute[ruteId];
    this.laenge = 2.5;
    this.dick = 0.011 + w.stufe * 0.0028;
    this.S = 20;
    this.R = 8;
    this.gruppe = new THREE.Group();
    const kork = stoff(w.stufe < 2 ? '#b98d5e' : '#1b1c1d', { roughness: 0.95 });
    this.gruppe.add(netz(new THREE.CylinderGeometry(0.017, 0.015, 0.34, 14).rotateX(Math.PI / 2), kork, 0, 0, 0.12));
    this.gruppe.add(netz(new THREE.CylinderGeometry(0.0135, 0.017, 0.16, 14).rotateX(Math.PI / 2), kork, 0, 0, -0.17));
    this.gruppe.add(netz(new THREE.CylinderGeometry(0.0185, 0.0185, 0.022, 14).rotateX(Math.PI / 2), metall('#b8934c'), 0, 0, -0.06));
    this.rolle = rolle(rolleId);
    this.rolle.position.set(0, -0.008, -0.05);
    this.rolle.scale.setScalar(1.15 + w.stufe * 0.12);
    this.gruppe.add(this.rolle);
    const g = new THREE.BufferGeometry(), idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((this.S + 1) * this.R * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((this.S + 1) * this.R * 3), 3));
    for (let i = 1; i <= this.S; i++)
      for (let j = 0; j < this.R; j++) {
        const a = (i - 1) * this.R + j, b = (i - 1) * this.R + ((j + 1) % this.R);
        idx.push(a, b, a + this.R, b, b + this.R, a + this.R);
      }
    g.setIndex(idx);
    this.blank = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: w.farbe, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, side: THREE.DoubleSide }));
    this.blank.frustumCulled = false;
    this.gruppe.add(this.blank);
    this.ringe = [0.22, 0.42, 0.6, 0.76, 0.9, 1].map((t) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.016 - t * 0.011, 0.0016, 6, 14), metall());
      r.userData.t = t;
      this.gruppe.add(r);
      return r;
    });
    this.spitze = V(0, 0, -this.laenge);
    this.biegen(0.02, 0);
  }

  /** runter/seite: wie weit die Spitze ausgelenkt ist (0..1). */
  biegen(runter, seite) {
    const { S, R, laenge } = this;
    const p = this.blank.geometry.attributes.position, n = this.blank.geometry.attributes.normal;
    const ort = (t) => {
      const b = t ** 2.6;
      return V(seite * b * laenge * 0.7, -runter * b * laenge * 0.75, -t * laenge * (1 - (runter * runter + seite * seite) * 0.28 * t * t));
    };
    for (let i = 0; i <= S; i++) {
      const t = i / S, o = ort(t), r = this.dick * (1 - t * 0.83);
      for (let j = 0; j < R; j++) {
        const w = (j / R) * 6.2832, c = Math.cos(w), s = Math.sin(w);
        p.setXYZ(i * R + j, o.x + c * r, o.y + s * r, o.z);
        n.setXYZ(i * R + j, c, s, 0);
      }
    }
    p.needsUpdate = n.needsUpdate = true;
    for (const r of this.ringe) {
      const o = ort(r.userData.t);
      r.position.set(o.x, o.y - 0.014 + r.userData.t * 0.009, o.z);
    }
    this.spitze.copy(ort(1));
  }

  drehen(w) {
    this.rolle.userData.kurbel.rotation.x -= w;
    this.rolle.userData.spule.rotation.z += w * 2;
  }
}

export function pose() {
  const g = new THREE.Group();
  const punkte = [[0, -0.1], [0.012, -0.095], [0.05, -0.04], [0.06, 0], [0.05, 0.045], [0.016, 0.09], [0.011, 0.2], [0, 0.205]].map(([x, y]) => new THREE.Vector2(x, y));
  const k = new THREE.LatheGeometry(punkte, 18), p = k.attributes.position, c = [];
  for (let i = 0; i < p.count; i++) c.push(...(p.getY(i) > 0.001 && p.getY(i) < 0.1 ? [0.85, 0.09, 0.03] : p.getY(i) > 0.1 ? [1, 0.32, 0.02] : [0.9, 0.9, 0.86]));
  k.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.add(new THREE.Mesh(k, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, emissive: '#501004', emissiveIntensity: 0.5 })));
  return g;
}

const haken = (x, y, s = 1) => {
  const h = rohr([V(0, 0.1, 0), V(0, 0, 0), V(0.02, -0.04, 0), V(0.055, -0.03, 0), V(0.06, 0.01, 0)].map((v) => v.multiplyScalar(s)), 0.005 * s, metall('#8d9296'));
  h.position.set(x, y, 0);
  return h;
};
const koederFisch = (form, farben, muster = [], flossenfarbe = farben[1]) =>
  fischModell({
    id: form,
    aussehen: {
      form, farben, muster, flossenfarbe, schuppen: 0.8, auge: { groesse: 0.022, farbe: '#e2c14b' },
      flossen: { ruecken: [{ von: 0.45, bis: 0.6, hoehe: 0.07, form: 'weich', neigung: 0.5 }], schwanz: { form: 'gabel', laenge: 0.16, hoehe: 0.11 }, brust: { laenge: 0.1, breite: 0.05 } },
    },
  });

export function koeder(id) {
  if (id === 'wurm') {
    const p = Array.from({ length: 9 }, (_, i) => V(-0.42 + i * 0.105, Math.sin(i * 1.25) * 0.13, Math.cos(i * 1.7) * 0.06));
    const w = rohr(p, 0.04, new THREE.MeshPhysicalMaterial({ color: '#a8584c', roughness: 0.35, clearcoat: 0.7 }), 60);
    const q = w.geometry.attributes.position, n = w.geometry.attributes.normal;
    for (let i = 0; i < q.count; i++) {
      const s = Math.floor(i / 9), f = s % 3 === 0 ? -0.006 : 0.002;
      const e = Math.max(0, 1 - Math.min(s, 60 - s) / 5) * -0.03;
      q.setXYZ(i, q.getX(i) + n.getX(i) * (f + e), q.getY(i) + n.getY(i) * (f + e), q.getZ(i) + n.getZ(i) * (f + e));
    }
    return gruppe(w, haken(-0.02, 0.1, 2.2));
  }
  if (id === 'mais') {
    const m = new THREE.MeshPhysicalMaterial({ color: '#e08f0c', roughness: 0.35, clearcoat: 0.6 });
    return gruppe(
      ...[[-0.24, 0.02, 0.1], [0.02, 0.1, 0.5], [0.25, -0.03, -0.4]].map(([x, y, d]) => {
        const korn = new THREE.SphereGeometry(0.16, 20, 16).scale(1, 1, 0.6), p = korn.attributes.position;
        // Oben breit und kantig, unten spitz wie ein Maiskorn
        for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (p.getY(i) > 0 ? 1.12 : 1.12 + p.getY(i) * 3.4)), p.setY(i, Math.min(p.getY(i), 0.11) * 1.1);
        korn.computeVertexNormals();
        const k = netz(korn, m, x, y, 0);
        k.rotation.z = d;
        return k;
      }),
      haken(0, -0.1, 2.6),
    );
  }
  if (id === 'boilie') {
    // Zwei Kugeln am Haar unter dem Haken, wie beim Karpfenangeln
    const [c, x] = [document.createElement('canvas'), null];
    c.width = c.height = 64;
    const k = c.getContext('2d');
    k.fillStyle = '#d6a35a';
    k.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 160; i++) {
      k.fillStyle = ['#8a5a26', '#f1d391', '#b3412a'][i % 3];
      k.globalAlpha = 0.5;
      k.fillRect((i * 37) % 64, (i * 23 + (i >> 3)) % 64, 2, 2);
    }
    const karte = new THREE.CanvasTexture(c);
    karte.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshPhysicalMaterial({ map: karte, roughness: 0.55, clearcoat: 0.2 });
    void x;
    return gruppe(netz(new THREE.SphereGeometry(0.2, 22, 16), m, 0, -0.12, 0), netz(new THREE.SphereGeometry(0.2, 22, 16), m, 0.05, -0.5, 0.02), rohr([V(0, 0.08, 0), V(0, -0.3, 0)], 0.006, stoff('#e8e2cf')), haken(-0.02, 0.25, 1.8));
  }
  if (id === 'gummifisch') return gruppe(koederFisch('zander', ['#2f7d32', '#9ddc3c', '#f5f3c8'], [], '#8fd435'), netz(new THREE.SphereGeometry(0.05, 14, 10), metall('#8b8f92'), 0.5, 0, 0), haken(0.05, 0.12, 1.6));
  if (id === 'blinker') {
    const b = netz(new THREE.SphereGeometry(1, 24, 14).scale(0.36, 0.13, 0.025), metall('#e3e6e8'));
    const s = netz(new THREE.SphereGeometry(1, 20, 10).scale(0.22, 0.05, 0.028), stoff('#c8301d', { metalness: 0.4, roughness: 0.3 }), 0.02, 0.03, 0.002);
    return gruppe(b, s, netz(new THREE.TorusGeometry(0.035, 0.006, 8, 18), metall(), 0.39, 0, 0), haken(-0.4, -0.06, 1.7));
  }
  if (id === 'wobbler') {
    const lippe = netz(new THREE.CircleGeometry(0.09, 16), new THREE.MeshPhysicalMaterial({ color: '#dff2f5', transparent: true, opacity: 0.55, roughness: 0.1, side: THREE.DoubleSide }), 0.5, -0.07, 0);
    lippe.rotation.set(1.2, 0.5, 0);
    return gruppe(koederFisch('forelle', ['#14355e', '#e8632b', '#f7e9c8'], [{ art: 'streifen', anzahl: 7, farbe: '#101820', v: [0, 0.6], u: [0.25, 0.9], deckung: 0.8, breite: 0.4 }]), lippe, haken(0.1, -0.13, 1.4), haken(-0.25, -0.1, 1.4));
  }
  return gruppe(koederFisch('wolfsbarsch', ['#4c6472', '#cfd8dc', '#ffffff']), haken(0.15, 0.1, 1.8));
}

export function spule(id) {
  const m = stoff('#202326', { roughness: 0.4 });
  const schnur = new THREE.CylinderGeometry(0.27, 0.27, 0.3, 40, 24).rotateX(Math.PI / 2);
  const g = gruppe(
    netz(schnur, stoff(ware.schnur[id].farbe, { roughness: 0.6 })),
    netz(new THREE.CylinderGeometry(0.38, 0.38, 0.04, 40).rotateX(Math.PI / 2), m, 0, 0, -0.17),
    netz(new THREE.TorusGeometry(0.36, 0.025, 10, 40), m, 0, 0, 0.17),
    netz(new THREE.CylinderGeometry(0.1, 0.1, 0.36, 24).rotateX(Math.PI / 2), m),
  );
  for (let i = 0; i < 12; i++) g.add(netz(new THREE.TorusGeometry(0.272, 0.011, 6, 40), g.children[0].material, 0, 0, -0.14 + i * 0.026));
  return g;
}

export function kescher() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.013, 8, 40), metall('#5c87a0')));
  g.add(netz(new THREE.CylinderGeometry(0.016, 0.018, 0.55, 12), stoff('#23272a'), 0, -0.51, 0));
  const beutel = new THREE.SphereGeometry(0.235, 18, 9, 0, 6.2832, 0, Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1, 1.3);
  g.add(new THREE.Mesh(beutel, new THREE.MeshBasicMaterial({ color: '#d9ded4', wireframe: true })));
  return g;
}

/** Boot, Bug zeigt nach -z. Der Spieler sitzt bei z=0, Wasserlinie bei y=0. */
export function boot(id) {
  const holz = id === 'ruderboot';
  const gross = id === 'hochseeboot';
  const L = holz ? 3.6 : gross ? 7.5 : 4.8, B = holz ? 0.72 : gross ? 1.65 : 1.02, H = holz ? 0.42 : gross ? 1.15 : 0.66;
  const g = new THREE.Group();
  const bug = -L * (holz ? 0.62 : gross ? 0.47 : 0.6);
  const breite = (t) => B * Math.sin(Math.min(1, t * 1.25 + 0.02) * Math.PI * 0.5) ** 0.75 * (t > 0.8 ? 1 - (t - 0.8) * 0.5 : 1);
  const bord = (t) => H * (1 + (1 - t) ** 2.4 * 0.5);
  const N = 30, M = 8;
  const schale = (innen) => {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++)
      for (let j = 0; j <= M * 2; j++) {
        const t = i / N, s = j / M - 1, k = Math.abs(s);
        const b = Math.max(0.004, breite(t) - (innen ? 0.045 : 0));
        let y = -0.22 * Math.min(1, t * 3) + (bord(t) + 0.22 * Math.min(1, t * 3)) * k ** 2.1;
        if (innen) y = Math.max(y, H * 0.4); // Boden über der Wasserlinie
        pos.push(Math.sign(s) * b * Math.sin((k * Math.PI) / 2) ** 0.8, y, bug + t * L - (1 - t) ** 6 * k * 0.35);
        uv.push(t * L * 0.5, j / 4);
        if (i && j) {
          const q = i * (M * 2 + 1) + j, p = q - M * 2 - 1;
          innen ? idx.push(p - 1, q - 1, p, p, q - 1, q) : idx.push(p - 1, p, q - 1, p, q, q - 1);
        }
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };
  const planke = holz ? holzTextur([150, 104, 62], 2) : null;
  const rumpf = holz
    ? stoff('#ffffff', { map: planke, roughness: 0.55, side: THREE.DoubleSide })
    : new THREE.MeshPhysicalMaterial({ color: gross ? '#e9edef' : '#dfe5e6', roughness: 0.3, clearcoat: 0.6, side: THREE.DoubleSide });
  g.add(new THREE.Mesh(schale(false), rumpf));
  g.add(new THREE.Mesh(schale(true), holz ? rumpf : stoff('#cfd5d4', { roughness: 0.6, side: THREE.DoubleSide })));
  const rand = (s, hoch = 0, ein = 0, r = 0.028, m) => {
    const p = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      p.push(V(s * Math.max(0, breite(t) - ein), bord(t) + hoch, bug + t * L - (1 - t) ** 6 * 0.35));
    }
    g.add(rohr(p, r, m, 40));
  };
  const randStoff = holz ? stoff('#5e3b20', { roughness: 0.5 }) : stoff(gross ? '#15324a' : '#b5301f', { roughness: 0.4 });
  for (const s of [1, -1]) rand(s, 0, 0.01, holz ? 0.028 : 0.04, randStoff);
  if (holz) {
    for (const t of [0.3, 0.86]) g.add(netz(new THREE.BoxGeometry(breite(t) * 1.88, 0.035, 0.24), rumpf, 0, H * 0.72, bug + t * L));
    for (const s of [1, -1]) {
      const r = gruppe(netz(new THREE.CylinderGeometry(0.02, 0.024, 1.9, 8), rumpf), netz(new THREE.BoxGeometry(0.13, 0.5, 0.02), rumpf, 0, -1.1, 0));
      r.position.set(s * 0.82, H + 0.04, -0.15);
      r.rotation.set(0.95, 0, s * 0.5);
      g.add(r);
    }
  } else {
    // Vordeck und Reling
    const bis = gross ? 0.5 : 0.36;
    const links = [], rechts = [];
    for (let i = 0; i <= 12; i++) {
      const t = (i / 12) * bis;
      links.push([-breite(t) + 0.03, bug + t * L - (1 - t) ** 6 * 0.35, bord(t)]);
      rechts.push([breite(t) - 0.03, bug + t * L - (1 - t) ** 6 * 0.35, bord(t)]);
    }
    const pos = [], idx = [], uv = [];
    links.forEach((l, i) => {
      const r = rechts[i];
      pos.push(l[0], l[2] - 0.02, l[1], 0, l[2] + 0.03, l[1], r[0], r[2] - 0.02, r[1]);
      uv.push(l[1] * 0.4, l[0] * 1.1, l[1] * 0.4, 0, r[1] * 0.4, r[0] * 1.1);
      if (i) for (const k of [0, 1]) idx.push(i * 3 - 3 + k, i * 3 + k, i * 3 - 2 + k, i * 3 - 2 + k, i * 3 + k, i * 3 + 1 + k);
    });
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    dg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    dg.setIndex(idx);
    dg.computeVertexNormals();
    g.add(new THREE.Mesh(dg, stoff(gross ? '#ffffff' : '#dfe4e3', { map: gross ? holzTextur([168, 128, 84], 8) : null, roughness: 0.75, side: THREE.DoubleSide })));
    const hoch = gross ? 0.5 : 0.24;
    for (const s of [1, -1]) {
      rand(s, hoch, 0.06, 0.014, metall());
      if (gross) rand(s, hoch / 2, 0.05, 0.009, metall());
      for (let i = 0; i < 8; i++) {
        const t = 0.02 + i * 0.12;
        g.add(netz(new THREE.CylinderGeometry(0.011, 0.011, hoch, 8), metall(), s * Math.max(0, breite(t) - 0.055), bord(t) + hoch / 2, bug + t * L - (1 - t) ** 6 * 0.35));
      }
    }
    g.add(netz(new THREE.BoxGeometry(0.16, 0.05, 0.05), metall(), 0, bord(0.12) + 0.06, bug + 0.12 * L));
    // Heck: hinter dem Spieler, nur im Shop-Bild zu sehen
    const heck = gruppe();
    if (gross) {
      heck.add(netz(new THREE.BoxGeometry(1.9, 1.5, 1.9), stoff('#f2f4f4', { roughness: 0.4 }), 0, H + 0.5, 1.3));
      heck.add(netz(new THREE.BoxGeometry(1.94, 0.5, 1.5), stoff('#14212b', { roughness: 0.1, metalness: 0.3 }), 0, H + 0.85, 1.25));
      heck.add(netz(new THREE.BoxGeometry(2.2, 0.08, 2.3), stoff('#15324a'), 0, H + 1.3, 1.3));
      for (const s of [1, -1]) {
        const a = netz(new THREE.CylinderGeometry(0.012, 0.022, 4, 8), metall(), s * 1.5, H + 2.6, 1.6);
        a.rotation.z = -s * 0.35;
        heck.add(a);
      }
    } else {
      heck.add(netz(new THREE.BoxGeometry(0.32, 0.45, 0.36), stoff('#1a1c1f', { roughness: 0.35 }), 0, H + 0.3, L * 0.38 + 0.15));
      heck.add(netz(new THREE.BoxGeometry(0.14, 0.8, 0.16), stoff('#26292c'), 0, H - 0.3, L * 0.38 + 0.2));
      const sch = netz(new THREE.PlaneGeometry(1.2, 0.36), new THREE.MeshPhysicalMaterial({ color: '#9fc0cc', transparent: true, opacity: 0.4, roughness: 0.05, side: THREE.DoubleSide }), 0, H + 0.3, 0.25);
      sch.rotation.x = 0.5;
      heck.add(sch);
    }
    g.add(heck);
    g.userData.heck = heck;
  }
  g.userData.hoehe = H;
  /** Oberkante von Bordwand und Reling an einer Stelle, daneben -Infinity. Darüber läuft die Schnur. */
  g.userData.oberkante = (x, z) => {
    const t = (z - bug + 0.35) / L;
    if (t < 0 || t > 1 || Math.abs(x) > breite(t) + 0.05) return -Infinity;
    return bord(t) + (holz ? 0.03 : gross ? 0.52 : 0.26);
  };
  g.userData.bug = bug;
  return g;
}

export function rutenBild(id) {
  // Nur der Griff mit Rolle und der untere Teil, sonst wäre auf dem kleinen Bild nichts zu erkennen.
  const r = new Rute(id, ['rolle1', 'rolle2', 'rolle3', 'rolle4'][ware.rute[id].stufe]);
  r.biegen(0.05, 0);
  r.blank.geometry.setIndex([...r.blank.geometry.index.array].slice(0, 6 * r.R * 6));
  r.blank.geometry.setAttribute('position', r.blank.geometry.attributes.position.clone());
  for (const ring of r.ringe.slice(1)) ring.removeFromParent();
  const p = r.blank.geometry.attributes.position;
  for (let i = 7 * r.R; i < p.count; i++) p.setXYZ(i, p.getX(6 * r.R), p.getY(6 * r.R), p.getZ(6 * r.R));
  return r.gruppe;
}
