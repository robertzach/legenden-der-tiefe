// Wasseroberfläche mit echter Spiegelung (kleine Auflösung), Wellen, Regenringen und Uferübergang.
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { wellenNormalen } from './texturen.js';

const RINGE = 6;
let normalen;

// Dieselben Wellen rechnet der Shader; so schwimmen Pose, Fisch und Boot richtig mit.
const WELLEN = [
  [0.31, 0.17, 1.15, 0.5],
  [-0.16, 0.42, 1.5, 0.3],
  [0.62, -0.35, 2.1, 0.16],
];
export function wellenHoehe(x, z, t, hoehe) {
  let y = 0;
  for (const [kx, kz, w, a] of WELLEN) y += Math.sin(kx * x + kz * z + w * t) * a;
  return y * hoehe;
}

export class Wasser {
  /** tiefe(x, z) liefert die Wassertiefe in Metern, unter 0 ist Land. */
  constructor({ ausdehnung, tiefe, farbe, flach, wellen, stroemung = [0, 0], rau = 1, spiegel = 512 }) {
    normalen ??= wellenNormalen();
    this.wellen = wellen;
    const N = 110;
    const pos = [], t = [], idx = [];
    const ort = (i) => {
      const s = (i / N) * 2 - 1;
      return Math.sign(s) * (Math.abs(s) * 0.12 + Math.abs(s) ** 3 * 0.88) * ausdehnung;
    };
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const x = ort(i), z = ort(j) - 14;
        pos.push(x, -z, 0); // liegt in XY und wird gedreht
        t.push(Math.max(-1, Math.min(6, tiefe(x, z))));
        if (i && j) {
          const q = j * (N + 1) + i, p = q - N - 1;
          idx.push(p - 1, q - 1, p, p, q - 1, q);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setAttribute('tiefe', new THREE.Float32BufferAttribute(t, 1));
    g.setIndex(idx);

    const netz = new Water(g, { textureWidth: spiegel, textureHeight: spiegel, waterNormals: normalen, clipBias: 0.02 });
    this.netz = netz;
    netz.rotation.x = -Math.PI / 2;
    netz.frustumCulled = false;
    const m = netz.material;
    Object.assign(m.uniforms, {
      flach: { value: new THREE.Color(flach) },
      tiefFarbe: { value: new THREE.Color(farbe) },
      horizont: { value: new THREE.Color() },
      helligkeit: { value: 1 },
      nebel: { value: 0.003 },
      wellen: { value: wellen },
      rau: { value: rau },
      regen: { value: 0 },
      stroemung: { value: new THREE.Vector2(...stroemung) },
      ringe: { value: Array.from({ length: RINGE }, () => new THREE.Vector4(0, 0, 99, 0)) },
    });
    m.lights = false;
    m.fog = false;
    m.transparent = true;
    m.vertexShader = `
      uniform mat4 textureMatrix; uniform float time, wellen;
      attribute float tiefe;
      varying vec4 spiegelOrt; varying vec3 ort; varying float vTiefe; varying vec2 neigung;
      void welle(vec2 k, float w, float a, vec2 p, inout float y, inout vec2 n){
        float f = dot(k,p)+w*time; y += sin(f)*a; n += k*cos(f)*a; }
      void main(){
        vec4 o = modelMatrix*vec4(position,1.0);
        spiegelOrt = textureMatrix*o;
        float y = 0.0; vec2 n = vec2(0.0);
        ${WELLEN.map(([a, b, w, h]) => `welle(vec2(${a.toFixed(3)},${b.toFixed(3)}),${w.toFixed(3)},${h.toFixed(3)},o.xz,y,n);`).join('\n')}
        float nah = 1.0-smoothstep(60.0,160.0,length(o.xz));
        float ufer = smoothstep(0.0,1.5,tiefe);
        o.y += y*wellen*nah*ufer; neigung = n*wellen*ufer*nah;
        ort = o.xyz; vTiefe = tiefe;
        gl_Position = projectionMatrix*viewMatrix*o;
      }`;
    m.fragmentShader = `
      precision highp float;
      uniform sampler2D mirrorSampler, normalSampler;
      uniform float time, helligkeit, nebel, rau, regen;
      uniform vec3 sunColor, sunDirection, eye, flach, tiefFarbe, horizont;
      uniform vec2 stroemung; uniform vec4 ringe[${RINGE}];
      varying vec4 spiegelOrt; varying vec3 ort; varying float vTiefe; varying vec2 neigung;
      vec2 nm(vec2 p){ return texture2D(normalSampler,p).xy*2.0-1.0; }
      float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      vec2 tropfen(vec2 p){
        vec2 i=floor(p), f=fract(p)-0.5; float h=hash(i);
        float t=fract(time*1.3+h); vec2 d=f-(vec2(hash(i+3.1),hash(i+7.7))-0.5)*0.5;
        float r=length(d); float w=sin((r-t*0.42)*48.0)*smoothstep(0.07,0.0,abs(r-t*0.42))*(1.0-t);
        return d/(r+0.001)*w;
      }
      void main(){
        if(vTiefe<-0.25) discard;
        vec3 blick = eye-ort; float weit = length(blick); blick /= weit;
        vec2 p = ort.xz - stroemung*time;
        vec2 n = nm(p*0.83+vec2(-time*0.05,time*0.062))*0.5*smoothstep(26.0,4.0,weit)
               + nm(p*0.29+vec2(time*0.021,time*0.034))*0.62
               + nm(p.yx*0.113-vec2(time*0.013,time*-0.017))*0.42
               + nm(p*0.031+vec2(-time*0.006,time*0.008))*0.22;
        n *= rau*mix(1.0,0.4,smoothstep(15.0,140.0,weit));
        if(regen>0.01 && weit<38.0) n += (tropfen(ort.xz*2.6)+tropfen(ort.xz*1.9+4.3))*0.4*regen*smoothstep(38.0,8.0,weit);
        for(int i=0;i<${RINGE};i++){
          vec4 r=ringe[i]; if(r.z<5.0){
            vec2 d=ort.xz-r.xy; float l=length(d); float f=r.z*1.5;
            n += d/(l+0.01)*sin((l-f)*9.0)*exp(-abs(l-f)*1.7)*exp(-r.z*0.9)*r.w; }
        }
        vec3 N = normalize(vec3(-neigung.x+n.x*0.3,1.0,-neigung.y+n.y*0.3));
        float c = max(dot(N,blick),0.02);
        float fres = 0.025+0.975*pow(1.0-c,5.0);
        fres = min(fres, 0.86);
        vec2 sp = spiegelOrt.xy/spiegelOrt.w + (N.xz)*vec2(0.22,0.42)*min(1.0,0.25+9.0/weit);
        vec3 spiegelung = texture2D(mirrorSampler,clamp(sp,0.002,0.998)).rgb;
        float td = smoothstep(0.0,3.2,vTiefe);
        vec3 k = mix(flach,tiefFarbe,td)*helligkeit;
        k += flach*helligkeit*max(0.0,neigung.x+neigung.y)*0.35;
        vec3 f = mix(k,spiegelung,fres);
        vec3 H = normalize(blick+sunDirection);
        float g = pow(max(dot(N,H),0.0),420.0)*5.0 + pow(max(dot(N,H),0.0),60.0)*0.12;
        f += sunColor*g;
        float neb = 1.0-exp(-nebel*nebel*weit*weit);
        f = mix(f,horizont,neb);
        float a = mix(smoothstep(-0.02,1.3,vTiefe)*0.72+0.2,1.0,max(fres,td))*smoothstep(-0.06,0.05,vTiefe);
        float schaum = smoothstep(0.16,0.02,abs(vTiefe-0.05-n.x*0.12))*0.22*helligkeit;
        gl_FragColor = vec4(f+schaum,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
    this.u = m.uniforms;
    const spiegeln = netz.onBeforeRender;
    this.bild = 0;
    this.spiegelTakt = 2;
    netz.onBeforeRender = (...a) => {
      if (this.bild++ % this.spiegelTakt === 0) spiegeln.apply(netz, a);
      this.u.eye.value.setFromMatrixPosition(a[2].matrixWorld);
    };
    this.naechster = 0;
  }

  hoehe(x, z, t) {
    return wellenHoehe(x, z, t, this.u.wellen.value);
  }

  ring(x, z, staerke = 1) {
    this.u.ringe.value[this.naechster++ % RINGE].set(x, z, 0, staerke);
  }

  schritt(dt, zeit, himmel, regen) {
    const u = this.u;
    u.time.value = zeit;
    for (const r of u.ringe.value) r.z += dt;
    u.sunDirection.value.copy(himmel.sonne);
    u.sunColor.value.copy(himmel.lichtfarbe).multiplyScalar(Math.min(1, himmel.sonnenstaerke * 0.5));
    u.horizont.value.copy(himmel.horizont);
    u.nebel.value = himmel.nebel.density;
    u.regen.value = regen;
    u.wellen.value = this.wellen * (1 + regen * 0.6);
    u.helligkeit.value = 0.1 + Math.min(1, himmel.sonnenstaerke / 3.2) * 0.65 + (1 - himmel.nacht) * 0.2;
  }

  entsorgen() {
    this.netz.material.uniforms.mirrorSampler.value?.renderTarget?.dispose();
    this.netz.geometry.dispose();
    this.netz.material.dispose();
  }
}
