// ส่วนที่ใช้ร่วมกันของสคริปต์ใน tools/: อ่านไฟล์ xlsx ของแต่ละรอบ + ตรวจตำแหน่งคอลัมน์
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
  const r = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true });
  // แถว 4-6 = เลขคอลัมน์ / หัวข้อไทย / รหัสอังกฤษ ; ข้อมูลเริ่มแถวที่ 7
  return { cols: r[5].map(String), rows: r.slice(6).filter((x) => x.some((v) => v !== '')) };
}

// ตรวจว่าคอลัมน์อยู่ตำแหน่งเดิม (ถ้ากรมเปลี่ยนรูปแบบไฟล์ จะหยุดทำงานแทนที่จะคำนวณผิด)
function expectCols(t, label, spec) {
  for (const [i, name] of Object.entries(spec)) {
    if (t.cols[i] !== name) throw new Error(`${label}: คอลัมน์ ${+i + 1} ควรเป็น "${name}" แต่พบ "${t.cols[i]}" — รูปแบบไฟล์เปลี่ยน ต้องปรับสคริปต์`);
  }
}
const J18_COLS = {
  0: 'ประเภทบุคลากร', 2: 'employee_id', 3: 'position_id', 15: 'province_name', 17: 'amphur_name', 18: 'ou_path3_code',
  19: 'rev_short_prefix', 20: 'rev_name', 22: 'pay_จัดประเภทส่วนราชการ', 55: 'gender_name', 56: 'employment_rev_status',
  57: 'สถานะตำแหน่ง', 59: 'retirement_date', 60: 'enrollment_date', 83: 'สายงานตาม ft', 87: 'pay_position_level_name',
  147: 'fte_specialist_name', 161: 'empty_date', 162: 'empty_movement_name',
};
const ACT_COLS = {
  0: 'ประเภทบุคลากร', 1: '?column?', 3: 'employee_id', 4: 'position_id', 33: 'assign_area', 35: 'assign_province_name',
  38: 'assign_ou_path3_code', 39: 'assign_rev_short_prefix', 40: 'assign_rev_name', 45: 'จัดประเภทส่วนราชการ', 55: 'gender_name',
  57: 'retirement_date', 58: 'enrollment_date', 67: 'employment_rev_status', 74: 'ตำแหน่งสายงานตาม fte', 78: 'position_level_name',
  129: 'fte_specialist_name',
};

// อ่านทั้ง 2 ไฟล์ของรอบนั้น
function readRound(srcDir, asof) {
  const j18 = readSheet(srcDir, 'จ.18', asof);
  const act = readSheet(srcDir, 'ตามปฏิบัติ', asof);
  expectCols(j18, 'จ.18', J18_COLS);
  expectCols(act, 'ตามปฏิบัติ', ACT_COLS);
  return { j18, act };
}

const cell = (v) => { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };

module.exports = { XLSX, DEFAULT_SRC, ROOT, DATA, readRound, cell };
