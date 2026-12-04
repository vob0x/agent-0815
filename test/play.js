/* Agent 0815 — Durchlauftest
   1) Rendert jeden Schritt aller Fälle und jede Hörbuch-Szene im iPhone-Viewport.
      Fehler: JS-Fehler, HTTP >= 400, Sätze ohne Aufnahme («keine Aufnahme für»).
   2) Offline: Service Worker lädt alle Medien, danach ohne Netz neu laden und Stimmen prüfen.
   Start: python3 -m http.server 8080  und dann  node test/play.js [http://localhost:8080/]
   Screenshots: test/shots/ (nicht eingecheckt) */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.argv[2] || 'http://localhost:8080/';
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const problems = [];
const note = (where, msg) => { problems.push(`${where}: ${msg}`); };

function watch(page, whereFn) {
  page.on('pageerror', e => note(whereFn(), 'JS-Fehler ' + e.message));
  page.on('console', m => {
    const t = m.text();
    if (m.type() === 'error') note(whereFn(), 'Konsole ' + t);
    if (t.includes('keine Aufnahme für')) note(whereFn(), 'ohne Stimme: ' + t.split('keine Aufnahme für:')[1].trim());
  });
  page.on('response', r => { if (r.status() >= 400) note(whereFn(), `HTTP ${r.status()} ${r.url()}`); });
  page.on('requestfailed', r => { if (!/fonts\.(googleapis|gstatic)/.test(r.url())) note(whereFn(), 'Anfrage fehlgeschlagen ' + r.url()); });
}

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  // ---------- 1) Spiel: alle Schritte ----------
  const page = await ctx.newPage();
  let where = 'start';
  watch(page, () => where);
  await page.addInitScript(() => localStorage.setItem('agent0815.v1', JSON.stringify({ done: [], unlocked: 5, sound: true })));
  await page.goto(BASE + 'index.html');
  await page.waitForSelector('#btn-play');
  await page.screenshot({ path: path.join(SHOTS, 'start.png') });
  await page.click('#btn-play');
  await page.waitForSelector('.map-wrap .spot');
  await page.screenshot({ path: path.join(SHOTS, 'karte.png') });
  const nCases = await page.evaluate(() => document.querySelectorAll('.map-wrap .spot').length);
  if (nCases !== 5) note('karte', `erwartet 5 Fälle, gefunden ${nCases}`);
  for (let c = 0; c < nCases; c++) {
    where = `Fall ${c + 1} Start`;
    await page.evaluate(() => { const b = document.querySelector('#tb-back'); b && b.click(); });
    await page.waitForSelector('.map-wrap .spot');
    await page.click(`.spot[data-case="${c}"]`);
    await page.waitForTimeout(300);
    const steps = await page.evaluate(() => window.__steps ? window.__steps() : null);
    if (!steps) { note(where, 'Testhaken __steps fehlt'); break; }
    for (let s = 0; s < steps.length; s++) {
      where = `Fall ${c + 1} Schritt ${s + 1} (${steps[s]})`;
      await page.evaluate(i => window.__jump(i), s);
      await page.waitForTimeout(450);
      const empty = await page.evaluate(() => !document.querySelector('#stage .screen'));
      if (empty) note(where, 'kein Bildschirm gerendert');
      await page.screenshot({ path: path.join(SHOTS, `fall${c + 1}_${String(s + 1).padStart(2, '0')}_${steps[s]}.png`) });
    }
  }
  // ---------- Hörbuch: alle Szenen ----------
  where = 'Hörbuch';
  await page.goto(BASE + 'buch.html');
  await page.waitForSelector('#b-los');
  const nSzenen = await page.evaluate(() => window.BUECHER.map(g => g.szenen.length));
  await page.click('#b-los'); await page.waitForTimeout(300);
  for (let g = 0; g < nSzenen.length; g++) {
    for (let s = 0; s < nSzenen[g]; s++) {
      where = `Hörbuch G${g + 1} Szene ${s + 1}`;
      const ok = await page.evaluate(([g, s]) => window.__buchJump ? (window.__buchJump(g, s), true) : false, [g, s]);
      if (!ok) { note(where, 'Testhaken __buchJump fehlt'); break; }
      await page.waitForTimeout(350);
      const img = await page.evaluate(() => { const i = document.querySelector('#buhne img'); return i ? i.getAttribute('src') : null; });
      if (img && !/buch_g\d+_/.test(img)) note(where, 'Platzhalter statt Buchbild: ' + img);
      if (s % 6 === 0) await page.screenshot({ path: path.join(SHOTS, `buch_g${g + 1}_${String(s + 1).padStart(2, '0')}.png`) });
    }
  }
  // Alle Hörbuch-Sätze haben eine Aufnahme?
  const ohne = await page.evaluate(async () => { const m = await (await fetch('./voice_manifest.json')).json(); const out = []; window.BUECHER.forEach(g => g.szenen.forEach(s => (s.lines || []).concat(s.raetsel ? (s.raetsel.lines || []) : []).forEach(l => { if (l.text && !m[l.who + '|' + l.text]) out.push(l.who + '|' + l.text.slice(0, 60)); }))); return out; });
  ohne.forEach(t => note('Hörbuch', 'ohne Stimme: ' + t));
  await ctx.close();

  // ---------- 2) Offline ----------
  where = 'Offline';
  const octx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const op = await octx.newPage();
  await op.goto(BASE + 'index.html');
  const status = await op.evaluate(() => new Promise(res => {
    const t = setTimeout(() => res(null), 120000);
    navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'offline-status') { clearTimeout(t); res(e.data); } });
  }));
  if (!status) note(where, 'Service Worker hat die Medien nicht innert 120 s geladen');
  else if (status.cached < status.total) note(where, `nur ${status.cached} von ${status.total} Medien im Cache`);
  await octx.setOffline(true);
  await op.reload();
  await op.waitForSelector('#btn-play', { timeout: 10000 }).catch(() => note(where, 'Startseite lädt offline nicht'));
  const voiceOk = await op.evaluate(async () => { const m = await (await fetch('./voice_manifest.json')).json(); const files = [...new Set(Object.values(m))]; let bad = 0; for (const f of files) { try { const r = await fetch('./' + f); if (!r.ok) bad++; } catch (e) { bad++; } } return { total: files.length, bad }; }).catch(e => ({ total: 0, bad: -1, e: String(e) }));
  if (voiceOk.bad !== 0) note(where, `Stimmen offline nicht abrufbar: ${voiceOk.bad} von ${voiceOk.total}`);
  const buchOk = await op.evaluate(async () => { const r = await fetch('./buch_g1_b01.jpg'); return r.ok; }).catch(() => false);
  if (!buchOk) note(where, 'Hörbuch-Bild offline nicht abrufbar');
  await op.goto(BASE + 'buch.html').catch(() => note(where, 'buch.html offline nicht erreichbar'));
  await octx.close();
  await browser.close();

  const uniq = [...new Set(problems)];
  console.log(uniq.length ? `\n${uniq.length} Probleme:\n- ` + uniq.join('\n- ') : '\nKeine Probleme gefunden.');
  console.log(`Offline-Status: ${status ? status.cached + '/' + status.total : 'n/a'}`);
  process.exit(uniq.length ? 1 : 0);
})();
