// Baut jeden Fisch aus den Angaben in fische.json: Körperform, Farben, Muster, Flossen.
// Der Kopf zeigt nach +x, der ganze Fisch ist eine Einheit lang (ohne Schwert).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { formen } from '../regeln.js';
import { flossenTextur, fbm, leinwand, textur, zufallVon } from './texturen.js';

const STELLEN = [0, 0.06, 0.14, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
let haut;

function kurve(werte) {
  const n = STELLEN.length;
  const m = werte.map((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    return (werte[b] - werte[a]) / (STELLEN[b] - STELLEN[a]);
  });
  return (t) => {
    t = Math.min(1, Math.max(0, t));
    let i = 0;
    while (i < n - 2 && t > STELLEN[i + 1]) i++;
    const d = STELLEN[i + 1] - STELLEN[i], s = (t - STELLEN[i]) / d;
    const s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * werte[i] + (s3 - 2 * s2 + s) * d * m[i] + (3 * s2 - 2 * s3) * werte[i + 1] + (s3 - s2) * d * m[i + 1];
  };
}

function koerperTextur(a, saat) {
  const B = 512, H = 256;
  const [c, x] = leinwand(B, H);
  const [bc, bx] = leinwand(B, H);
  const z = zufallVon(saat);
  const [ruecken, seite, bauch] = a.farben;
  const g = x.createLinearGradient(0, 0, 0, H);
  const k = a.kante;
  g.addColorStop(0, ruecken);
  g.addColorStop(k ? k - 0.16 : 0.2, ruecken);
  g.addColorStop(k ? k - 0.02 : 0.46, seite);
  g.addColorStop(k ? k + 0.03 : 0.78, bauch);
  g.addColorStop(1, bauch);
  x.fillStyle = g;
  x.fillRect(0, 0, B, H);
  bx.fillStyle = '#808080';
  bx.fillRect(0, 0, B, H);

  const fleck = (u, v, r, farbe, deckung, oval = 1) => {
    x.globalAlpha = deckung;
    x.fillStyle = farbe;
    x.beginPath();
    // Die Textur ist entlang des Körpers gestreckt, deshalb zwei Radien.
    x.ellipse(u * B, v * H, r * B * oval, r * H * 2.6, 0, 0, 6.3);
    x.fill();
    x.globalAlpha = 1;
  };
  const in2 = ([p, q]) => p + (q - p) * z();
  for (const m of a.muster ?? []) {
    if (m.art === 'streifen')
      for (let i = 0; i < m.anzahl; i++) {
        const u = m.u[0] + ((i + 0.5 + (z() - 0.5) * 0.3) / m.anzahl) * (m.u[1] - m.u[0]);
        const b = ((m.u[1] - m.u[0]) / m.anzahl) * m.breite;
        const unten = m.v[0] + (m.v[1] - m.v[0]) * (0.75 + z() * 0.3);
        x.filter = 'blur(2px)';
        x.fillStyle = m.farbe;
        x.globalAlpha = m.deckung;
        x.beginPath();
        x.moveTo((u - b / 2) * B, m.v[0] * H - 4);
        x.lineTo((u + b / 2) * B, m.v[0] * H - 4);
        x.quadraticCurveTo((u + b * 0.5) * B, unten * H * 0.6, (u + (z() - 0.5) * 0.015) * B, unten * H);
        x.quadraticCurveTo((u - b * 0.4) * B, unten * H * 0.6, (u - b / 2) * B, m.v[0] * H - 4);
        x.fill();
        x.filter = 'none';
        x.globalAlpha = 1;
      }
    if (m.art === 'punkte')
      for (let i = 0; i < m.anzahl; i++) {
        const u = in2(m.u), v = in2(m.v), r = m.radius * (0.6 + z() * 0.6);
        if (m.hof) fleck(u, v, r * 1.7, m.hof, 0.6);
        fleck(u, v, r, m.farbe, m.deckung, m.oval);
      }
    if (m.art === 'marmor')
      for (let i = 0; i < m.anzahl; i++) {
        const u = in2(m.u), v = in2(m.v);
        for (let j = 0; j < 7; j++) fleck(u + (z() - 0.5) * m.radius * 2, v + (z() - 0.5) * m.radius * 4, m.radius * (0.2 + z() * 0.4), m.farbe, m.deckung * 0.45, 1.3);
      }
    if (m.art === 'band') {
      const b = x.createLinearGradient(0, (m.v - m.hoehe) * H, 0, (m.v + m.hoehe) * H);
      b.addColorStop(0, `${m.farbe}00`);
      b.addColorStop(0.5, m.farbe);
      b.addColorStop(1, `${m.farbe}00`);
      x.globalAlpha = m.deckung;
      x.fillStyle = b;
      x.fillRect(m.u[0] * B, (m.v - m.hoehe) * H, (m.u[1] - m.u[0]) * B, m.hoehe * 2 * H);
      x.globalAlpha = 1;
    }
    if (m.art === 'fleck') {
      x.filter = 'blur(3px)';
      fleck(m.u, m.v, m.radius, m.farbe, m.deckung);
      x.filter = 'none';
    }
  }

  // Schuppen: feine Bögen in Farbe und Relief.
  const st = a.schuppen ?? 0.5;
  if (st > 0)
    for (let j = 0; j < 40; j++)
      for (let i = 0; i < 74; i++) {
        const px = B * 0.2 + (i + (j % 2) / 2) * 5.6, py = j * 6.4 + 3;
        x.strokeStyle = `rgba(15,20,20,${0.2 * st})`;
        x.beginPath();
        x.arc(px, py, 3.5, 1.7, 4.6);
        x.stroke();
        x.fillStyle = `rgba(255,255,245,${st * (0.04 + z() * 0.12)})`;
        x.fillRect(px - 1.5, py - 1.5, 3, 3);
        bx.strokeStyle = `rgba(0,0,0,${0.5 * st})`;
        bx.beginPath();
        bx.arc(px, py, 3.5, 1.7, 4.6);
        bx.stroke();
      }
  // Seitenlinie, Kiemen und Maul
  const linie = (zx, farbe, breite, weg) => {
    zx.strokeStyle = farbe;
    zx.lineWidth = breite;
    zx.beginPath();
    weg(zx);
    zx.stroke();
  };
  if (!a.kiemen) {
    const bogen = (p) => {
      p.moveTo(B * 0.185, H * 0.22);
      p.bezierCurveTo(B * 0.235, H * 0.34, B * 0.235, H * 0.62, B * 0.165, H * 0.86);
    };
    linie(x, 'rgba(10,12,10,.5)', 3, bogen);
    linie(x, 'rgba(255,255,255,.16)', 2, (p) => (p.translate(-4, 0), bogen(p), p.translate(4, 0)));
    linie(bx, '#101010', 5, bogen);
    linie(x, 'rgba(10,15,15,.35)', 1.3, (p) => {
      p.moveTo(B * 0.22, H * 0.36);
      p.bezierCurveTo(B * 0.45, H * 0.4, B * 0.6, H * 0.47, B, H * 0.5);
    });
  } else
    for (let i = 0; i < a.kiemen; i++) {
      const s = (p) => {
        p.moveTo(B * (0.215 + i * 0.016), H * 0.42);
        p.quadraticCurveTo(B * (0.207 + i * 0.016), H * 0.52, B * (0.217 + i * 0.016), H * 0.62);
      };
      linie(x, 'rgba(10,10,12,.75)', 2.4, s);
      linie(bx, '#000', 4, s);
    }
  const maul = a.maul ?? 0.06;
  if (maul) {
    const m = (p) => {
      p.moveTo(0, H * 0.52);
      p.quadraticCurveTo(B * maul * 0.6, H * 0.52, B * maul, H * 0.62);
    };
    linie(x, 'rgba(15,8,6,.85)', 3, m);
    linie(bx, '#000', 5, m);
  } else if (a.kiemen) linie(x, 'rgba(60,15,15,.9)', 5, (p) => {
    p.moveTo(B * 0.07, H);
    p.quadraticCurveTo(B * 0.085, H * 0.8, B * 0.125, H * 0.74);
  });
  // Ungleichmäßige Tönung, damit nichts glatt wie Plastik wirkt
  const bild = x.getImageData(0, 0, B, H);
  for (let i = 0, j = 0; j < H; j++)
    for (let l = 0; l < B; l++, i += 4) {
      const f = 0.84 + fbm(l / 26, j / 14, 3) * 0.32;
      bild.data[i] *= f;
      bild.data[i + 1] *= f;
      bild.data[i + 2] *= f;
    }
  x.putImageData(bild, 0, 0);
  return [textur(c), textur(bc, { farbe: false })];
}

const profilForm = {
  stachel: (s) => Math.min(1, s * 5 + 0.25) * (1 - s * 0.62) * (0.84 + 0.16 * Math.abs(Math.cos(s * 31))),
  weich: (s) => Math.min(1, s * 4 + 0.15) * (1 - s * s * 0.65),
  dreieck: (s) => (s < 0.12 ? s / 0.12 : Math.pow(1 - (s - 0.12) / 0.88, 1.9) * 0.93 + 0.07 * (1 - s)),
  saum: (s) => Math.min(1, s * 7) * (1 - s * 0.55),
};

function netz(pos, uv, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Fläche zwischen zwei gleich langen Punktreihen. */
function band(unten, oben, strahlen = 1) {
  const pos = [], uv = [], idx = [];
  unten.forEach((p, i) => {
    pos.push(...p, ...oben[i]);
    const u = (i / (unten.length - 1)) * strahlen;
    uv.push(u, 0, u, 1);
    if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
  });
  return netz(pos, uv, idx);
}

export function fischModell(daten) {
  const a = daten.aussehen;
  const gruppe = new THREE.Group();
  const schwimmen = { zeit: { value: 0 }, staerke: { value: 0.05 } };
  gruppe.userData.schwimmen = schwimmen;
  haut ??= flossenTextur();

  const art = a.bau === 'krake' ? 'krake' : a.aal ? 'aal' : 'fisch';
  const beweglich = (mat) => {
    mat.onBeforeCompile = (s) => {
      s.uniforms.zeit = schwimmen.zeit;
      s.uniforms.staerke = schwimmen.staerke;
      s.vertexShader = `uniform float zeit;uniform float staerke;\n${s.vertexShader}`.replace(
        '#include <begin_vertex>',
        art === 'aal'
          ? `vec3 transformed = position; float q = 0.55-position.x;
             transformed.z += sin(zeit*4.5+position.x*13.0)*(0.25+q)*staerke*0.9;`
          : art === 'krake'
          ? `vec3 transformed = position; float q = max(0.0, -position.x);
             transformed.yz += vec2(sin(zeit*2.2+q*9.0+position.z*4.0), cos(zeit*1.9+q*8.0+position.y*5.0))*q*q*staerke*2.5;`
          : `vec3 transformed = position; float q = clamp(0.35-position.x,0.0,1.2);
             transformed.z += sin(zeit*7.0+position.x*6.0)*q*q*staerke*2.2;`,
      );
    };
    mat.customProgramCacheKey = () => art;
    return mat;
  };
  const dazu = (g, m) => {
    const n = new THREE.Mesh(g, m);
    n.frustumCulled = false;
    gruppe.add(n);
    return n;
  };

  if (a.bau === 'krake') {
    krake(a, dazu, beweglich);
    return verschmelzen(gruppe);
  }

  const f = formen[a.form];
  const mal = a.hoehe ?? 1;
  const oben = kurve(f.oben.map((h) => h * mal)), unten = kurve(f.unten.map((h) => h * mal)), breit = kurve(f.breit.map((h) => h * Math.sqrt(mal)));
  const sw = a.flossen.schwanz;
  const L = 1 - sw.laenge * 0.8;
  const X = (t) => 0.5 - t * L;

  // --- Körper ---
  const R = 40, S = 22;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= R; i++) {
    const t = i === 0 ? 0 : Math.pow((i - 1) / (R - 1), 1.25);
    const k = i === 0 ? 0.02 : 1;
    for (let j = 0; j <= S; j++) {
      const w = (j / S) * Math.PI * 2, cy = Math.cos(w), sz = Math.sin(w);
      const y = (cy > 0 ? oben(t) : unten(t)) * Math.sign(cy) * Math.abs(cy) ** 0.92 * k;
      pos.push(X(t), y, breit(t) * Math.sign(sz) * Math.abs(sz) ** 0.85 * k);
      uv.push(t, Math.abs(1 - j / (S / 2)));
      if (i && j) {
        const q = i * (S + 1) + j, p = q - S - 1;
        idx.push(p - 1, p, q - 1, p, q, q - 1);
      }
    }
  }
  const g = netz(pos, uv, idx);
  const n = g.attributes.normal;
  for (let i = 0; i <= R; i++) {
    const p = i * (S + 1), q = p + S;
    const v = new THREE.Vector3(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize();
    n.setXYZ(p, v.x, v.y, v.z);
    n.setXYZ(q, v.x, v.y, v.z);
  }
  const [karte, relief] = koerperTextur(a, daten.id.length * 977 + daten.id.charCodeAt(0));
  dazu(g, beweglich(new THREE.MeshPhysicalMaterial({ map: karte, bumpMap: relief, bumpScale: 1.4, roughness: a.aal ? 0.3 : 0.42, metalness: a.kante || a.aal ? 0 : 0.22, clearcoat: a.aal ? 0.9 : 0.55, clearcoatRoughness: 0.25 })));

  // --- Flossen ---
  const flossenMat = {};
  const stoff = (farbe) =>
    (flossenMat[farbe] ??= beweglich(
      new THREE.MeshStandardMaterial({ map: a.kiemen ? null : haut, color: farbe, side: THREE.DoubleSide, roughness: 0.5, transparent: !a.kiemen, opacity: a.kiemen ? 1 : 0.93 }),
    ));
  const senkrecht = (fl, seite) => {
    const N = 16, u = [], o = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N, t = fl.von + (fl.bis - fl.von) * s;
      const y0 = seite > 0 ? oben(t) : -unten(t);
      const h = fl.hoehe * profilForm[fl.form](s);
      u.push([X(t), y0 - seite * 0.012, 0]);
      o.push([X(t) - fl.neigung * h, y0 + seite * h, 0]);
    }
    dazu(band(u, o, (fl.bis - fl.von) * 8), stoff(fl.farbe ?? a.flossenfarbe));
  };
  a.flossen.ruecken?.forEach((fl) => senkrecht(fl, 1));
  a.flossen.after?.forEach((fl) => senkrecht(fl, -1));

  {
    const N = 24, u = [], o = [];
    for (let i = 0; i <= N; i++) {
      const s = (i / N) * 2 - 1, b = Math.abs(s);
      let l = { gerade: 0.88 + 0.12 * b, gabel: 0.5 + 0.5 * b ** 1.2, sichel: 0.16 + 0.84 * b ** 1.5, rund: Math.sqrt(1 - b * b * 0.75), hai: s > 0 ? 0.3 + 0.62 * b ** 1.3 : 0.3 + 0.28 * b ** 1.3 }[sw.form];
      let h = sw.hoehe * Math.sin((b * Math.PI) / 2) ** 0.9 * (sw.form === 'hai' && s < 0 ? 0.62 : 1);
      l *= sw.laenge;
      const y0 = (s > 0 ? oben(1) : unten(1)) * s;
      u.push([X(0.985), y0, 0]);
      o.push([X(1) - l, Math.sign(s) * h + y0 * 0.3, 0]);
    }
    dazu(band(u, o, 1.4), stoff(a.flossenfarbe));
  }
  const paar = (t, hoehe, laenge, breite, ab, aus) => {
    for (const z of [1, -1]) {
      const N = 8, u = [], o = [];
      const y0 = -unten(t) * hoehe, z0 = breit(t) * Math.sqrt(Math.max(0, 1 - hoehe * hoehe)) * 0.93 * z;
      for (let i = 0; i <= N; i++) {
        const s = i / N;
        const l = laenge * (1 - s * 0.55) * (i === 0 ? 0.93 : 1);
        u.push([X(t) - s * breite, y0 + s * 0.004, z0]);
        o.push([X(t) - s * breite * 0.7 - l * 0.72, y0 - l * ab, z0 + z * l * aus]);
      }
      dazu(band(u, o, 0.9), stoff(a.flossenfarbe));
    }
  };
  const br = a.flossen.brust;
  if (br) paar(0.235, a.kiemen ? 0.55 : 0.32, br.laenge, br.breite, a.kiemen ? 0.35 : 0.28, a.kiemen ? 0.75 : 0.4);
  const bf = a.flossen.bauch;
  if (bf) paar(bf.t, 0.93, bf.laenge, bf.laenge * 0.45, 0.45, 0.22);

  // --- Augen ---
  const au = a.auge, at = au.t ?? (a.form === 'brasse' || a.form === 'snapper' ? 0.1 : 0.085);
  const ag = new THREE.SphereGeometry(au.groesse, 16, 12);
  const farben = [], iris = new THREE.Color(au.farbe), p = ag.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const w = Math.acos(p.getY(i) / au.groesse);
    const c = w < 0.55 ? new THREE.Color(0x030405) : w < 1.15 ? iris : new THREE.Color(0x14120e);
    farben.push(c.r, c.g, c.b);
  }
  ag.setAttribute('color', new THREE.Float32BufferAttribute(farben, 3));
  const am = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, clearcoat: 1 });
  for (const z of [1, -1]) {
    const e = dazu(ag, am);
    if (a.hammer) e.position.set(X(0.025) - a.hammer * 0.15, 0.002, z * (a.hammer - 0.004));
    else {
      const w = (au.v ?? 0.34) * Math.PI;
      const cy = Math.cos(w), sz = Math.sin(w);
      e.position.set(X(at), (cy > 0 ? oben(at) : unten(at)) * cy, breit(at) * sz ** 0.85 * z * 0.96);
    }
    e.rotation.x = (z * Math.PI) / 2;
    e.scale.y = 0.6;
  }

  // --- Besonderheiten ---
  const koerperStoff = (farbe) => beweglich(new THREE.MeshStandardMaterial({ color: farbe, roughness: 0.4 }));
  if (a.schwert) {
    const s = new THREE.ConeGeometry(0.02, a.schwert, 10).rotateZ(-Math.PI / 2).scale(1, 0.5, 1).translate(0.49 + a.schwert / 2, 0.002, 0);
    dazu(s, koerperStoff(a.farben[0]));
  }
  if (a.hammer) {
    const s = new THREE.SphereGeometry(1, 20, 12).scale(0.046, 0.021, a.hammer).translate(X(0.025), 0.002, 0);
    const q = s.attributes.position;
    for (let i = 0; i < q.count; i++) q.setX(i, q.getX(i) - Math.abs(q.getZ(i)) * 0.16);
    s.computeVertexNormals();
    dazu(s, koerperStoff(a.farben[1]));
  }
  for (const [t, l] of a.barteln ?? [])
    for (const z of [1, -1]) {
      const y = l > 0.1 ? 0 : -unten(t) * 0.85, b = breit(t) * (l > 0.1 ? 0.95 : 0.5) * z;
      const k = new THREE.CatmullRomCurve3([
        new THREE.Vector3(X(t), y, b),
        new THREE.Vector3(X(t) + l * 0.05, y + (l > 0.1 ? 0.015 : -l * 0.5), b + z * l * 0.45),
        new THREE.Vector3(X(t) - l * 0.6, y - (l > 0.1 ? 0.05 : l), b + z * l * 0.7),
      ]);
      dazu(new THREE.TubeGeometry(k, 12, 0.0035, 5), koerperStoff(a.farben[0]));
    }
  if (a.knochenschilde) {
    const m = koerperStoff('#b9b6a4');
    for (let i = 0; i < 12; i++) {
      const t = 0.2 + i * 0.048;
      dazu(new THREE.ConeGeometry(0.016, 0.02, 5).rotateZ(0.5).translate(X(t), oben(t) + 0.004, 0), m);
    }
    for (let i = 0; i < 20; i++)
      for (const z of [1, -1]) {
        const t = 0.22 + i * 0.037;
        dazu(new THREE.SphereGeometry(0.009, 5, 4).scale(1, 1, 0.5).translate(X(t), oben(t) * 0.1, z * breit(t) * 0.99), m);
      }
  }
  return verschmelzen(gruppe);
}

/** Teile mit gleichem Material zusammenfassen, damit wenige Zeichenaufrufe bleiben. */
function verschmelzen(gruppe) {
  const nachMaterial = new Map();
  for (const m of [...gruppe.children]) {
    m.updateMatrix();
    const g = m.geometry.clone().applyMatrix4(m.matrix);
    nachMaterial.set(m.material, [...(nachMaterial.get(m.material) ?? []), g]);
    gruppe.remove(m);
  }
  for (const [mat, teile] of nachMaterial) {
    const n = new THREE.Mesh(teile.length > 1 ? mergeGeometries(teile) : teile[0], mat);
    n.frustumCulled = false;
    gruppe.add(n);
  }
  return gruppe;
}

function krake(a, dazu, beweglich) {
  const [c, x] = leinwand(256, 256);
  const z = zufallVon(31);
  x.fillStyle = a.farben[1];
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1500; i++) {
    x.globalAlpha = 0.12 + z() * 0.3;
    x.fillStyle = z() > 0.4 ? a.farben[0] : a.farben[2];
    x.beginPath();
    x.arc(z() * 256, z() * 256, 1 + z() * 5, 0, 6.3);
    x.fill();
  }
  const karte = textur(c, { wiederholen: true });
  const mat = beweglich(new THREE.MeshPhysicalMaterial({ map: karte, bumpMap: karte, bumpScale: 2, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 }));
  const napf = beweglich(new THREE.MeshStandardMaterial({ color: a.farben[2], roughness: 0.5 }));
  const m = new THREE.SphereGeometry(1, 28, 20), p = m.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), eng = px < 0 ? 1 + px * 0.28 : 1;
    p.setXYZ(i, px * 0.2 + 0.3, p.getY(i) * 0.135 * eng + px * 0.02, p.getZ(i) * 0.125 * eng);
  }
  m.computeVertexNormals();
  dazu(m, mat);
  dazu(new THREE.SphereGeometry(0.095, 18, 12).translate(0.1, -0.01, 0), mat);
  for (let i = 0; i < 8; i++) {
    const w = ((i + 0.5) / 8) * Math.PI * 2, cy = Math.cos(w), cz = Math.sin(w);
    const k = new THREE.CatmullRomCurve3(
      [0, 0.15, 0.35, 0.6, 0.8, 1].map((t) => {
        const r = 0.05 + Math.sin(t * 2.2) * 0.14, d = w + Math.sin(t * 4 + i) * 0.35 * t;
        return new THREE.Vector3(0.08 - t * 0.6, Math.cos(d) * r - 0.01, Math.sin(d) * r);
      }),
    );
    const t = new THREE.TubeGeometry(k, 34, 0.034, 9), q = t.attributes.position;
    for (let r = 0; r <= 34; r++) {
      const s = r / 34, o = k.getPointAt(s), duenn = 1 - s * 0.9;
      for (let j = 0; j <= 9; j++) {
        const n = r * 10 + j;
        q.setXYZ(n, o.x + (q.getX(n) - o.x) * duenn, o.y + (q.getY(n) - o.y) * duenn, o.z + (q.getZ(n) - o.z) * duenn);
      }
      if (r > 2 && r % 2) {
        const nf = new THREE.SphereGeometry(0.012 * duenn, 6, 4).translate(o.x, o.y - cy * 0.029 * duenn, o.z - cz * 0.029 * duenn);
        dazu(nf, napf);
      }
    }
    t.computeVertexNormals();
    dazu(t, mat);
  }
  const auge = new THREE.MeshPhysicalMaterial({ color: '#d8a846', roughness: 0.1, clearcoat: 1 });
  const pupille = new THREE.MeshBasicMaterial({ color: '#060504' });
  for (const s of [1, -1]) {
    dazu(new THREE.SphereGeometry(0.026, 14, 10).translate(0.12, 0.065, s * 0.07), auge);
    dazu(new THREE.SphereGeometry(0.012, 10, 8).scale(1.6, 0.5, 0.7).translate(0.122, 0.072, s * 0.091), pupille);
  }
}

export function entsorgen(objekt) {
  objekt.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat().filter(Boolean)) {
      if (m.map && m.map !== haut) m.map.dispose();
      m.bumpMap?.dispose();
      m.dispose();
    }
  });
}
