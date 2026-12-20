#!/usr/bin/env node
// เพิ่มข้อมูลรอบใหม่ให้แดชบอร์ดจากไฟล์ จ.18 + ไฟล์ตามปฏิบัติ (xlsx)
//
//   node tools/add-round.js 2027-01-01              เพิ่มรอบ 1 ม.ค. 2570
//   node tools/add-round.js 2026-10-01 --check      ตรวจว่าสคริปต์ให้ผลตรงกับรอบที่มีอยู่แล้ว (ไม่เขียนไฟล์)
//   node tools/add-round.js 2027-01-01 --src "D:/xlsx"   ใช้โฟลเดอร์ไฟล์ xlsx อื่น
//   node tools/add-round.js 2027-01-01 --uploaded 2027-01-15   กำหนดวันที่อัปโหลด (ค่าเริ่มต้น = วันนี้)
//
// ผลลัพธ์ (เมื่อไม่ใช้ --check):
//   - ต่อท้ายแถวรอบใหม่ใน data/facts.csv, lines.csv, retire.csv, units.csv, docs.csv
//   - สร้าง data/facts_u_YYYYMMDD.csv, lines_u_YYYYMMDD.csv, retire_u_YYYYMMDD.csv
//   - เพิ่มรอบใน data/snapshots.json, data/doc_rounds.json
//   - เพิ่มรอบใน ROUNDS และรายการโหลดไฟล์ (__load) ใน index.html
//   - แก้รายการรอบใน README.md
// ไม่มีข้อมูลรายบุคคลออกไปในไฟล์ผลลัพธ์ — เป็นยอดรวมระดับจังหวัด/หน่วยงานเท่านั้น

const fs = require('fs');
const path = require('path');
// ติดตั้ง xlsx ไว้นอก Google Drive (npm บนไดรฟ์ G:/H: ได้ไฟล์ว่าง): ดู tools/README.md
const XLSX = (() => {
  const where = [path.join(require('os').homedir(), '.dashboard-hr1-tools', 'node_modules', 'xlsx'), 'xlsx'];
  for (const p of where) { try { return require(p); } catch (e) { /* try next */ } }
  console.error('ไม่พบไลบรารี xlsx — ติดตั้งก่อน (ครั้งเดียว):\n  npm install --prefix "%USERPROFILE%\\.dashboard-hr1-tools" xlsx@0.18.5');
  process.exit(1);
})();

// ---------- args ----------
const argv = process.argv.slice(2);
const asof = argv.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const CHECK = argv.includes('--check');
if (!asof) { console.error('usage: node tools/add-round.js YYYY-MM-DD [--check] [--src DIR] [--uploaded YYYY-MM-DD]'); process.exit(1); }
const SRC_DIR = opt('--src') || process.env.HR1_XLSX_DIR || 'G:/My Drive/5. สุภัทร/ไฟล์ข้อมูล ปฏิบัติจริง+จ18/2569';
const today = new Date(); const pad = (n) => String(n).padStart(2, '0');
const UPLOADED = opt('--uploaded') || `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
const ROOT = path.resolve(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const YMD = asof.replace(/-/g, '');

// ---------- read xlsx ----------
function readSheet(kind) {
  const f = path.join(SRC_DIR, `ไฟล์ข้อมูล ${kind} - เขตสุขภาพที่ 1_(${asof}).xlsx`);
  if (!fs.existsSync(f)) throw new Error('ไม่พบไฟล์: ' + f);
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
const j18 = readSheet('จ.18');
const act = readSheet('ตามปฏิบัติ');
expectCols(j18, 'จ.18', {
  0: 'ประเภทบุคลากร', 3: 'position_id', 15: 'province_name', 18: 'ou_path3_code', 19: 'rev_short_prefix', 20: 'rev_name',
  22: 'pay_จัดประเภทส่วนราชการ', 55: 'gender_name', 56: 'employment_rev_status', 57: 'สถานะตำแหน่ง', 59: 'retirement_date',
  60: 'enrollment_date', 83: 'สายงานตาม ft', 87: 'pay_position_level_name', 147: 'fte_specialist_name',
});
expectCols(act, 'ตามปฏิบัติ', {
  0: 'ประเภทบุคลากร', 1: '?column?', 4: 'position_id', 33: 'assign_area', 35: 'assign_province_name', 38: 'assign_ou_path3_code',
  39: 'assign_rev_short_prefix', 40: 'assign_rev_name', 45: 'จัดประเภทส่วนราชการ', 55: 'gender_name', 57: 'retirement_date',
  58: 'enrollment_date', 67: 'employment_rev_status', 74: 'ตำแหน่งสายงานตาม fte', 78: 'position_level_name', 129: 'fte_specialist_name',
});

// ---------- rules ----------
const asofD = new Date(asof + 'T00:00:00Z');
const ser2d = (s) => (s === '' || s == null ? null : new Date(Date.UTC(1899, 11, 30) + (+s) * 86400000)); // Excel serial -> date
const ptypeOf = (v) => String(v).replace(/^\d+\./, '');
const T = (v) => String(v ?? '').trim();
const S = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const fyOf = (d) => d.getUTCFullYear() + 543 + (d.getUTCMonth() >= 9 ? 1 : 0); // ปีงบประมาณ พ.ศ. (เริ่ม ต.ค.)
const asofFY = fyOf(asofD);
const UTYPE_FIX = { 5595: 'รพศ.' }; // รพ.ลำพูน จัดเป็น รพศ.
const SPEC_FIX = {
  'สาขาจิตเวชศาสตร์ เด็กและวัยรุ่น': 'สาขาจิตเวชศาสตร์เด็กและวัยรุ่น',
  'สาขาออร์โธปิดิกส์': 'สาขาศัลยศาสตร์ออร์โธปิดิกส์',
  'สาขาศัลยศาสตร์(4 ปี)': 'สาขาศัลยศาสตร์',
  'สาขาศัลยศาสตร์(3 ปี)': 'สาขาศัลยศาสตร์',
  'สาขาสูติศาสตร์และนรีเวชวิทยา': 'สาขาสูติศาสตร์-นรีเวชวิทยา',
  'อนุสาขากุมารเวชศาสตร์โรคต่อมไร้ท่อและเมตาบอลิสม': 'อนุสาขากุมารเวชศาสตร์โรคต่อมไร้ท่อและเมแทบอลิซึม',
  'อนุสาขาอายุรศาสตร์โรคต่อมไร้ท่อและเมตะบอลิสม': 'อนุสาขาอายุรศาสตร์โรคต่อมไร้ท่อและเมแทบอลิซึม',
  'สาขาโสต นาสิก ลาริงซ์วิทยา': 'สาขาโสต ศอ นาสิกวิทยา',
  'อนุสาขามะเร็งวิทยานรีเวช': 'อนุสาขามะเร็งนรีเวชวิทยา',
};
function tenure(d) {
  if (!d) return null;
  const y = Math.floor((asofD - d) / 86400000 / 365.25);
  if (y < 1) return 'ต่ำกว่า 1 ปี';
  if (y < 5) return '1–4 ปี';
  if (y < 10) return '5–9 ปี';
  if (y < 20) return '10–19 ปี';
  if (y < 30) return '20–29 ปี';
  return '30 ปีขึ้นไป';
}
function level(v) {
  v = S(v);
  if (v === 'ชำนาญงาน' || v === 'อาวุโส') return 'ชำนาญงาน/อาวุโส';
  if (['เชี่ยวชาญ', 'ทรงคุณวุฒิ', 'สูง', 'ต้น', 'ทักษะพิเศษ'].includes(v)) return 'เชี่ยวชาญขึ้นไป';
  return v || null;
}
const CROSS = (v) => S(v).includes('ข้ามหน่วยงาน');

// ไฟล์ จ.18 ไม่มีสถานะข้ามหน่วยงาน -> ดูจากไฟล์ตามปฏิบัติด้วย position_id
const actCross = new Map(act.rows.map((r) => [String(r[4]), CROSS(r[1])]));
const fixUnit = (x) => { if (UTYPE_FIX[x.ucode]) { x.utype = UTYPE_FIX[x.ucode]; x.unit = x.unit.replace(/^รพท\./, 'รพศ.'); } return x; };
const SRC = {
  act: act.rows.filter((r) => String(r[33]) === '1').map((r) => fixUnit({ // เฉพาะผู้ปฏิบัติงานในเขต 1
    ptype: ptypeOf(r[0]), occ: true, ucode: String(r[38]), unit: T(r[39]) + T(r[40]), province: S(r[35]), utype: S(r[45]),
    gender: S(r[55]), study: S(r[67]) === 'ลาศึกษา', enroll: ser2d(r[58]), retire: ser2d(r[57]), level: level(r[78]),
    line: S(r[74]), spec: S(r[129]), cross: CROSS(r[1]),
  })),
  j18: j18.rows.map((r) => {
    const occ = r[57] === '1.มีคนครอง';
    return fixUnit({
      ptype: ptypeOf(r[0]), occ, ucode: String(r[18]), unit: T(r[19]) + T(r[20]), province: S(r[15]), utype: S(r[22]),
      gender: S(r[55]), study: S(r[56]) === 'ลาศึกษา', enroll: ser2d(r[60]), retire: ser2d(r[59]), level: level(r[87]),
      line: S(r[83]), spec: S(r[147]), cross: occ && actCross.get(String(r[3])) === true,
    });
  }),
};

// กลุ่มสาขาแพทย์: ใช้คู่ สาขา -> กลุ่ม จาก docs.csv เดิม
const GROUP = new Map();
for (const l of fs.readFileSync(path.join(DATA, 'docs.csv'), 'utf8').trim().split(/\r?\n/).slice(1)) { const c = l.split(','); GROUP.set(c[7], c[6]); }
const unknownSpec = new Set();
const groupOf = (sp) => { if (GROUP.has(sp)) return GROUP.get(sp); unknownSpec.add(sp); return 'สาขาอื่น ๆ'; };

// ---------- aggregate ----------
const add = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
const out = { facts: [], facts_u: [], lines: [], lines_u: [], retire: [], retire_u: [], units: [], docs: [] };
for (const src of ['act', 'j18']) {
  const R = SRC[src];
  for (const geo of ['province', 'ucode']) {
    const F = new Map(), L = new Map(), RT = new Map();
    for (const x of R) {
      const g = x[geo];
      const f = (dim, key) => key && add(F, [g, x.ptype, dim, key].join('\t'));
      const lk = [g, x.ptype, x.line].join('\t');
      if (!L.has(lk)) L.set(lk, [0, 0, 0, 0, 0]); // filled, vacant, leave, cross, retire5
      const l = L.get(lk);
      if (!x.occ) { f('pos', 'ว่าง'); l[1]++; continue; }
      f('pos', 'มีคนครอง');
      f('status', x.study ? 'ลาศึกษา' : 'ปฏิบัติงาน');
      f('gender', x.gender);
      if (geo === 'province') f('unit', x.utype);
      f('tenure', tenure(x.enroll));
      if (x.ptype === 'ข้าราชการ') f('level', x.level);
      f('cross', x.cross ? 'ไม่ตรง จ.18 (ข้ามหน่วยงาน)' : 'ตรง จ.18');
      l[0]++; if (x.study) l[2]++; if (x.cross) l[3]++;
      if (x.retire) {
        const fy = fyOf(x.retire);
        if (fy >= asofFY && fy < asofFY + 5) l[4]++;
        if (fy >= asofFY && fy < asofFY + 10) add(RT, [g, x.ptype, fy.toFixed(1)].join('\t'));
      }
    }
    const sfx = geo === 'province' ? '' : '_u';
    for (const [k, n] of F) out['facts' + sfx].push([asof, src, ...k.split('\t'), n]);
    for (const [k, v] of L) out['lines' + sfx].push([asof, src, ...k.split('\t'), ...v]);
    for (const [k, n] of RT) out['retire' + sfx].push([asof, src, ...k.split('\t'), n]);
  }
  const U = new Map();
  for (const x of R) {
    if (!U.has(x.ucode)) U.set(x.ucode, { unit: x.unit, province: x.province, utype: x.utype, hc: 0, vac: 0 });
    const u = U.get(x.ucode); if (x.occ) u.hc++; else u.vac++;
  }
  for (const [k, u] of U) out.units.push([asof, src, k, u.unit, u.province, u.utype, u.hc, u.vac]);
  const D = new Map();
  for (const x of R) {
    if (!x.occ || x.line !== 'นายแพทย์') continue;
    const sp = SPEC_FIX[x.spec] || x.spec || 'ไม่มีวุฒิบัตรสาขา';
    add(D, [x.ucode, x.province, x.utype, x.ptype, groupOf(sp), sp].join('\t'));
  }
  for (const [k, n] of D) out.docs.push([asof, src, ...k.split('\t'), n]);
}
// ชื่อหน่วยงานซ้ำกันคนละรหัส -> ต่อท้ายด้วย (รหัส)
const byName = new Map();
for (const u of out.units) { if (!byName.has(u[3])) byName.set(u[3], new Set()); byName.get(u[3]).add(u[2]); }
for (const u of out.units) if (byName.get(u[3]).size > 1) u[3] += ` (${u[2]})`;

// ---------- write ----------
const HDR = {
  facts: 'asof,src,province,ptype,dim,key,n', facts_u: 'asof,src,ucode,ptype,dim,key,n',
  lines: 'asof,src,province,ptype,line,filled,vacant,leave,cross,retire5', lines_u: 'asof,src,ucode,ptype,line,filled,vacant,leave,cross,retire5',
  retire: 'asof,src,province,ptype,fy,n', retire_u: 'asof,src,ucode,ptype,fy,n',
  units: 'asof,src,ucode,unit,province,unit_type,hc,vacant', docs: 'asof,src,ucode,province,unit_type,ptype,group,spec,n',
};
const DIM_ORDER = ['pos', 'status', 'cross', 'unit', 'gender', 'level', 'tenure'];
const cmp = (a, b) => { for (let i = 0; i < a.length; i++) { const x = String(a[i]), y = String(b[i]); if (x !== y) return x < y ? -1 : 1; } return 0; };
const cell = (v) => { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const rendered = {};
for (const [k, rows] of Object.entries(out)) {
  const key = k.startsWith('facts') ? (r) => [DIM_ORDER.indexOf(r[4]), r[1], r[2], r[3], r[5]] : (r) => r;
  rendered[k] = rows.slice().sort((a, b) => cmp(key(a), key(b))).map((r) => r.map(cell).join(','));
}
const fileOf = (k) => path.join(DATA, k.endsWith('_u') ? `${k}_${YMD}.csv` : `${k}.csv`);

if (CHECK) {
  let allOk = true;
  for (const [k, lines] of Object.entries(rendered)) {
    const f = fileOf(k);
    const ex = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.startsWith(asof + ',')) : [];
    const a = new Set(ex), b = new Set(lines);
    const missing = ex.filter((l) => !b.has(l)), extra = lines.filter((l) => !a.has(l));
    const ok = !missing.length && !extra.length;
    allOk = allOk && ok;
    console.log(`${ok ? 'ตรง  ' : 'ต่าง '} ${path.basename(f)}  เดิม ${ex.length} แถว / สคริปต์ ${lines.length} แถว` + (ok ? '' : `  (ต่าง ${missing.length}/${extra.length})`));
    for (const l of missing.slice(0, 3)) console.log('     - เดิม   ', l);
    for (const l of extra.slice(0, 3)) console.log('     + สคริปต์', l);
  }
  console.log(allOk ? '\nผลตรงกับข้อมูลเดิมทั้งหมด' : '\nมีบางแถวต่างจากข้อมูลเดิม (ดูด้านบน)');
  process.exit(0);
}

// กันเขียนซ้ำ
for (const k of Object.keys(rendered)) {
  const f = fileOf(k);
  if (k.endsWith('_u') ? fs.existsSync(f) : fs.readFileSync(f, 'utf8').includes('\n' + asof + ',')) {
    throw new Error(`รอบ ${asof} มีอยู่แล้วใน ${path.basename(f)} — ใช้ --check เพื่อเทียบ หรือลบรอบเดิมก่อน`);
  }
}
for (const [k, lines] of Object.entries(rendered)) {
  const f = fileOf(k);
  if (k.endsWith('_u')) fs.writeFileSync(f, HDR[k] + '\n' + lines.join('\n') + '\n');
  else {
    let cur = fs.readFileSync(f, 'utf8');
    if (cur.split('\n')[0] !== HDR[k]) throw new Error('หัวตารางไม่ตรง: ' + f);
    if (!cur.endsWith('\n')) cur += '\n';
    fs.writeFileSync(f, cur + lines.join('\n') + '\n');
  }
  console.log('เขียน', path.basename(f), lines.length, 'แถว');
}
const pyJson = (v) => JSON.stringify(v).replace(/":/g, '": ').replace(/,"/g, ', "').replace(/\},\{/g, '}, {') + '\n';
const sj = JSON.parse(fs.readFileSync(path.join(DATA, 'snapshots.json'), 'utf8'));
sj.push({ asof, uploaded: UPLOADED });
fs.writeFileSync(path.join(DATA, 'snapshots.json'), pyJson(sj));
const dr = JSON.parse(fs.readFileSync(path.join(DATA, 'doc_rounds.json'), 'utf8'));
dr.push({ asof, uploaded: UPLOADED, source: 'ไฟล์ จ.18 และไฟล์ตามปฏิบัติ', note: 'นายแพทย์ที่ครองตำแหน่ง รวมผู้ลาศึกษา' });
fs.writeFileSync(path.join(DATA, 'doc_rounds.json'), pyJson(dr));
console.log('เพิ่มรอบใน snapshots.json, doc_rounds.json (uploaded', UPLOADED + ')');

const ip = path.join(ROOT, 'index.html');
let h = fs.readFileSync(ip, 'utf8');
const m = h.match(/ROUNDS = \[([^\]]*)\];/);
if (!m) throw new Error('ไม่พบ ROUNDS ใน index.html');
const rounds = m[1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean);
const last = rounds[rounds.length - 1];
rounds.push(YMD);
h = h.replace(m[0], `ROUNDS = [${rounds.map((r) => `'${r}'`).join(', ')}];`);
for (const k of ['facts_u', 'lines_u', 'retire_u']) {
  const a = `"${k}_${last}": "${k}_${last}.csv"`;
  if (!h.includes(a)) throw new Error('ไม่พบรายการโหลด ' + a + ' ใน index.html');
  h = h.split(a).join(`${a}, "${k}_${YMD}": "${k}_${YMD}.csv"`);
}
fs.writeFileSync(ip, h);
console.log('เพิ่มรอบ', YMD, 'ใน index.html');

// README.md: สร้างรายการรอบใหม่จาก snapshots.json เช่น "รอบ 1 ก.ย., 1 ต.ค. 2569, 1 ม.ค. 2570"
const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function roundsText(asofs) {
  const byYear = [];
  for (const a of asofs.slice().sort()) {
    const [y, mo, d] = a.split('-').map(Number);
    const be = y + 543;
    if (!byYear.length || byYear[byYear.length - 1].be !== be) byYear.push({ be, items: [] });
    byYear[byYear.length - 1].items.push(`${d} ${TH_MONTH[mo - 1]}`);
  }
  return 'รอบ ' + byYear.map((g) => `${g.items.join(', ')} ${g.be}`).join(', ');
}
const rp = path.join(ROOT, 'README.md');
const readme = fs.readFileSync(rp, 'utf8');
const RX = /(ข้อมูลสรุปรายรอบ[^\n]*?)รอบ [^\n]*?25\d\d(?=\s*$)/m;
if (RX.test(readme)) {
  fs.writeFileSync(rp, readme.replace(RX, (_, pre) => pre + roundsText(sj.map((s) => s.asof))));
  console.log('แก้รายการรอบใน README.md');
} else {
  console.log('⚠ ไม่พบบรรทัดรายการรอบใน README.md — แก้เอง');
}

// สรุปสั้น ๆ
const sum = (src, key) => out.facts.filter((r) => r[1] === src && r[4] === 'pos' && r[5] === key).reduce((s, r) => s + r[6], 0);
console.log(`\nสรุปรอบ ${asof}: ตามปฏิบัติ ${sum('act', 'มีคนครอง').toLocaleString()} คน · จ.18 มีคนครอง ${sum('j18', 'มีคนครอง').toLocaleString()} ว่าง ${sum('j18', 'ว่าง').toLocaleString()}`);
if (unknownSpec.size) console.log('⚠ สาขาแพทย์ใหม่ที่ยังไม่มีกลุ่ม (จัดเป็น "สาขาอื่น ๆ"):', [...unknownSpec].join(' | '));
console.log('ตรวจหน้าเว็บ แล้ว commit + push');
