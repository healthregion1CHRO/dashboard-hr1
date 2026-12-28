#!/usr/bin/env node
// สร้าง data/trend_u.csv: ตัวเลขหลักรายหน่วยงานของทุกรอบ (ไฟล์เล็ก โหลดตั้งแต่เปิดหน้า ใช้วาดแนวโน้มและเทียบรอบก่อน)
// คำนวณจาก facts_u_* และ retire_u_* ใน data/ ทั้งหมด รันซ้ำได้ (add-round.js เรียกใช้ให้อัตโนมัติ)
const fs = require('fs');
const path = require('path');
const DATA = path.resolve(__dirname, '..', 'data');
const RET5 = [2570, 2574]; // ปีงบที่นับเป็น "เกษียณใน 5 ปีงบ" ต้องตรงกับ index.html

function build() {
  const asofs = JSON.parse(fs.readFileSync(path.join(DATA, 'snapshots.json'), 'utf8')).map((s) => s.asof).sort();
  const out = ['asof,src,ucode,ptype,hc,active,leave,vacant,cross,retire5'];
  for (const asof of asofs) {
    const ymd = asof.replace(/-/g, '');
    const rows = (k) => fs.readFileSync(path.join(DATA, `${k}_${ymd}.csv`), 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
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
    for (const r of rows('retire_u')) if (+r[4] >= RET5[0] && +r[4] <= RET5[1]) get(r)[5] += +r[5];
    for (const k of [...m.keys()].sort()) out.push(k + ',' + m.get(k).join(','));
  }
  fs.writeFileSync(path.join(DATA, 'trend_u.csv'), out.join('\n') + '\n');
  return { rounds: asofs.length, rows: out.length - 1 };
}
module.exports = { build };
if (require.main === module) { const r = build(); console.log('เขียน trend_u.csv', r.rows, 'แถว', r.rounds, 'รอบ'); }
