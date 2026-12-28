// Browser checks for loading per-unit data only for the rounds in use.
// Usage: python3 -m http.server 8000 &  then  node tests/lazy-load.check.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8000/';
let failed = 0, passed = 0;
const ok = (c, n, x = '') => { if (c) { passed++; console.log('  ✓ ' + n); } else { failed++; console.log('  ✗ ' + n + (x ? '  → ' + x : '')); } };
const UNIT = '10282';
// kpi_u row for one unit/round: values and deltas must not depend on which rounds are loaded
const kpiRow = (p, asof) => p.evaluate(([u, a]) => { const r = dash.data('kpi_u').data.find((x) => x.asof === a && x.src === 'act' && String(x.ucode) === u && x.ptype === 'ทั้งหมด'); return r ? [r.hc, r.d_hc, r.prev_asof, r.retire5].join('|') : null; }, [UNIT, asof]);
const settle = (p) => p.waitForFunction(() => !document.querySelector('#hx-busy.on'), null, { timeout: 60000 }).then(() => p.waitForTimeout(300));

(async () => {
  const b = await chromium.launch();
  const open = async (url = 'index.html') => { const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); p.errors = []; p.reqs = [];
    p.on('pageerror', (e) => p.errors.push(e.message)); p.on('request', (r) => { const m = r.url().match(/data\/(\w+?_u)_(\d{8})\.csv/); if (m) p.reqs.push(m[1] + '_' + m[2]); });
    await p.route('**/fonts.googleapis.com/**', (r) => r.abort()); await p.goto(BASE + url); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await settle(p); return p; };
  try {
    // reference: every round loaded
    const ref = await open();
    await ref.evaluate(() => dash.ensureAll());
    await settle(ref);
    const want = { '2026-10-01': await kpiRow(ref, '2026-10-01'), '2026-12-01': await kpiRow(ref, '2026-12-01'), hero: await ref.$eval('#hero-v', (e) => e.textContent) };
    await ref.close();

    const p = await open();
    const first = p.reqs.slice().sort();
    ok(first.length === 6 && first.every((x) => /_2026(11|12)01$/.test(x)), 'first open loads per-unit files for the latest 2 rounds only', first.join(','));
    ok(await p.$eval('#hero-v', (e) => e.textContent) === want.hero, 'overview headcount unchanged');
    ok(await kpiRow(p, '2026-12-01') === want['2026-12-01'], 'unit values and change vs previous round match full load (latest)', await kpiRow(p, '2026-12-01'));

    p.reqs = [];
    await p.selectOption('#f-asof', '2026-10-01'); await settle(p);
    ok(p.reqs.slice().sort().join(',') === ['facts_u_20260901', 'facts_u_20261001', 'lines_u_20260901', 'lines_u_20261001', 'retire_u_20260901', 'retire_u_20261001'].join(','), 'picking an older round loads it and the round before it', p.reqs.join(','));
    ok(await kpiRow(p, '2026-10-01') === want['2026-10-01'], 'older round values and change match full load', await kpiRow(p, '2026-10-01'));

    p.reqs = [];
    await p.selectOption('#f-asof', '2026-11-01'); await settle(p);
    ok(p.reqs.length === 0, 'already-loaded rounds are not fetched again', p.reqs.join(','));

    await p.close();
    const q = await open();
    q.reqs = [];
    await q.evaluate((u) => dash.setParams({ unit: u }), UNIT); await settle(q);
    ok(q.reqs.filter((x) => x.startsWith('facts_u')).length === 2, 'picking a unit loads the remaining rounds for its trend', q.reqs.join(','));
    // ask the trend data itself: rounds with a kpi_u row for this unit up to the latest round
    const pts = [await q.evaluate((u) => new Set(dash.data('kpi_u').data.filter((r) => String(r.ucode) === u && r.src === 'act' && r.ptype === 'ทั้งหมด').map((r) => r.asof)).size, UNIT)];
    ok(pts.length && pts[0] === 4, 'unit trend shows all 4 rounds', JSON.stringify(pts));
    const tabs = await q.$$eval('nav [data-tab]', (bs) => bs.map((b) => b.dataset.tab));
    for (const t of tabs) { await q.click('nav [data-tab="' + t + '"]'); await q.waitForTimeout(250); }
    ok(tabs.length >= 8, 'visited every tab', tabs.join(','));
    await q.click('nav [data-tab="doctors"]'); await q.waitForTimeout(300);
    ok((await q.$eval('#doc-kpi', (e) => e.innerText)).match(/\d/), 'doctors tab draws when opened (its numbers are worked out on first use)');
    ok(p.errors.length + q.errors.length === 0, 'no page errors', [...p.errors, ...q.errors].join(' | '));
    await q.close();
  } catch (e) { failed++; console.log('  ✗ crashed: ' + e.message.split('\n')[0]); }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
