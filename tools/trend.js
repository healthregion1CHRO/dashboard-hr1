#!/usr/bin/env node
// สร้าง data/<ปี>/trend_u.csv: ตัวเลขหลักรายหน่วยงานของทุกรอบในปีนั้น (ไฟล์เล็ก ใช้วาดแนวโน้มและเทียบรอบก่อน)
// คำนวณจาก facts_u_* และ retire_u_* รันซ้ำได้ (add-round.js เรียกใช้ให้อัตโนมัติ)
//   node tools/trend.js 2568     สร้างของปีเดียว (ไม่ระบุ = ทุกปี)
const fs = require('fs');
const path = require('path');
const { DATA, beOf, yearDir, retFY } = require('./lib');
const TREND_HDR = 'asof,src,ucode,ptype,hc,active,leave,vacant,cross,retire5';

function roundRows(asof) {
  const ymd = asof.replace(/-/g, ''), fy0 = retFY(asof);
  const rows = (k) => fs.readFileSync(path.join(yearDir(asof), `${k}_${ymd}.csv`), 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
  const m = new Map();
  const get = (r) => { const k = r.slice(0, 4).join(','); if (!m.has(k)) m.set(k, [0, 0, 0, 0, 0, 0]); return m.get(k); };
  for (const r of rows('facts_u')) {
    const o = get(r), dim = r[4], key = r[5], n = +r[r.length - 1];
    if (dim === 'pos' && key === 'มีคนครอง') o[0] += n;
    if (dim === 'status' && key === 'ปฏิบัติงาน') o[1] += n;
    if (dim === 'status' && key === 'ลาศึกษา') o[2] += n;
    if (dim === 'pos' && key === 'ว่าง') o[3] += n;
    if (dim === 'cross' && key !== 'ตรง จ.18') o[4] += n;
  }
  for (const r of rows('retire_u')) if (+r[4] >= fy0 && +r[4] < fy0 + 5) get(r)[5] += +r[5];
  return [...m.keys()].sort().map((k) => k + ',' + m.get(k).join(','));
}

const rounds = () => JSON.parse(fs.readFileSync(path.join(DATA, 'snapshots.json'), 'utf8')).map((s) => s.asof).sort();
function build(year) {
  const asofs = rounds().filter((a) => beOf(a) === +year), out = [TREND_HDR];
  for (const a of asofs) out.push(...roundRows(a));
  fs.writeFileSync(path.join(DATA, String(year), 'trend_u.csv'), out.join('\n') + '\n');
  return { rounds: asofs.length, rows: out.length - 1 };
}

// ไฟล์รวมของแต่ละปีมีแถวของ "รอบสุดท้ายของปีก่อน" อยู่ด้วย เพื่อให้รอบแรกของปีมีรอบก่อนให้เทียบ (หน้าเว็บใช้เทียบเท่านั้น ไม่แสดงเป็นรอบของปีนั้น)
const YEAR_FILES = ['facts', 'lines', 'retire', 'units', 'docs', 'trend_u'];
function syncBase(year) {
  const dir = path.join(DATA, String(year)); if (!fs.existsSync(path.join(dir, 'facts.csv'))) return null;
  const base = rounds().filter((a) => beOf(a) === year - 1).pop(), ce = String(year - 543);
  for (const k of YEAR_FILES) {
    const f = path.join(dir, k + '.csv'), [hdr, ...rows] = fs.readFileSync(f, 'utf8').trim().split(/\r?\n/);
    const old = base ? fs.readFileSync(path.join(DATA, String(year - 1), k + '.csv'), 'utf8').trim().split(/\r?\n/).filter((l) => l.startsWith(base + ',')) : [];
    fs.writeFileSync(f, [hdr, ...old, ...rows.filter((l) => l.startsWith(ce + '-'))].join('\n') + '\n');
  }
  return base || null;
}
module.exports = { build, syncBase, rounds };
if (require.main === module) {
  const years = process.argv[2] ? [+process.argv[2]] : [...new Set(rounds().map(beOf))];
  for (const y of years) { const r = build(y); console.log(`เขียน ${y}/trend_u.csv`, r.rows, 'แถว', r.rounds, 'รอบ'); }
  for (const y of new Set(years.flatMap((v) => [v, v + 1]))) syncBase(y);
}
