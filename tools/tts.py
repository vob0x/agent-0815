#!/usr/bin/env python3
"""Agent 0815 — fehlende Stimmen erzeugen (Gemini TTS, ohne SDK).

Aufruf (im Repo-Hauptordner):
  GEMINI_API_KEY=... python3 tools/tts.py            # alle Sätze aus cases.js ohne Aufnahme vertonen
  GEMINI_API_KEY=... python3 tools/tts.py --dry      # nur auflisten

Sammelt alle Sätze (Sprecher|Text) aus cases.js über tools/lines.js, vertont die fehlenden mit derselben
Stimme und Regie wie App/03_Audio/tts_batch.py, normalisiert mit ffmpeg zu MP3 (64 kbit/s, mono, 24 kHz)
und trägt sie in voice_manifest.json ein. Dateiname: v_<sha1(key)[:12]>.mp3. Den Schlüssel nie einchecken.
"""
import sys, os, json, time, hashlib, base64, subprocess, tempfile, urllib.request, urllib.error

KEY = os.environ.get('GEMINI_API_KEY')
MODEL = os.environ.get('TTS_MODEL', 'gemini-2.5-flash-preview-tts')
DRY = '--dry' in sys.argv

# Figur -> (Gemini-Stimme, Regieanweisung) — 1:1 aus tts_batch.py
HOCHDEUTSCH = ('Sprich reines, akzentfreies Standard-Hochdeutsch (Bühnendeutsch). '
               'Kein Dialekt, kein Schweizer Akzent, keine regionale Färbung. '
               'Deutliche, saubere Aussprache.')
VOICES = {
    'erz':            ('Sulafat',   'Warme, ruhige Erzählerstimme für ein Kinderhörspiel. Gleichmässiges, moderates Tempo, das sich innerhalb eines Satzes NICHT beschleunigt oder verlangsamt. Gleichbleibend ruhige, mittlere Tonhöhe von Anfang bis Ende, auch am Satzende nicht abfallen oder höher werden. Deutlich, entspannt, wie beim ruhigen Vorlesen -- nie hektisch, nie aufgeregt.'),
    'nino':           ('Puck',      'Nino ist ERST ACHT JAHRE ALT. Eine helle, hohe, kindliche Jungenstimme -- deutlich heller und jünger als jede Erwachsenen- oder Teenagerstimme, niemals tief, niemals rau, niemals männlich-reif klingend. Er klingt wie ein echtes kleines Kind auf dem Pausenhof, nicht wie ein Erwachsener, der einen Jungen imitiert. Ernst, eifrig, ein bisschen wichtigtuerisch, aber liebenswert kindlich.'),
    'mila':           ('Leda',      'Mila, ein 5-jähriges freches Mädchen. Sehr hohe, laute, selbstbewusste Kinderstimme, ruft oft.'),
    'leyla':          ('Autonoe',   'Leyla, ein 8-jähriges kluges Mädchen, trocken, ein bisschen skeptisch, freundlich. Kinderstimme.'),
    'brunner':        ('Gacrux',    'Onkel Brunner, gemütlicher, etwas schläfriger Dorfpolizist. Tiefe, langsame, gutmütige Männerstimme.'),
    'buehler':        ('Sadachbia', 'Herr Bühler, fröhlicher Dorfbäcker. Warm, herzlich, lebhaft, lacht gern.'),
    'buehler_falsch': ('Umbriel',   'Der Bruder von Herrn Bühler: unsicher, verlegen, etwas nuschelnd, ertappt. Männerstimme.'),
    'gerber':         ('Vindemiatrix', 'Frau Gerber, 78-jährige Antiquarin. Trockene, scharfe, wissende ältere Frauenstimme, spricht knapp.'),
    'kummer':         ('Algenib',   'Herr Kummer, der Hausmeister. Grummelig, wortkarg, tief, aber im Kern gutmütig.'),
    'schlatter':      ('Pulcherrima', 'Herr Schlatter, ein glatter Antiquitätenhändler. Übertrieben freundliche Verkäuferstimme.'),
    'opa':            ('Achird',    'Opa Ernst, ein alter, weiser Uhrmacher. Warm, langsam, liebevoll, wie eine Stimme aus einem alten Brief.'),
    'imhof':          ('Despina',   'Frau Imhof, Gemeinderätin, etwa fünfundfünfzig. Klare, ruhige, entschlossene Frauenstimme, freundlich, mit Autorität.'),
    'mama':           ('Kore',      'Ninos Mama, arbeitet im Gemeindebüro. Warm, ernst, überrascht. Frauenstimme.'),
    'moser':          ('Algieba',   'Herr Moser, falscher Bäcker. Übertrieben freundlich, zu glatt, lacht aus der Kehle; wenn er erschrickt, kurz unsicher. Männerstimme.'),
    'schrotthaendler': ('Alnilam',  'Ein grosser Schrotthändler, ertappt, verlegen, stockend, eigentlich nicht böse. Tiefe Männerstimme.'),
    'gerster':        ('Rasalgethi', 'Ingenieur Gerster, nervös, steif, spricht knapp und etwas zu schnell, wirkt ertappt. Männerstimme.'),
    'waelti':         ('Schedar',   'Herr Wälti, achtzig Jahre alt, Museumswärter. Alte, etwas brüchige, aber hellwache Männerstimme, besorgt.'),
    'hofer':          ('Callirrhoe', 'Frau Hofer, Lehrerin, gestresst, ruft laut und bestimmt. Frauenstimme.'),
}


def clean(t):
    return t.replace('«', '').replace('»', '').replace('SGD', 'S-G-D').replace('0815', 'null-acht-fünfzehn')

def prompt_for(who, text):
    voice, direction = VOICES.get(who, VOICES['erz'])
    if who == 'erz':
        return voice, (f"{direction}\n{HOCHDEUTSCH}\n"
                "Du liest einem Kind mitten aus einer fortlaufenden Geschichte vor -- das hier ist "
                "ein Ausschnitt mittendrin, kein isolierter Einzelsatz. Lies ihn mit natuerlichem "
                "Erzaehlfluss und einer runden Melodie ueber den ganzen Abschnitt hinweg, so wie ein "
                "Vorleser eine laufende Geschichte weitererzaehlt, nicht wie eine isolierte Ansage:\n"
                f"{clean(text)}")
    return voice, f"{direction}\n{HOCHDEUTSCH}\nSprich genau diesen Satz, nichts anderes:\n{clean(text)}"

def synth(who, text):
    voice, prompt = prompt_for(who, text)
    body = {"contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseModalities": ["AUDIO"],
                                 "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}}}}
    req = urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
                                 data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": KEY})
    with urllib.request.urlopen(req, timeout=180) as r:
        d = json.load(r)
    return base64.b64decode(d["candidates"][0]["content"]["parts"][0]["inlineData"]["data"])  # PCM s16le 24 kHz mono

def to_mp3(pcm, dst):
    with tempfile.NamedTemporaryFile(suffix='.pcm') as f:
        f.write(pcm); f.flush()
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', f.name,
                        '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.25,areverse,loudnorm=I=-18:TP=-2:LRA=9',
                        '-ac', '1', '-ar', '24000', '-b:a', '64k', dst], check=True)

lines = json.loads(subprocess.run(['node', 'tools/lines.js'], capture_output=True, text=True, check=True).stdout)
manifest = json.load(open('voice_manifest.json', encoding='utf-8'))
# say-Felder haben keinen sicheren Sprecher im Datenmodell: ein Text, der unter irgendeinem Sprecher vertont ist, gilt als vorhanden
known_texts = {k.split('|', 1)[1] for k in manifest}
todo = [l for l in lines if l['who'] + '|' + l['text'] not in manifest and l['text'] not in known_texts]
print(f'{len(lines)} Sätze, {len(todo)} ohne Aufnahme')
for l in todo: print('  -', l['who'], '|', l['text'][:90])
if DRY or not todo: sys.exit(0)
if not KEY: sys.exit('GEMINI_API_KEY fehlt')
for i, l in enumerate(todo):
    key = l['who'] + '|' + l['text']
    dst = 'v_' + hashlib.sha1(key.encode('utf-8')).hexdigest()[:12] + '.mp3'
    for attempt in range(5):
        try:
            to_mp3(synth(l['who'], l['text']), dst)
            manifest[key] = dst
            json.dump(manifest, open('voice_manifest.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            print(f'[{i + 1}/{len(todo)}] {dst} {l["who"]}: {l["text"][:60]}')
            break
        except Exception as e:
            wait = 10 * (attempt + 1)
            print(f'  Fehler ({e.__class__.__name__}: {str(e)[:150]}) — warte {wait}s'); time.sleep(wait)
    else:
        print('  ÜBERSPRUNGEN:', key)
