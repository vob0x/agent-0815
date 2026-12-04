/* Agent 0815 — Hover-Test mit echter Maus
   Fährt auf der Karte und in jedem Schritt über alle antippbaren SVG-Elemente und meldet,
   wenn ein Element dabei springt (CSS-transform ersetzt ein SVG-transform-Attribut).
   Start: python3 -m http.server 8080 &  und  node test/hover.js [http://localhost:8080/] */
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:8080/';
const problems = [];
async function hoverAll(page, sel, where) {
  const n = await page.locator(sel).count();
  for (let i = 0; i < n; i++) {
    const loc = page.locator(sel).nth(i);
    const a = await loc.boundingBox(); if (!a) continue;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.waitForTimeout(250);
    const b = await loc.boundingBox();
    if (b && Math.hypot(b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2) > 8) problems.push(`${where}: ${sel} #${i} springt beim Hover`);
    await page.mouse.move(2, 2); await page.waitForTimeout(150);
  }
}
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', e => problems.push('JS-Fehler ' + e.message));
  await page.addInitScript(() => localStorage.setItem('agent0815.v1', JSON.stringify({ done: [0], unlocked: 3, sound: true, voice: false, music: false, sfx: false })));
  await page.goto(BASE + 'index.html'); await page.click('#btn-play'); await page.waitForSelector('.map-wrap .spot');
  await page.waitForTimeout(600);
  await hoverAll(page, '.map-wrap .spot', 'Karte');
  // erste Mission per echtem Klick starten
  const s0 = await page.locator('.spot[data-case="0"]').boundingBox();
  await page.mouse.move(s0.x + s0.width / 2, s0.y + s0.height / 2); await page.waitForTimeout(300); await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(800);
  if (await page.evaluate(() => window.__cur().m)) problems.push('Karte: Fall 1 startet nicht per Mausklick');
  for (let c = 0; c < 5; c++) {
    await page.evaluate(() => { const b = document.querySelector('#tb-back'); b && b.click(); });
    await page.waitForSelector('.map-wrap .spot'); await page.evaluate(i => window.__open ? window.__open(i) : document.querySelector(`.spot[data-case="${i}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true })), c);
    await page.waitForTimeout(300);
    const steps = await page.evaluate(() => window.__steps());
    for (let s = 0; s < steps.length; s++) {
      if (steps[s] === 'dialog') continue;
      const where = `Fall ${c + 1} Schritt ${s + 1} (${steps[s]})`;
      await page.evaluate(i => window.__jump(i), s); await page.waitForTimeout(400);
      await hoverAll(page, '#stage .target, #stage .card, #stage .spot', where);
    }
  }
  await browser.close();
  const u = [...new Set(problems)];
  console.log(u.length ? `${u.length} Probleme:\n- ` + u.join('\n- ') : 'Hover-Test: nichts springt, Fall 1 startet per Maus.');
  process.exit(u.length ? 1 : 0);
})();
