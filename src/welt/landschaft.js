// Die drei Gewässer: Gelände, Bäume, Schilf, Steine, Steg und Berge.
// Der Spieler steht bei x=0, z=0 und blickt nach -z auf das Wasser.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bodenTextur, fbm, fichte, holzTextur, laubbaum, schilf, seerose, steinTextur, textur, zufallVon } from './texturen.js';
import { Wasser } from './wasser.js';
import * as geraet from './geraet.js';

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
/** Gemeinsame Zeit für den Wind in Gras, Schilf und Bäumen. */
export const WIND = { value: 0 };

function pflanzen(karte, orte, b, h, flaechen = 2, schnitt = 0.45, wind = 0.1) {
  const teile = [];
  for (let i = 0; i < flaechen; i++) teile.push(new THREE.PlaneGeometry(b, h).translate(0, h / 2, 0).rotateY((i * Math.PI) / flaechen));
  const g = mergeGeometries(teile);
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0.9, 0.42);
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: karte, alphaTest: schnitt, side: THREE.DoubleSide, roughness: 1 }), orte.length);
  // Beide Seiten gleich beleuchten
  m.material.onBeforeCompile = (s) => {
    s.uniforms.wind = WIND;
    // Im Wind wiegen: oben mehr als unten, jede Pflanze etwas anders
    s.vertexShader = `uniform float wind;\n${s.vertexShader}`.replace(
      '#include <begin_vertex>',
      `vec3 transformed = position;
       float hoch = max(0.0, position.y / ${h.toFixed(3)});
       vec2 o = instanceMatrix[3].xz;
       float b = sin(wind * 1.4 + o.x * 0.21 + o.y * 0.17) * 0.6 + sin(wind * 3.1 + o.x * 0.9) * 0.25 + sin(wind * 0.37 + o.y * 0.05) * 0.5;
       transformed.x += b * hoch * hoch * ${(wind * b).toFixed(4)};
       transformed.z += b * hoch * hoch * ${(wind * b * 0.4).toFixed(4)};`,
    );
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0.0, 0.85, 0.35, 0.0)).xyz); vec3 nonPerturbedNormal = normal;');
  };
  m.material.customProgramCacheKey = () => `pflanze-${b}-${h}-${wind}`;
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

// --- Stege, Anleger und Mole: Lage, Oberkante und wo man darauf steht ---

/** Ein Punkt (x, z) im Koordinatensystem eines Stegs: lx quer, lz längs (Steg reicht von 1.8 bis 1.8 - laenge). */
function imSteg(st, x, z) {
  const dx = x - st.x, dz = z - st.z, c = Math.cos(st.w), s = Math.sin(st.w);
  return [dx * c + dz * s, -dx * s + dz * c];
}

/** Auf welchem Steg (x, z) liegt, ohne Pfosten. rand vergrößert die Fläche. */
export function stegBei(stege, x, z, rand = 0) {
  return stege.find((st) => {
    const [lx, lz] = imSteg(st, x, z);
    return Math.abs(lx) < st.breite / 2 + rand && lz < st.hinten + 0.1 + rand && lz > 1.8 - st.laenge - 0.1 - rand;
  });
}

/** Oberkante von Stegen und Pfosten, daneben -Infinity. Darüber läuft die Schnur. */
export function stegKante(stege, x, z) {
  let h = -Infinity;
  for (const st of stege) {
    const [lx, lz] = imSteg(st, x, z);
    if (st.pfosten && [0.1, 0.55, 0.97].some((q) => Math.hypot(Math.abs(lx) - (st.breite / 2 - 0.12) * 1.16, lz - (1.8 - st.laenge * q)) < 0.16)) h = Math.max(h, st.hoehe + 0.29);
    else if (Math.abs(lx) < st.breite / 2 + 0.17 && lz < st.hinten + 0.2 && lz > 1.8 - st.laenge - 0.15) h = Math.max(h, st.hoehe);
  }
  return h;
}

// --- Dinge am Ufer, zwischen denen man herumgeht ---

const holz = (farbe, bretter = 1) => new THREE.MeshStandardMaterial({ map: holzTextur(farbe, bretter), roughness: 0.85 });
const kasten = (m, b, h, t, x, y, z) => {
  const n = new THREE.Mesh(new THREE.BoxGeometry(b, h, t), m);
  n.position.set(x, y, z);
  return n;
};

function bank() {
  const g = new THREE.Group(), m = holz([142, 104, 66]), fuss = new THREE.MeshStandardMaterial({ color: '#2b2a27', roughness: 0.6, metalness: 0.5 });
  for (const z of [-0.12, 0, 0.12]) g.add(kasten(m, 1.6, 0.04, 0.11, 0, 0.45, z));
  for (const y of [0.62, 0.76]) {
    const b = kasten(m, 1.6, 0.1, 0.035, 0, y, 0.22);
    b.rotation.x = -0.15;
    g.add(b);
  }
  for (const x of [-0.66, 0.66]) {
    g.add(kasten(fuss, 0.05, 0.45, 0.4, x, 0.22, 0.02));
    const l = kasten(fuss, 0.05, 0.42, 0.05, x, 0.66, 0.2);
    l.rotation.x = -0.15;
    g.add(l);
  }
  return g;
}

function kiste() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#3d5a3a', roughness: 0.45 }), griff = new THREE.MeshStandardMaterial({ color: '#d8d2c0', roughness: 0.4 });
  g.add(kasten(m, 0.55, 0.26, 0.3, 0, 0.13, 0), kasten(new THREE.MeshStandardMaterial({ color: '#2f4a2d', roughness: 0.45 }), 0.57, 0.06, 0.32, 0, 0.29, 0));
  const b = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 16, Math.PI), griff);
  b.position.y = 0.32;
  g.add(b, kasten(griff, 0.06, 0.05, 0.02, 0, 0.21, 0.16));
  return g;
}

function stamm(laenge = 4.2) {
  const g = new THREE.Group(), rinde = holz([92, 70, 52], 0), schnitt = new THREE.MeshStandardMaterial({ color: '#b69468', roughness: 0.9 });
  rinde.map.repeat.set(3, 1);
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, laenge, 14, 1, true).rotateZ(Math.PI / 2), rinde);
  s.position.y = 0.24;
  g.add(s);
  for (const x of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.CircleGeometry(x < 0 ? 0.3 : 0.24, 14).rotateY((x * Math.PI) / 2), schnitt);
    e.position.set((x * laenge) / 2, 0.24, 0);
    g.add(e);
  }
  for (const [x, w, l] of [[-0.6, 1.25, 0.8], [0.9, -1.15, 0.6]]) {
    const a = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, l, 7), rinde);
    a.position.set(x - Math.sin(w) * l * 0.4, 0.36 + Math.cos(w) * l * 0.4, 0.08);
    a.rotation.set(0.3, 0, w);
    g.add(a);
  }
  return g;
}

function feuerstelle() {
  const g = new THREE.Group(), st = new THREE.MeshStandardMaterial({ map: texturen().stein, roughness: 0.9 });
  const k = new THREE.IcosahedronGeometry(0.13, 1);
  for (let i = 0; i < 10; i++) {
    const w = (i / 10) * 6.28, n = new THREE.Mesh(k, st);
    n.position.set(Math.cos(w) * 0.5, 0.06, Math.sin(w) * 0.5);
    n.scale.set(1, 0.75, 1.2);
    n.rotation.y = w;
    g.add(n);
  }
  const asche = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 1 }));
  asche.position.y = 0.02;
  const kohle = new THREE.MeshStandardMaterial({ color: '#1d1714', roughness: 0.9 });
  g.add(asche);
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.6, 7), kohle);
    s.position.set(0, 0.17, 0);
    s.rotation.set(0.95, (i / 4) * 6.28, 0, 'YXZ');
    g.add(s);
  }
  return g;
}

function treibholz() {
  const p = [[-1.3, 0.1, 0.1], [-0.5, 0.16, -0.1], [0.3, 0.13, 0.05], [1.2, 0.08, -0.15]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const g = new THREE.Group(), m = holz([170, 160, 140], 0);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 20, 0.12, 9), m));
  const ast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.8, 6), m);
  ast.position.set(0.2, 0.35, 0.1);
  ast.rotation.z = -0.9;
  g.add(ast);
  return g;
}

function rettungsring() {
  const g = new THREE.Group(), pfahl = holz([120, 92, 64], 0);
  g.add(kasten(pfahl, 0.12, 1.5, 0.12, 0, 0.75, 0));
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 8;
  const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    x.fillStyle = i % 2 ? '#f4f1ea' : '#e2471c';
    x.fillRect(i * 8, 0, 8, 8);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 10, 32), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), roughness: 0.5 }));
  ring.material.map.colorSpace = THREE.SRGBColorSpace;
  ring.position.set(0, 1.05, 0.11);
  g.add(ring);
  return g;
}

// Wo was steht: Wunschort vor dem Spieler (x, z), Drehung, Radius zum Anstoßen
const DINGE = {
  teich: [[bank, -3.6, 3.2, 0.5, 0.85], [kiste, 1.9, 2.6, -0.3, 0.4]],
  fluss: [[stamm, -5.5, 2.4, 0.3, 0], [feuerstelle, 4.2, 4.4, 0, 0.7]],
  meer: [[treibholz, -4.5, 3.6, 0.4, 0], [rettungsring, 2.4, 2.4, 0.2, 0.3]],
};

/** Steg aus Brettern: reicht von hinten (Land) bis 1.8 - laenge (Wasser). */
export function steg(laenge = 7.6, breite = 1.7, hinten = 1.8) {
  laenge += hinten - 1.8;
  const teile = [];
  const z = zufallVon(6);
  const brett = (b, h, t, x, y, zz, dreh = 0) => {
    const g = new THREE.BoxGeometry(b, h, t).rotateY(dreh);
    const uv = g.attributes.uv, v = z();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.2 + v, uv.getY(i) * 0.18 + v);
    teile.push(g.translate(x, y, zz));
  };
  for (let i = 0; i < laenge / 0.17; i++) brett(breite + z() * 0.1, 0.045, 0.15, (z() - 0.5) * 0.05, 0.5 + z() * 0.008, hinten - i * 0.17, (z() - 0.5) * 0.02);
  for (const x of [-breite / 2 + 0.12, breite / 2 - 0.12]) {
    brett(0.1, 0.16, laenge, x, 0.4, hinten - laenge / 2);
    for (const q of [0.1, 0.55, 0.97]) {
      const p = new THREE.CylinderGeometry(0.075, 0.09, 2.6, 9).translate(x * 1.16, -0.48, 1.8 - (laenge - hinten + 1.8) * q);
      teile.push(p);
    }
  }
  return new THREE.Mesh(mergeGeometries(teile.map((t) => t.toNonIndexed())), new THREE.MeshStandardMaterial({ map: texturen().holz, roughness: 0.85 }));
}

/** Mole aus großen Steinen mit begehbarer Platte. Zeigt wie ein Steg nach -z. */
function mole(laenge, breite) {
  const g = new THREE.Group();
  const platte = new THREE.Mesh(new THREE.BoxGeometry(breite, 0.3, laenge), new THREE.MeshStandardMaterial({ color: '#9b9a93', map: texturen().stein, roughness: 0.95 }));
  platte.position.set(0, 0.85, 1.8 - laenge / 2);
  g.add(platte);
  const orte = [], z = zufallVon(44);
  for (let i = 0; i < laenge / 0.9; i++)
    for (const seite of [-1, 1]) orte.push([seite * (breite / 2 + 0.2 + z() * 0.3), 0.1 + z() * 0.35, 1.8 - i * 0.9 - z() * 0.4, 0.55 + z() * 0.45, z() * 6.28]);
  for (let i = 0; i < 4; i++) orte.push([(z() - 0.5) * breite, 0.2, 1.8 - laenge - 0.3 - z() * 0.4, 0.7 + z() * 0.4, z() * 6.28]);
  g.add(steine(orte, 7));
  return g;
}

function schild(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = '#6b4a2c';
  x.fillRect(0, 0, 256, 96);
  x.strokeStyle = '#3e2a17';
  x.lineWidth = 8;
  x.strokeRect(4, 4, 248, 88);
  x.fillStyle = '#f3e6c8';
  x.font = '700 42px "Barlow Condensed", sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 128, 50, 230);
  const karte = new THREE.CanvasTexture(c);
  karte.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group(), pfahl = holz([110, 82, 56], 0);
  g.add(kasten(pfahl, 0.09, 1.6, 0.09, 0, 0.8, 0));
  const brett = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.34, 0.05), [pfahl, pfahl, pfahl, pfahl, new THREE.MeshStandardMaterial({ map: karte, roughness: 0.8 }), new THREE.MeshStandardMaterial({ map: karte, roughness: 0.8 })]);
  brett.position.set(0, 1.4, 0.05);
  g.add(brett);
  return g;
}

/** Erdiger Trampelpfad als Band über dem Gelände, an den Rändern weich auslaufend. */
function pfad(punkte, H) {
  const p = [];
  for (let i = 1; i < punkte.length; i++) {
    const [ax, az] = punkte[i - 1], [bx, bz] = punkte[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
    for (let k = 0; k < n; k++) p.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  p.push(punkte.at(-1));
  const pos = [], uv = [], farbe = [], idx = [];
  p.forEach(([x, z], i) => {
    const [nx, nz] = p[Math.min(p.length - 1, i + 1)], [vx, vz] = p[Math.max(0, i - 1)];
    let tx = nx - vx, tz = nz - vz;
    const l = Math.hypot(tx, tz) || 1;
    [tx, tz] = [tx / l, tz / l];
    const b = 0.75 + Math.sin(i * 0.37) * 0.12;
    for (const [s, a] of [[-1.5, 0], [-1, 1], [1, 1], [1.5, 0]]) {
      const qx = x - tz * b * s, qz = z + tx * b * s;
      pos.push(qx, H(qx, qz) + 0.05, qz);
      uv.push(qx * 0.4, qz * 0.4);
      farbe.push(a, a, a);
    }
    if (i) for (let k = 0; k < 3; k++) idx.push((i - 1) * 4 + k, i * 4 + k, (i - 1) * 4 + k + 1, (i - 1) * 4 + k + 1, i * 4 + k, i * 4 + k + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(farbe, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ map: texturen().boden, color: '#a08a66', roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  // Die Farbe steuert hier die Deckkraft: am Rand läuft der Pfad ins Gras aus
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vRand = color.r;').replace('#include <common>', '#include <common>\nattribute vec3 color; varying float vRand;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRand;').replace('#include <opaque_fragment>', 'diffuseColor.a = vRand * 0.92;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'pfad';
  const n = new THREE.Mesh(g, m);
  n.renderOrder = 1;
  return n;
}

/** Welche Welt ein Platz braucht. Die Hochsee hat kein Land und ist eine eigene Welt. */
export const weltVon = (platz) => (platz.id === 'meer-hochsee' ? 'hochsee' : platz.gewaesser);

// Die Plätze entlang des Ufers (ungefähres x) und wo die Boote fahren.
const PLAN = {
  teich: {
    ufer: [
      { platz: 'teich-schilf', x: -19, bau: null, name: 'Schilfbucht' },
      { platz: 'teich-steg', x: 0, bau: 'steg', name: 'Steg' },
      { anleger: true, x: 19, bau: 'anleger', name: 'Bootssteg', boote: { ruderboot: 'teich-mitte' } },
    ],
    boote: { 'teich-mitte': [0, -13] },
  },
  fluss: {
    ufer: [
      { platz: 'fluss-kies', x: -27, bau: null, name: 'Kiesbank' },
      { platz: 'fluss-ufer', x: 0, bau: 'steg', name: 'Ufer' },
      { anleger: true, x: 25, bau: 'anleger', name: 'Anlegestelle', boote: { ruderboot: 'fluss-mitte' } },
    ],
    boote: { 'fluss-mitte': [0, -12] },
  },
  meer: {
    ufer: [
      { platz: 'meer-mole', x: -24, bau: 'mole', name: 'Mole' },
      { platz: 'meer-kueste', x: 0, bau: 'steg', name: 'Küste' },
      { anleger: true, x: 21, bau: 'hafen', name: 'Hafen', boote: { motorboot: 'meer-riff', hochseeboot: 'meer-hochsee' } },
    ],
    boote: { 'meer-riff': [-26, -22] },
  },
  hochsee: { ufer: [], boote: { 'meer-hochsee': [0, 0] } },
};
export const GEHWEITE = 11; // so weit darf man sich vom Uferweg entfernen

/** Wo das Ufer bei x beginnt und in welche Richtung das Wasser liegt. */
function uferStelle(H, x) {
  let z = -14;
  while (z < 30 && H(x, z) < 0.3) z += 0.25;
  const gx = H(x + 1, z) - H(x - 1, z), gz = H(x, z + 1) - H(x, z - 1);
  const l = Math.hypot(gx, gz) || 1;
  // Blickrichtung zum Wasser (bergab), höchstens 60° schräg
  const w = THREE.MathUtils.clamp(Math.atan2(-gx / l, gz / l), -1.05, 1.05);
  return { x, z, w };
}

const abstandZurLinie = (punkte, x, z) => {
  let d = Infinity;
  for (let i = 1; i < punkte.length; i++) {
    const [ax, az] = punkte[i - 1], [bx, bz] = punkte[i];
    const vx = bx - ax, vz = bz - az, q = THREE.MathUtils.clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
    d = Math.min(d, Math.hypot(x - ax - vx * q, z - az - vz * q));
  }
  return punkte.length === 1 ? Math.hypot(x - punkte[0][0], z - punkte[0][1]) : d;
};

export function baueWelt(art) {
  const t = texturen();
  const gruppe = new THREE.Group();
  const hochsee = art === 'hochsee';
  const wasserArt = hochsee ? 'meer' : art;
  const H = HOEHEN[wasserArt];
  const hoehe = (x, z) => (hochsee ? -6 : H(x, z));
  const z = zufallVon(art.length * 31 + 1);
  const plan = PLAN[art];

  // --- Plätze, Stege und Weg ---
  const stege = [], plaetze = {}, anleger = [], hindernisse = [], bauten = [];
  for (const u of plan.ufer) {
    const s = u.x === 0 ? { x: 0, z: 0, w: 0 } : uferStelle(H, u.x);
    const vx = Math.sin(s.w), vz = -Math.cos(s.w); // zum Wasser
    let stand;
    if (u.bau === 'steg' || u.bau === 'anleger' || u.bau === 'hafen' || u.bau === 'mole') {
      const ist = u.bau === 'steg' && u.x === 0;
      const laenge = { steg: 7.6, anleger: 5.5, hafen: 7, mole: 12 }[u.bau], breite = { steg: 1.7, anleger: 1.5, hafen: 2, mole: 2.4 }[u.bau];
      let hinten = 1.8;
      if (ist) while (hinten < 12 && H(0, hinten - 0.6) < 0.15) hinten += 0.25;
      const st = { x: ist ? 0 : s.x + vx * 0.8, z: ist ? 0 : s.z + vz * 0.8, w: s.w, laenge, breite, hinten, hoehe: u.bau === 'mole' ? 1 : 0.55, pfosten: u.bau !== 'mole' };
      stege.push(st);
      bauten.push({ st, u });
      // Man steht am Anfang des Stegs, beim Hauptsteg wie bisher kurz dahinter
      stand = ist ? { x: 0, z: -0.9, w: 0 } : { x: st.x - vx * 1.2, z: st.z - vz * 1.2, w: s.w };
    } else stand = { x: s.x - vx * 1.4, z: s.z - vz * 1.4, w: s.w };
    if (u.platz) plaetze[u.platz] = { ...stand, art: 'ufer', name: u.name };
    if (u.anleger) anleger.push({ ...stand, boote: u.boote, name: u.name });
    u.stand = stand;
  }
  for (const [id, [x, zz]] of Object.entries(plan.boote)) plaetze[id] = { x, z: zz, w: 0, art: 'boot' };
  const weg = [];
  if (!hochsee && plan.ufer.length) {
    // Der Pfad folgt dem Ufer gut zwei Meter landeinwärts, von Platz zu Platz
    const xs = plan.ufer.map((u) => u.stand.x);
    for (let x = Math.min(...xs) - 4; x <= Math.max(...xs) + 4; x += 2) {
      const u = uferStelle(H, x);
      weg.push([x - Math.sin(u.w) * 2.4, u.z + Math.cos(u.w) * 2.4]);
    }
    for (let k = 0; k < 2; k++) for (let i = 1; i < weg.length - 1; i++) weg[i][1] = (weg[i - 1][1] + weg[i][1] * 2 + weg[i + 1][1]) / 4;
  }
  const zumPfad = plan.ufer.map((u) => [u.stand.x, u.stand.z]);
  // Vor jedem Platz bleibt die Sicht aufs Wasser frei
  const imBlick = (x, zz) =>
    Object.values(plaetze).some((p) => {
      const dx = x - p.x, dz = zz - p.z, d = Math.hypot(dx, dz);
      return p.art === 'ufer' && d < 16 && (d < 2.2 || (dx * Math.sin(p.w) - dz * Math.cos(p.w)) / d > 0.6);
    });
  const amWeg = (x, zz, d) => weg.length && (abstandZurLinie(weg, x, zz) < d || zumPfad.some(([px, pz]) => Math.hypot(px - x, pz - zz) < d));

  const steinHindernisse = [];
  if (!hochsee) {
    const g = gelaende(wasserArt, H);
    const land = new THREE.Group();
    land.add(g);
    const baeume = [[], [], [], []], halme = [], gras = [], felsen = [], kiesel = [];
    const anzahl = { teich: 520, fluss: 620, meer: 260 }[art];
    for (let i = 0; i < anzahl * 5 && baeume.flat().length < anzahl; i++) {
      const x = (z() - 0.5) * 230, zz = 60 - z() * 190, y = H(x, zz);
      if (y < (art === 'meer' ? 2.2 : 0.85) || amWeg(x, zz, GEHWEITE + 3)) continue;
      if (fbm(x * 0.05 + 10, zz * 0.05 + 10, 2) < (art === 'meer' ? 0.5 : 0.4)) continue;
      const nadel = z() < { teich: 0.35, fluss: 0.75, meer: 0.5 }[art];
      const s = (nadel ? 9 : 7) * (0.6 + z() * 0.75) * (art === 'meer' ? 0.6 : 1);
      baeume[(nadel ? 0 : 2) + (z() > 0.5 ? 1 : 0)].push([x, y - 0.25, zz, s, z() * 6.28, 0.75 + z() * 0.4]);
    }
    // Ein paar einzelne Bäume am Weg, damit er nicht kahl wirkt
    for (let i = 0; i < 4000 && baeume[2].length < 40; i++) {
      const x = (z() - 0.5) * 120, zz = 20 - z() * 30, y = H(x, zz);
      if (y < 1 || !amWeg(x, zz, GEHWEITE + 3) || amWeg(x, zz, GEHWEITE - 2)) continue;
      baeume[2 + (i % 2)].push([x, y - 0.25, zz, 5 + z() * 3, z() * 6.28, 0.8 + z() * 0.3]);
    }
    baeume.forEach((o, i) => o.length && land.add(pflanzen(i < 2 ? t.fichten[i] : t.laub[i - 2], o, i < 2 ? 0.68 : 1.15, i < 2 ? 1.3 : 1.05, 3, 0.45, 0.04)));
    const ueberall = (n) => {
      // Ein Punkt nahe am Weg oder irgendwo in der Gegend
      if (n % 3) {
        const [ax, az] = weg[Math.floor(z() * weg.length)] ?? [0, 0];
        return [ax + (z() - 0.5) * 2 * (GEHWEITE + 6) + (z() - 0.5) * 20, az + (z() - 0.5) * 2 * (GEHWEITE + 4)];
      }
      return [(z() - 0.5) * 130, 8 - z() * 75];
    };
    for (let i = 0; i < 40000 && gras.length < 3200; i++) {
      const [x, zz] = ueberall(i), y = H(x, zz);
      if (art !== 'meer' && y > -0.45 && y < 0.16 && halme.length < 520 && !stegBei(stege, x, zz, 1.2) && !imBlick(x, zz) && fbm(x * 0.12 + 5, zz * 0.12 + 5, 2) > (art === 'teich' ? 0.43 : 0.56))
        halme.push([x, y - 0.1, zz, 1.3 + z() * 0.9, z() * 6.28, 0.8 + z() * 0.4]);
      else if (y > 0.3 && y < 5 && !stegBei(stege, x, zz, 0.6)) gras.push([x, y - 0.04, zz, 0.35 + z() * 0.45, z() * 6.28, 0.75 + z() * 0.4]);
    }
    // Schilfbucht: dichtes Schilf im flachen Wasser rund um den Platz
    const schilfPlatz = plaetze['teich-schilf'];
    if (schilfPlatz)
      for (let i = 0; i < 3000 && halme.length < 760; i++) {
        const w = z() * 6.28, d = 3 + z() * 10, x = schilfPlatz.x + Math.cos(w) * d, zz = schilfPlatz.z + Math.sin(w) * d, y = H(x, zz);
        if (y > -0.6 && y < 0.1 && !imBlick(x, zz)) halme.push([x, y - 0.1, zz, 1.4 + z() * 1, z() * 6.28, 0.8 + z() * 0.4]);
      }
    if (halme.length) land.add(pflanzen(t.schilf, halme, 1.1, 1.15, 3, 0.4, 0.16));
    land.add(pflanzen(t.gras, gras, 1.3, 0.9, 2, 0.4, 0.2));
    const steinZahl = { teich: 40, fluss: 260, meer: 240 }[art];
    for (let i = 0; i < 9000 && felsen.length < steinZahl; i++) {
      const x = (z() - 0.5) * 130, zz = 12 - z() * 85, y = H(x, zz);
      const s = (0.12 + z() ** 4 * 1.2) * (art === 'meer' ? 1.7 : 1);
      // Nicht auf Stege, Pfad oder Plätze: Der Stein samt Rand bleibt weg
      if (y < -0.5 || y > (art === 'meer' ? 3 : 0.5) || stegBei(stege, x, zz, 1.5) || (weg.length && abstandZurLinie(weg, x, zz) < 1.8 + s * 1.4) || Object.values(plaetze).some((p) => Math.hypot(p.x - x, p.z - zz) < 2.5 + s)) continue;
      felsen.push([x, y + s * 0.1, zz, s, z() * 6.28]);
    }
    // Kiesbank: viele kleine helle Steine am Ufer
    const kies = plaetze['fluss-kies'];
    if (kies)
      for (let i = 0; i < 4000 && kiesel.length < 420; i++) {
        const x = kies.x + (z() - 0.5) * 22, zz = kies.z + (z() - 0.5) * 14, y = H(x, zz);
        if (y > -0.4 && y < 0.9) kiesel.push([x, y + 0.01, zz, 0.05 + z() ** 2 * 0.14, z() * 6.28]);
      }
    land.add(steine(felsen, art.length));
    if (kiesel.length) {
      const k = steine(kiesel, 12);
      k.material.color.set('#d8d2c2');
      land.add(k);
    }
    for (const [x, , zz, s] of felsen) if (s > 0.25 && amWeg(x, zz, GEHWEITE + 2)) steinHindernisse.push({ x, z: zz, r: s * 1.05 });
    if (art === 'teich') {
      const o = new THREE.Object3D(), orte = [];
      for (let i = 0; i < 4000 && orte.length < 130; i++) {
        const x = (z() - 0.5) * 60, zz = 2 - z() * 44, y = H(x, zz);
        if (y < -1.6 || y > -0.3 || (Math.abs(x) < 5 && zz > -24) || stegBei(stege, x, zz, 2) || fbm(x * 0.15 + 30, zz * 0.15, 2) < 0.5) continue;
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
    if (weg.length) land.add(pfad(weg, H));
    gruppe.add(land);
  }
  if (art === 'teich') gruppe.add(berge(2, 190, 60, '#3d5638', false));
  if (art === 'fluss') gruppe.add(berge(7, 170, 75, '#33492f', false), berge(13, 330, 230, '#4b5c4c', true));
  if (art === 'meer') gruppe.add(berge(21, 420, 60, '#5d6a60', false));

  // --- Bauten: Stege, Mole, Anleger mit Booten, Wegweiser ---
  for (const { st, u } of bauten) {
    const o = u.bau === 'mole' ? mole(st.laenge, st.breite) : steg(st.laenge, st.breite, st.hinten);
    o.position.set(st.x, 0, st.z);
    o.rotation.y = -st.w;
    gruppe.add(o);
    if (u.boote) {
      Object.keys(u.boote).forEach((id, i) => {
        const b = geraet.boot(id);
        const seite = i ? -1 : 1, quer = st.breite / 2 + (id === 'hochseeboot' ? 2.1 : id === 'motorboot' ? 1.3 : 0.95);
        const lz = 1.8 - st.laenge * 0.55;
        const c = Math.cos(st.w), s = Math.sin(st.w);
        b.position.set(st.x + seite * quer * c - lz * s, 0, st.z + seite * quer * s + lz * c);
        b.rotation.y = -st.w;
        gruppe.add(b);
      });
    }
  }
  for (const u of plan.ufer) {
    // Wegweiser neben dem Platz, landeinwärts
    const c = Math.cos(u.stand.w), s = Math.sin(u.stand.w);
    let x = u.stand.x + 1.6 * c - 1.4 * s, zz = u.stand.z + 1.6 * s + 1.4 * c;
    if (hoehe(x, zz) < 0.2 || stegBei(stege, x, zz, 0.5)) [x, zz] = [u.stand.x - 1.6 * c - 1.4 * s, u.stand.z - 1.6 * s + 1.4 * c];
    const o = schild(u.name);
    o.position.set(x, hoehe(x, zz) - 0.05, zz);
    o.rotation.y = -u.stand.w;
    gruppe.add(o);
    hindernisse.push({ x, z: zz, r: 0.25 });
  }

  // --- Bank, Kiste und Co. beim Hauptplatz ---
  hindernisse.push(...steinHindernisse);
  if (!hochsee)
    for (const [bau, wx, wz, dreh, radius] of DINGE[art]) {
      let bester = null;
      for (let i = 0; i < 200; i++) {
        const w = i * 2.4, d = Math.sqrt(i) * 0.25, x = wx + Math.cos(w) * d, zz = wz + Math.sin(w) * d, y = H(x, zz);
        const steil = Math.hypot(H(x + 0.6, zz) - y, H(x, zz + 0.6) - y);
        if (y > 0.25 && y < 2.2 && steil < 0.3 && !stegBei(stege, x, zz, 0.8) && (!weg.length || abstandZurLinie(weg, x, zz) > 2)) {
          bester = [x, y, zz];
          break;
        }
      }
      if (!bester) continue;
      const o = bau();
      o.position.set(bester[0], bester[1] - 0.03, bester[2]);
      o.rotation.y = dreh + Math.atan2(bester[0], bester[2]) * 0.2;
      gruppe.add(o);
      if (radius) hindernisse.push({ x: bester[0], z: bester[2], r: radius });
      else for (let k = -2; k <= 2; k++) hindernisse.push({ x: bester[0] + Math.cos(o.rotation.y) * k * 0.8, z: bester[2] - Math.sin(o.rotation.y) * k * 0.8, r: 0.35 });
    }

  const eigenschaften = {
    teich: { ausdehnung: 75, farbe: '#12291f', flach: '#4b5a33', wellen: 0.018, rau: 0.5 },
    fluss: { ausdehnung: 130, farbe: '#123631', flach: '#4f7566', wellen: 0.045, rau: 0.95, stroemung: [0.85, 0.1] },
    meer: { ausdehnung: 800, farbe: '#0a3d55', flach: '#2f8f92', wellen: 0.28, rau: 1.2, stroemung: [0.12, 0.2] },
    hochsee: { ausdehnung: 800, farbe: '#05233f', flach: '#2f8f92', wellen: 0.62, rau: 1.2, stroemung: [0.12, 0.2] },
  }[art];
  const ausserhalb = wasserArt === 'meer' ? 5 : -1;
  const wasser = new Wasser({
    ...eigenschaften,
    tiefe: (x, zz) => (Math.abs(x) > 125 || zz < -150 || zz > 90 ? ausserhalb : -hoehe(x, zz)),
  });
  gruppe.add(wasser.netz);
  return {
    art,
    gruppe,
    wasser,
    hoehe,
    hindernisse,
    stege,
    plaetze,
    anleger,
    weg,
    /** Darf man hier noch sein? Nahe am Uferweg. */
    nahAmWeg: (x, zz) => amWeg(x, zz, GEHWEITE) || Boolean(stegBei(stege, x, zz)),
  };
}

/** Gibt Geometrien frei; die gemeinsamen Texturen bleiben für den nächsten Ort. */
export function landschaftEntsorgen({ gruppe, wasser }) {
  wasser.entsorgen();
  gruppe.traverse((o) => {
    if (o === wasser.netz) return;
    o.geometry?.dispose();
    for (const m of [o.material].flat().filter(Boolean)) m.dispose();
    o.dispose?.();
  });
}
