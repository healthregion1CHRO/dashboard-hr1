// Browser checks for yearly data (ปี picker, data/<ปี>/ folders, January compared with December of the year before).
// Usage: python3 -m http.server 8000 &  then  node tests/years.check.js
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8000/';
const DATA = path.resolve(__dirname, '..', 'data');
let failed = 0, passed = 0;
const ok = (c, n, x = '') => { if (c) { passed++; console.log('  ✓ ' + n); } else { failed++; console.log('  ✗ ' + n + (x ? '  → ' + x : '')); } };
const snaps = JSON.parse(fs.readFileSync(path.join(DATA, 'snapshots.json'), 'utf8'));
// ยอดจากไฟล์โดยตรง ใช้เทียบกับตัวเลขบนหน้าเว็บ
const fact = (asof, src, key) => fs.readFileSync(path.join(DATA, String(+asof.slice(0, 4) + 543), 'facts.csv'), 'utf8').split('\n').filter((l) => l.startsWith(`${asof},${src},`) && l.includes(`,pos,${key},`)).reduce((s, l) => s + Number(l.split(',').pop()), 0);
const num = (s) => Number(String(s).replace(/[^\d]/g, ''));
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/fonts|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
    await p.route('**/fonts.googleapis.com/**', (r) => r.abort());
    const got = []; p.on('request', (r) => { const m = /data\/(\d{4})\//.exec(r.url()); if (m) got.push(m[1]); });
    await p.goto(BASE + 'index.html'); await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
    const idle = async () => { await p.waitForTimeout(60); await p.waitForFunction(() => !document.getElementById('hx-busy'), null, { timeout: 60000 }); await p.waitForTimeout(120); };
    const years = [...new Set(snaps.map((s) => s.asof.slice(0, 4)))].sort().reverse(), last = snaps[snaps.length - 1].asof;
    ok((await p.$$eval('#f-year option', (o) => o.map((x) => x.value))).join() === years.join(), 'year picker lists every year', years.join());
    ok(await p.$eval('#f-asof', (e) => e.value) === last, 'opens on the newest round');
    ok(new Set(got).size === 1, 'only the newest year is downloaded at first', [...new Set(got)].join());
    for (const y of years.slice().reverse()) {
      await p.selectOption('#f-year', y); await idle();
      const want = snaps.map((s) => s.asof).filter((a) => a.startsWith(y));
      ok((await p.$$eval('#f-asof option', (o) => o.map((x) => x.value))).reverse().join() === want.join(), `${+y + 543}: round list holds that year only`);
      for (const a of want) {
        await p.selectOption('#f-asof', a); await idle();
        const gap = snaps.find((s) => s.asof === a).no_j18, hero = num(await p.$eval('#hero-v', (e) => e.textContent)), vac = await p.$eval('#k-vac', (e) => e.textContent);
        ok(hero === fact(a, 'act', 'มีคนครอง') && (gap ? vac === '—' : num(vac) === fact(a, 'j18', 'ว่าง')) && (await p.$eval('#gapnote', (e) => e.hidden)) === !gap, `${a}: headcount and vacancies match the files`, hero + ' / ' + vac);
      }
    }
    for (const y of years.filter((v) => years.includes(String(v - 1)))) {
      await p.selectOption('#f-year', y); await idle(); await p.selectOption('#f-asof', y + '-01-01'); await idle();
      const d = fact(y + '-01-01', 'act', 'มีคนครอง') - fact(y - 1 + '-12-01', 'act', 'มีคนครอง'), t = await p.$eval('#hero-d', (e) => e.innerText);
      ok(num(t.split('จาก')[0]) === Math.abs(d) && t.includes('1 ธ.ค. ' + (y - 1 + 543)), `January ${+y + 543} is compared with December`, t);
      await p.click('nav [data-tab="trend"]'); await p.waitForTimeout(200);
      ok((await p.$$eval('#tk-tb tbody tr', (r) => r.length)) === snaps.filter((s) => s.asof.startsWith(y)).length, `${+y + 543}: trend table holds that year only`);
      ok((await p.$eval('#ch-tprov', (e) => e.innerText)).includes('2568') === false || y !== '2026', 'trend chart has no earlier year');
      await p.click('nav [data-tab="overview"]');
    }
    for (const src of ['act', 'j18']) { // ทุกแท็บของทุกปีเปิดได้ ไม่มีข้อผิดพลาด
      await p.click(`#seg button[data-src=${src}]`);
      for (const y of years) { await p.selectOption('#f-year', y); await idle(); for (const t of await p.$$eval('#tabs button', (x) => x.map((e) => e.dataset.tab))) { await p.click(`#tabs [data-tab="${t}"]`); await p.waitForTimeout(80); } }
    }
    ok(errs.length === 0, 'no page errors on any tab, year or source', errs.slice(0, 3).join(' | '));
  } catch (e) { failed++; console.log('  ✗ crashed: ' + e.message.split('\n')[0]); }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
