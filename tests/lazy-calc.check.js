// Browser checks for tables worked out on first use (runtime.js) and the doctors tab drawing only when open.
// Usage: python3 -m http.server 8000 &  then  node tests/lazy-calc.check.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8000/';
let failed = 0, passed = 0;
const ok = (c, n, x = '') => { if (c) { passed++; console.log('  ✓ ' + n); } else { failed++; console.log('  ✗ ' + n + (x ? '  → ' + x : '')); } };
const docTotal = (p) => p.evaluate(() => { const a = dash.params().asof || [...new Set(dash.data('units').data.map((r) => r.asof))].sort().pop();
  return dash.data('doc_spec').data.filter((r) => r.asof === a && r.src === 'act' && r.scope === 'p|ทั้งหมด' && r.ptype === 'ทั้งหมด' && r.level === 'total').reduce((s, r) => s + r.n, 0); });
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.route('**/fonts.googleapis.com/**', (r) => r.abort());
    await p.goto(BASE + 'index.html'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 }); await p.waitForTimeout(300);
    ok((await p.$eval('#doc-kpi', (e) => e.innerText.trim())) === '', 'doctors cards are not drawn while their tab is closed');
    await p.click('nav [data-tab="doctors"]'); await p.waitForTimeout(400);
    ok(/\d/.test(await p.$eval('#doc-kpi', (e) => e.innerText)), 'doctors tab draws when opened');
    const latest = await docTotal(p);
    ok(latest > 0, 'doctor totals are worked out on request', latest);
    const kpiBefore = await p.evaluate(() => dash.data('kpi_u').data.length);
    await p.click('nav [data-tab="overview"]'); await p.selectOption('#f-asof', '2026-05-01');
    await p.waitForFunction(() => !document.getElementById('hx-busy'), null, { timeout: 60000 }); await p.waitForTimeout(400);
    ok(/1 พ\.ค\. 2569/.test(await p.$eval('#hx', (e) => e.innerText)), 'older round shows after picking it');
    ok(await p.evaluate(() => dash.data('line_u').data.some((r) => r.asof === '2026-05-01')), 'per-unit tables are worked out again for the new round');
    ok(await p.evaluate(() => !dash.data('line_u').data.some((r) => r.asof === '2026-12-01')), 'old per-unit results are dropped after the round changes');
    ok((await p.evaluate(() => dash.data('kpi_u').data.length)) === kpiBefore, 'tables that do not use per-round files keep their results');
    ok(errs.length === 0, 'no page errors', errs.join(' | '));
  } catch (e) { failed++; console.log('  ✗ crashed: ' + e.message.split('\n')[0]); }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
