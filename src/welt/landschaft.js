// Die drei Gewässer: Gelände, Bäume, Schilf, Steine, Steg und Berge.
// Der Spieler steht bei x=0, z=0 und blickt nach -z auf das Wasser.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bodenTextur, fbm, fichte, holzTextur, laubbaum, schilf, seerose, steinTextur, textur, zufallVon } from './texturen.js';
import { Wasser } from './wasser.js';

const glatt = THREE.MathUtils.smoothstep;
let T;
const texturen = () =>
  (T ??= {
    boden: bodenTextur(),
    holz: holzTextur(),
    stein: steinTextur(),
    fichten: [textur(fichte(3)), textur(fichte(11))],
    laub: [textur(laubbaum(5)), textur(laubbaum(23))],
    schilf: textur(schilf(2)),
    gras: textur(schilf(9, false)),
    seerose: seerose(),
  });

const unruhe = (x, z, g) => fbm(x * g + 40, z * g + 70, 4) - 0.5;

const HOEHEN = {
  teich(x, z) {
    const dx = x / 31, dz = (z + 20) / 23;
    const r = Math.sqrt(dx * dx + dz * dz) + unruhe(x, z, 0.06) * 0.32;
    const ufer = (r - 1) * 9;
    return ufer < 0 ? Math.max(-3.5, ufer * 0.55) : Math.min(1, ufer * 0.35) + glatt(ufer, 3, 60) * 7 + unruhe(x, z, 0.09) * glatt(ufer, 0, 4) * 1.6;
  },
  fluss(x, z) {
    const mitte = -19 + Math.sin(x * 0.028) * 7 + unruhe(x, z, 0.05) * 5;
    const ufer = Math.abs(z - mitte) - 16.5;
    return ufer < 0 ? Math.max(-3.5, ufer * 0.4) : Math.min(0.9, ufer * 0.26) + glatt(ufer, 4, 55) * 13 + unruhe(x, z, 0.08) * glatt(ufer, 0, 5) * 2.4;
  },
  meer(x, z) {
    // Küste hinter dem Spieler, Landzunge rechts, kleine Insel links
    const kueste = z - 2 - unruhe(x, 3, 0.05) * 9 + Math.max(0, 20 - Math.abs(x - 62)) * 1.9;
    const zunge = 1 - Math.hypot((x - 74) / 34, (z + 46) / 17);
    const insel = 1 - Math.hypot((x + 78) / 21, (z + 112) / 12);
    const h = Math.max(kueste * 0.32, zunge * 14, insel * 11);
    return h < 0 ? Math.max(-5, h) : h + unruhe(x, z, 0.1) * Math.min(5, h * 1.6);
  },
};

const FARBEN = {
  teich: { ufer: '#5b4c34', wiese: '#4f6b2c', hoch: '#41592a' },
  fluss: { ufer: '#86806f', wiese: '#56702f', hoch: '#3d5429' },
  meer: { ufer: '#b09e78', wiese: '#77764a', hoch: '#5c6138' },
};

function gelaende(art, hoehe) {
  const G = 260, N = 130;
  const g = new THREE.PlaneGeometry(G, G, N, N).rotateX(-Math.PI / 2).translate(0, 0, -35);
  const p = g.attributes.position, farben = [];
  const c = Object.fromEntries(Object.entries(FARBEN[art]).map(([k, v]) => [k, new THREE.Color(v)]));
  const f = new THREE.Color(), fels = new THREE.Color('#7d776b');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = hoehe(x, z);
    p.setY(i, y);
    f.copy(c.ufer).lerp(c.wiese, glatt(y + unruhe(x, z, 0.2) * 0.7, 0.25, 0.95)).lerp(c.hoch, glatt(y, 2, 9));
    const steil = Math.hypot(hoehe(x + 1, z) - y, hoehe(x, z + 1) - y);
    f.lerp(fels, glatt(steil, 0.55, 1.1));
    if (y < 0) f.multiplyScalar(Math.max(0.3, 1 + y * 0.3));
    f.multiplyScalar(0.95 + unruhe(x, z, 0.35) * 0.7);
    farben.push(f.r * 1.9, f.g * 1.9, f.b * 1.9);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(farben, 3));
  g.computeVertexNormals();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 5, p.getZ(i) / 5);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: texturen().boden, vertexColors: true, roughness: 1 }));
}

/** Bildflächen über Kreuz, viele auf einmal. Normalen zeigen nach oben für weiches Licht. */
function pflanzen(karte, orte, b, h, flaechen = 2, schnitt = 0.45) {
  const teile = [];
  for (let i = 0; i < flaechen; i++) teile.push(new THREE.PlaneGeometry(b, h).translate(0, h / 2, 0).rotateY((i * Math.PI) / flaechen));
  const g = mergeGeometries(teile);
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0.9, 0.42);
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: karte, alphaTest: schnitt, side: THREE.DoubleSide, roughness: 1 }), orte.length);
  // Beide Seiten gleich beleuchten
  m.material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0.0, 0.85, 0.35, 0.0)).xyz); vec3 nonPerturbedNormal = normal;');
  };
  const o = new THREE.Object3D(), f = new THREE.Color();
  orte.forEach(([x, y, z, s, d, t = 1], i) => {
    o.position.set(x, y, z);
    o.rotation.set(0, d, 0);
    o.scale.set(s * (0.85 + (d % 1) * 0.3), s, s);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    m.setColorAt(i, f.setRGB(t * 1.25, t * 1.2, t * 1.05));
  });
  m.frustumCulled = false;
  return m;
}

function steine(orte, saat) {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = 0.72 + fbm(x * 1.6 + saat + 9, y * 1.6 + z * 1.3 + 20, 3) * 0.6;
    p.setXYZ(i, x * r, y * r * 0.72, z * r);
  }
  g.computeVertexNormals();
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: texturen().stein, roughness: 0.85 }), orte.length);
  const o = new THREE.Object3D();
  orte.forEach(([x, y, z, s, d], i) => {
    o.position.set(x, y, z);
    o.rotation.set(d * 0.2, d, d * 0.13);
    o.scale.set(s * 1.25, s * 0.9, s);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
  });
  m.frustumCulled = false;
  return m;
}

function berge(saat, weit, hoch, farbe, schnee) {
  const N = 260, R = 16, pos = [], col = [], idx = [];
  const c = new THREE.Color(), grund = new THREE.Color(farbe), fels = new THREE.Color('#62666a'), weiss = new THREE.Color('#cdd5dd');
  for (let j = 0; j <= R; j++)
    for (let i = 0; i <= N; i++) {
      const w = (i / N) * Math.PI * 2, t = j / R; // die Naht liegt hinter dem Spieler
      const k = fbm(w * 5 + saat, 3 + t * 0.6, 5) ** 1.5 * 1.9;
      const y = hoch * k * t + (fbm(w * 34 + saat, t * 7, 4) - 0.5) * hoch * 0.34 * t - 4;
      const r = weit + t * hoch * 1.1 + (fbm(w * 18, t * 5 + saat, 3) - 0.5) * 40;
      pos.push(Math.sin(w) * r, y, Math.cos(w) * r);
      c.copy(grund).lerp(fels, glatt(y, hoch * 0.3, hoch * 0.6)).lerp(weiss, schnee ? glatt(y + fbm(w * 40, t * 9, 2) * 18, hoch * 0.62, hoch * 0.8) : 0);
      c.multiplyScalar(0.8 + fbm(w * 60, t * 20, 2) * 0.4);
      col.push(c.r, c.g, c.b);
      if (i && j) {
        const q = j * (N + 1) + i, p = q - N - 1;
        idx.push(p - 1, p, q - 1, p, q, q - 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
}

/** Oberkante des Stegs und seiner Pfosten, daneben -Infinity. */
export const stegKante = (x, z) =>
  [1.04, -2.38, -5.57].some((p) => Math.hypot(Math.abs(x) - 0.85, z - p) < 0.16) ? 0.84 : Math.abs(x) < 1.02 && z > -5.95 && z < 2 ? 0.55 : -Infinity;

export function steg(laenge = 7.6, breite = 1.7) {
  const teile = [];
  const z = zufallVon(6);
  const brett = (b, h, t, x, y, zz, dreh = 0) => {
    const g = new THREE.BoxGeometry(b, h, t).rotateY(dreh);
    const uv = g.attributes.uv, v = z();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.2 + v, uv.getY(i) * 0.18 + v);
    teile.push(g.translate(x, y, zz));
  };
  for (let i = 0; i < laenge / 0.17; i++) brett(breite + z() * 0.1, 0.045, 0.15, (z() - 0.5) * 0.05, 0.5 + z() * 0.008, 1.8 - i * 0.17, (z() - 0.5) * 0.02);
  for (const x of [-breite / 2 + 0.12, breite / 2 - 0.12]) {
    brett(0.1, 0.16, laenge, x, 0.4, 1.8 - laenge / 2);
    for (const q of [0.1, 0.55, 0.97]) {
      const p = new THREE.CylinderGeometry(0.075, 0.09, 2.6, 9).translate(x * 1.16, -0.48, 1.8 - laenge * q);
      teile.push(p);
    }
  }
  return new THREE.Mesh(mergeGeometries(teile.map((t) => t.toNonIndexed())), new THREE.MeshStandardMaterial({ map: texturen().holz, roughness: 0.85 }));
}

export function baueLandschaft(platz) {
  const { gewaesser: art, boot } = platz;
  const t = texturen();
  const gruppe = new THREE.Group();
  const aufBoot = Boolean(boot);
  // Vom Boot aus liegt das Ufer weiter weg: Die Landschaft wird verschoben.
  const weg = { 'teich-mitte': [0, 13], 'fluss-mitte': [0, 12], 'meer-riff': [26, 22] }[platz.id] ?? [0, 0];
  const hochsee = platz.id === 'meer-hochsee';
  const hoehe = (x, z) => (hochsee ? -6 : HOEHEN[art](x - weg[0], z - weg[1]));
  const z = zufallVon(art.length * 31 + (aufBoot ? 5 : 1));

  if (!hochsee) {
    const g = gelaende(art, HOEHEN[art]);
    const land = new THREE.Group();
    land.position.set(weg[0], 0, weg[1]);
    land.add(g);
    const baeume = [[], [], [], []], halme = [], gras = [], felsen = [];
    const H = HOEHEN[art];
    const anzahl = { teich: 520, fluss: 620, meer: 260 }[art];
    for (let i = 0; i < anzahl * 5 && baeume.flat().length < anzahl; i++) {
      const x = (z() - 0.5) * 230, zz = 60 - z() * 190, y = H(x, zz);
      if (y < (art === 'meer' ? 2.2 : 0.85) || Math.hypot(x, zz) < 13) continue;
      if (fbm(x * 0.05 + 10, zz * 0.05 + 10, 2) < (art === 'meer' ? 0.5 : 0.4)) continue;
      const nadel = z() < { teich: 0.35, fluss: 0.75, meer: 0.5 }[art];
      const s = (nadel ? 9 : 7) * (0.6 + z() * 0.75) * (art === 'meer' ? 0.6 : 1);
      baeume[(nadel ? 0 : 2) + (z() > 0.5 ? 1 : 0)].push([x, y - 0.25, zz, s, z() * 6.28, 0.75 + z() * 0.4]);
    }
    baeume.forEach((o, i) => o.length && land.add(pflanzen(i < 2 ? t.fichten[i] : t.laub[i - 2], o, i < 2 ? 0.68 : 1.15, i < 2 ? 1.3 : 1.05, 3)));
    for (let i = 0; i < 24000 && gras.length < 1500; i++) {
      const nah = i % 2 === 0;
      const x = (z() - 0.5) * (nah ? 34 : 120), zz = nah ? 6 - z() * 12 : 8 - z() * 75, y = H(x, zz);
      if (art !== 'meer' && y > -0.45 && y < 0.16 && Math.abs(x) > 2.6 && halme.length < 420 && fbm(x * 0.12 + 5, zz * 0.12 + 5, 2) > (art === 'teich' ? 0.43 : 0.56))
        halme.push([x, y - 0.1, zz, 1.3 + z() * 0.9, z() * 6.28, 0.8 + z() * 0.4]);
      else if (y > 0.3 && y < 5 && Math.hypot(x, zz) > 1.6) gras.push([x, y - 0.04, zz, 0.35 + z() * 0.45, z() * 6.28, 0.75 + z() * 0.4]);
    }
    if (halme.length) land.add(pflanzen(t.schilf, halme, 1.1, 1.15, 3, 0.4));
    land.add(pflanzen(t.gras, gras, 1.3, 0.9, 2, 0.4));
    const steinZahl = { teich: 40, fluss: 260, meer: 240 }[art];
    for (let i = 0; i < 9000 && felsen.length < steinZahl; i++) {
      const x = (z() - 0.5) * 130, zz = 12 - z() * 85, y = H(x, zz);
      if (y < -0.5 || y > (art === 'meer' ? 3 : 0.5) || (Math.abs(x) < 1.8 && zz > -9)) continue;
      const s = (0.12 + z() ** 4 * 1.2) * (art === 'meer' ? 1.7 : 1);
      felsen.push([x, y + s * 0.1, zz, s, z() * 6.28]);
    }
    land.add(steine(felsen, art.length));
    if (art === 'teich') {
      const o = new THREE.Object3D(), orte = [];
      for (let i = 0; i < 4000 && orte.length < 130; i++) {
        const x = (z() - 0.5) * 60, zz = 2 - z() * 44, y = H(x, zz);
        if (y < -1.6 || y > -0.3 || (Math.abs(x) < 5 && zz > -24) || fbm(x * 0.15 + 30, zz * 0.15, 2) < 0.5) continue;
        orte.push([x, zz]);
      }
      const m = new THREE.InstancedMesh(
        new THREE.CircleGeometry(0.28, 12).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ map: t.seerose, alphaTest: 0.5, roughness: 0.45 }),
        orte.length,
      );
      orte.forEach(([x, zz], i) => {
        o.position.set(x, 0.025 + (i % 5) * 0.003, zz);
        o.rotation.y = z() * 6.28;
        o.scale.setScalar(0.6 + z() * 0.8);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.frustumCulled = false;
      land.add(m);
    }
    gruppe.add(land);
  }
  if (art === 'teich') gruppe.add(berge(2, 190, 60, '#3d5638', false));
  if (art === 'fluss') gruppe.add(berge(7, 170, 75, '#33492f', false), berge(13, 330, 230, '#4b5c4c', true));
  if (art === 'meer' && !hochsee) gruppe.add(berge(21, 420, 60, '#5d6a60', false));

  if (!aufBoot) gruppe.add(steg());

  const eigenschaften = {
    teich: { ausdehnung: 75, farbe: '#12291f', flach: '#4b5a33', wellen: 0.018, rau: 0.5 },
    fluss: { ausdehnung: 130, farbe: '#123631', flach: '#4f7566', wellen: 0.045, rau: 0.95, stroemung: [0.85, 0.1] },
    meer: { ausdehnung: 800, farbe: hochsee ? '#05233f' : '#0a3d55', flach: '#2f8f92', wellen: hochsee ? 0.62 : aufBoot ? 0.36 : 0.22, rau: 1.2, stroemung: [0.12, 0.2] },
  }[art];
  const ausserhalb = art === 'meer' ? 5 : -1;
  const wasser = new Wasser({
    ...eigenschaften,
    tiefe: (x, zz) => (Math.abs(x) > 125 || zz < -150 || zz > 90 ? ausserhalb : -hoehe(x, zz)),
  });
  gruppe.add(wasser.netz);
  return { gruppe, wasser, hoehe };
}

/** Gibt Geometrien frei; die gemeinsamen Texturen bleiben für den nächsten Ort. */
export function landschaftEntsorgen({ gruppe, wasser }) {
  wasser.entsorgen();
  gruppe.traverse((o) => {
    if (o === wasser.netz) return;
    o.geometry?.dispose();
    o.material?.dispose();
    o.dispose?.();
  });
}
