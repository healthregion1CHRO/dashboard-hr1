// Browser checks for the "เปรียบเทียบ" (unit comparison) tab.
// Usage: python3 -m http.server 8000 &  then  node tests/compare.check.js [upToTask]
// Requires the pre-installed Playwright (require('playwright')).
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8000/';
const UP_TO = Number(process.argv[2] || 99);

let failed = 0, passed = 0;
const ok = (cond, name, extra = '') => { if (cond) { passed++; console.log('  ✓ ' + name); } else { failed++; console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); } };

async function open(browser, hash = '', vp = { width: 1440, height: 900 }) {
  const page = await browser.newPage({ viewport: vp });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.route('**/fonts.googleapis.com/**', (r) => r.abort());
  await page.goto(BASE + 'index.html' + hash);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(300);
  return page;
}
const chips = (p) => p.$$eval('#cmp-chips .cmp-chip', (c) => c.length);
const cell = (p, row, col) => p.$eval(`#cmp-kpi tbody tr:nth-child(${row}) td:nth-child(${col + 1})`, (td) => td.innerText.replace(/\s+/g, ' '));

async function task1(b) {
  console.log('Task 1: tab, picker, selection state');
  let p = await open(b);
  ok(!!(await p.$('#tab-compare')), 'nav has #tab-compare');
  if (await p.$('#tab-compare')) { await p.click('#tab-compare'); await p.waitForTimeout(200); }
  ok(await p.$eval('#card-cmp', (e) => !e.hidden).catch(() => false), 'clicking tab shows #card-cmp');
  await p.close();

  p = await open(b, '#tab-compare&u=10282');
  ok((await chips(p).catch(() => 0)) === 1, 'hash u=10282 loads 1 chip');
  await p.click('#cmp-similar').catch(() => {}); await p.waitForTimeout(200);
  ok((await chips(p).catch(() => 0)) === 3, 'similar button fills to 3 chips');
  const h = decodeURIComponent(await p.evaluate(() => location.hash));
  ok(h.includes('u=10282,12222,6280'), 'hash holds 10282,12222,6280', h);
  await p.fill('#cmp-q', 'นครพิงค์').catch(() => {}); await p.waitForTimeout(150);
  await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok((await chips(p).catch(() => 0)) === 4, 'typing + Enter adds 4th chip');
  ok(await p.$eval('#cmp-q', (e) => e.disabled).catch(() => false), 'search disabled at 4 units');
  ok(p.errors.length === 0, 'no page errors (compare)', p.errors.join(' | '));
  await p.close();

  p = await open(b, '#tab-lines');
  ok(await p.$eval('#tab-lines', (e) => e.getAttribute('aria-selected')) === 'true', '#tab-lines hash still opens lines tab');
  await p.close();
}

async function task2(b) {
  console.log('Task 2: comparison content');
  let p = await open(b, '#tab-compare&u=10282,12222,6280');
  await p.selectOption('#f-asof', '2026-11-01'); await p.waitForTimeout(300); // expected values below are from the 1 Nov 2569 round
  ok((await p.$$eval('#cmp-kpi tbody tr', (r) => r.length).catch(() => 0)) === 9, 'KPI table has 9 rows');
  ok((await cell(p, 1, 1).catch(() => '')).includes('178'), 'hc 10282 = 178');
  const vac = await cell(p, 2, 1).catch(() => '');
  ok(vac.includes('32') && vac.includes('15'), 'vacancy 10282 = 32 (15%)', vac);
  ok((await cell(p, 6, 1).catch(() => '')).includes('13'), 'doctors 10282 = 13');
  ok((await p.$$('#cmp-kpi td.hi')).length > 0 && (await p.$$('#cmp-kpi td.lo')).length > 0, 'hi/lo cells marked');
  ok((await p.$$eval('#cmp-pt .cmp-srow', (r) => r.length).catch(() => 0)) === 3, 'staff-mix bar per unit');
  ok((await p.$$eval('#cmp-lines tbody tr', (r) => r.length).catch(() => 0)) === 15, 'lines shows top 15');
  await p.click('#cmp-more').catch(() => {}); await p.waitForTimeout(150);
  ok((await p.$$eval('#cmp-lines tbody tr', (r) => r.length).catch(() => 0)) > 15, 'show-all expands lines');
  ok((await p.$$eval('#cmp-docs tbody tr', (r) => r.length).catch(() => 0)) >= 1, 'doctors table has rows');
  const hc0 = await cell(p, 1, 1).catch(() => '');
  await p.selectOption('#f-ptype', 'ข้าราชการ'); await p.waitForTimeout(300);
  ok((await cell(p, 1, 1).catch(() => '')) !== hc0, 'ptype filter changes hc cell');
  await p.selectOption('#f-ptype', 'ทั้งหมด'); await p.waitForTimeout(200);
  await p.selectOption('#f-year', await p.$eval('#f-year option:last-child', (o) => o.value)); await p.waitForTimeout(100); await p.waitForFunction(() => !document.getElementById('hx-busy')); await p.waitForTimeout(200); // the oldest year
  const oldest = await p.$$eval('#f-asof option', (o) => o[o.length - 1].value);
  await p.selectOption('#f-asof', oldest); await p.waitForTimeout(100); await p.waitForFunction(() => !document.getElementById('hx-busy')); await p.waitForTimeout(300);
  ok((await p.$eval('#cmp-kpi', (t) => t.innerText)).includes('ไม่มีรอบก่อนให้เทียบ'), 'oldest round → no-prev text');
  await p.click('#hx [data-theme=dark]').catch(() => p.click('button[data-theme=dark]')); await p.waitForTimeout(200);
  ok(p.errors.length === 0, 'no page errors (content, dark)', p.errors.join(' | '));
  await p.close();

  p = await open(b, '#tab-compare&u=6370');
  await p.click('#seg button[data-src=j18]'); await p.waitForTimeout(300);
  ok((await p.$eval('#cmp-kpi', (t) => t.innerText).catch(() => '')).includes('ไม่มีข้อมูลรอบนี้'), 'unit missing in round → message');
  ok(p.errors.length === 0, 'no page errors (missing unit)', p.errors.join(' | '));
  await p.close();

  p = await open(b, '#tab-compare&u=10282,12222,6280', { width: 390, height: 844 });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal scroll at 390px');
  await p.close();
}

async function review(b) {
  console.log('Final review fixes');
  let p = await open(b);
  await p.selectOption('#f-unit', '10282'); await p.waitForTimeout(200);
  await p.click('#tab-compare'); await p.waitForTimeout(200);
  ok((await chips(p)) === 1, 'global unit filter seeds 1 chip');
  await p.click('#cmp-chips .cmp-chip button'); await p.waitForTimeout(200);
  ok((await chips(p)) === 0, 'x removes last chip while unit filter is set');
  await p.close();

  p = await open(b, '#tab-compare&u=10282,12222,6280');
  await p.selectOption('#f-ptype', 'ลูกจ้างชั่วคราว'); await p.waitForTimeout(300);
  const t = await p.$eval('#cmp-kpi', (x) => x.innerText);
  ok(!t.includes('ไม่มีข้อมูลรอบนี้'), 'ptype with zero staff is not "no data this round"');
  ok((await cell(p, 1, 2)).includes('0'), 'ptype with zero staff shows 0');
  await p.close();

  p = await open(b, '#tab-compare&u=10282,33742');
  const cap = await p.$eval('#cmp-kpi caption', (x) => x.innerText);
  ok(!cap.includes('ไม่มีรอบก่อนให้เทียบ'), 'mixed prev/no-prev does not claim no previous round', cap);
  ok(await p.$eval('#cmp-pt', (x) => getComputedStyle(x).position === 'relative'), 'staff-mix tooltip host is positioned');
  await p.close();
}

(async () => {
  const b = await chromium.launch();
  try { if (UP_TO >= 1) await task1(b); if (UP_TO >= 2) await task2(b); if (UP_TO >= 3) await review(b); }
  catch (e) { failed++; console.log('  ✗ crashed: ' + e.message); }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
