// Himmel mit Wolken, Sonne, Mond und Sternen, dazu das Licht passend zu Uhrzeit und Wetter.
import * as THREE from 'three';

const F = (h) => new THREE.Color(h);
// Stunde, Zenit, Horizont, Lichtfarbe, Lichtstärke, Umgebungslicht
const STUNDEN = [
  [0, '#060d1e', '#12203a', '#8fa9dc', 0.55, 0.42],
  [4.5, '#0a1530', '#2a3350', '#8fa9dc', 0.5, 0.42],
  [5.8, '#2c4470', '#e09a6c', '#ffac70', 1.2, 0.6],
  [7.5, '#3f74b4', '#eccba4', '#ffd3a0', 2.5, 0.9],
  [10, '#2c6bbb', '#b5d3e6', '#fff1dc', 3.3, 1.1],
  [14, '#2a68b8', '#b2d1e6', '#fff4e4', 3.4, 1.1],
  [17.5, '#35639f', '#eac894', '#ffd196', 2.7, 0.9],
  [19.3, '#2d3d6a', '#ee8b50', '#ff8d4c', 1.6, 0.65],
  [20.6, '#141d3c', '#70465a', '#b78a9a', 0.6, 0.45],
  [22, '#060d1e', '#12203a', '#8fa9dc', 0.55, 0.42],
  [24, '#060d1e', '#12203a', '#8fa9dc', 0.55, 0.42],
].map(([h, z, o, l, s, u]) => ({ h, z: F(z), o: F(o), l: F(l), s, u }));

export class Himmel {
  constructor(szene) {
    this.zenit = new THREE.Color();
    this.horizont = new THREE.Color();
    this.lichtfarbe = new THREE.Color();
    this.sonne = new THREE.Vector3();
    this.richtung = new THREE.Vector3();
    this.wolken = 0.3;
    this.regen = 0;
    this.licht = new THREE.DirectionalLight(0xffffff, 3);
    this.umgebung = new THREE.HemisphereLight(0xffffff, 0x4a4a38, 1);
    szene.add(this.licht, this.licht.target, this.umgebung);
    szene.fog = new THREE.FogExp2(0xffffff, 0.004);
    this.nebel = szene.fog;
    this.uniforms = {
      zenit: { value: this.zenit },
      horizont: { value: this.horizont },
      lichtfarbe: { value: this.lichtfarbe },
      sonne: { value: this.sonne },
      wolken: { value: 0 },
      nacht: { value: 0 },
      zeit: { value: 0 },
    };
    const kuppel = new THREE.Mesh(
      new THREE.SphereGeometry(900, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: this.uniforms,
        vertexShader: `varying vec3 r; void main(){ r = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `
          precision highp float;
          varying vec3 r;
          uniform vec3 zenit, horizont, lichtfarbe, sonne;
          uniform float wolken, nacht, zeit;
          float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
            return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
          float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+vec2(17.1,9.2); a*=0.5; } return s; }
          void main(){
            vec3 d = normalize(r);
            float y = max(d.y,0.0);
            vec3 f = mix(horizont, zenit, pow(y,0.48));
            float c = max(dot(d,sonne),0.0);
            float frei = 1.0 - smoothstep(0.45,1.0,wolken);
            f += lichtfarbe*(pow(c,9.0)*0.22 + pow(c,120.0)*0.5)*(0.15+0.85*frei)*(1.0-nacht);
            f += lichtfarbe*smoothstep(0.99935,0.9997,c)*mix(9.0,1.6,nacht)*frei;
            f += lichtfarbe*pow(c,350.0)*0.25*nacht*frei;
            if(nacht>0.01){
              vec2 s = d.xz/(d.y+0.6)*150.0; vec2 z = floor(s); float q = h(z);
              f += vec3(0.9,0.95,1.0)*step(0.982,q)*smoothstep(0.24,0.0,length(fract(s)-0.5))*nacht*frei*smoothstep(0.03,0.3,d.y)*(q-0.975)*38.0;
            }
            if(d.y>0.01){
              vec2 p = d.xz/(d.y+0.11)*1.15 + vec2(zeit*0.007,zeit*0.003);
              float w = fbm(p);
              float grenze = mix(0.66,0.2,wolken);
              float dicht = smoothstep(grenze,grenze+0.24,w);
              float innen = fbm(p+sonne.xz*0.22);
              vec3 hell = mix(horizont*0.9+lichtfarbe*0.28, horizont*0.62+zenit*0.12, smoothstep(0.5,1.0,wolken));
              vec3 dunkel = mix(zenit*0.45+horizont*0.4, horizont*0.36, smoothstep(0.5,1.0,wolken));
              vec3 wf = mix(hell,dunkel,smoothstep(0.28,0.72,innen));
              wf += lichtfarbe*pow(c,14.0)*0.35*(1.0-dicht)*(1.0-nacht);
              f = mix(f,wf,dicht*smoothstep(0.01,0.16,d.y)*0.94);
            }
            gl_FragColor = vec4(f,1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    kuppel.renderOrder = -10;
    kuppel.frustumCulled = false;
    szene.add(kuppel);
  }

  setze(stunde, wolken, regen, zeit) {
    let i = 0;
    while (STUNDEN[i + 1].h < stunde) i++;
    const a = STUNDEN[i], b = STUNDEN[i + 1], q = (stunde - a.h) / (b.h - a.h);
    const grau = THREE.MathUtils.smoothstep(wolken, 0.45, 1);
    const mix = (k, z) => z.copy(a[k]).lerp(b[k], q);
    mix('z', this.zenit);
    mix('o', this.horizont);
    mix('l', this.lichtfarbe);
    const trueb = (c, st) => {
      const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
      c.lerp(new THREE.Color(l * 0.93, l * 0.98, l * 1.04), grau * st);
    };
    trueb(this.zenit, 0.75);
    trueb(this.horizont, 0.8);
    trueb(this.lichtfarbe, 0.6);
    this.horizont.multiplyScalar(1 - grau * 0.3);
    const staerke = THREE.MathUtils.lerp(a.s, b.s, q) * (1 - grau * 0.72);
    const tag = stunde > 5.4 && stunde < 20.6;
    const w = tag ? ((stunde - 5.4) / 15.2) * Math.PI : (((stunde + 24 - 20.6) % 24) / 8.8) * Math.PI;
    this.sonne.set(Math.cos(w) * 0.62, Math.sin(w) * (tag ? 0.95 : 0.6) + 0.02, -0.72).normalize();
    this.nacht = tag ? 0 : Math.min(1, (stunde > 12 ? stunde - 20.6 : 5.4 - stunde) / 0.9);
    this.licht.position.copy(this.sonne).multiplyScalar(60);
    this.licht.color.copy(this.lichtfarbe);
    this.licht.intensity = staerke;
    this.umgebung.color.copy(this.zenit).lerp(this.horizont, 0.55).lerp(new THREE.Color(1, 1, 1), 0.25);
    this.umgebung.groundColor.copy(this.horizont).multiply(new THREE.Color(0.42, 0.42, 0.3));
    this.umgebung.intensity = THREE.MathUtils.lerp(a.u, b.u, q) * (1.9 - grau * 0.3);
    this.nebel.color.copy(this.horizont);
    this.nebel.density = 0.0019 + regen * 0.0055 + grau * 0.0012;
    this.uniforms.wolken.value = wolken;
    this.uniforms.nacht.value = this.nacht;
    this.uniforms.zeit.value = zeit;
    this.sonnenstaerke = staerke;
  }
}
