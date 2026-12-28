#!/usr/bin/env node
// เพิ่มข้อมูลรอบใหม่ให้แดชบอร์ดจากไฟล์ จ.18 + ไฟล์ตามปฏิบัติ (xlsx)
//
//   node tools/add-round.js 2027-01-01              เพิ่มรอบ 1 ม.ค. 2570
//   node tools/add-round.js 2026-10-01 --check      ตรวจว่าสคริปต์ให้ผลตรงกับรอบที่มีอยู่แล้ว (ไม่เขียนไฟล์)
//   node tools/add-round.js 2026-11-01 --replace    สร้างรอบที่มีอยู่แล้วใหม่ทับของเดิม (เช่น ไฟล์ต้นทางถูกแก้)
//   node tools/add-round.js 2027-01-01 --src "D:/xlsx"   ใช้โฟลเดอร์ไฟล์ xlsx อื่น
//   node tools/add-round.js 2027-01-01 --uploaded 2027-01-15   กำหนดวันที่อัปโหลด (ค่าเริ่มต้น = วันนี้)
//
// ผลลัพธ์ (เมื่อไม่ใช้ --check):
//   - ข้อมูลแยกโฟลเดอร์ตามปี พ.ศ. ของรอบ: data/<ปี>/ (สร้างให้เองเมื่อขึ้นปีใหม่)
//   - เพิ่มแถวรอบใหม่ (เรียงตามวันที่ เพิ่มรอบย้อนหลังได้) ใน <ปี>/facts.csv, lines.csv, retire.csv, units.csv, docs.csv
//   - สร้าง <ปี>/facts_u_YYYYMMDD.csv, lines_u_YYYYMMDD.csv, retire_u_YYYYMMDD.csv
//   - เพิ่มรอบใน data/snapshots.json, data/doc_rounds.json
//   - สร้าง <ปี>/trend_u.csv ใหม่ (หน้าเว็บอ่านรายการรอบจาก snapshots.json เอง ไม่ต้องแก้ index.html)
//   - แก้รายการรอบใน README.md
//   - ตรวจการถ่ายโอน รพ.สต. เทียบกับรอบก่อน แล้วบันทึก data/transfer_units.csv (ต้องมีไฟล์ xlsx ของรอบก่อนในโฟลเดอร์เดียวกัน)
// ไม่มีข้อมูลรายบุคคลออกไปในไฟล์ผลลัพธ์ — เป็นยอดรวมระดับจังหวัด/หน่วยงานเท่านั้น

const fs = require('fs');
const path = require('path');
const { DEFAULT_SRC, ROOT, DATA, readRound, cell, beOf, yearDir, retFY: retFYof } = require('./lib');
const transfers = require('./transfers');
const trend = require('./trend');

// ---------- args ----------
const argv = process.argv.slice(2);
const asof = argv.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const CHECK = argv.includes('--check'), REPLACE = argv.includes('--replace');
if (!asof) { console.error('usage: node tools/add-round.js YYYY-MM-DD [--check] [--src DIR] [--uploaded YYYY-MM-DD]'); process.exit(1); }
const SRC_DIR = opt('--src') || DEFAULT_SRC;
const today = new Date(); const pad = (n) => String(n).padStart(2, '0');
const UPLOADED = opt('--uploaded') || `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
const YMD = asof.replace(/-/g, ''), YEAR = beOf(asof), YDIR = yearDir(asof);
// รอบที่ไฟล์ จ.18 จากต้นทางไม่ครบ: ไม่นำข้อมูล จ.18 มาแสดง (หน้าเว็บแจ้งเหตุผลจาก snapshots.json) ถ้าได้ไฟล์ที่ครบแล้ว ให้ลบออกจากรายการนี้แล้วรัน --replace
const BAD_J18 = {
  '2025-09-01': 'ไฟล์ จ.18 รอบนี้ไม่ครบ (มีพนักงานกระทรวง 1,565 จากปกติราว 13,000 ตำแหน่ง) จึงยังไม่แสดงข้อมูลตาม จ.18',
};

// ---------- read xlsx ----------
const curRound = readRound(SRC_DIR, asof);
const { j18, act } = curRound;

// ---------- rules ----------
const asofD = new Date(asof + 'T00:00:00Z');
const ser2d = (s) => (s === '' || s == null ? null : new Date(Date.UTC(1899, 11, 30) + (+s) * 86400000)); // Excel serial -> date
const ptypeOf = (v) => String(v).replace(/^\d+\./, '');
const T = (v) => String(v ?? '').trim();
const S = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const fyOf = (d) => d.getUTCFullYear() + 543 + (d.getUTCMonth() >= 9 ? 1 : 0); // ปีงบประมาณ พ.ศ. (เริ่ม ต.ค.)
const retFY = retFYof(asof); // ปีงบแรกที่นับเกษียณ (ปี พ.ศ. ของรอบ + 1)
const UTYPE_FIX = { 5595: 'รพศ.' }; // รพ.ลำพูน จัดเป็น รพศ.
const SPEC_FIX = {
  'อนุสาขากุมารเวชศาสตร์โรคเลือด': 'สาขากุมารเวชศาสตร์โรคเลือด',
  'สาขาจิตเวชศาสตร์ เด็กและวัยรุ่น': 'สาขาจิตเวชศาสตร์เด็กและวัยรุ่น',
  'สาขาออร์โธปิดิกส์': 'สาขาศัลยศาสตร์ออร์โธปิดิกส์',
  'สาขาศัลยศาสตร์(4 ปี)': 'สาขาศัลยศาสตร์',
  'สาขาศัลยศาสตร์(3 ปี)': 'สาขาศัลยศาสตร์',
  'สาขาสูติศาสตร์และนรีเวชวิทยา': 'สาขาสูติศาสตร์-นรีเวชวิทยา',
  'อนุสาขากุมารเวชศาสตร์โรคต่อมไร้ท่อและเมตาบอลิสม': 'อนุสาขากุมารเวชศาสตร์โรคต่อมไร้ท่อและเมแทบอลิซึม',
  'อนุสาขาอายุรศาสตร์โรคต่อมไร้ท่อและเมตะบอลิสม': 'อนุสาขาอายุรศาสตร์โรคต่อมไร้ท่อและเมแทบอลิซึม',
  'สาขาโสต นาสิก ลาริงซ์วิทยา': 'สาขาโสต ศอ นาสิกวิทยา',
  'อนุสาขามะเร็งวิทยานรีเวช': 'อนุสาขามะเร็งนรีเวชวิทยา',
  // ชื่อที่ใช้ในไฟล์ปี 2567 ถึงต้นปี 2568
  'อนุสาขาอายุรศาสตร์โรคระบบการหายใจและภาวะวิกฤติโรคระบบการหายใจ': 'อนุสาขาอายุรศาสตร์โรคระบบการหายใจและภาวะวิกฤตโรคระบบการหายใจ',
  'อนุสาขาอายุรศาสตร์โรคระบบหายใจและภาวะวิกฤตโรคระบบการหายใจ': 'อนุสาขาอายุรศาสตร์โรคระบบการหายใจและภาวะวิกฤตโรคระบบการหายใจ',
  'ออร์โธปิดิกส์': 'สาขาศัลยศาสตร์ออร์โธปิดิกส์',
  'ศัลยศาสตร์ออร์โธปิดิกส์': 'สาขาศัลยศาสตร์ออร์โธปิดิกส์',
  'เวชศาสตร์ป้องกัน แขนงสุขภาพจิตชุมชน': 'สาขาเวชศาสตร์ป้องกัน แขนงสุขภาพจิตชุมชน',
  'สูติศาสตร์และนรีเวชวิทยา': 'สาขาสูติศาสตร์-นรีเวชวิทยา',
  'อายุรศาสตร์โรคหัวใจ': 'สาขาอายุรศาสตร์โรคหัวใจ',
  'จิตเวชศาสตร์เด็กและวัยรุ่น': 'สาขาจิตเวชศาสตร์เด็กและวัยรุ่น',
  'เวชปฏิบัติทั่วไป': 'สาขาเวชปฏิบัติทั่วไป',
  'โสต นาสิก ลาริงซ์วิทยา': 'สาขาโสต ศอ นาสิกวิทยา',
  'กุมารเวชศาสตร์โรคเลือด': 'สาขากุมารเวชศาสตร์โรคเลือด',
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
  j18: (BAD_J18[asof] ? [] : j18.rows).map((r) => {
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
for (const y of fs.readdirSync(DATA).filter((d) => /^\d{4}$/.test(d)).sort()) {
  const f = path.join(DATA, y, 'docs.csv'); if (!fs.existsSync(f)) continue;
  for (const l of fs.readFileSync(f, 'utf8').trim().split(/\r?\n/).slice(1)) { const c = l.split(','); GROUP.set(c[7], c[6]); }
}
GROUP.set('อนุสาขาภาพวินิจฉัยระบบประสาท', 'รังสีวิทยา');
GROUP.set('อนุสาขาศัลยศาสตร์ทางมือและจุลศัลยศาสตร์', 'ออร์โธปิดิกส์');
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
        if (fy >= retFY && fy < retFY + 5) l[4]++;
        if (fy >= retFY && fy < retFY + 10) add(RT, [g, x.ptype, fy.toFixed(1)].join('\t'));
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
const rendered = {};
for (const [k, rows] of Object.entries(out)) {
  const key = k.startsWith('facts') ? (r) => [DIM_ORDER.indexOf(r[4]), r[1], r[2], r[3], r[5]] : (r) => r;
  rendered[k] = rows.slice().sort((a, b) => cmp(key(a), key(b))).map((r) => r.map(cell).join(','));
}
const fileOf = (k) => path.join(YDIR, k.endsWith('_u') ? `${k}_${YMD}.csv` : `${k}.csv`);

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

fs.mkdirSync(YDIR, { recursive: true });
for (const k of Object.keys(rendered)) if (!k.endsWith('_u') && !fs.existsSync(fileOf(k))) fs.writeFileSync(fileOf(k), HDR[k] + '\n'); // ปีใหม่
// กันเขียนซ้ำ
if (!REPLACE) for (const k of Object.keys(rendered)) {
  const f = fileOf(k);
  if (k.endsWith('_u') ? fs.existsSync(f) : fs.readFileSync(f, 'utf8').includes('\n' + asof + ',')) { // ไฟล์รวมของปี
    throw new Error(`รอบ ${asof} มีอยู่แล้วใน ${path.basename(f)} — ใช้ --check เพื่อเทียบ หรือ --replace เพื่อเขียนทับ`);
  }
}
for (const [k, lines] of Object.entries(rendered)) {
  const f = fileOf(k);
  if (k.endsWith('_u')) fs.writeFileSync(f, HDR[k] + '\n' + lines.join('\n') + '\n');
  else {
    const cur = fs.readFileSync(f, 'utf8');
    if (cur.split(/\r?\n/)[0] !== HDR[k]) throw new Error('หัวตารางไม่ตรง: ' + f);
    const all = cur.trim().split(/\r?\n/).slice(1).filter((l) => !l.startsWith(asof + ',')).concat(lines);
    all.sort((a, b) => (a.slice(0, 10) < b.slice(0, 10) ? -1 : a.slice(0, 10) > b.slice(0, 10) ? 1 : 0)); // เรียงตามรอบ (คงลำดับเดิมในรอบ)
    fs.writeFileSync(f, HDR[k] + '\n' + all.join('\n') + '\n');
  }
  console.log('เขียน', path.basename(f), lines.length, 'แถว');
}
const pyJson = (v) => JSON.stringify(v).replace(/":/g, '": ').replace(/,"/g, ', "').replace(/\},\{/g, '}, {') + '\n';
const sj = JSON.parse(fs.readFileSync(path.join(DATA, 'snapshots.json'), 'utf8'));
const prevAsof = sj.map((x) => x.asof).filter((a) => a < asof && !BAD_J18[a]).sort().pop(); // รอบก่อนที่ จ.18 ครบ
const byAsof = (a, b) => (a.asof < b.asof ? -1 : 1);
if (!sj.some((x) => x.asof === asof)) sj.push({ asof, uploaded: UPLOADED });
{ const me = sj.find((x) => x.asof === asof); if (BAD_J18[asof]) me.no_j18 = BAD_J18[asof]; else delete me.no_j18; }
sj.sort(byAsof);
fs.writeFileSync(path.join(DATA, 'snapshots.json'), pyJson(sj));
const dr = JSON.parse(fs.readFileSync(path.join(DATA, 'doc_rounds.json'), 'utf8'));
if (!dr.some((x) => x.asof === asof)) dr.push({ asof, uploaded: UPLOADED, source: 'ไฟล์ จ.18 และไฟล์ตามปฏิบัติ', note: 'นายแพทย์ที่ครองตำแหน่ง รวมผู้ลาศึกษา' });
dr.sort(byAsof);
fs.writeFileSync(path.join(DATA, 'doc_rounds.json'), pyJson(dr));
console.log('เพิ่มรอบใน snapshots.json, doc_rounds.json (uploaded', UPLOADED + ')');

const tr = trend.build(YEAR);
console.log('เขียน trend_u.csv', tr.rows, 'แถว', tr.rounds, 'รอบ');
for (const y of [YEAR, YEAR + 1]) trend.syncBase(y); // แถวรอบสุดท้ายของปีก่อน ใช้เทียบกับรอบแรกของปี

// การถ่ายโอน รพ.สต. ให้ อบจ.: เทียบกับรอบก่อน แล้วบันทึก data/transfer_units.csv
if (prevAsof && !BAD_J18[asof] && !argv.includes('--no-transfers')) {
  try {
    const rows = transfers.detect(readRound(SRC_DIR, prevAsof), curRound, asof);
    transfers.save(asof, rows);
    console.log(`การถ่ายโอน ${prevAsof} → ${asof}:`, rows.length ? transfers.summary(rows) : 'ไม่พบ');
  } catch (e) {
    console.log(`⚠ ตรวจการถ่ายโอนไม่ได้ (${e.message}) — รันเองภายหลัง: node tools/transfers.js ${prevAsof} ${asof} --src "<โฟลเดอร์รอบก่อน>"`);
  }
}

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
