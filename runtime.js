window.dash = (() => {
  const ds = {}, calcs = {}, cbs = []; let ready = false;
  const DEF = window.__PARAMS || {};
  let params = { ...DEF };
  const fire = () => { for (const f of cbs) { try { f(); } catch (e) { console.error('onData error: ' + e.message + '\n' + e.stack); } } };
  const api = {
    calc(id, o) { calcs[id] = o; },
    loader() {},
    data(id) { if (ds[id]) return { status: 'ok', data: ds[id], rows: ds[id], columns: ds[id].columns || [] }; return { status: ready ? 'missing' : 'loading', data: [] }; },
    onData(fn) { cbs.push(fn); try { fn(); } catch (e) { console.error('onData init error: ' + e.message + '\n' + e.stack); } },
    params() { return { ...params }; },
    setParams(o) { Object.assign(params, o); setTimeout(fire, 0); },
    resetParams() { params = { ...DEF }; setTimeout(fire, 0); },
    setLink() {}, refresh() {},
    colors: ['#6366F1', '#06B6D4', '#F59E0B', '#EC4899', '#10B981', '#8B5CF6', '#F43F5E', '#3B82F6'],
    async __load(files) {
      for (const [id, f] of Object.entries(files)) {
        const txt = await (await fetch('data/' + f)).text();
        ds[id] = f.endsWith('.json') ? JSON.parse(txt) : d3.csvParse(txt);
      }
      const t0 = performance.now();
      for (const [id, c] of Object.entries(calcs)) {
        const t = performance.now();
        try { ds[id] = c.fn(...c.inputs.map((i) => ds[i])); } catch (e) { console.error('calc ' + id + ' failed: ' + e.message); }
        
      }
      document.getElementById('hx-loading')?.remove();
      ready = true; fire(); window.__ready = true;
    },
  };
  return api;
})();
