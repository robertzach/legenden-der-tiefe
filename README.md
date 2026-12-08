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

**Noch zu erzeugen:** `musik-ruhig` und `musik-kampf`. Die Musik-Schnittstelle braucht einen bezahlten
ElevenLabs-Tarif. Bis dahin spielen selbst erzeugte Platzhalter (`scripts/platzhalter-musik.py`), die der erste Befehl
später automatisch ersetzt. Vor der Veröffentlichung die Nutzungsrechte des Tarifs prüfen.

## Veröffentlichen

Reine statische Seite. Vercel erkennt Vite von selbst: Build `npm run build`, Ausgabe `dist`.

## Entscheidungen

- **Fischmodelle** sind selbst gebaut statt heruntergeladen. So passen alle 19 Arten zusammen und laden schnell.
- **Level** schalten Gewässer frei: Fluss ab 3, Meer ab 5. Erfahrung gibt es nur fürs Freilassen, Münzen nur fürs Verkaufen.
- **Köder** kauft man einmal und behält sie.
- **Boote** öffnen eigene Plätze: Ruderboot (Teichmitte, Flussmitte), Motorboot (Riff), Hochseeboot (Hochsee).
- **Falsche Rute:** Der Fisch beißt trotzdem, die Schnur reißt fast sicher, und das Spiel nennt die richtige Rute.
- **Auflösung** sinkt von selbst, wenn ein Handy unter 27 Bilder pro Sekunde fällt.
