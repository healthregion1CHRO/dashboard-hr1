// ส่วนที่ใช้ร่วมกันของสคริปต์ใน tools/: อ่านไฟล์ xlsx ของแต่ละรอบ + จัดคอลัมน์ให้อยู่ตำแหน่งมาตรฐาน
const fs = require('fs');
const path = require('path');

// ติดตั้ง xlsx ไว้นอก Google Drive (npm บนไดรฟ์ G:/H: ได้ไฟล์ว่าง): ดู tools/README.md
const XLSX = (() => {
  const where = [path.join(require('os').homedir(), '.dashboard-hr1-tools', 'node_modules', 'xlsx'), 'xlsx'];
  for (const p of where) { try { return require(p); } catch (e) { /* try next */ } }
  console.error('ไม่พบไลบรารี xlsx — ติดตั้งก่อน (ครั้งเดียว):\n  npm install --prefix "%USERPROFILE%\\.dashboard-hr1-tools" xlsx@0.18.5');
  process.exit(1);
})();

const DEFAULT_SRC = process.env.HR1_XLSX_DIR || 'G:/My Drive/5. สุภัทร/ไฟล์ข้อมูล ปฏิบัติจริง+จ18/2569';
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');

function readSheet(srcDir, kind, asof) {
  const name0 = `ไฟล์ข้อมูล ${kind} - เขตสุขภาพที่ 1_(${asof}).xlsx`;
  let f = path.join(srcDir, name0);
  // ข้ามปี: ถ้าไม่อยู่ในโฟลเดอร์ที่ระบุ ลองโฟลเดอร์ปี พ.ศ. ของรอบนั้น (เช่น .../2569 กับ .../2570)
  if (!fs.existsSync(f)) f = path.join(path.dirname(srcDir), String(+asof.slice(0, 4) + 543), name0);
  if (!fs.existsSync(f)) throw new Error('ไม่พบไฟล์: ' + path.join(srcDir, name0));
  console.log('อ่าน', path.basename(f), '...');
  const wb = XLSX.readFile(f, { dense: true });
  const name = wb.SheetNames.find((s) => s !== 'สรุป');
  const r = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true, blankrows: false });
  return align(r, kind);
}

// รูปแบบไฟล์ต่างกันตามช่วงเวลา (2567-2568 หัวตารางอยู่แถวอื่น และคอลัมน์ไม่ตรงกับ 2569) แต่ชื่อหัวตารางภาษาไทยคงที่
// จึงหาคอลัมน์จากชื่อหัว แล้วย้ายค่ามาไว้ที่ตำแหน่งมาตรฐาน (ตำแหน่งของไฟล์ปี 2569) ที่สคริปต์อื่นใช้อ้างอิง
// ถ้าหาหัวไม่พบ หรือพบซ้ำ จะหยุดทำงานแทนที่จะคำนวณผิด
const J = 'ตามจ.18-', A = 'ตามปฏิบัติ-', FTE = 'วุฒิที่ใช้กับการเบิกพตส.(FTE)-สาขาวุฒิบัตรความเชี่ยวชาญ';
const HEAD = {
  'จ.18': {
    0: 'ประเภทบุคลากร', 2: 'employee_id', 3: 'position_id', 15: J + 'จังหวัด', 17: J + 'อำเภอ', 18: J + 'รหัสหน่วยงาน',
    19: J + 'คำนำหน้าหน่วยงาน', 20: J + 'ชื่อหน่วยงาน', 22: J + 'ประเภทหน่วยงาน', 55: 'เพศ', 56: 'สถานะการดำรงตำแหน่ง',
    57: 'สถานะตำแหน่ง', 59: 'วันครบเกษียณ', 60: 'วันบรรจุ/จ้าง', 83: [J + 'สายงานตามft', J + 'สายงานตามfte'], 87: J + 'ระดับตำแหน่ง',
    147: FTE, 161: 'วันที่ตน.ว่างลงล่าสุด', 162: 'ความเคลื่อนไหวที่ทำให้ตน.ว่างลงล่าสุด',
  },
  'ตามปฏิบัติ': {
    0: 'ประเภทบุคลากร', 1: 'สถานะการปฏิบัติ', 3: 'employee_id', 4: 'position_id', 33: A + 'เขต', 35: A + 'จังหวัด',
    38: A + 'รหัสหน่วยงาน', 39: A + 'คำนำหน้าหน่วยงาน', 40: A + 'ชื่อหน่วยงาน', 45: A + 'ประเภทหน่วยงาน', 55: 'เพศ',
    57: 'วันครบเกษียณ', 58: 'วันบรรจุ/จ้าง', 67: 'สถานะการปฏิบัติราชการปัจจุบัน', 74: [J + 'สายงานตามft', J + 'สายงานตามfte'], 78: J + 'ระดับตำแหน่ง',
    129: FTE,
  },
};
const norm = (v) => String(v).replace(/\s+/g, '');
function align(r, kind) {
  const h = r.findIndex((x) => x.some((v) => norm(v) === 'position_id'));
  if (h < 0 || h > 9) throw new Error(kind + ': ไม่พบแถวหัวตาราง');
  const head = r[h].map(norm), map = [];
  for (const [i, want] of Object.entries(HEAD[kind])) {
    const names = [].concat(want), at = head.flatMap((v, k) => (names.includes(v) ? [k] : []));
    if (at.length !== 1) throw new Error(`${kind}: พบหัวตาราง "${names[0]}" ${at.length} คอลัมน์ (ต้องมี 1) — รูปแบบไฟล์เปลี่ยน ต้องปรับ HEAD ใน tools/lib.js`);
    map.push([+i, at[0]]);
  }
  const pid = map.find(([i]) => i === (kind === 'จ.18' ? 3 : 4))[1];
  let s = h + 1; while (s < r.length && norm(r[s][pid]) === 'position_id') s++; // ข้ามแถวหัวย่อย (รหัสอังกฤษ)
  return { rows: r.slice(s).filter((x) => x.some((v) => v !== '')).map((x) => { const o = []; for (const [i, k] of map) o[i] = x[k]; return o; }) };
}

// อ่านทั้ง 2 ไฟล์ของรอบนั้น
function readRound(srcDir, asof) {
  return { j18: readSheet(srcDir, 'จ.18', asof), act: readSheet(srcDir, 'ตามปฏิบัติ', asof) };
}

// ข้อมูลเก็บแยกโฟลเดอร์ตามปี พ.ศ. ของรอบ: data/2567, data/2568, ...
const beOf = (asof) => +asof.slice(0, 4) + 543;
const yearDir = (asof) => path.join(DATA, String(beOf(asof)));
// ปีงบแรกที่นับเกษียณ = ปี พ.ศ. ของรอบ + 1 ทุกรอบในปีเดียวกันจึงใช้ช่วงเดียวกันและเทียบกันได้ (ต้องตรงกับ retFY ใน index.html)
const retFY = (asof) => beOf(asof) + 1;

const cell = (v) => { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };

module.exports = { XLSX, DEFAULT_SRC, ROOT, DATA, readRound, cell, beOf, yearDir, retFY };
