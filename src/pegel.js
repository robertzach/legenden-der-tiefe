// Die erzeugten Klänge sind sehr unterschiedlich laut. Der Faktor bringt sie auf ein gemeinsames Maß.
const SPITZE = 0.7;
const ZIEL = { schleife: 0.063, einzeln: 0.126 }; // -24 dB über die ganze Datei, -18 dB im lautesten Moment

/** Verstärkung für einen Klang: Schleifen nach mittlerer Lautstärke, einzelne Geräusche nach der lautesten Zehntelsekunde. */
export function verstaerkung(werte, rate, schleife) {
  const block = schleife ? werte.length : Math.min(werte.length, Math.round(rate / 10));
  let spitze = 0, lautester = 0;
  for (let i = 0; i + block <= werte.length && block; i += block) {
    let summe = 0;
    for (let j = i; j < i + block; j++) {
      summe += werte[j] * werte[j];
      spitze = Math.max(spitze, Math.abs(werte[j]));
    }
    lautester = Math.max(lautester, Math.sqrt(summe / block));
  }
  if (!lautester) return 1;
  return Math.min((schleife ? ZIEL.schleife : ZIEL.einzeln) / lautester, SPITZE / spitze);
}
