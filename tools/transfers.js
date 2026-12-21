#!/usr/bin/env node
// ตรวจการถ่ายโอน รพ.สต. ให้ อบจ. โดยเทียบรอบก่อนกับรอบนี้ แล้วเขียน data/transfer_units.csv (ยอดรวมรายหน่วยงาน ไม่มีข้อมูลรายบุคคล)
//
//   node tools/transfers.js 2026-11-01 2026-12-01            เทียบรอบ 1 พ.ย. กับ 1 ธ.ค. แล้วบันทึกผลของรอบ 1 ธ.ค.
//   node tools/transfers.js 2026-11-01 2026-12-01 --dry-run  แสดงผลอย่างเดียว ไม่เขียนไฟล์
//   (add-round.js เรียกใช้ให้อัตโนมัติเมื่อเพิ่มรอบใหม่)
//
// กติกา: บุคลากรที่ครองตำแหน่งในรอบก่อน จะนับว่า "ถ่ายโอน" เมื่อ
//   ก) ตำแหน่งเดิมว่างลงในรอบนี้ และเหตุที่ว่างมีคำว่า "อบจ" หรือ "ส่วนท้องถิ่น" (มักเป็นพนักงานกระทรวง เช่น
//      "สิ้นสุดการจ้าง เนื่องจากถ่ายโอนบุคลากรให้แก่ อบจ." หรือ "ลักษณะต้องห้าม(8)...ลูกจ้างของราชการส่วนท้องถิ่น")
//   ข) ตำแหน่งเดิมว่างลงในรอบนี้ ด้วยเหตุ "ให้โอน" และมีผลวันที่ 1–2 ต.ค. (วันถ่ายโอนต้นปีงบ) — หน่วยงานใดก็ได้
//      ไฟล์ไม่ระบุปลายทาง; "ให้โอน" ที่มีผลวันอื่นถือเป็นการโอนตามปกติ ไม่นับ
//   ค) ตำแหน่งเดิมเป็นของ รพ.สต. และถูกตัดออกจาก จ.18 ทั้งตำแหน่ง และไม่พบบุคคลนั้นในไฟล์ใดของรอบนี้ (ข้าราชการที่ตัดโอนตำแหน่ง)
// คอลัมน์ basis = ที่มาทั้งหมดของหน่วยงานนั้น คั่นด้วย | (ระบุในไฟล์ / ให้โอน / ตำแหน่งถูกตัดออก)
// สถานะหน่วยงาน: "ทั้งแห่ง" = ไม่มีผู้ปฏิบัติงานจริงเหลือในรอบนี้, "บางส่วน" = ยังมีผู้ปฏิบัติงานอยู่
const fs = require('fs');
const path = require('path');
const { DATA, readRound, cell } = require('./lib');

const HDR = 'asof,province,amphur,ucode,unit,unit_type,status,gov,moph,other,eff_date,basis';
const BASES = ['ระบุในไฟล์', 'ให้โอน', 'ตำแหน่งถูกตัดออก'];
const FY_START = /^\d{4}-10-0[12]$/; // "ให้โอน" นับเฉพาะที่มีผล 1–2 ต.ค. (วันถ่ายโอนต้นปีงบประมาณ)
const T = (v) => String(v ?? '').trim();
const ser = (s) => (s === '' || s == null ? '' : new Date(Date.UTC(1899, 11, 30) + s * 864e5).toISOString().slice(0, 10));
const ptype = (v) => String(v).replace(/^\d+\./, '');

function detect(prev, cur, asof) {
  const pos = new Map(cur.j18.rows.map((r) => [String(r[3]), r]));
  const empJ = new Set(cur.j18.rows.map((r) => String(r[2])).filter(Boolean));
  const empA = new Set(cur.act.rows.map((r) => String(r[3])).filter(Boolean));
  const hc = new Map();
  for (const r of cur.act.rows) if (String(r[33]) === '1') hc.set(String(r[38]), (hc.get(String(r[38])) || 0) + 1);
  const U = new Map();
  for (const r of prev.j18.rows) {
    if (r[57] !== '1.มีคนครอง') continue;
    const d = pos.get(String(r[3])), e = String(r[2]);
    let basis = null, eff = '';
    if (d && d[57] === '2.ตำแหน่งว่าง' && /อบจ|ส่วนท้องถิ่น/.test(T(d[162]))) { basis = 'ระบุในไฟล์'; eff = ser(d[161]); }
    else if (d && d[57] === '2.ตำแหน่งว่าง' && T(d[162]) === 'ให้โอน' && FY_START.test(ser(d[161]))) { basis = 'ให้โอน'; eff = ser(d[161]); }
    else if (!d && !empJ.has(e) && !empA.has(e) && T(r[22]) === 'รพ.สต./สอ.') basis = 'ตำแหน่งถูกตัดออก';
    if (!basis) continue;
    const u = String(r[18]);
    const fix = u === '5595'; // รพ.ลำพูน จัดเป็น รพศ. (เหมือน add-round.js)
    if (!U.has(u)) U.set(u, { province: T(r[15]), amphur: T(r[17]), unit: (T(r[19]) + T(r[20])).replace(fix ? /^รพท./ : /^$/, 'รพศ.'), utype: fix ? 'รพศ.' : T(r[22]), gov: 0, moph: 0, other: 0, eff: new Set(), basis: new Set() });
    const x = U.get(u), p = ptype(r[0]);
    if (p === 'ข้าราชการ') x.gov++; else if (p === 'พนักงานกระทรวง') x.moph++; else x.other++;
    if (eff) x.eff.add(eff);
    x.basis.add(basis);
  }
  return [...U.entries()].map(([u, x]) => [
    asof, x.province, x.amphur, u, x.unit, x.utype, hc.get(u) ? 'บางส่วน' : 'ทั้งแห่ง', x.gov, x.moph, x.other,
    [...x.eff].sort()[0] || '', BASES.filter((b) => x.basis.has(b)).join('|'),
  ]).sort((a, b) => a[1].localeCompare(b[1], 'th') || a[2].localeCompare(b[2], 'th') || a[4].localeCompare(b[4], 'th'));
}

// แทนที่แถวของรอบนั้นใน transfer_units.csv (รันซ้ำได้)
function save(asof, rows) {
  const f = path.join(DATA, 'transfer_units.csv');
  const old = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').slice(1).filter((l) => l && !l.startsWith(asof + ',')) : [];
  const all = [...old, ...rows.map((r) => r.map(cell).join(','))].sort((a, b) => (a.slice(0, 10) < b.slice(0, 10) ? -1 : a.slice(0, 10) > b.slice(0, 10) ? 1 : 0));
  fs.writeFileSync(f, HDR + '\n' + all.join('\n') + '\n');
}

function summary(rows) {
  const by = {};
  for (const r of rows) {
    const s = (by[r[1]] ||= { units: 0, whole: 0, gov: 0, moph: 0, other: 0 });
    if (r[5] === 'รพ.สต./สอ.') { s.units++; if (r[6] === 'ทั้งแห่ง') s.whole++; }
    s.gov += r[7]; s.moph += r[8]; s.other += r[9];
  }
  return by;
}

module.exports = { detect, save, summary };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const [a, b] = argv.filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x));
  const i = argv.indexOf('--src');
  const src = i >= 0 ? argv[i + 1] : require('./lib').DEFAULT_SRC;
  if (!a || !b) { console.error('usage: node tools/transfers.js PREV_ASOF ASOF [--src DIR] [--dry-run]'); process.exit(1); }
  const rows = detect(readRound(src, a), readRound(src, b), b);
  console.log(`ถ่ายโอน ${a} → ${b}:`, rows.length ? summary(rows) : 'ไม่พบ');
  if (!argv.includes('--dry-run')) { save(b, rows); console.log('บันทึก data/transfer_units.csv', rows.length, 'หน่วยงาน'); }
}
