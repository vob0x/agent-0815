# Agent 0815 — Die Fälle von Bärlingen

Interaktives Detektiv-Spiel zum Kinderbuch «Agent 0815». PWA, mobile-first, ohne Build-Schritt, ohne Abhängigkeiten.

**Zielgruppe:** Kindergarten bis 2. Klasse. Alles wird vorgelesen, kein Lesen nötig. Agent 0815 (Nino) führt durch das Spiel.

## Fünf Fälle

| # | Fall | Buch |
|---|------|------|
| 1 | Das verschwundene Glöckchen | Geschichte 01 |
| 2 | Der falsche Bäcker | Geschichte 02 |
| 3 | Der verschwundene Kater | Geschichte 03 |
| 4 | Das Geheimnis am See | Geschichte 04 |
| 5 | Die vertauschten Uhren | Geschichte 05 |

Die Fälle folgen den Final-Fassungen der Geschichten (Inhalt, Reihenfolge, Fakten), kindgerecht gekürzt. Mundart bleibt wie im Buch.

## Dateien (alles im Hauptordner)

- `index.html`, `style.css` — Spiel
- `game.js` — Spiel-Engine (Karte, Schrittfolge, Rätseltypen, Belohnung, Elternbereich)
- `cases.js` — die Fälle als Daten (Dialoge, Rätsel, Lösungen)
- `scene.js`, `art.js` — Kulissen (`scene_*.jpg`), Figuren (`fig_*.png`), Gegenstände (`ico_*.png`), SVG-Ersatz
- `speech.js` — Stimmen: aufgenommene MP3 (`v_<hash>.mp3`, Zuordnung Sprecher|Satz in `voice_manifest.json`); fehlt eine Aufnahme, liest die Gerätestimme
- `audio.js` — Musik und Geräusche prozedural mit Web Audio
- `sw.js`, `manifest.webmanifest`, `icon-*.png` — Installierbarkeit und Offline-Betrieb. Der Service Worker lädt nach dem ersten Start alle Stimmen im Hintergrund; der Stand steht im Elternbereich.
- `buch.html`, `buch*.js`, `buch.css`, `buch_g1_*.jpg` — Hörbuch-Vorschau (Geschichte 1), vom Spiel nicht verlinkt

## Lokal starten

```
python3 -m http.server 8080
# dann http://localhost:8080
```

## Test

```
npm i playwright                          # einmalig
python3 -m http.server 8080 &
node test/play.js http://localhost:8080/  # Screenshots in test/shots/
node test/solve.js http://localhost:8080/ # spielt alle fünf Fälle mit echten Gesten durch
node test/hover.js http://localhost:8080/ # Maus-Hover über alle Ziele: nichts darf springen
```

Der Test rendert jeden Schritt aller fünf Fälle im iPhone-Viewport und meldet JS-Fehler, fehlende Dateien und Sätze ohne Aufnahme. Danach prüft er den Offline-Betrieb (alle Medien im Cache, Neustart ohne Netz).

## Neue Version veröffentlichen

1. Bei jeder Änderung an Code oder Bildern `VERSION` in `sw.js` erhöhen, sonst sehen installierte Apps die alte Fassung.
2. Neue Stimmen: `GEMINI_API_KEY=… python3 tools/tts.py` liest alle Sätze aus `cases.js` (über `tools/lines.js`), spricht fehlende mit Gemini TTS ein (eine feste Stimme pro Figur) und trägt sie in `voice_manifest.json` ein. Den Schlüssel nie einchecken.
3. Nach `main` pushen; GitHub Pages veröffentlicht den Hauptordner.
