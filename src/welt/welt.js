// Verbindet Himmel, Landschaft, Wasser, Rute und Fisch zur sichtbaren Welt.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gehen, lenken, schnurHoehen, wasserweite, ziehen, zugkraft } from '../bewegung.js';
import { platzNachId, fische, konfig, laengeCm } from '../regeln.js';
import { entsorgen, fischModell } from './fisch.js';
import * as geraet from './geraet.js';
import { Himmel } from './himmel.js';
import { WIND, baueWelt, landschaftEntsorgen, stegBei, stegKante, weltVon } from './landschaft.js';
import { Leben } from './leben.js';
import { Unterwasser } from './unterwasser.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const daempfen = THREE.MathUtils.damp;
const AUGE = { null: 2.05, ruderboot: 1.35, motorboot: 1.85, hochseeboot: 2.75 };
// So nah kommt der Fisch heran: immer vor dem Ende des Stegs oder vor dem Bug.
const NAH = { null: 4.5, ruderboot: 4, motorboot: 4.8, hochseeboot: 6.5 };
const ZIEHRADIUS = { 'teich-mitte': 10, 'fluss-mitte': 9, 'meer-riff': 18, 'meer-hochsee': 25 };
const PUNKTE = 49;
const AUGHOEHE = 1.55;

export class Welt {
  constructor(leinwand) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: leinwand, antialias: true, alpha: true, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.92;
    this.szene = new THREE.Scene();
    this.kamera = new THREE.PerspectiveCamera(55, 1, 0.05, 1200);
    this.kamera.rotation.order = 'YXZ';
    this.szene.add(this.kamera);
    const pm = new THREE.PMREMGenerator(r);
    this.spiegelraum = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.szene.environment = this.spiegelraum;
    this.himmel = new Himmel(this.szene);

    this.pose = geraet.pose();
    this.pose.visible = false;
    this.szene.add(this.pose);
    this.schnur = new THREE.Line(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(PUNKTE * 3), 3)),
      new THREE.LineBasicMaterial({ color: '#f0f3ee', transparent: true, opacity: 0.75 }),
    );
    this.schnur.frustumCulled = false;
    this.szene.add(this.schnur);
    this.#tropfen();
    this.#regenBauen();

    this.unterwasser = new Unterwasser(this.spiegelraum);
    // Stupst der Fisch unten den Köder an, zuckt oben die Pose
    this.unterwasser.beimStupsen = () => this.zupfen(0.3);
    this.leben = new Leben(this.szene);

    this.zeit = 0;
    this.lage = { x: 0, z: 0, w: 0, v: 0 }; // wo der Spieler ist und wohin der Bug zeigt
    this.blick = V(0, 0, -16); // vom Spieler aus gesehen
    this.ziel = V(0, 0, -16); // wo Pose oder Fisch ist, in der Welt
    this.rutenHaltung = { x: 0.1, y: 0.12, biegung: 0.03, seite: 0 };
    this.soll = { x: 0.1, y: 0.12, biegung: 0.03, seite: 0 };
    this.sprung = null;
    this.stufe = 0;
    this.messung = { zeit: 0, bilder: 0 };
    this.groesse();
    addEventListener('resize', () => this.groesse());
    screen.orientation?.addEventListener?.('change', () => setTimeout(() => this.groesse(), 200));
  }

  groesse() {
    const b = innerWidth, h = innerHeight;
    const dichte = Math.min(devicePixelRatio, [2, 1.5, 1.15, 0.85][this.stufe]);
    this.renderer.setPixelRatio(dichte);
    this.renderer.setSize(b, h, false);
    this.kamera.aspect = b / h;
    this.kamera.fov = b > h ? 52 : 68;
    this.kamera.updateProjectionMatrix();
  }

  // --- Ort und Ausrüstung ---

  /** Geht zu einem Platz. ankunft: eigene Stelle am Ufer, etwa beim Aussteigen am Anleger. */
  ort(platzId, ankunft) {
    if (this.platz?.id === platzId && !ankunft) return;
    // Innerhalb derselben Gegend nur hingehen, nicht neu bauen
    const platz = platzNachId[platzId], art = weltVon(platz);
    const neu = this.land?.art !== art;
    if (neu && this.land) {
      this.szene.remove(this.land.gruppe);
      landschaftEntsorgen(this.land);
    }
    if (this.boot) {
      this.szene.remove(this.boot);
      entsorgen(this.boot);
      this.boot = null;
    }
    this.platz = platz;
    if (neu) {
      this.land = baueWelt(art);
      this.land.wasser.spiegelTakt = [2, 2, 3, 4][this.stufe];
      this.szene.add(this.land.gruppe);
    }
    // ankunft.vom: aus diesem Boot am passenden Anleger aussteigen
    const p = (ankunft?.vom ? this.anlegerFuer(ankunft.vom) : ankunft) ?? this.land.plaetze[platzId];
    Object.assign(this.lage, { x: p.x, z: p.z, w: p.w, v: 0 });
    this.bootStart = { x: p.x, z: p.z };
    this.umsehen = 0;
    this.gang = 0;
    this.grundHoehe = null;
    if (this.platz.boot) {
      this.boot = geraet.boot(this.platz.boot);
      if (this.boot.userData.heck) this.boot.userData.heck.visible = false;
      this.szene.add(this.boot);
    }
    if (neu) {
      this.unterwasser.vorbereiten(this.renderer, this.platz, this.szene, this.kamera);
      this.leben.bauen(art, { x: p.x, z: p.z, w: p.w });
    }
    this.einholen();
  }

  /** Der Uferplatz, dem man am nächsten ist; im Boot der Bootsplatz. */
  naechsterPlatz() {
    if (this.boot) return this.platz.id;
    let bester = this.platz.id, weit = Infinity;
    for (const [id, p] of Object.entries(this.land.plaetze))
      if (p.art === 'ufer' && Math.hypot(p.x - this.lage.x, p.z - this.lage.z) < weit) [bester, weit] = [id, Math.hypot(p.x - this.lage.x, p.z - this.lage.z)];
    return bester;
  }

  /** Steht man an einem Anleger? Dann kann man einsteigen. */
  anlegerHier() {
    if (this.boot) return null;
    return this.land.anleger.find((a) => Math.hypot(a.x - this.lage.x, a.z - this.lage.z) < 4.5) ?? null;
  }

  /** Der Anleger, an dem das Boot dieses Platzes liegt, zum Aussteigen. */
  anlegerFuer(platzId) {
    return this.land.anleger.find((a) => Object.values(a.boote).includes(platzId)) ?? null;
  }

  ausruesten({ rute, rolle, schnur }) {
    const k = `${rute}/${rolle}/${schnur}`;
    if (this.geraetKennung === k) return;
    this.geraetKennung = k;
    if (this.rute) {
      this.kamera.remove(this.rute.gruppe);
      entsorgen(this.rute.gruppe);
    }
    this.rute = new geraet.Rute(rute, rolle);
    this.kamera.add(this.rute.gruppe);
    this.schnur.material.color.set(konfig.ausruestung.schnur.find((s) => s.id === schnur).farbe);
  }

  // --- Umrechnen zwischen Spieler und Welt ---

  inWelt(x, z, ziel = V()) {
    const { lage: l } = this, c = Math.cos(l.w), s = Math.sin(l.w);
    return ziel.set(l.x + x * c - z * s, 0, l.z + x * s + z * c);
  }

  vomSpieler(p) {
    const { lage: l } = this, c = Math.cos(l.w), s = Math.sin(l.w), x = p.x - l.x, z = p.z - l.z;
    return V(x * c + z * s, p.y, -x * s + z * c);
  }

  #tief = (x, z) => this.land.hoehe(x, z) < -0.9 && !stegBei(this.land.stege, x, z, 0.6);

  /** Bodenhöhe am Ufer: Bretter des Stegs oder Gelände. */
  boden(x, z) {
    return stegBei(this.land.stege, x, z)?.hoehe ?? this.land.hoehe(x, z);
  }

  /** Darf man am Ufer hier stehen? Trocken, nicht zu steil, nicht in Steinen oder Bänken, nicht zu weit weg. */
  #begehbar = (x, z) => {
    const { land } = this;
    if (!land.nahAmWeg(x, z)) return false;
    if (land.hindernisse.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + 0.3)) return false;
    if (stegBei(land.stege, x, z, -0.15)) return true;
    // Neben dem Steg: nur auf trockenem Land, nicht in die Pfosten
    if (stegKante(land.stege, x, z) > (stegBei(land.stege, x, z, 0.4)?.hoehe ?? 0) + 0.2) return false;
    const y = this.land.hoehe(x, z);
    return y > 0.08 && y < 3 && Math.hypot(this.land.hoehe(x + 0.5, z) - y, this.land.hoehe(x, z + 0.5) - y) < 0.4;
  };

  /** Gehen und Umsehen vor dem Auswerfen. Am Ufer geht man herum, im Boot dreht man nur den Blick. */
  bewegen(dt, steuer) {
    if (this.boot) {
      this.umsehen = THREE.MathUtils.clamp(this.umsehen + steuer.dreh * 1.9 * dt, -1.6, 1.6);
      return;
    }
    if (gehen(this.lage, steuer, dt, this.#begehbar)) this.gang += dt * Math.abs(steuer.vor) * 9;
  }

  /** Blick um `winkel` drehen, etwa durch Wischen. */
  drehen(winkel) {
    if (this.boot) this.umsehen = THREE.MathUtils.clamp(this.umsehen + winkel, -1.6, 1.6);
    else this.lage.w += winkel;
  }

  // --- Ablauf des Angelns ---

  #weg(w, d) {
    const p = this.inWelt(Math.sin(w) * d, -Math.cos(w) * d);
    return [p.x, p.z];
  }

  /** Wirft zur Seite `seite` (-1..1) in `weite` Metern. Liefert die Flugdauer, oder null, wenn dort Land ist. */
  werfen(weite, seite) {
    const w = this.umsehen + seite * 0.42, { lage } = this;
    const min = NAH[this.platz.boot] + 2;
    const d = wasserweite(lage.x, lage.z, lage.w + w, min, weite, this.#tief);
    if (!this.#tief(...this.#weg(w, d))) return null; // dort ist kein Wasser
    this.inWelt(Math.sin(w) * d, -Math.cos(w) * d, this.ziel);
    this.wurf = { t: 0, dauer: 1.15, von: null };
    this.ausgeworfen = true;
    this.pose.visible = false;
    this.versunken = 0;
    return 0.45 + this.wurf.dauer;
  }

  /** Der Fisch hat gebissen: Die Pose wird unter Wasser und zur Seite gezogen, die Schnur spannt sich. */
  biss() {
    this.bissZug = { t: 0, w: Math.random() * 6.28 };
    this.zupfen(1);
  }

  zupfen(staerke) {
    this.versunken = staerke;
    this.land.wasser.ring(this.pose.position.x, this.pose.position.z, 0.35 + staerke * 0.8);
  }

  spritzen(ort, menge = 30, wucht = 1, ring = true) {
    const t = this.tropfen, p = t.geometry.attributes.position;
    for (let i = 0; i < menge; i++) {
      const k = t.userData.naechster++ % p.count, w = Math.random() * 6.28, s = Math.random() * wucht;
      p.setXYZ(k, ort.x + Math.cos(w) * 0.1, 0.02, ort.z + Math.sin(w) * 0.1);
      t.userData.v[k].set(Math.cos(w) * s * 1.3, (1.2 + Math.random() * 2.6) * wucht, Math.sin(w) * s * 1.3);
    }
    if (ring) this.land.wasser.ring(ort.x, ort.z, 0.5 + wucht * 0.6);
  }

  kampfStart(fisch, kg) {
    const modell = this.unterwasser.uebergeben();
    this.#fischWeg();
    this.fisch = modell ?? fischModell(fisch);
    this.fisch.rotation.set(0, 0, 0);
    this.fischKg = kg;
    this.fisch.userData.laenge = laengeCm(fisch, kg) / 100;
    this.fisch.userData.springt = fisch.aussehen.springt;
    this.fisch.scale.setScalar(Math.max(0.55, this.fisch.userData.laenge));
    this.szene.add(this.fisch);
    const { lage } = this;
    this.kampfWinkel = Math.atan2(this.ziel.x - lage.x, lage.z - this.ziel.z);
    this.kampfWeite = Math.hypot(this.ziel.x - lage.x, this.ziel.z - lage.z);
    this.pose.visible = false;
    this.sprung = null;
    this.kaempft = true;
    this.schwimmZeit = 0;
    this.fischWeite = this.kampfWeite;
  }

  /** Zeigt unter Wasser, wie der Fisch in `dauer` Sekunden zum Köder kommt. */
  fischNaht(fisch, kg, koederId, dauer) {
    this.unterwasser.start({ fisch, modell: fischModell(fisch), laenge: laengeCm(fisch, kg) / 100, koederId, dauer });
  }

  kampfBild(dt, kampf, kurbelt) {
    this.kampfZug = kampf.zug;
    this.bissZug = null;
    const anteil = kampf.distanz / kampf.start;
    this.schwimmZeit += dt * (kampf.flucht ? 1.9 : 0.8);
    const { lage, platz } = this;
    if (platz.boot) {
      const versatz = { x: lage.x - this.bootStart.x, z: lage.z - this.bootStart.z };
      this.kampfWinkel = lenken(this.kampfWinkel, versatz, ZIEHRADIUS[platz.id], dt);
      ziehen(lage, this.kampfWinkel, zugkraft(this.fischKg, platz.boot, kampf.flucht, kampf.spannung), this.#tief, dt);
    }
    const w = this.kampfWinkel + Math.sin(this.schwimmZeit * 0.9) * 0.34 * Math.min(1, anteil + 0.25) + Math.sin(this.schwimmZeit * 0.37) * 0.15;
    const nah = NAH[platz.boot] + (platz.boot ? this.fisch.userData.laenge * 0.4 : 0);
    const soll = wasserweite(lage.x, lage.z, w, nah, nah + Math.max(0, this.kampfWeite - nah) * Math.min(1.35, anteil), this.#tief);
    const sanft = daempfen(this.fischWeite, soll, 5, dt);
    const weite = (this.fischWeite = wasserweite(lage.x, lage.z, w, Math.min(nah, sanft), sanft, (x, z) => this.land.hoehe(x, z) < -0.25));
    const alt = this.ziel.clone();
    this.ziel.set(lage.x + Math.sin(w) * weite, 0, lage.z - Math.cos(w) * weite);
    if (this.land.hoehe(this.ziel.x, this.ziel.z) > -0.25) {
      // In dieser Richtung ist Land: Der Fisch bleibt, wo er war, und schwimmt dorthin zurück
      this.ziel.copy(alt);
      this.fischWeite = Math.hypot(alt.x - lage.x, alt.z - lage.z);
      const zurueck = Math.atan2(alt.x - lage.x, lage.z - alt.z);
      this.kampfWinkel += THREE.MathUtils.euclideanModulo(zurueck - w + Math.PI, 2 * Math.PI) - Math.PI;
    }
    // Kleine Fische in der Ferne größer zeichnen, sonst sieht man sie am Handy nicht.
    const f = this.fisch;
    f.scale.setScalar(Math.max(0.6, f.userData.laenge) * (1 + (Math.max(0, weite - 3) * 0.07) / Math.max(1, f.userData.laenge)));
    const l = f.scale.x;
    this.spur = (this.spur ?? 0) - dt;
    if (this.spur <= 0 && !this.sprung) {
      this.spur = kampf.flucht ? 0.35 : 0.8;
      this.land.wasser.ring(this.ziel.x, this.ziel.z, 0.5 + Math.min(1, l * 0.3));
    }
    const weg = this.ziel.clone().sub(alt);
    const richtung = Math.atan2(-weg.z, weg.x) + (weg.x > 0 ? 0.25 : -0.25) * (kurbelt ? 1 : 0);
    const diff = THREE.MathUtils.euclideanModulo(richtung - f.rotation.y + Math.PI, 2 * Math.PI) - Math.PI;
    f.rotation.y += diff * Math.min(1, dt * 4);
    const u = f.userData.schwimmen;
    u.zeit.value += dt * (kampf.flucht ? 2 : 1);
    u.staerke.value = kampf.flucht ? 0.11 : 0.06;
    let y = this.land.wasser.hoehe(this.ziel.x, this.ziel.z, this.zeit) - l * (kampf.flucht ? 0.01 : 0.045) + Math.sin(this.zeit * 3) * 0.02 * l;
    f.rotation.z = 0;
    if (this.sprung) {
      this.sprung.t += dt / this.sprung.dauer;
      const t = this.sprung.t;
      y += Math.sin(t * Math.PI) * this.sprung.hoch;
      f.rotation.z = Math.cos(t * Math.PI) * 0.9;
      if (t >= 1) {
        this.sprung = null;
        this.spritzen(this.ziel, 60, 1.2 + Math.min(1.2, l * 0.3));
      }
    }
    f.position.set(this.ziel.x, y, this.ziel.z);
    if (!this.sprung && Math.random() < dt * (kampf.flucht ? 9 : 2.5)) this.spritzen(this.ziel, kampf.flucht ? 16 : 6, 0.5 + Math.min(1, l * 0.25));
    this.soll.biegung = 0.12 + kampf.spannung * 0.75 + kampf.zug * 0.15;
    this.soll.seite = THREE.MathUtils.clamp(this.vomSpieler(this.ziel).x / weite, -0.5, 0.5) * kampf.spannung;
    this.soll.x = 0.2;
    this.soll.y = 0.5 + (kurbelt ? 0.06 : -0.05);
    if (kurbelt) this.rute.drehen(dt * 13);
    else if (kampf.flucht) this.rute.rolle.userData.spule.rotation.z -= dt * 25;
  }

  springen() {
    if (this.sprung) return;
    const l = this.fisch.scale.x, hoch = (this.fisch.userData.springt ? 1.15 : 0.55) * Math.min(1.5, 0.5 + l * 0.45);
    this.sprung = { t: 0, dauer: 0.55 + hoch * 0.35, hoch };
    this.spritzen(this.ziel, 45, 1 + Math.min(1, l * 0.3));
  }

  /** Zeigt den gefangenen Fisch groß vor der Kamera. */
  zeigen() {
    this.kaempft = false;
    this.szene.remove(this.fisch);
    this.kamera.add(this.fisch);
    this.gezeigt = { t: 0 };
    this.ausgeworfen = false;
    this.ruhig();
  }

  /** Der Fisch zieht einen vom Steg oder über die Bordwand. */
  reinfallen() {
    this.sturz = { t: 0, gespritzt: false };
  }

  einholen() {
    this.sturz = null;
    this.bissZug = null;
    this.unterwasser.weg();
    this.#fischWeg();
    this.ausgeworfen = false;
    this.pose.visible = false;
    this.wurf = null;
    this.inWelt(0, -16, this.ziel);
    this.ruhig();
  }

  ruhig() {
    Object.assign(this.soll, { x: 0.1, y: 0.12, biegung: 0.03, seite: 0 });
  }

  #fischWeg() {
    if (!this.fisch) return;
    this.fisch.removeFromParent();
    entsorgen(this.fisch);
    this.fisch = this.gezeigt = null;
    this.kaempft = false;
  }

  // --- Jedes Bild ---

  schritt(dt, { stunde, wolken, regen }) {
    this.zeit += dt;
    const { himmel, kamera, land } = this;
    himmel.setze(stunde, wolken, regen, this.zeit);
    this.szene.environmentIntensity = 0.12 + Math.min(1, himmel.sonnenstaerke / 3.3) * 0.4;
    land.wasser.schritt(dt, this.zeit, himmel, regen);
    WIND.value = this.zeit * (1 + regen * 0.8 + wolken * 0.3);
    this.leben.schritt(dt, this.zeit, { nacht: himmel.nacht, regen }, { tief: this.#tief, spritzen: (o, n, w) => this.spritzen(o, n, w) });

    // Kamera: schaut sanft zu Pose oder Fisch, schaukelt im Boot mit
    const auge = AUGE[this.platz.boot];
    const { lage } = this;
    let h = 0, kipp = 0, roll = 0;
    if (this.boot) {
      if (!this.kaempft) {
        // Nach dem Kampf gleitet das Boot aus
        lage.v = daempfen(lage.v, 0, 1.2, dt);
        const x = lage.x + Math.sin(lage.w) * lage.v * dt, z = lage.z - Math.cos(lage.w) * lage.v * dt;
        if (!this.ausgeworfen && this.#tief(x, z)) Object.assign(lage, { x, z });
      }
      const welle = (x, z) => {
        const p = this.inWelt(x, z);
        return land.wasser.hoehe(p.x, p.z, this.zeit);
      };
      h = welle(0, 0);
      kipp = welle(0, -1.5) - welle(0, 1.5);
      roll = welle(1.5, 0) - welle(-1.5, 0);
      // Der Zug drückt den Bug nach unten und legt das Boot zum Fisch
      this.zug = daempfen(this.zug ?? 0, this.kaempft ? lage.v : 0, 2.5, dt);
      const quer = this.kaempft ? THREE.MathUtils.clamp(this.vomSpieler(this.ziel).x / 10, -1, 1) : 0;
      this.neigung = daempfen(this.neigung ?? 0, quer * this.zug * 0.035, 2, dt);
      this.boot.position.set(lage.x, h * 0.7, lage.z);
      this.boot.rotation.set(kipp * 0.22 - this.zug * 0.018, -lage.w, roll * 0.22 - this.neigung, 'YXZ');
      this.#bugwelle(dt);
    }
    // Im Kampf und beim Fang schaut man wieder nach vorn zum Fisch
    if (this.kaempft || this.gezeigt) this.umsehen = daempfen(this.umsehen, 0, 1.5, dt);
    if (!this.ausgeworfen) this.inWelt(Math.sin(this.umsehen) * 16, -Math.cos(this.umsehen) * 16, this.ziel);
    this.blick.lerp(this.vomSpieler(this.ziel), 1 - Math.exp(-2.2 * dt));
    this.inWelt(0, this.boot ? 0.35 : 0, kamera.position);
    const grund = this.boot ? 0 : (this.grundHoehe = daempfen(this.grundHoehe ?? 0.55, this.boden(lage.x, lage.z), 10, dt));
    const wippen = this.boot ? 0 : Math.abs(Math.sin(this.gang)) * 0.035;
    kamera.position.y = (this.boot ? auge : grund + AUGHOEHE) + h * 0.75 + wippen + Math.sin(this.zeit * 1.1) * 0.006;
    const weit = Math.hypot(this.blick.x, this.blick.z);
    const rel = THREE.MathUtils.euclideanModulo(Math.atan2(this.blick.x, -this.blick.z) - this.umsehen + Math.PI, 2 * Math.PI) - Math.PI;
    kamera.rotation.y = -lage.w - this.umsehen - rel * (kamera.aspect > 1 ? 0.5 : 0.85);
    kamera.rotation.x = -Math.atan2(kamera.position.y, weit + 8) * (kamera.aspect > 1 ? 0.95 : 1.1) - 0.02 + kipp * 0.04;
    kamera.rotation.z = roll * 0.05 - (this.neigung ?? 0) * 0.5;
    // Der Fisch zieht: nach vorn lehnen, dann hineinstürzen
    this.vorlage = daempfen(this.vorlage ?? 0, this.kaempft ? this.kampfZug ?? 0 : 0, 6, dt);
    const sturz = this.sturz ? Math.min(1, (this.sturz.t += dt) / 0.7) : 0;
    // Erst über Stegende oder Bug hinaus, dann hinunter ins Wasser
    const bis = this.boot ? -this.boot.userData.bug + 1.2 : 2.4;
    const vor = this.vorlage * 0.45 + Math.min(1, sturz * 1.4) ** 1.5 * bis;
    const fallen = THREE.MathUtils.smoothstep(sturz, 0.45, 1);
    if (vor) {
      kamera.position.x += Math.sin(-kamera.rotation.y) * vor;
      kamera.position.z -= Math.cos(-kamera.rotation.y) * vor;
      kamera.position.y -= this.vorlage * 0.12 + fallen * (kamera.position.y + 0.4);
      kamera.rotation.x -= this.vorlage * 0.12 + sturz * 0.9;
      kamera.rotation.z += Math.sin(this.zeit * 30) * this.vorlage * 0.012;
    }
    if (this.sturz && sturz > 0.8 && !this.sturz.gespritzt) {
      this.sturz.gespritzt = true;
      this.spritzen(V(kamera.position.x, 0, kamera.position.z), 90, 1.8);
    }
    this.regenNetz.position.set(lage.x, 0, lage.z);
    this.regenNetz.rotation.y = -lage.w;
    this.unterwasser.schritt(dt, himmel);

    this.#ruteBild(dt);
    kamera.updateMatrixWorld();
    this.#poseBild(dt);
    this.#fischBild(dt);
    this.#schnurBild();
    this.#teilchen(dt, regen);
  }

  /** Spritzer und Wellen am Bug, solange der Fisch zieht. */
  #bugwelle(dt) {
    if (!this.kaempft || this.lage.v < 0.25) return;
    const { bug } = this.boot.userData, v = this.lage.v;
    this.bugUhr = (this.bugUhr ?? 0) - dt;
    if (this.bugUhr <= 0) {
      this.bugUhr = 0.9 / (0.6 + v);
      const p = this.inWelt(0, bug);
      this.land.wasser.ring(p.x, p.z, 0.5 + v * 0.5);
    }
    if (Math.random() < dt * 14 * v) this.spritzen(this.inWelt((Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.3), bug - 0.75 - v * 0.25), 4 + Math.round(v * 4), 0.25 + v * 0.22, false);
  }

  #ruteBild(dt) {
    const a = this.rutenHaltung, s = { ...this.soll };
    if (this.bissZug) s.biegung = 0.32 + Math.max(0, Math.sin(this.zeit * 9)) * 0.12;
    else if (this.ausgeworfen && !this.kaempft) s.biegung = 0.03 + (this.tauch ?? 0) * 0.12;
    if (this.wurf?.t < 1) {
      // Ausholen, dann nach vorne schnellen
      const t = this.wurf.t;
      s.y = t < 0.22 ? 1.5 : 0.02;
      s.biegung = t < 0.22 ? -0.15 : t < 0.35 ? 0.35 : 0.02;
    }
    const k = this.wurf?.t < 1 ? 13 : 6;
    for (const n of ['x', 'y', 'biegung', 'seite']) a[n] = daempfen(a[n], s[n], k, dt);
    const g = this.rute.gruppe, breit = Math.min(1, this.kamera.aspect / 1.5);
    g.position.set(0.16 + breit * 0.17, -0.27, -0.5);
    g.rotation.set(a.y + 0.1 + Math.sin(this.zeit * 1.3) * 0.006, a.x * (0.55 + breit * 0.2), 0);
    g.visible = !this.gezeigt;
    this.rute.biegen(a.biegung + Math.sin(this.zeit * 31) * 0.012 * Math.max(0, a.biegung - 0.5), a.seite * 0.6);
  }

  #poseBild(dt) {
    const p = this.pose, w = this.wurf;
    if (w && w.t < 1) {
      w.t += dt / (0.45 + w.dauer);
      const flug = (w.t * (0.45 + w.dauer) - 0.45) / w.dauer;
      if (flug > 0) {
        w.von ??= this.rute.gruppe.localToWorld(this.rute.spitze.clone());
        p.visible = true;
        p.position.lerpVectors(w.von, this.ziel, Math.min(1, flug));
        p.position.y += Math.sin(Math.min(1, flug) * Math.PI) * 3.4;
        this.rute.rolle.userData.spule.rotation.z -= dt * 30;
      }
      if (w.t >= 1) this.spritzen(this.ziel, 22, 0.75);
    } else if (this.ausgeworfen && !this.kaempft) {
      const y = this.land.wasser.hoehe(this.ziel.x, this.ziel.z, this.zeit);
      this.tauch = daempfen(this.tauch ?? 0, this.versunken ?? 0, 12, dt);
      if (this.versunken < 0.9) this.versunken = daempfen(this.versunken, 0, 3, dt);
      const bz = this.bissZug;
      if (bz && this.versunken > 0.9) {
        // Weggezogen: abtauchen und mit einer kleinen Bugwelle zur Seite
        bz.t += dt;
        this.ziel.x += Math.cos(bz.w) * dt * 0.55;
        this.ziel.z += Math.sin(bz.w) * dt * 0.55;
        if ((bz.welle = (bz.welle ?? 0) - dt) <= 0) {
          bz.welle = 0.22;
          this.land.wasser.ring(this.ziel.x, this.ziel.z, 0.6);
        }
        this.versunken = 1.6;
      }
      p.position.set(this.ziel.x, y + 0.03 - this.tauch * 0.2 * p.scale.x, this.ziel.z);
      p.rotation.set(Math.sin(this.zeit * 1.7) * 0.12, 0, Math.sin(this.zeit * 1.3 + 1) * 0.12 + this.tauch * 0.5);
    }
    // In der Ferne etwas größer, damit die Pose am Handy sichtbar bleibt
    p.scale.setScalar(1 + Math.max(0, p.position.distanceTo(this.kamera.position) - 3) * 0.2);
  }

  #fischBild(dt) {
    if (!this.gezeigt) return;
    const f = this.fisch, t = (this.gezeigt.t += dt);
    const ein = 1 - Math.exp(-t * 3.5), hochkant = this.kamera.aspect < 1;
    // Nah an der Kamera, damit kein Steg und keine Reling davor liegt
    const D = 0.9, breite = 2 * D * Math.tan((this.kamera.fov * Math.PI) / 360) * this.kamera.aspect;
    const gr = breite * (hochkant ? 0.82 : 0.5);
    f.position.set(hochkant ? 0 : -breite * 0.17, D * ((1 - ein) * -0.6 + (hochkant ? 0.14 : 0.01)), -D);
    f.scale.setScalar(gr * 0.94);
    f.rotation.set(0.1, -0.2 + Math.sin(t * 0.7) * 0.7, 0.08 + Math.sin(t * 1.1) * 0.03);
    const u = f.userData.schwimmen;
    u.zeit.value += dt * 0.8;
    u.staerke.value = 0.035;
  }

  #schnurBild() {
    this.schnur.visible = Boolean(this.ausgeworfen) && !this.gezeigt && (this.pose.visible || this.kaempft);
    if (!this.schnur.visible) return;
    const a = this.rute.gruppe.localToWorld(this.rute.spitze.clone());
    const b = this.kaempft ? this.fisch.localToWorld(V(0.5, 0, 0)) : this.pose.position.clone().add(V(0, 0.1, 0));
    const durchhang = this.bissZug ? 0.05 : this.kaempft ? Math.max(0, 0.5 - this.rutenHaltung.biegung) * 0.6 : this.wurf?.t < 1 ? -0.4 : 0.9;
    const hoehen = this.boot
      ? schnurHoehen(this.vomSpieler(a), this.vomSpieler(b), durchhang, (x, z) => this.boot.userData.oberkante(x, z) + this.boot.position.y, PUNKTE - 1)
      : schnurHoehen(a, b, durchhang, (x, z) => stegKante(this.land.stege, x, z), PUNKTE - 1);
    const p = this.schnur.geometry.attributes.position;
    hoehen.forEach((y, i) => {
      const t = i / (PUNKTE - 1);
      p.setXYZ(i, a.x + (b.x - a.x) * t, Math.max(y, t > 0.9 ? -1 : 0.015), a.z + (b.z - a.z) * t);
    });
    p.needsUpdate = true;
  }

  #tropfen() {
    const N = 160;
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).fill(-50), 3));
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d'), v = x.createRadialGradient(16, 16, 1, 16, 16, 15);
    v.addColorStop(0, 'rgba(255,255,255,1)');
    v.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = v;
    x.fillRect(0, 0, 32, 32);
    this.tropfen = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 0.13, transparent: true, opacity: 0.85, depthWrite: false }));
    this.tropfen.frustumCulled = false;
    this.tropfen.userData = { v: Array.from({ length: N }, () => V()), naechster: 0 };
    this.szene.add(this.tropfen);
  }

  #regenBauen() {
    const N = 900, p = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 26, y = Math.random() * 12, z = -Math.random() * 24 + 2;
      p.set([x, y, z, x + 0.03, y + 0.42, z], i * 6);
    }
    this.regenNetz = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { zeit: { value: 0 }, staerke: { value: 0 }, farbe: { value: new THREE.Color() } },
        vertexShader: `uniform float zeit; varying float n; void main(){ vec3 p=position; float o=mod(float(gl_VertexID),2.0)*0.42;
          p.y=mod(position.y-o-zeit*11.0,12.0)+o-0.5; p.x+=0.07*p.y; n=mod(float(gl_VertexID),2.0); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
        fragmentShader: `uniform float staerke; uniform vec3 farbe; varying float n; void main(){ gl_FragColor=vec4(farbe,staerke*(0.1+0.3*n));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.regenNetz.frustumCulled = false;
    this.szene.add(this.regenNetz);
  }

  #teilchen(dt, regen) {
    const p = this.tropfen.geometry.attributes.position, v = this.tropfen.userData.v;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < -1) continue;
      v[i].y -= 9 * dt;
      p.setXYZ(i, p.getX(i) + v[i].x * dt, p.getY(i) + v[i].y * dt, p.getZ(i) + v[i].z * dt);
      if (p.getY(i) < -0.15) p.setY(i, -50);
    }
    p.needsUpdate = true;
    this.tropfen.material.color.copy(this.himmel.horizont).lerp(new THREE.Color(1, 1, 1), 0.35 * (1 - this.himmel.nacht));
    this.regenNetz.visible = regen > 0.02;
    const u = this.regenNetz.material.uniforms;
    u.zeit.value = this.zeit;
    u.staerke.value = regen;
    u.farbe.value.copy(this.himmel.horizont).multiplyScalar(1.3);
  }

  zeichnen(dt) {
    this.renderer.render(this.szene, this.kamera);
    this.unterwasser.zeichnen(this.renderer, innerWidth, innerHeight);
    // Bildrate messen und bei Bedarf die Auflösung senken
    const m = this.messung;
    if (dt > 0.2) return;
    m.zeit += dt;
    m.bilder++;
    if (m.zeit > 2.5) {
      this.bildrate = m.bilder / m.zeit;
      if (this.bildrate < 27 && this.stufe < 3) {
        this.stufe++;
        this.land.wasser.spiegelTakt = [2, 2, 3, 4][this.stufe];
        this.groesse();
      }
      m.zeit = m.bilder = 0;
    }
  }

  // --- Bilder für Album und Shop ---

  *bilder() {
    const G = 320;
    const szene = new THREE.Scene();
    szene.environment = this.spiegelraum;
    szene.environmentIntensity = 0.65;
    const l = new THREE.DirectionalLight('#fff3df', 2.4);
    l.position.set(1, 2.5, 3);
    szene.add(l, new THREE.HemisphereLight('#dcecff', '#55503c', 0.9));
    const kam = new THREE.PerspectiveCamera(24, 1, 0.01, 200);
    const c = document.createElement('canvas');
    const r = this.renderer;
    const knipsen = (o, b, h) => {
      szene.add(o);
      const kasten = new THREE.Box3().setFromObject(o), m = kasten.getCenter(V()), s = kasten.getSize(V());
      kam.aspect = b / h;
      kam.updateProjectionMatrix();
      const weit = Math.max(s.x / kam.aspect, s.y) / 2 / Math.tan((12 * Math.PI) / 180);
      kam.position.set(m.x, m.y, m.z + weit * 1.08 + s.z / 2);
      kam.lookAt(m);
      r.setPixelRatio(1);
      r.setSize(b, h, false);
      r.setClearColor(0, 0);
      r.render(szene, kam);
      // Leeren Rand wegschneiden, damit das Motiv die Karte füllt
      c.width = b;
      c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(r.domElement, 0, 0);
      const d = x.getImageData(0, 0, b, h).data;
      let [x0, y0, x1, y1] = [b, h, 0, 0];
      for (let i = 3, n = 0; i < d.length; i += 4, n++)
        if (d[i] > 12) {
          const px = n % b, py = Math.floor(n / b);
          x0 = Math.min(x0, px);
          x1 = Math.max(x1, px + 1);
          y0 = Math.min(y0, py);
          y1 = Math.max(y1, py + 1);
        }
      c.width = x1 - x0;
      c.height = y1 - y0;
      x.drawImage(r.domElement, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/webp', 0.85);
      szene.remove(o);
      entsorgen(o);
      this.groesse();
      return url;
    };
    const drehen = (o, x, y, z = 0) => {
      const g = new THREE.Group();
      o.rotation.set(x, y, z);
      g.add(o);
      return g;
    };
    for (const f of fische) yield [f.id, knipsen(drehen(fischModell(f), 0.06, -0.22), G * 1.5, G * 0.75)];
    const a = konfig.ausruestung;
    for (const w of a.koeder) yield [w.id, knipsen(drehen(geraet.koeder(w.id), 0.1, -0.3), G, G)];
    for (const w of a.rute) yield [w.id, knipsen(drehen(drehen(geraet.rutenBild(w.id), 0, Math.PI / 2 + 0.25), 0, 0, -0.75), G, G)];
    for (const w of a.schnur) yield [w.id, knipsen(drehen(geraet.spule(w.id), 0.3, -0.7), G, G)];
    for (const w of a.rolle) yield [w.id, knipsen(drehen(geraet.rolle(w.id), 0.15, 0.9), G, G)];
    yield ['kescher', knipsen(drehen(geraet.kescher(), 0, 0.55, -0.6), G, G)];
    for (const w of a.boot) yield [w.id, knipsen(drehen(geraet.boot(w.id), 0.22, -0.85), G, G)];
  }
}
