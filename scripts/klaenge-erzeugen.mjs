// Erzeugt fehlende Klänge aus src/daten/klaenge.json mit ElevenLabs und legt sie in public/audio ab.
// Aufruf: npm run klaenge            (nur fehlende Dateien)
//         npm run klaenge -- biss    (diese Klänge neu erzeugen)
// Klänge mit "platzhalter" verwenden diese Datei, bis der echte Klang erzeugt ist.
// Der Schlüssel kommt aus .env und wird nie ins Spiel eingebaut.
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { access, readFile, rm, writeFile } from 'node:fs/promises';

const listenDatei = new URL('../src/daten/klaenge.json', import.meta.url);
const liste = JSON.parse(await readFile(listenDatei, 'utf8'));
const ziel = new URL('../public/audio/', import.meta.url);
const neu = new Set(process.argv.slice(2));
const client = new ElevenLabsClient();

const auftraege = Object.entries(liste).flatMap(([art, klaenge]) =>
  Object.entries(klaenge).map(([name, k]) => ({ art, name, ...k })),
);
let fehler = 0;
for (const a of auftraege) {
  const datei = new URL(`${a.name}.mp3`, ziel);
  const vorhanden = await access(datei).then(() => true, () => false);
  if (neu.size ? !neu.has(a.name) : vorhanden) continue;
  try {
    const strom =
      a.art === 'musik'
        ? await client.music.compose({
            prompt: a.prompt,
            musicLengthMs: a.sekunden * 1000,
            modelId: 'music_v2_5',
            forceInstrumental: true,
            outputFormat: 'mp3_44100_128',
          })
        : await client.textToSoundEffects.convert({
            text: a.prompt,
            modelId: 'eleven_text_to_sound_v3',
            durationSeconds: a.sekunden,
            promptInfluence: 0.5,
            loop: Boolean(a.schleife),
            outputFormat: 'mp3_44100_64',
          });
    const daten = Buffer.from(await new Response(strom).arrayBuffer());
    await writeFile(datei, daten);
    if (a.platzhalter) {
      delete liste[a.art][a.name].platzhalter;
      await writeFile(listenDatei, `${JSON.stringify(liste, null, 2)}\n`);
      await rm(new URL(a.platzhalter, ziel), { force: true });
    }
    console.log(`ok      ${a.name} (${Math.round(daten.length / 1024)} KB)`);
  } catch (e) {
    fehler++;
    console.error(`FEHLER  ${a.name}: ${e.statusCode ?? ''} ${JSON.stringify(e.body?.detail ?? e.message)}`);
  }
}
process.exitCode = fehler ? 1 : 0;
