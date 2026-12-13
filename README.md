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

- **Fischmodelle** sind selbst gebaut statt heruntergeladen. So passen alle 30 Arten zusammen und laden schnell.
- **Level** schalten Gewässer frei: Fluss ab 3, Meer ab 5. Erfahrung gibt es nur fürs Freilassen, Münzen nur fürs Verkaufen.
- **Köder** kauft man einmal und behält sie.
- **Boote** öffnen eigene Plätze: Ruderboot (Teichmitte, Flussmitte), Motorboot (Riff), Hochseeboot (Hochsee).
- **Falsche Rute:** Der Fisch beißt trotzdem, die Schnur reißt fast sicher, und das Spiel nennt die richtige Rute.
- **Unterwasserbild:** Es erscheint 2,6 Sekunden vor dem Biss (`unterwasserSekunden` in der Konfiguration), damit man den
  Fisch kommen sieht und trotzdem rechtzeitig anschlagen kann.
- **Boot:** Der Fisch zieht es im Kampf, schwere Fische schneller. In der Nähe des Ufers schwimmt er einen Bogen. Das Boot
  bleibt danach dort, wo es ist.
- **Gegenden:** Teich, Fluss und Meer sind je eine zusammenhängende Gegend. Ein Trampelpfad führt am Ufer zu allen
  Plätzen: Teich mit Schilfbucht, Steg und Bootssteg, Fluss mit Kiesbank, Ufer und Anlegestelle, Meer mit Mole, Küste und
  Hafen. Welche Fische beißen, hängt vom nächsten Platz ab. Am Anleger steigt man ins Boot (Knopf „Einsteigen“), im Boot
  bringt „Ans Ufer“ einen zurück. Die Hochsee bleibt eine eigene Welt ohne Land.
- **Herumgehen** geht bis 11 m vom Pfad: auf Stegen, Mole und trockenem Ufer, nicht ins Wasser und nicht durch Steine,
  Bank, Kiste, Stamm oder Feuerstelle. Am Handy mit dem Joystick (oben gehen, seitlich drehen) und seitlichem Wischen, am
  Computer mit Pfeiltasten oder WASD und Ziehen mit der Maus. Im Boot kann man sich nur umsehen, je eine Vierteldrehung
  nach links und rechts. Ausgeworfen wird in Blickrichtung, zum Land hin gar nicht.
- **Ins Wasser fallen:** Mit fester Schnur (geflochten oder Hochsee, `festeSchnur`) reißt sie bei starken Fischen (Kampf ab
  `ziehtAbKampf`) nicht mehr. Stattdessen zieht der Fisch einen, „Halt dich fest! Loslassen!“ erscheint, und wer nicht
  loslässt, fällt nach `reinfallSekunden` ins Wasser. Fisch und gekaufter Köder sind dann weg, die Rute bleibt.
- **Geheimcode:** 7-mal schnell auf den Levelstern oben links tippen oder klicken. Danach gehört dem Spieler alles aus dem
  Laden und alle Plätze sind offen; Münzen, Level und Album bleiben.
- **Start:** Beim Öffnen geht es ohne Fragen ins Spiel: mit dem zuletzt gespielten Spieler, beim ersten Mal mit einem
  neuen Spieler „Angler“. Im Konto-Fenster (Personen-Symbol) kann man den Namen ändern oder den Spieler wechseln.
- **Konto:** Beim Öffnen startet jedes Gerät gleich mit einem anonymen Supabase-Konto, ohne Frage. Das
  Personen-Symbol (im Spiel oben rechts und auf der Spielerauswahl) öffnet das Konto: Spieler wechseln, Registrieren
  (das anonyme Konto wird zum E-Mail-Konto, der Spielstand bleibt), „Ich habe schon ein Konto“ oder Abmelden. Ohne
  Netz geht es nach höchstens 4 Sekunden offline weiter; das Konto wird nachgeholt.
- **Schutz und Datenschutz:** In der Datenbank gelten Grenzen je Konto (höchstens 12 Spieler, 200 Sitzungen und
  1000 Ereignisse pro Tag). Ein täglicher Job (`pg_cron`, 3:15 Uhr) löscht anonyme Konten, die nach 7 Tagen keinen
  Spieler haben oder 180 Tage nicht gespielt wurden. Im Konto-Fenster löscht „Konto löschen“ das Konto mit allen Daten
  (Funktion `konto_loeschen`). `vercel.json` setzt strenge Sicherheits-Header (CSP nur für die eigene Seite und
  Supabase, kein Einbetten in fremde Seiten). Ein Captcha fehlt noch; es braucht einen Turnstile-Schlüssel im
  Supabase-Dashboard.
- **Neue Fische:** Rotauge, Rotfeder, Karausche, Giebel, Brasse, Schleie, Karpfen, Silberkarpfen, Barbe, Grundel und Aal,
  dazu der Boilie als Karpfenköder. Der Aal beißt fast nur nachts.
- **Auflösung** sinkt von selbst, wenn ein Handy unter 27 Bilder pro Sekunde fällt.
