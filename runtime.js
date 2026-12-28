window.dash = (() => {
  const ds = {}, calcs = {}, cbs = []; let ready = false;
  const DEF = window.__PARAMS || {};
  let params = { ...DEF };
  const fire = () => { for (const f of cbs) { try { f(); } catch (e) { console.error('onData error: ' + e.message + '\n' + e.stack); } } };
  let lazy = [], shown; const parsed = new Map();
  const get = async (f) => {
    const r = await fetch('data/' + f); if (!r.ok) throw new Error(f + ' ' + r.status);
    const txt = await r.text(); return f.endsWith('.json') ? JSON.parse(txt) : d3.csvParse(txt);
  };
  // คำนวณตารางเมื่อมีส่วนใดขอใช้ครั้งแรก (แท็บที่ยังไม่เปิดจึงไม่เสียเวลา) · run(ids) ล้างผลเดิมให้คำนวณใหม่เมื่อถูกขอ
  let calcReady = false; const failed = new Set();
  const calc = (id) => {
    if (calcReady && calcs[id] && !(id in ds) && !failed.has(id)) {
      const c = calcs[id];
      try { ds[id] = c.fn(...c.inputs.map((i) => (calcs[i] ? calc(i) : ds[i]))); } catch (e) { failed.add(id); console.error('calc ' + id + ' failed: ' + e.message); }
    }
    return ds[id];
  };
  const run = (ids) => { for (const id of ids) { delete ds[id]; failed.delete(id); } };
  const busy = (msg) => {
    let n = document.getElementById('hx-busy');
    if (!msg) { n?.remove(); return; }
    if (!n) { n = document.createElement('div'); n.id = 'hx-busy'; n.setAttribute('role', 'status'); n.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);background:#7A3B22;color:#fff;padding:8px 18px;border-radius:999px;font-size:14px;z-index:99'; document.body.append(n); }
    n.textContent = msg;
  };
  // เตรียมไฟล์รายหน่วยงานของรอบที่เลือก + รอบก่อนหน้า แล้วคำนวณเฉพาะส่วนที่เกี่ยวข้องใหม่ (คืน false ถ้าผู้ใช้เลือกรอบอื่นไปก่อน)
  async function useRound(asof, first) {
    const all = ds.snapshots.map((s) => s.asof).sort(), cur = all.includes(asof) ? asof : all[all.length - 1], i = all.indexOf(cur);
    const need = all.slice(Math.max(0, i - 1), i + 1);
    const parts = await Promise.all(lazy.map((k) => Promise.all(need.map((a) => {
      const f = k + '_' + a.replace(/-/g, '') + '.csv';
      if (!parsed.has(f)) { const p = get(f); parsed.set(f, p); p.catch(() => parsed.delete(f)); }
      return parsed.get(f);
    }))));
    if (!first && params.asof !== asof) return false;
    lazy.forEach((k, j) => { ds[k] = parts[j].flat(); });
    for (const f of [...parsed.keys()].slice(0, -lazy.length * 4)) parsed.delete(f); // เก็บไว้ในหน่วยความจำไม่เกิน 4 รอบล่าสุด
    shown = cur;
    if (!first) { const dirty = new Set(lazy); run(Object.keys(calcs).filter((id) => calcs[id].inputs.some((x) => dirty.has(x)) && dirty.add(id))); }
    return true;
  }
  const api = {
    calc(id, o) { calcs[id] = o; },
    loader() {},
    data(id) { calc(id); if (ds[id]) return { status: 'ok', data: ds[id], rows: ds[id], columns: ds[id].columns || [] }; return { status: ready ? 'missing' : 'loading', data: [] }; },
    onData(fn) { cbs.push(fn); try { fn(); } catch (e) { console.error('onData init error: ' + e.message + '\n' + e.stack); } },
    params() { return { ...params }; },
    setParams(o) {
      const prev = params.asof;
      Object.assign(params, o); const want = params.asof;
      if (!ready || !('asof' in o) || o.asof === prev) { setTimeout(fire, 0); return; }
      busy('กำลังโหลดข้อมูลรอบที่เลือก…');
      useRound(want).then((ok) => { if (!ok) return; busy(null); fire(); }).catch((e) => {
        if (params.asof !== want) return; // เลือกรอบอื่นไปแล้ว
        console.error('load round failed: ' + e.message);
        params.asof = shown; busy('โหลดข้อมูลรอบที่เลือกไม่สำเร็จ แสดงรอบเดิม ลองเลือกใหม่อีกครั้ง'); setTimeout(() => busy(null), 4000); fire();
      });
    },
    resetParams() { api.setParams({ asof: undefined, ...DEF }); params = { ...DEF }; },
    setLink() {}, refresh() {},
    colors: ['#6366F1', '#06B6D4', '#F59E0B', '#EC4899', '#10B981', '#8B5CF6', '#F43F5E', '#3B82F6'],
    // files: โหลดครั้งเดียวตอนเปิด · perRound: ไฟล์ <ชื่อ>_YYYYMMDD.csv โหลดเฉพาะรอบที่เลือก + รอบก่อนหน้า
    async __load(files, perRound = []) {
      lazy = perRound;
      try {
        await Promise.all(Object.entries(files).map(async ([id, f]) => { ds[id] = await get(f); }));
        if (lazy.length) await useRound(params.asof, true);
      } catch (e) { const n = document.getElementById('hx-loading'); if (n) n.textContent = 'โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรชหน้าอีกครั้ง'; throw e; }
      run(Object.keys(calcs)); calcReady = true;
      document.getElementById('hx-loading')?.remove();
      ready = true; fire(); window.__ready = true;
    },
  };
  return api;
})();
