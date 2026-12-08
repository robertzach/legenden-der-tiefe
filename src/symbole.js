const S = {
  karte: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
  laden: '<path d="M5 8h14l1 12H4z"/><path d="M8.5 10.500V7a3.500 3.500 0 0 1 7 0v3.500"/>',
  buch: '<path d="M12 6c-2-1.600-5-2-9-2v14c4 0 7 .4 9 2 2-1.600 5-2 9-2V4c-4 0-7 .4-9 2z"/><path d="M12 6v14"/>',
  stern: '<path d="m12 3 2.700 5.700 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.500l6.300-.8z" fill="currentColor"/>',
  muenze: '<circle cx="12" cy="12" r="9" fill="currentColor" stroke="none"/><path d="M13.800 9 6.500 14m0-5 7.300 5" stroke="none"/><path d="M8 12c2-2.600 5-2.600 7 0-2 2.600-5 2.600-7 0zm7 0 2.500-2v4z" fill="#6b4708" stroke="none"/>',
  ton: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  tonAus: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="m16 9.500 5 5m0-5-5 5"/>',
  musik: '<path d="M9 18V6l11-2v12"/><circle cx="6.500" cy="18" r="2.500" fill="currentColor"/><circle cx="17.500" cy="16" r="2.500" fill="currentColor"/>',
  musikAus: '<path d="M9 18V6l11-2v12" opacity=".5"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/><path d="m3 3 18 18"/>',
  schloss: '<rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sonne: '<circle cx="12" cy="12" r="4.500" fill="currentColor"/><path d="M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300 19 19M19 5l-1.700 1.700M6.700 17.300 5 19"/>',
  mond: '<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z" fill="currentColor"/>',
  wolken: '<path d="M7 18a4.500 4.500 0 0 1-.3-9 6 6 0 0 1 11.500 1.500A3.800 3.800 0 0 1 17.500 18z" fill="currentColor"/>',
  regen: '<path d="M7 14.500a4.200 4.200 0 0 1-.3-8.400 6 6 0 0 1 11.500 1.400 3.500 3.500 0 0 1-.7 7z" fill="currentColor"/><path d="m8 17.500-1 3m5.500-3-1 3m5.500-3-1 3"/>',
  person: '<circle cx="12" cy="8" r="4" fill="currentColor"/><path d="M4 20.500c.8-4.500 4-6.500 8-6.500s7.200 2 8 6.500z" fill="currentColor"/>',
  zu: '<path d="m6 6 12 12M18 6 6 18"/>',
  haken: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  muell: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  werfen: '<path d="M4 20 15 5"/><path d="M15 5c5 0 5.500 5 4.500 9"/><circle cx="19.200" cy="16.500" r="2.300" fill="currentColor"/>',
  warten: '<path d="M2 16c2 0 2-1.500 4-1.500S8 16 10 16s2-1.500 4-1.500 2 1.500 4 1.500 2-1.500 4-1.500"/><path d="M12 12V4"/><circle cx="12" cy="11" r="2.800" fill="currentColor"/>',
  kurbel: '<circle cx="11" cy="13" r="7"/><circle cx="11" cy="13" r="2" fill="currentColor"/><path d="m11 13 7-8"/><circle cx="19" cy="4.500" r="2" fill="currentColor"/>',
  welle: '<path d="M2 9c2.500 0 2.500-2 5-2s2.500 2 5 2 2.500-2 5-2 2.500 2 5 2M2 16c2.500 0 2.500-2 5-2s2.500 2 5 2 2.500-2 5-2 2.500 2 5 2"/>',
};
export function symbol(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true">${S[name]}</svg>`;
  return t.content.firstChild;
}
