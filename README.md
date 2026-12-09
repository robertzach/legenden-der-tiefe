# Legenden der Tiefe

3D-Angelspiel für den Handy-Browser: vom Teich über den Fluss bis aufs Meer.

## Starten

```bash
npm install
npm start
```

Danach die angezeigte Adresse öffnen. Im selben WLAN geht auch die „Network“-Adresse am Handy.
`npm run build` erzeugt die fertige Seite in `dist/`, `npm test` prüft die Spielregeln.

## Spielwerte ändern

| Datei | Inhalt |
| --- | --- |
| `src/daten/konfiguration.json` | Preise, Ausrüstung, Levelgrenzen, Tageslänge, Wartezeiten, Kampf |
| `src/daten/fische.json` | alle Fische: Werte, Köder, Beißzeiten, Preis und Aussehen |
| `src/daten/orte.json` | Gewässer, Angelplätze, nötiges Level und Boot |
| `src/daten/klaenge.json` | Liste aller Klänge mit Beschreibung und Text für ElevenLabs |

Ein neuer Fisch ist ein neuer Eintrag in `fische.json`. Das 3D-Modell entsteht aus `aussehen` (Körperform, Farben, Muster, Flossen).

## Klänge

Die Klänge liegen fertig in `public/audio`, das Spiel ruft ElevenLabs nicht auf.

```bash
npm run klaenge
npm run klaenge -- biss platsch
```

Der erste Befehl erzeugt fehlende Klänge, der zweite bestimmte neu. Dafür muss `ELEVENLABS_API_KEY` in `.env` stehen.
Die Datei ist von Git ausgeschlossen.

Für die Musik (`musik-ruhig`, `musik-kampf`) braucht das Konto einen bezahlten ElevenLabs-Tarif.

## Veröffentlichen

Reine statische Seite. Vercel erkennt Vite von selbst: Build `npm run build`, Ausgabe `dist`.

## Entscheidungen

- **Fischmodelle** sind selbst gebaut statt heruntergeladen. So passen alle 19 Arten zusammen und laden schnell.
- **Level** schalten Gewässer frei: Fluss ab 3, Meer ab 5. Erfahrung gibt es nur fürs Freilassen, Münzen nur fürs Verkaufen.
- **Köder** kauft man einmal und behält sie.
- **Boote** öffnen eigene Plätze: Ruderboot (Teichmitte, Flussmitte), Motorboot (Riff), Hochseeboot (Hochsee).
- **Falsche Rute:** Der Fisch beißt trotzdem, die Schnur reißt fast sicher, und das Spiel nennt die richtige Rute.
- **Unterwasserbild:** Es erscheint 2,6 Sekunden vor dem Biss (`unterwasserSekunden` in der Konfiguration), damit man den
  Fisch kommen sieht und trotzdem rechtzeitig anschlagen kann.
- **Boot:** Der Fisch zieht es im Kampf, schwere Fische schneller. In der Nähe des Ufers schwimmt er einen Bogen. Das Boot
  bleibt danach dort, wo es ist.
- **Herumgehen** geht an den drei Uferplätzen im Umkreis von 12 m: auf dem Steg und am trockenen Ufer, nicht ins
  Wasser und nicht durch Steine, Bank, Kiste, Stamm oder Feuerstelle. Am Handy mit dem Joystick (oben gehen, seitlich
  drehen) und seitlichem Wischen, am Computer mit Pfeiltasten oder WASD und Ziehen mit der Maus. Im Boot kann man sich nur
  umsehen, je eine Vierteldrehung nach links und rechts. Ausgeworfen wird in Blickrichtung, zum Land hin gar nicht.
- **Auflösung** sinkt von selbst, wenn ein Handy unter 27 Bilder pro Sekunde fällt.
