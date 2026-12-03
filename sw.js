/* Agent 0815 — Service Worker: Offline-Cache
   Kern (HTML/JS/CSS/Spielbilder) wird bei der Installation geladen und ist versioniert.
   Medien (Stimmen-MP3, Hörbuch-Bilder) liegen in einem eigenen, unversionierten Cache:
   Dateinamen sind inhaltsbasiert (Hash), ein Update lädt also nur neue Dateien nach. */
const VERSION = 'agent0815-v22';
const MEDIA = 'agent0815-media';
const IMAGES = ['./enten.png', './enten_schwimmen.png', './fig_andermatt.png', './fig_brunner.png', './fig_buehler.png', './fig_buehler_bruder.png', './fig_frau1.png', './fig_frau2.png', './fig_gerber.png', './fig_imhof.png', './fig_katze.png', './fig_kummer.png', './fig_leyla.png', './fig_luca.png', './fig_mama.png', './fig_mila.png', './fig_nino.png', './fig_nino_brille.png', './fig_opa.png', './fig_schlatter.png', './fig_vogel.png', './fig_zuercher.png', './ico_auto_rost.png', './ico_draht.png', './ico_eckengucker.png', './ico_ente_empoert.png', './ico_feldstecher.png', './ico_generalschluessel.png', './ico_gipfeli.png', './ico_glocke.png', './ico_kaffee.png', './ico_kasse.png', './ico_katze.png', './ico_katze_mauer.png', './ico_kiste.png', './ico_koffer.png', './ico_kuh.png', './ico_lauschtrichter.png', './ico_lieferwagen.png', './ico_lupe.png', './ico_lupe_sprung.png', './ico_mappe.png', './ico_mappe2.png', './ico_muenzen.png', './ico_nachtbrille.png', './ico_notizbuch.png', './ico_pinsel.png', './ico_posaune.png', './ico_postauto.png', './ico_postauto2.png', './ico_schachtel.png', './ico_schraube.png', './ico_schraubenzieher.png', './ico_silberglocke.png', './ico_sonnenbrille.png', './ico_spaten.png', './ico_spatz.png', './ico_taschenuhr.png', './ico_tauben.png', './ico_trillerpfeife.png', './ico_velo_a.png', './ico_velo_b.png', './ico_velo_c.png', './ico_velo_d.png', './ico_zahnrad.png', './ico_zettel.png', './karte_v2.jpg', './scene_altersheim.jpg', './scene_anschlagbrett.jpg', './scene_baeckerei.jpg', './scene_gartenhaus.jpg', './scene_gemeinde.jpg', './scene_hinterhof.jpg', './scene_kirchplatz.jpg', './scene_markt.jpg', './scene_markt_hinter.jpg', './scene_marktplatz.jpg', './scene_museum.jpg', './scene_schlatter.jpg', './scene_schule.jpg', './scene_schulflur.jpg', './scene_see.jpg', './scene_werkstatt.jpg'];
const ASSETS = ['./', './index.html', './buch.html', './style.css', './buch.css', './buch.js', './buch_g01.js', './audio.js', './speech.js', './art.js', './cases.js', './game.js', './scene.js', './manifest.webmanifest', './voice_manifest.json', './fonts.css', './fonts/fredoka-latin.woff2', './fonts/fredoka-latin-ext.woff2', './fonts/nunito-latin.woff2', './fonts/nunito-latin-ext.woff2', './icon-192.png', './icon-512.png', './icon-512-maskable.png'];
const BUCH_IMAGES = ['./buch_g1_r1_sockel.jpg', './buch_g1_r4_tuer.jpg', './buch_g1_r5_glocke.jpg'].concat(Array.from({ length: 34 }, (_, i) => `./buch_g1_b${String(i + 1).padStart(2, '0')}.jpg`));
const isMedia = p => /\/(v_[0-9a-f]+\.mp3|buch_g\d+_[a-z0-9_]+\.jpg)$/.test(p);

self.addEventListener('install', e => {
  // Kern muss gelingen; Bilder einzeln (Fehler ignorieren)
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS).then(() => Promise.all(IMAGES.map(u => c.add(u).catch(() => null))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('agent0815-') && k !== VERSION && k !== MEDIA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Medien im Hintergrund nachladen (die Seite schickt 'warm', sobald sie läuft); immer 6 parallel
let warming = null;
async function warmMedia() {
  const m = await (await fetch('./voice_manifest.json', { cache: 'no-cache' })).json();
  const want = [...new Set(Object.values(m).map(f => './' + f))].concat(BUCH_IMAGES);
  const c = await caches.open(MEDIA);
  const have = new Set((await c.keys()).map(r => new URL(r.url).pathname.split('/').pop()));
  const todo = want.filter(u => !have.has(u.slice(2)));
  let i = 0, ok = 0;
  const worker = async () => { while (i < todo.length) { const u = todo[i++]; try { const r = await fetch(u); if (r.ok) { await c.put(u, r); ok++; } } catch (e) {} } };
  await Promise.all(Array.from({ length: 6 }, worker));
  const total = want.length, cached = total - todo.length + ok;
  (await self.clients.matchAll()).forEach(cl => cl.postMessage({ type: 'offline-status', cached, total }));
  return { cached, total };
}
self.addEventListener('message', e => {
  if (e.data === 'warm') { warming = warming || warmMedia().finally(() => { warming = null; }); e.waitUntil && e.waitUntil(warming.catch(() => null)); }
});

// Range-Anfragen (Safari spielt Audio nur mit 206) aus einer vollständigen Antwort bedienen
async function rangeResponse(req, res) {
  const range = req.headers.get('range');
  if (!range || res.status !== 200) return res;
  const buf = await res.arrayBuffer();
  const [, s, e] = /bytes=(\d*)-(\d*)/.exec(range) || [];
  const start = s ? +s : 0, end = e ? Math.min(+e, buf.byteLength - 1) : buf.byteLength - 1;
  return new Response(buf.slice(start, end + 1), { status: 206, statusText: 'Partial Content', headers: {
    'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg', 'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
}

self.addEventListener('fetch', e => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET') return;
  // Fremde Quellen (Schriften): Netz zuerst, dann Cache
  if (url.origin !== location.origin) {
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); return r; }).catch(() => caches.match(req)));
    return;
  }
  // Stimmen und Hörbuch-Bilder: Cache zuerst, sonst Netz (ganze Datei holen und ablegen)
  if (isMedia(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(MEDIA);
      let hit = await c.match(url.href, { ignoreSearch: true });
      if (!hit) {
        const r = await fetch(url.href);
        if (r.ok) { await c.put(req.url, r.clone()); hit = r; } else return r;
      }
      return rangeResponse(req, hit);
    })().catch(() => fetch(req)));
    return;
  }
  // voice_manifest.json: Netz zuerst (neue Stimmen sofort), offline aus dem Cache
  if (url.pathname.endsWith('/voice_manifest.json')) {
    e.respondWith(fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return r; }).catch(() => caches.match(req)));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return r; })));
});
