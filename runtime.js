window.dash = (() => {
  const ds = {}, calcs = {}, cbs = []; let ready = false;
  const DEF = window.__PARAMS || {};
  let params = { ...DEF };
  // files: id -> file name for every dataset; loaded/pending track what is in memory or on its way
  let files = {}; const loaded = new Set(), pending = new Map(); let busy = 0;
  const fire = () => { for (const f of cbs) { try { f(); } catch (e) { console.error('onData error: ' + e.message + '\n' + e.stack); } } };
  const fetchOne = (id) => {
    if (loaded.has(id)) return Promise.resolve();
    if (!pending.has(id)) pending.set(id, fetch('data/' + files[id]).then((r) => { if (!r.ok) throw new Error(files[id] + ' ' + r.status); return r.text(); })
      .then((txt) => { ds[id] = files[id].endsWith('.json') ? JSON.parse(txt) : d3.csvParse(txt); loaded.add(id); })
      .finally(() => pending.delete(id)));
    return pending.get(id);
  };
  // calcs run the first time something asks for them, so tabs that are not open cost nothing; new files clear the results
  const failed = new Set();
  const get = (id) => {
    if (calcs[id] && !(id in ds) && !failed.has(id) && ready) {
      const c = calcs[id];
      try { ds[id] = c.fn(...c.inputs.map(get)); } catch (e) { failed.add(id); console.error('calc ' + id + ' failed: ' + e.message); }
    }
    return ds[id] || [];
  };
  const runCalcs = () => { for (const id of Object.keys(calcs)) delete ds[id]; failed.clear(); };
  const setBusy = (d, err) => {
    busy += d; const b = document.getElementById('hx-busy'); if (!b) return;
    if (err) { b.textContent = 'โหลดข้อมูลไม่สำเร็จ · ลองรีเฟรชหน้า'; b.classList.add('on', 'err'); return; }
    b.classList.toggle('on', busy > 0);
  };
  const api = {
    calc(id, o) { calcs[id] = o; },
    loader() {},
    data(id) { if (ready) get(id); if (ds[id]) return { status: 'ok', data: ds[id], rows: ds[id], columns: ds[id].columns || [] }; return { status: ready ? 'missing' : 'loading', data: [] }; },
    onData(fn) { cbs.push(fn); try { fn(); } catch (e) { console.error('onData init error: ' + e.message + '\n' + e.stack); } },
    params() { return { ...params }; },
    setParams(o) { Object.assign(params, o); setTimeout(fire, 0); },
    resetParams() { params = { ...DEF }; setTimeout(fire, 0); },
    setLink() {}, refresh() {},
    colors: ['#6366F1', '#06B6D4', '#F59E0B', '#EC4899', '#10B981', '#8B5CF6', '#F43F5E', '#3B82F6'],
    isLoaded(id) { return loaded.has(id); },
    // Load datasets that are not in memory yet, then recompute and redraw once.
    async ensure(ids) {
      const need = ids.filter((id) => files[id] && !loaded.has(id));
      if (!need.length) return false;
      setBusy(1);
      try { await Promise.all(need.map(fetchOne)); } catch (e) { console.error('load failed: ' + e.message); setBusy(-1, true); return false; }
      runCalcs(); setBusy(-1); fire();
      return true;
    },
    ensureAll() { return api.ensure(Object.keys(files)); },
    // lazy: ids that are listed in files but fetched only when ensure() asks for them
    async __load(all, lazy = []) {
      files = all;
      const skip = new Set(lazy);
      await Promise.all(Object.keys(all).filter((id) => !skip.has(id)).map(fetchOne));
      ready = true; runCalcs();
      document.getElementById('hx-loading')?.remove();
      fire(); window.__ready = true;
    },
  };
  return api;
})();
