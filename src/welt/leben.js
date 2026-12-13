// Leben in der Gegend: Vögel und Möwen am Himmel, springende Fische, nachts Glühwürmchen.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function vogelGeometrie() {
  // Körper und zwei Flügel; die Flügel schlagen im Shader
  const p = [0, 0, -0.18, 0, 0.02, 0.2, 0, -0.02, 0.2, 0, 0, -0.05, -0.55, 0.02, 0.05, 0, 0, 0.12, 0, 0, -0.05, 0.55, 0.02, 0.05, 0, 0, 0.12];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

export class Leben {
  constructor(szene) {
    this.szene = szene;
    this.zeit = { value: 0 };
    this.gruppe = new THREE.Group();
    szene.add(this.gruppe);
  }

  /** Neu für eine Gegend: art teich, fluss, meer oder hochsee. */
  bauen(art, mitte) {
    this.weg();
    this.art = art;
    this.mitte = mitte;
    const meer = art === 'meer' || art === 'hochsee';
    // --- Vögel: ein Schwarm kreist weit draußen, schlägt mit den Flügeln ---
    const N = meer ? 6 : 5;
    const mat = new THREE.MeshLambertMaterial({ color: meer ? '#eef0ee' : '#2a2724', side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      s.uniforms.zeit = this.zeit;
      s.vertexShader = `uniform float zeit;\n${s.vertexShader}`.replace(
        '#include <begin_vertex>',
        `vec3 transformed = position; float f = sin(zeit * ${meer ? '7.0' : '11.0'} + float(gl_InstanceID) * 1.7);
         transformed.y += f * abs(position.x) * 0.55;`,
      );
    };
    this.voegel = new THREE.InstancedMesh(vogelGeometrie(), mat, N);
    this.voegel.frustumCulled = false;
    this.vogelDaten = Array.from({ length: N }, (_, i) => ({ r: 14 + i * 3 + Math.random() * 6, h: 9 + Math.random() * 8, w: Math.random() * 6.28, v: (0.09 + Math.random() * 0.05) * (i % 2 ? 1 : -1), s: meer ? 2.2 : 1.6 }));
    this.gruppe.add(this.voegel);

    // --- Springende Fische: kurz ein silberner Rücken in der Ferne ---
    this.springer = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8).scale(0.28, 0.08, 0.06), new THREE.MeshStandardMaterial({ color: '#c9d0cf', metalness: 0.6, roughness: 0.3 }));
    this.springer.visible = false;
    this.sprungUhr = 6 + Math.random() * 10;
    this.gruppe.add(this.springer);

    // --- Glühwürmchen am Ufer, nur nachts ---
    const n = art === 'teich' || art === 'fluss' ? 70 : 0;
    const p = new Float32Array(n * 3);
    this.gluehDaten = Array.from({ length: n }, () => [mitte.x + (Math.random() - 0.5) * 40, 0.6 + Math.random() * 1.6, mitte.z - 4 + Math.random() * 14, Math.random() * 6.28]);
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d'), v = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    v.addColorStop(0, 'rgba(255,255,200,1)');
    v.addColorStop(0.3, 'rgba(220,255,120,0.6)');
    v.addColorStop(1, 'rgba(180,255,80,0)');
    x.fillStyle = v;
    x.fillRect(0, 0, 32, 32);
    this.glueh = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)), new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 0.38, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.glueh.frustumCulled = false;
    this.gruppe.add(this.glueh);
  }

  weg() {
    this.gruppe.traverse((o) => {
      if (o === this.gruppe) return;
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
    });
    this.gruppe.clear();
  }

  /** wasser.hoehe(x, z, t), spritzen(ort, menge, wucht) und tief(x, z) kommen aus der Welt. */
  schritt(dt, zeit, { nacht, regen }, welt) {
    if (!this.voegel) return;
    this.zeit.value = zeit;
    const o = new THREE.Object3D(), m = this.mitte;
    // Bei Regen und nachts fliegen keine Vögel
    const da = (1 - nacht) * (1 - Math.min(1, regen * 1.5));
    this.vogelDaten.forEach((d, i) => {
      d.w += d.v * dt;
      // Sie kreisen über dem Wasser vor dem Platz
      const x = m.x + Math.sin(m.w) * 32 + Math.sin(d.w) * d.r, z = m.z - Math.cos(m.w) * 32 + Math.cos(d.w) * d.r * 0.6;
      o.position.set(x, d.h + Math.sin(zeit * 0.4 + i) * 1.5, z);
      o.rotation.set(0, d.w + (d.v > 0 ? Math.PI / 2 : -Math.PI / 2), Math.sin(zeit * 0.5 + i) * 0.2);
      o.scale.setScalar(da > 0.2 ? d.s : 0.0001);
      o.updateMatrix();
      this.voegel.setMatrixAt(i, o.matrix);
    });
    this.voegel.instanceMatrix.needsUpdate = true;

    // Springender Fisch
    const s = this.springer;
    if (!s.visible && (this.sprungUhr -= dt) <= 0) {
      this.sprungUhr = 8 + Math.random() * 16;
      const w = (Math.random() - 0.5) * 2, d = 14 + Math.random() * 22;
      const x = m.x + Math.sin(w + m.w) * d, z = m.z - Math.cos(w + m.w) * d;
      if (welt.tief(x, z)) {
        this.sprung = { t: 0, x, z, r: Math.random() * 6.28, hoch: 0.5 + Math.random() * 0.5 };
        s.visible = true;
        welt.spritzen(V(x, 0, z), 10, 0.5);
      }
    }
    if (s.visible) {
      const p = (this.sprung.t += dt / 0.7);
      s.position.set(this.sprung.x + Math.cos(this.sprung.r) * p * 0.8, Math.sin(p * Math.PI) * this.sprung.hoch, this.sprung.z + Math.sin(this.sprung.r) * p * 0.8);
      s.rotation.set(0, -this.sprung.r, Math.cos(p * Math.PI) * 0.9);
      if (p >= 1) {
        s.visible = false;
        welt.spritzen(V(s.position.x, 0, s.position.z), 14, 0.6);
      }
    }

    // Glühwürmchen
    const g = this.glueh.geometry.attributes.position;
    this.glueh.visible = nacht > 0.3 && regen < 0.3;
    if (this.glueh.visible) {
      this.gluehDaten.forEach(([x, y, z, ph], i) => g.setXYZ(i, x + Math.sin(zeit * 0.3 + ph) * 1.2, y + Math.sin(zeit * 0.8 + ph * 2) * 0.3, z + Math.cos(zeit * 0.25 + ph) * 1.2));
      g.needsUpdate = true;
      this.glueh.material.opacity = (nacht - 0.3) * 1.4 * (0.6 + 0.4 * Math.sin(zeit * 2.3));
    }
  }
}
