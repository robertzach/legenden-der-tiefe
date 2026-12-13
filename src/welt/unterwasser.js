// Unterwasserbild beim Biss: Der Fisch kommt aus dem trüben Wasser, nähert sich dem Köder und packt zu.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fische } from '../regeln.js';
import { entsorgen, fischModell } from './fisch.js';
import { koeder } from './geraet.js';
import { bodenTextur, fbm, steinTextur, zufallVon } from './texturen.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const glatt = THREE.MathUtils.smoothstep;
const FARBEN = {
  teich: { oben: '#8fa85c', mitte: '#3d5a37', unten: '#16251a', boden: '#6d6142', dicht: 0.2 },
  fluss: { oben: '#a5d0bd', mitte: '#3d7a70', unten: '#143733', boden: '#8d8a78', dicht: 0.16 },
  meer: { oben: '#8fdcea', mitte: '#1f7f9e', unten: '#07364f', boden: '#c9b98f', dicht: 0.12 },
  hochsee: { oben: '#6db9e6', mitte: '#12568c', unten: '#03182f', boden: null, dicht: 0.1 },
};
const MAUL = V(0.35, 0.05, 0); // hier hängt der Köder

export class Unterwasser {
  constructor(umgebung) {
    this.szene = new THREE.Scene();
    this.szene.environment = umgebung;
    this.szene.fog = new THREE.FogExp2(0xffffff, 0.15);
    this.kamera = new THREE.PerspectiveCamera(38, 1.6, 0.05, 60);
    this.sonne = new THREE.DirectionalLight('#f2fff6', 2.2);
    this.sonne.position.set(0.6, 4, 2.2);
    this.himmel = new THREE.HemisphereLight('#ffffff', '#223322', 1);
    this.szene.add(this.sonne, this.himmel);
    this.u = { oben: { value: new THREE.Color() }, mitte: { value: new THREE.Color() }, unten: { value: new THREE.Color() }, zeit: { value: 0 } };
    this.#hintergrund();
    this.#teilchen();
    this.schnur = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 3), 3)), new THREE.LineBasicMaterial({ color: '#eef3ea', transparent: true, opacity: 0.7, fog: false }));
    this.schnur.frustumCulled = false;
    this.szene.add(this.schnur);

    // Das Bild wird zuerst in eine Textur gezeichnet und dann mit runden Ecken eingeblendet.
    this.ziel = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    this.flaeche = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        uniforms: { bild: { value: this.ziel.texture }, groesse: { value: new THREE.Vector2() }, deckung: { value: 0 } },
        vertexShader: 'varying vec2 p; void main(){ p = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `uniform sampler2D bild; uniform vec2 groesse; uniform float deckung; varying vec2 p;
          void main(){
            vec2 q = abs(p-0.5)*groesse - groesse*0.5 + 20.0;
            float d = length(max(q,0.0)) + min(max(q.x,q.y),0.0) - 20.0;
            vec3 f = texture2D(bild,p).rgb;
            f *= 1.0 - 0.45*smoothstep(0.35,0.75,length(p-0.5));
            gl_FragColor = vec4(f,1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.95,0.945,0.905), smoothstep(-4.5,-3.5,d));
            gl_FragColor.a = deckung*smoothstep(0.5,-0.5,d);
          }`,
      }),
    );
    this.rahmen = new THREE.Scene();
    this.rahmen.add(this.flaeche);
    this.bildkamera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    this.phase = null;
    this.sichtbar = 0;
    this.zeit = 0;
  }

  #hintergrund() {
    const k = new THREE.Mesh(
      new THREE.SphereGeometry(40, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: this.u,
        vertexShader: 'varying vec3 r; void main(){ r = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `uniform vec3 oben, mitte, unten; uniform float zeit; varying vec3 r;
          void main(){
            vec3 d = normalize(r);
            vec3 f = mix(mitte, unten, smoothstep(0.0,-0.5,d.y));
            f = mix(f, oben, smoothstep(0.02,0.42,d.y));
            // Lichtstrahlen von oben
            float w = d.x/(1.25-d.y) ;
            float s = sin(w*19.0+zeit*0.35)*sin(w*31.0-zeit*0.23)*0.5+0.5;
            f += oben*pow(s,3.0)*0.35*smoothstep(-0.28,0.35,d.y);
            gl_FragColor = vec4(f,1.0);
          }`,
      }),
    );
    k.renderOrder = -5;
    this.szene.add(k);
  }

  #teilchen() {
    const N = 170, p = new Float32Array(N * 3), z = zufallVon(4);
    for (let i = 0; i < N; i++) p.set([(z() - 0.5) * 7, (z() - 0.5) * 4, (z() - 0.5) * 6], i * 3);
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d'), v = x.createRadialGradient(16, 16, 1, 16, 16, 15);
    v.addColorStop(0, 'rgba(255,255,255,1)');
    v.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = v;
    x.fillRect(0, 0, 32, 32);
    const punkt = new THREE.CanvasTexture(c);
    this.staub = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)), new THREE.PointsMaterial({ map: punkt, size: 0.028, transparent: true, opacity: 0.5, depthWrite: false }));
    const b = new Float32Array(60 * 3).fill(-50);
    this.blasen = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(b, 3)), new THREE.PointsMaterial({ map: punkt, size: 0.05, transparent: true, opacity: 0.8, depthWrite: false, color: '#f2fffb' }));
    this.blasen.userData.v = Array.from({ length: 60 }, () => V());
    // Sandwolke beim Zuschnappen
    const sp = new Float32Array(50 * 3).fill(-50);
    this.sand = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3)), new THREE.PointsMaterial({ map: punkt, size: 0.16, transparent: true, opacity: 0, depthWrite: false, color: '#b8a77e' }));
    this.sand.userData.v = Array.from({ length: 50 }, () => V());
    // Ein kleiner Schwarm im Hintergrund
    const klein = new THREE.SphereGeometry(1, 10, 6).scale(0.09, 0.026, 0.018);
    const schwanz = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.08, 0, 0, -0.13, 0.025, 0, -0.13, -0.025, 0], 3));
    schwanz.computeVertexNormals();
    klein.deleteAttribute('uv');
    const form = mergeGeometries([klein.toNonIndexed(), schwanz]);
    this.schwarm = new THREE.InstancedMesh(form, new THREE.MeshStandardMaterial({ color: '#c3cccb', metalness: 0.55, roughness: 0.35, side: THREE.DoubleSide }), 9);
    this.schwarmDaten = Array.from({ length: 9 }, (_, i) => [Math.random() * 6.28, 0.25 + Math.random() * 0.55, -1.9 - Math.random() * 1.1, 0.8 + Math.random() * 0.5, i]);
    this.schwarm.frustumCulled = false;
    this.schreck = 0;
    for (const o of [this.staub, this.blasen, this.sand, this.schwarm]) {
      o.frustumCulled = false;
      this.szene.add(o);
    }
  }

  #boden(art) {
    if (this.art === art) return;
    this.art = art;
    if (this.grund) {
      this.szene.remove(this.grund);
      entsorgen(this.grund);
    }
    this.grund = new THREE.Group();
    this.szene.add(this.grund);
    const f = FARBEN[art];
    if (!f.boden) return;
    const z = zufallVon(art.length * 7);
    const hoehe = (x, zz) => -1.15 + (fbm(x * 0.5 + 20, zz * 0.5 + 20, 3) - 0.5) * 0.5;
    const g = new THREE.PlaneGeometry(26, 20, 50, 40).rotateX(-Math.PI / 2).translate(0, 0, -6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, hoehe(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const karte = bodenTextur();
    karte.repeat.set(7, 5);
    const m = new THREE.MeshStandardMaterial({ map: karte, color: new THREE.Color(f.boden).multiplyScalar(1.5), roughness: 1 });
    m.onBeforeCompile = (s) => {
      s.uniforms.zeit = this.u.zeit;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwo = position;');
      // Tanzende Lichtlinien am Grund
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float zeit; varying vec3 wo;').replace(
        '#include <opaque_fragment>',
        `vec2 q = wo.xz*2.3; q += vec2(sin(q.y*1.3+zeit*0.9), cos(q.x*1.1-zeit*0.8))*0.6;
         float li = pow(1.0-abs(sin(q.x+sin(q.y*0.7+zeit*0.5))*cos(q.y*0.9-zeit*0.4)),6.0);
         outgoingLight *= 0.8+li*0.9;
         #include <opaque_fragment>`,
      );
    };
    this.grund.add(new THREE.Mesh(g, m));
    const st = new THREE.IcosahedronGeometry(1, 2), q = st.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const r = 0.75 + fbm(q.getX(i) * 1.6 + 9, q.getY(i) * 1.6 + q.getZ(i) * 1.3 + 20, 3) * 0.5;
      q.setXYZ(i, q.getX(i) * r, q.getY(i) * r * 0.65, q.getZ(i) * r);
    }
    st.computeVertexNormals();
    const steinStoff = new THREE.MeshStandardMaterial({ map: steinTextur(), roughness: 0.95 });
    for (let i = 0; i < 22; i++) {
      const x = (z() - 0.5) * 12, zz = -0.6 - z() * 8, s = 0.08 + z() ** 3 * 0.55;
      const n = new THREE.Mesh(st, steinStoff);
      n.position.set(x, hoehe(x, zz), zz);
      n.scale.setScalar(s);
      n.rotation.y = z() * 6;
      this.grund.add(n);
    }
    const kraut = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7, color: art === 'meer' ? '#8b8a35' : '#6f9a3c' });
    kraut.onBeforeCompile = (s) => {
      s.uniforms.zeit = this.u.zeit;
      s.vertexShader = `uniform float zeit;\n${s.vertexShader}`.replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.x += sin(zeit*1.1+modelMatrix[3].x*3.0+position.y*2.0)*0.16*position.y*position.y;');
    };
    // Ein Büschel aus schmalen, spitz zulaufenden Blättern
    const halm = mergeGeometries(
      Array.from({ length: 11 }, () => {
        const b = new THREE.PlaneGeometry(1, 1, 1, 8).translate(0, 0.5, 0), o = b.attributes.position;
        const lang = 0.45 + z() * 0.55, breit = 0.03 + z() * 0.03, schief = (z() - 0.5) * 0.5, ox = (z() - 0.5) * 0.22, oz = (z() - 0.5) * 0.22;
        for (let i = 0; i < o.count; i++) {
          const y = o.getY(i);
          o.setXYZ(i, ox + o.getX(i) * breit * (1 - y ** 3) + schief * y * y + Math.sin(y * 7 + ox * 30) * 0.02, y * lang, oz + (z() - 0.5) * 0.004);
        }
        return b;
      }),
    );
    const n = halm.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0.8, 0.6);
    for (let i = 0; i < 26; i++) {
      const x = (z() - 0.5) * 11, zz = -1.3 - z() * 6, n = new THREE.Mesh(halm, kraut);
      n.position.set(x, hoehe(x, zz) - 0.04, zz);
      n.scale.set(1.1, 0.6 + z() * 0.9, 1.1);
      n.rotation.y = (z() - 0.5) * 1.2;
      this.grund.add(n);
    }
  }

  /**
   * Baut den Grund für diesen Platz und zeichnet einmal unsichtbar, damit das Bild beim Biss nicht stockt.
   * Die Vorbilder bleiben erhalten, sonst verwirft die Grafikkarte die fertigen Programme wieder.
   */
  vorbereiten(renderer, platz, haupt, hauptkamera) {
    this.#boden(platz.id === 'meer-hochsee' ? 'hochsee' : platz.gewaesser);
    if (!this.vorbilder) {
      this.vorbilder = new THREE.Group();
      for (const id of ['barsch', 'krake', 'weisser-hai']) this.vorbilder.add(fischModell(fische.find((f) => f.id === id)));
      for (const id of ['wurm', 'mais', 'gummifisch', 'blinker', 'wobbler']) this.vorbilder.add(koeder(id));
      this.szene.add(this.vorbilder);
    }
    this.vorbilder.visible = true;
    this.kamera.position.set(0, 0.1, 4);
    this.kamera.lookAt(0, 0, 0);
    renderer.setRenderTarget(this.ziel);
    renderer.render(this.szene, this.kamera);
    renderer.setRenderTarget(null);
    renderer.compile(this.rahmen, this.bildkamera);
    renderer.compile(this.vorbilder, hauptkamera, haupt);
    this.vorbilder.visible = false;
  }

  /** Der Fisch braucht `dauer` Sekunden bis zum Köder. */
  start({ fisch, modell, laenge, koederId, dauer }) {
    this.weg();
    this.krake = fisch.aussehen.bau === 'krake';
    this.fisch = modell;
    this.mass = THREE.MathUtils.clamp(1.15 + Math.log2(Math.max(0.25, laenge) / 0.25) * 0.28, 1.15, 2.5);
    modell.scale.setScalar(1);
    modell.position.set(0, 0, 0);
    modell.rotation.set(0, 0, 0);
    const kasten = new THREE.Box3().setFromObject(modell);
    // Beim Schwertfisch sitzt das Maul hinter dem Schwert
    this.maul = this.krake ? kasten.min.x * 0.75 : fisch.aussehen.schwert ? 0.47 : kasten.max.x * 0.97;
    modell.scale.setScalar(this.mass);
    this.szene.add(modell);
    this.koeder = koeder(koederId);
    this.koeder.scale.setScalar(0.3);
    this.szene.add(this.koeder);
    this.dauer = Math.max(0.6, dauer);
    this.t = 0;
    this.gestupst = [];
    this.wackel = 0;
    this.schreck = 0;
    this.sand.material.opacity = 0;
    this.seite = Math.random() < 0.5 ? -1 : 1;
    this.phase = 'naht';
  }

  zugebissen() {
    if (this.phase !== 'naht') return;
    this.phase = 'biss';
    this.t = 0;
    this.koeder.visible = false;
    this.schreck = 1;
    this.ruck = 1;
    if (this.grund?.children.length) {
      const sp = this.sand.geometry.attributes.position;
      this.sand.userData.v.forEach((v, i) => {
        const w = Math.random() * 6.28, st = 0.3 + Math.random() * 0.8;
        sp.setXYZ(i, MAUL.x + (Math.random() - 0.5) * 0.4, -1.05, (Math.random() - 0.5) * 0.4);
        v.set(Math.cos(w) * st, 0.25 + Math.random() * 0.5, Math.sin(w) * st * 0.6);
      });
      this.sand.material.opacity = 0.75;
    }
    const p = this.blasen.geometry.attributes.position;
    this.blasen.userData.v.forEach((v, i) => {
      const w = Math.random() * 6.28, s = Math.random() * 0.9;
      p.setXYZ(i, MAUL.x, MAUL.y, MAUL.z + 0.1);
      v.set(Math.cos(w) * s, 0.25 + Math.random() * 0.9, Math.sin(w) * s);
    });
  }

  /** Nicht angeschlagen: Der Fisch spuckt den Köder aus und verschwindet. */
  entkommen() {
    if (this.phase !== 'biss') return;
    this.phase = 'flucht';
    this.t = 0;
    this.koeder.visible = true;
  }

  /** Blendet aus und gibt das Fischmodell zurück, damit der Kampf es weiterverwendet. */
  uebergeben() {
    const f = this.phase ? this.fisch : null;
    if (f) {
      f.removeFromParent();
      this.fisch = null;
    }
    this.weg();
    return f;
  }

  weg() {
    for (const o of [this.fisch, this.koeder]) {
      if (!o) continue;
      o.removeFromParent();
      entsorgen(o);
    }
    this.fisch = this.koeder = this.phase = null;
  }

  schritt(dt, himmel) {
    this.sichtbar = THREE.MathUtils.clamp(this.sichtbar + dt * (this.phase ? 3.5 : -3), 0, 1);
    if (!this.phase) return;
    this.zeit += dt;
    this.t += dt;
    this.u.zeit.value = this.zeit;
    const f = FARBEN[this.art], hell = 0.22 + 0.78 * Math.min(1, himmel.sonnenstaerke / 2.6);
    for (const k of ['oben', 'mitte', 'unten']) this.u[k].value.set(f[k]).multiplyScalar(hell);
    this.szene.fog.color.copy(this.u.mitte.value);
    this.szene.fog.density = f.dicht;
    this.szene.environmentIntensity = 0.35 * hell;
    this.sonne.intensity = 2.6 * hell;
    this.himmel.color.set(f.oben);
    this.himmel.groundColor.set(f.mitte);
    this.himmel.intensity = 1.5 * hell;

    const m = V().copy(MAUL), fi = this.fisch, u = fi.userData.schwimmen;
    let drehung = 0, neigung = 0;
    if (this.phase === 'naht') {
      // Aus der Tiefe heran, den Köder prüfen, zweimal anstupsen, dann zuschnappen
      const q = Math.min(1, this.t / this.dauer);
      const heran = glatt(q, 0, 0.55), schnapp = glatt(q, 0.88, 1) ** 1.5;
      const stups = [0.62, 0.75].reduce((a, s) => a + Math.max(0, 1 - Math.abs(q - s) / 0.035), 0);
      for (const s of [0.62, 0.75])
        if (q >= s && !this.gestupst?.includes(s)) {
          (this.gestupst ??= []).push(s);
          this.wackel = 1;
          this.beimStupsen?.();
        }
      const fern = (1 - heran) * 3.6 + 0.42 * (1 - schnapp) - stups * 0.36;
      m.x -= fern;
      m.z -= (1 - heran) ** 1.4 * 2.6;
      m.y += (1 - heran) * 0.35 * this.seite + Math.sin(this.zeit * 1.6) * 0.03 * (1 - schnapp);
      drehung = -(1 - heran) * 0.55;
      u.zeit.value += dt * (0.7 + schnapp * 3);
      u.staerke.value = 0.05 + schnapp * 0.08;
    } else if (this.phase === 'biss') {
      // Mit dem Köder im Maul rucken und abtauchen
      const r = Math.exp(-this.t * 1.2);
      m.x += Math.sin(this.t * 9) * 0.1 * r - 0.12 * Math.min(1, this.t);
      m.y += -0.22 * Math.min(1, this.t * 1.5) + Math.sin(this.t * 13) * 0.04 * r;
      drehung = Math.sin(this.t * 8) * 0.28 * (0.35 + r);
      neigung = -0.2 * Math.min(1, this.t * 2);
      u.zeit.value += dt * 2.2;
      u.staerke.value = 0.12;
    } else {
      const q = this.t;
      m.x += q * q * 5;
      m.y -= 0.2 + q * 0.4;
      m.z -= q * 1.2;
      drehung = 0.3 * Math.min(1, q * 2);
      neigung = -0.15;
      u.zeit.value += dt * 3;
      u.staerke.value = 0.13;
      if (q > 1.1) return this.weg();
    }
    fi.rotation.set(0, (this.krake ? Math.PI : 0) + drehung, this.krake ? -neigung : neigung);
    fi.position.copy(m).sub(V(this.maul * this.mass, 0, 0).applyEuler(fi.rotation));

    const k = this.koeder;
    this.wackel = Math.max(0, this.wackel - dt * 2.5);
    const w = this.wackel * Math.sin(this.zeit * 38);
    k.position.set(MAUL.x + Math.sin(this.zeit * 1.3) * 0.02 + w * 0.05, MAUL.y + Math.sin(this.zeit * 1.9) * 0.025 - this.wackel * 0.04, 0);
    k.rotation.set(0, Math.sin(this.zeit * 0.8) * 0.5, Math.sin(this.zeit * 1.5) * 0.12 + w * 0.5);
    const ende = this.phase === 'biss' ? m : V(k.position.x, k.position.y + 0.05, 0);
    const p = this.schnur.geometry.attributes.position;
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      p.setXYZ(i, ende.x + (MAUL.x + 0.25 - ende.x) * t + (this.phase === 'biss' ? 0 : Math.sin(t * 3 + this.zeit) * 0.02), ende.y + (2.6 - ende.y) * t, ende.z * (1 - t));
    }
    p.needsUpdate = true;

    const b = this.blasen.geometry.attributes.position;
    this.blasen.userData.v.forEach((v, i) => {
      if (b.getY(i) < -40) return;
      v.x *= 1 - dt * 2;
      v.z *= 1 - dt * 2;
      b.setXYZ(i, b.getX(i) + v.x * dt, b.getY(i) + v.y * dt, b.getZ(i) + v.z * dt);
      if (b.getY(i) > 2) b.setY(i, -50);
    });
    b.needsUpdate = true;
    this.staub.position.set(Math.sin(this.zeit * 0.2) * 0.3, Math.sin(this.zeit * 0.13) * 0.2, 0);
    // Sand sinkt langsam wieder ab
    const sp = this.sand.geometry.attributes.position;
    this.sand.userData.v.forEach((v, i) => {
      v.multiplyScalar(1 - dt * 1.6);
      v.y -= dt * 0.05;
      sp.setXYZ(i, sp.getX(i) + v.x * dt, sp.getY(i) + v.y * dt, sp.getZ(i) + v.z * dt);
    });
    sp.needsUpdate = true;
    this.sand.material.opacity = Math.max(0, this.sand.material.opacity - dt * 0.35);
    // Der Schwarm zieht seine Kreise und stiebt beim Zuschnappen davon
    this.schreck = Math.max(0, this.schreck - dt * 0.4);
    const o = new THREE.Object3D();
    this.schwarmDaten.forEach(([ph, y, z, v, i]) => {
      const a = ph + this.zeit * v * (0.35 + this.schreck * 2.5);
      const flucht = (1 - this.schreck) ** 0.3 < 1 ? this.schreck : 0;
      o.position.set(Math.sin(a) * (1.8 + flucht * 3) - 0.4, y + Math.sin(a * 2 + i) * 0.08 + flucht * 0.5, z + Math.cos(a) * 0.6 - flucht * 2);
      o.rotation.set(0, -a + (v > 0 ? Math.PI : 0) + Math.PI / 2, Math.sin(this.zeit * 9 + i) * 0.1);
      o.updateMatrix();
      this.schwarm.setMatrixAt(i, o.matrix);
    });
    this.schwarm.instanceMatrix.needsUpdate = true;
    this.ruck = Math.max(0, (this.ruck ?? 0) - dt * 3);
    // Große Fische aus größerem Abstand, damit man sie ganz sieht
    const weit = 2.45 + (this.mass - 1.15) * 1.3;
    this.kamera.position.set(-this.mass * 0.28 + Math.sin(this.zeit * 0.5) * 0.06, 0.12, weit);
    this.kamera.lookAt(-this.mass * 0.28 + 0.1, 0.02, 0);
    // Beim Zuschnappen wackelt das Bild kurz
    if (this.ruck) this.kamera.position.add(V(Math.sin(this.zeit * 61) * 0.05, Math.sin(this.zeit * 47) * 0.04, 0).multiplyScalar(this.ruck));
  }

  /** b, h: Größe des Bildschirms in CSS-Pixeln. */
  zeichnen(renderer, b, h) {
    if (!this.sichtbar) return;
    const hoch = h > b;
    const breite = hoch ? b - 24 : Math.min(b * 0.5, h * 1.02), hoehe = breite * (hoch ? 0.62 : 0.6);
    const x = hoch ? 12 : Math.max(12, b * 0.03), y = hoch ? 124 : 68;
    if (this.phase) {
      const d = Math.min(renderer.getPixelRatio(), 1.5), w = Math.round(breite * d), v = Math.round(hoehe * d);
      if (this.ziel.width !== w || this.ziel.height !== v) this.ziel.setSize(w, v);
      this.kamera.aspect = breite / hoehe;
      this.kamera.updateProjectionMatrix();
      renderer.setRenderTarget(this.ziel);
      renderer.render(this.szene, this.kamera);
      renderer.setRenderTarget(null);
    }
    const e = 1 - (1 - this.sichtbar) ** 3, s = 0.85 + e * 0.15;
    Object.assign(this.bildkamera, { right: b, top: h });
    this.bildkamera.updateProjectionMatrix();
    this.flaeche.position.set(x + breite / 2, h - y - hoehe / 2, 0);
    this.flaeche.scale.set(breite * s, hoehe * s, 1);
    this.flaeche.material.uniforms.groesse.value.set(breite * s, hoehe * s);
    this.flaeche.material.uniforms.deckung.value = e;
    renderer.autoClear = false;
    renderer.render(this.rahmen, this.bildkamera);
    renderer.autoClear = true;
  }
}
