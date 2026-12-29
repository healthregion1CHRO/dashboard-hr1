// Browser checks for state kept between views: table sorting, a unit missing from the chosen round, a round without จ.18, window resize.
// Usage: python3 -m http.server 8000 &  then  node tests/ui-state.check.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8000/';
let failed = 0, passed = 0;
const ok = (c, n, x = '') => { if (c) { passed++; console.log('  ✓ ' + n); } else { failed++; console.log('  ✗ ' + n + (x ? '  → ' + x : '')); } };
const num = (s) => Number(String(s).replace(/[^\d.]/g, '') || 0);
const desc = (a) => a.length > 1 && a.every((v, i) => !i || a[i - 1] >= v);

(async () => {
  const b = await chromium.launch();
  const run = async (name, fn) => {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    try {
      await p.route('**/fonts.googleapis.com/**', (r) => r.abort());
      await p.goto(BASE + 'index.html'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); await p.waitForTimeout(200);
      await fn(p); ok(!errs.length, name + ': no page errors', errs.join(' | '));
    } catch (e) { ok(false, name + ' crashed', e.message.split('\n')[0]); }
    await p.close();
  };
  const idle = async (p) => { await p.waitForTimeout(80); await p.waitForFunction(() => !document.getElementById('hx-busy'), null, { timeout: 60000 }); await p.waitForTimeout(200); };
  const tab = async (p, t) => { await p.evaluate((x) => document.querySelector(`nav [data-tab="${x}"]`).click(), t); await p.waitForTimeout(200); };
  const src = async (p, s) => { await p.click(`#seg [data-src=${s}]`); await p.waitForTimeout(200); };
  const round = async (p, a) => { await p.selectOption('#f-year', a.slice(0, 4)); await idle(p); await p.selectOption('#f-asof', a); await idle(p); };
  const col = async (p, i) => (await p.$$eval('#tb tbody tr', (r, k) => r.map((x) => x.cells[k].innerText), i)).map(num);

  await Promise.all([
    run('sort', async (p) => {
      await tab(p, 'retire'); ok(desc(await col(p, 4)), 'retire tab opens sorted by retirements');
      await p.click('#tb th button[data-s=filled]'); await p.waitForTimeout(150); ok(desc(await col(p, 1)), 'retire tab can be sorted by headcount');
      await tab(p, 'overview'); await tab(p, 'lines'); ok(desc(await col(p, 1)), 'lines tab is sorted by headcount after the retire tab');
      await src(p, 'j18'); await p.click('#tb th button[data-s=vacant]'); await p.waitForTimeout(150); ok(desc(await col(p, 2)), 'จ.18 can be sorted by vacancies');
      await src(p, 'act'); ok(desc(await col(p, 1)), 'sorting falls back to headcount when the vacancy column is hidden');
    }),
    run('tooltip', async (p) => {
      await src(p, 'j18'); await tab(p, 'trend');
      const v = await p.evaluate(() => { [...document.querySelectorAll('#ch-tprov svg > rect[fill=transparent]')].pop().dispatchEvent(new MouseEvent('mousemove', { clientX: 600, clientY: 500, bubbles: true })); return [...document.querySelectorAll('#hx-tip > div')].slice(1).map((d) => d.innerText.split(/\s+/).pop()); });
      ok(v.length === 8 && desc(v.map(num)), 'trend tooltip lists provinces from high to low', v.join(' '));
    }),
    run('missing unit', async (p) => {
      const codes = () => p.evaluate(() => [...new Set(dash.data('units').data.filter((r) => r.src === 'act').map((r) => r.ucode))]);
      const now = await codes(); await p.selectOption('#f-year', '2024'); await idle(p);
      const gone = (await codes()).find((c) => !now.includes(c));
      await p.evaluate((u) => dash.setParams({ unit: u }), gone); await idle(p);
      const name = await p.$eval('#f-unit', (e) => e.selectedOptions[0].textContent);
      await p.selectOption('#f-year', '2026'); await idle(p);
      ok(await p.$eval('#f-unit', (e) => (e.selectedOptions[0] || {}).textContent) === name, 'unit stays named in the picker when the round has no such unit', name);
      ok(await p.$eval('#gapnote', (e, n) => !e.hidden && e.innerText.includes(n), name), 'a note says the unit has no data in this round');
      ok((await p.innerText('.sub')).includes(name), 'header names the unit');
      await p.click('#f-clear'); await p.waitForTimeout(200); ok(await p.$eval('#gapnote', (e) => e.hidden) && num(await p.innerText('#hero-v')) > 0, 'clearing the filters brings the data back');
    }),
    run('round without จ.18', async (p) => {
      await round(p, '2025-09-01'); await tab(p, 'map');
      ok(/ตำแหน่งว่าง \(จ\.18\)\s*—/.test(await p.innerText('#mp-sum')), 'map shows — instead of 0 vacancies');
      await p.click('#mp-met [data-m=rate]'); await p.waitForTimeout(150); ok(!/0\.0%/.test(await p.innerText('#card-map')), 'map does not show 0.0% vacancy');
      await src(p, 'j18'); ok(!/\d/.test(await p.innerText('#mp-sum')) && !/\d/.test(await p.innerText('#mu-tb tbody')), 'map numbers of the other view are cleared');
      await tab(p, 'overview'); ok((await p.innerText('#ins-list')).trim().length > 0, 'insights say there is no data');
    }),
    run('map picker', async (p) => {
      await tab(p, 'map'); const bad = [];
      for (const pr of ['ทั้งหมด', 'เชียงใหม่', 'น่าน']) for (const t of ['ลูกจ้างประจำ', 'พนักงานราชการ']) for (const a of ['2026-12-01', '2026-11-01', '2026-10-01']) {
        await p.evaluate((o) => dash.setParams(o), { province: pr, ptype: t, asof: a }); await idle(p);
        const r = await p.evaluate(() => [Number(document.getElementById('mp-line').selectedOptions[0].textContent.match(/\(([\d,]+)\)$/)[1].replace(/,/g, '')), dash.data('line_sum').data.filter((x) => x.asof === dash.params().asof && x.src === 'act' && x.province === 'ทั้งหมด' && x.ptype === dash.params().ptype && x.line === document.getElementById('mp-line').value).reduce((s, x) => s + x.filled, 0)]);
        if (r[0] !== r[1]) bad.push([pr, t, a, ...r].join(' '));
      }
      ok(!bad.length, 'counts in the line picker follow the chosen round', bad[0]);
    }),
    run('zero change', async (p) => {
      const n = await p.evaluate(async () => { let k = 0; for (const u of [...document.querySelectorAll('#f-unit option')].slice(1, 50).map((x) => x.value)) { dash.setParams({ unit: u }); await new Promise((r) => setTimeout(r, 25)); if (/(เพิ่มขึ้น|ลดลง) 0 /.test(document.getElementById('ins-list').innerText)) k++; } return k; });
      ok(n === 0, 'no "เพิ่มขึ้น 0" wording', n);
    }),
    run('hidden buttons', async (p) => {
      const seen = (q) => p.$eval(q, (e) => e.offsetWidth > 0);
      await tab(p, 'compare'); ok(!(await seen('#cmp-more')), 'compare tab has no blank button before a unit is picked');
      ok(!(await p.$('#ledit, #lbar, .hx-ed')), 'layout editing is gone');
    }),
    run('resize', async (p) => {
      await p.setViewportSize({ width: 800, height: 900 }); await p.waitForTimeout(700);
      const r = await p.evaluate(() => [...document.querySelectorAll('.hx-ch svg')].filter((s) => s.clientWidth).map((s) => [s.closest('section').id, s.viewBox.baseVal.width, Math.round(s.getBoundingClientRect().width)]).filter((x) => Math.abs(x[1] - x[2]) > 4));
      ok(!r.length, 'charts are redrawn to the new width', JSON.stringify(r.slice(0, 3)));
    }),
  ]);
  await b.close();
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
