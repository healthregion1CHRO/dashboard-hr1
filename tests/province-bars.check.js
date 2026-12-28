// Browser checks for the "ผู้ปฏิบัติงานรายจังหวัด" bar chart (#ch-tiles).
// Usage: python3 -m http.server 8000 &  then  node tests/province-bars.check.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8000/';
let failed = 0, passed = 0;
const ok = (c, n, x = '') => { if (c) { passed++; console.log('  ✓ ' + n); } else { failed++; console.log('  ✗ ' + n + (x ? '  → ' + x : '')); } };
const bars = (p) => p.$$eval('#ch-tiles .pbar', (r) => r.map((e) => ({ prov: e.dataset.prov, v: Number(e.dataset.v), fill: e.getAttribute('fill'), op: Number(e.getAttribute('opacity') || 1) })));

(async () => {
  const b = await chromium.launch();
  const open = async (vp = { width: 1440, height: 900 }) => { const p = await b.newPage({ viewport: vp }); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
    await p.route('**/fonts.googleapis.com/**', (r) => r.abort()); await p.goto(BASE + 'index.html'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(300); return p; };
  try {
    let p = await open();
    let B = await bars(p);
    ok(B.length === 8, '8 province bars', B.length);
    ok(B.every((x, i) => i === 0 || B[i - 1].v >= x.v), 'sorted largest first');
    ok(new Set(B.map((x) => x.fill)).size === 8, 'each province has its own colour');
    const sumHc = B.reduce((a, x) => a + x.v, 0);
    const hero = Number((await p.$eval('#hero-v', (e) => e.textContent)).replace(/,/g, ''));
    ok(sumHc === hero, 'bars sum to overview headcount', sumHc + ' vs ' + hero);
    const cmColour = B.find((x) => x.prov === 'เชียงใหม่').fill;
    ok((await p.$eval('#ch-tiles', (e) => e.innerText)).match(/[▲▼■]/), 'shows change vs previous round');
    await p.click('#ch-tiles .pbar-hit[data-prov="เชียงราย"]'); await p.waitForTimeout(300);
    ok(await p.$eval('#f-prov', (e) => e.value) === 'เชียงราย', 'click filters province');
    B = await bars(p);
    ok(B.filter((x) => x.op < 1).length === 7, 'other provinces dimmed when one is picked');
    await p.click('#seg button[data-src=j18]'); await p.waitForTimeout(300);
    ok((await p.$eval('#ch-tiles', (e) => e.innerText)).includes('%'), 'j18 shows vacancy %');
    B = await bars(p);
    ok(B.find((x) => x.prov === 'เชียงใหม่').fill === cmColour, 'province colour stays the same across views');
    ok(p.errors.length === 0, 'no page errors', p.errors.join(' | '));
    await p.close();
    p = await open({ width: 390, height: 844 });
    ok((await bars(p)).length === 8, 'phone: 8 bars');
    ok(await p.evaluate(() => { const r = document.querySelector('#ch-tiles svg').getBoundingClientRect(); return r.right <= innerWidth; }), 'phone: chart fits width');
    await p.close();
  } catch (e) { failed++; console.log('  ✗ crashed: ' + e.message.split('\n')[0]); }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
