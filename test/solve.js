/* Agent 0815 — Spieltest: löst alle fünf Fälle wie ein Kind, von der Karte bis zum Stempel.
   Stimmen aus (schneller), echte Maus-/Touch-Gesten. Meldet hängende Schritte, JS-Fehler und 404.
   Start: python3 -m http.server 8080 &  und  node test/solve.js [http://localhost:8080/] */
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:8080/';
const problems = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: false, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  let where = 'start';
  page.on('pageerror', e => problems.push(`${where}: JS-Fehler ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`${where}: Konsole ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`${where}: HTTP ${r.status()} ${r.url()}`); });
  await page.addInitScript(() => { if (!localStorage.getItem('agent0815.v1')) localStorage.setItem('agent0815.v1', JSON.stringify({ done: [], unlocked: 1, sound: true, voice: false, music: false, sfx: false })); });
  await page.goto(BASE + 'index.html');
  await page.click('#btn-play');

  // SVG-Koordinaten -> Bildschirm
  const toScreen = (sel, x, y) => page.evaluate(([sel, x, y]) => { const s = document.querySelector(sel); const p = s.createSVGPoint(); p.x = x; p.y = y; const q = p.matrixTransform(s.getScreenCTM()); return { x: q.x, y: q.y }; }, [sel, x, y]);
  const tapAt = async (sel, x, y) => { const p = await toScreen(sel, x, y); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.up(); await sleep(250); };
  const clickEl = async sel => { const b = await page.locator(sel).first().boundingBox(); if (!b) throw new Error('nicht gefunden: ' + sel); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(250); };

  for (let c = 0; c < 5; c++) {
    where = `Fall ${c + 1} Karte`;
    try { await page.waitForSelector(`.spot[data-case="${c}"]`, { timeout: 15000 }); }
    catch (e) { const st = await page.evaluate(() => ({ cur: window.__cur(), step: window.__step() && window.__step().type })); problems.push(`Fall ${c + 1}: Karte erscheint nicht (${JSON.stringify(st)})`); break; }
    await sleep(400);
    await clickEl(`.spot[data-case="${c}"]`);
    let lastKey = '', same = 0, finished = false;
    for (let guard = 0; guard < 400 && !finished; guard++) {
      const st = await page.evaluate(() => ({ cur: window.__cur(), step: window.__step() }));
      if (st.cur.m) { finished = true; break; }
      const key = st.cur.c + ':' + st.cur.s;
      if (key === lastKey) { if (++same > 30) { problems.push(`Fall ${c + 1} Schritt ${st.cur.s + 1} (${st.step && st.step.type}): bleibt hängen`); break; } }
      else { same = 0; lastKey = key; }
      const s = st.step; where = `Fall ${c + 1} Schritt ${st.cur.s + 1} (${s && s.type})`;
      if (!s) { await sleep(300); continue; }
      try {
        if (same > 0) { await sleep(300); if (same % 8 !== 0) continue; } // Schritt läuft schon, warten; ab und zu erneut versuchen
        switch (s.type) {
          case 'dialog': await sleep(200); break; // läuft ohne Stimme von selbst weiter
          case 'taps': await page.waitForSelector('#taps-svg .target'); for (let i = 0; i < s.targets.length; i++) { await clickEl(`.target[data-i="${i}"]`); await sleep(150); } break;
          case 'find': await page.waitForSelector('#find-svg'); for (const h of s.hotspots) await tapAt('#find-svg', h.x, h.y); break;
          case 'periscope': await page.waitForSelector('#find-svg'); for (const h of s.hotspots) await tapAt('#find-svg', h.x, h.y); break;
          case 'choose': {
            await page.waitForSelector('.cards .card'); const i = s.options.findIndex(o => o.correct);
            if ((s.layout || '') === 'sound') { await clickEl(`.card[data-i="${i}"]`); await page.waitForSelector(`.card[data-i="${i}"] .pick.show`, { timeout: 8000 }); await clickEl(`.card[data-i="${i}"] .pick`); }
            else await clickEl(`.card[data-i="${i}"]`);
            break;
          }
          case 'reveal': {
            await page.waitForSelector('#paper'); const W = s.w || 260, H = s.h || 260;
            for (let y = 10; y < H; y += 20) { if (!(await page.$('#paper'))) break; const a = await toScreen('#paper', 6, y), b = await toScreen('#paper', W - 6, y); await page.mouse.move(a.x, a.y); await page.mouse.down();
              if (s.maxSpeed) { const n = Math.ceil(Math.abs(b.x - a.x) / 4); for (let j = 1; j <= n; j++) { await page.mouse.move(a.x + (b.x - a.x) * j / n, a.y); await sleep(20); } }
              else await page.mouse.move(b.x, b.y, { steps: 14 });
              await page.mouse.up(); }
            break;
          }
          case 'hold': { await page.waitForSelector('#hold-btn'); const b = await page.locator('#hold-btn').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await sleep((s.ms || 3000) + 400); await page.mouse.up(); break; }
          case 'listenfind': await page.waitForSelector('#lf-svg', { timeout: 8000 }); await tapAt('#lf-svg', s.target.x, s.target.y); break;
          case 'align': {
            await page.waitForSelector('#tmpl'); const a = await toScreen('#plan', s.start.x, s.start.y), b = await toScreen('#plan', s.target.x, s.target.y);
            await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 }); await page.mouse.up(); break;
          }
          case 'maporder': for (const id of s.order) await clickEl(`.map-wrap .spot[data-case="${id}"]`); break;
          case 'reward': await sleep(800); await clickEl('.screen.reward'); break;
          default: problems.push(`${where}: unbekannter Schritttyp`); await sleep(500);
        }
      } catch (e) { problems.push(`${where}: ${e.message.split('\n')[0]}`); if (process.env.DEBUG) console.log('DOM', (await page.evaluate(() => document.querySelector('#stage').innerHTML)).slice(0, 400)); }
      await sleep(250);
    }
    if (!finished) problems.push(`Fall ${c + 1}: nicht bis zum Ende gekommen`);
    if (c === 4) break;
  }
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('agent0815.v1')));
  if ((state.done || []).length !== 5) problems.push(`Am Ende gelöst: ${JSON.stringify(state.done)} (erwartet alle 5)`);
  await browser.close();
  const uniq = [...new Set(problems)];
  console.log(uniq.length ? `${uniq.length} Probleme:\n- ` + uniq.join('\n- ') : 'Alle fünf Fälle gelöst, keine Probleme.');
  process.exit(uniq.length ? 1 : 0);
})();
