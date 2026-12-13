/* MIT License - Copyright (c) 2026 Bert Muijtstege (see gpx-map.js) */
/*
 * poi-table.js - spreadsheet-style editor for the POIs of a layer.
 * Load it AFTER gpx-map.js and your CSV export plugin:
 *   <script src="poi-table.js"></script>
 * It adds an "Edit table" button next to "Download CSV" (layer = the one chosen in the export panel).
 * Apply writes the changes back to the layers, so the next CSV export contains the edited data.
 */
(function () {
  'use strict';
  const G = window.GpxMap;
  if (!G || !G.getFiles) { console.error('poi-table.js: load gpx-map.js first.'); return; }

  const COLS = [
    ['name', 'Name'], ['desc', 'Description'], ['sym', 'Symbol'], ['lat', 'Latitude'], ['lon', 'Longitude'],
    ['ele', 'Elevation'], ['street1', 'Street1'], ['street2', 'Street2'], ['postal', 'Postalcode'],
    ['city', 'City'], ['country', 'Country'], ['phone', 'Phone'], ['email', 'Email']
  ];
  const PAGE = 200;
  let scope = [], items = [], q = '', page = 0, ov = null, symF = '', layerF = '', touched = false;

  const toVals = w => ({
    name: w.name || '', desc: w.desc || '', sym: w.sym || '', lat: String(w.lat ?? ''), lon: String(w.lon ?? ''),
    ele: String(w.ele ?? 0), street1: (w.streets && w.streets[0]) || '', street2: (w.streets && w.streets[1]) || '',
    postal: w.postal || '', city: w.city || '', country: w.country || '', phone: w.phone || '', email: w.email || ''
  });
  const num = s => parseFloat(String(s).trim().replace(',', '.'));
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const badCoord = v => {
    const la = num(v.lat), lo = num(v.lon);
    return { lat: !(la >= -90 && la <= 90), lon: !(lo >= -180 && lo <= 180) };
  };

  /* ---------- Styles ---------- */
  const css = document.createElement('style');
  css.textContent = `
  .pt-ov{position:fixed;inset:0;z-index:3500;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:14px}
  .pt-box{background:#fff;color:#222;width:min(1300px,100%);height:min(88vh,100%);border-radius:8px;display:flex;flex-direction:column;box-shadow:0 4px 24px rgba(0,0,0,.35);font:13px Arial,sans-serif}
  .pt-head{padding:10px 14px;border-bottom:1px solid #dde3ea;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .pt-head h3{margin:0 8px 0 0;font-size:15px}
  .pt-head button,.pt-foot button{font:inherit;padding:6px 10px;border:1px solid #b8c0c8;background:#f6f8fa;border-radius:4px;cursor:pointer}
  .pt-head button:hover:not(:disabled),.pt-foot button:hover:not(:disabled){background:#eaeef2}
  .pt-head button:disabled,.pt-foot button:disabled{opacity:.4;cursor:default}
  .pt-head input[type=text]{font:inherit;padding:5px 8px;border:1px solid #b8c0c8;border-radius:4px;min-width:180px}
  .pt-pri{background:#1a73e8!important;border-color:#1a73e8!important;color:#fff}
  .pt-wrap{flex:1;overflow:auto}
  .pt-wrap table{border-collapse:collapse;width:max-content;min-width:100%}
  .pt-wrap th,.pt-wrap td{border-bottom:1px solid #e3e7eb;border-right:1px solid #e3e7eb;padding:0;background:#fff;vertical-align:top}
  .pt-wrap thead th{position:sticky;top:0;background:#f4f6f8;padding:6px 8px;text-align:left;font-size:11px;text-transform:uppercase;color:#5f6b76;z-index:2}
  .pt-wrap td input{width:100%;min-width:100px;border:0;padding:6px 8px;font:inherit;background:transparent;box-sizing:border-box}
  .pt-wrap td input:focus{outline:2px solid #1a73e8;outline-offset:-2px;background:#fffbe6}
  .pt-wrap td input.bad{background:#fde7e9}
  .pt-wrap td.i{min-width:34px;text-align:center;color:#6b7785;font-size:11px;padding:0 4px;white-space:nowrap}
  .pt-wrap td.ly{padding:6px 8px;color:#5f6b76;white-space:nowrap;max-width:180px;overflow:hidden;text-overflow:ellipsis}
  .pt-x{border:0;background:none;color:#b3261e;font-weight:bold;cursor:pointer}
  .pt-foot{padding:10px 14px;border-top:1px solid #dde3ea;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .pt-foot .st{margin-left:auto;color:#6b7785}
  .pt-foot .st.err{color:#b3261e}
  /* CSV export bar */
  .pt-exp{flex-basis:100%;display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding-top:2px}
  .pt-exp label{display:inline-flex;gap:5px;align-items:center;cursor:pointer;white-space:nowrap}
  .pt-exp select{font:inherit;padding:5px 6px;border:1px solid #b8c0c8;border-radius:4px}
  .pt-exp .pt-save{background:#1f4e79!important;border-color:#1f4e79!important;color:#fff;font-weight:bold}
  .pt-exp .pt-save:hover{background:#163a5a!important}
  /* resizable columns */
  .pt-wrap td input{min-width:40px}
  .pt-rs{position:absolute;top:0;right:-4px;width:8px;height:100%;cursor:col-resize;z-index:3;user-select:none}
  .pt-rs:hover,.pt-rs.on{background:rgba(26,115,232,.35)}
  body.pt-resizing,body.pt-resizing *{cursor:col-resize!important;user-select:none!important}`;
  document.head.appendChild(css);

  /* ---------- CSV export (same options as the stand-alone CSV editor) ---------- */
  const CSV_KEY = 'poiTable.csv', W_KEY = 'poiTable.colWidths';
  const load = (k, d) => { try { return Object.assign(d, JSON.parse(localStorage.getItem(k) || '{}')); } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  const csvOpt = load(CSV_KEY, { delim: ',', header: true, bom: false });

  const exportBar = () => `
    <div class="pt-exp">
      <label>Delimiter <select id="ptDelim">
        <option value=",">, comma</option><option value=";">; semicolon</option>
        <option value="&#9;">Tab</option><option value="|">| pipe</option></select></label>
      <label><input type="checkbox" id="ptHdr"> First row is header</label>
      <label><input type="checkbox" id="ptBom"> Add BOM (Excel)</label>
      <button type="button" id="ptSave" class="pt-save" title="Save the rows shown (all pages, current filter) as a CSV file">⬇ Save CSV</button>
    </div>`;

  function wireExport(onSave) {
    const d = ov.querySelector('#ptDelim'), h = ov.querySelector('#ptHdr'), b = ov.querySelector('#ptBom');
    d.value = csvOpt.delim; h.checked = csvOpt.header; b.checked = csvOpt.bom;
    const keep = () => { csvOpt.delim = d.value; csvOpt.header = h.checked; csvOpt.bom = b.checked; store(CSV_KEY, csvOpt); };
    [d, h, b].forEach(x => x.addEventListener('change', keep));
    ov.querySelector('#ptSave').onclick = onSave;
  }

  function saveCsv(head, rows, fileName) {
    const d = csvOpt.delim;
    const cell = v => { v = String(v ?? ''); return (v.includes(d) || /["\r\n]/.test(v)) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const all = csvOpt.header ? [head].concat(rows) : rows;
    const txt = (csvOpt.bom ? '﻿' : '') + all.map(r => r.map(cell).join(d)).join('\r\n') + '\r\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    a.download = fileName.replace(/[\\/:*?"<>|]+/g, '_') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    status('CSV saved: ' + rows.length + ' rows (current table values).');
  }

  /* ---------- Resizable columns (drag the right edge of a header; double-click = default width) ---------- */
  const colW = load(W_KEY, {});
  const DEF_W = { desc: 320 };
  const thAttr = key => {
    const w = colW[key] || DEF_W[key.split(':')[1]];
    return ' data-col="' + key + '"' + (w ? ' style="width:' + w + 'px;min-width:' + w + 'px;max-width:' + w + 'px"' : '');
  };
  const handle = '<span class="pt-rs" title="Drag to resize, double-click for default width"></span>';
  function setW(th, w) {
    th.style.width = th.style.minWidth = th.style.maxWidth = w ? w + 'px' : '';
  }
  function wireResize(tbl) {
    tbl.addEventListener('mousedown', e => {
      const hd = e.target.closest('.pt-rs'); if (!hd || e.button !== 0) return;
      e.preventDefault();
      const th = hd.parentElement, key = th.dataset.col, x0 = e.clientX, w0 = th.getBoundingClientRect().width;
      hd.classList.add('on'); document.body.classList.add('pt-resizing');
      const move = ev => setW(th, Math.max(40, Math.round(w0 + ev.clientX - x0)));
      const up = () => {
        document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up);
        hd.classList.remove('on'); document.body.classList.remove('pt-resizing');
        colW[key] = Math.round(th.getBoundingClientRect().width); store(W_KEY, colW);
      };
      document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
    });
    tbl.addEventListener('dblclick', e => {
      const hd = e.target.closest('.pt-rs'); if (!hd) return;
      const th = hd.parentElement, key = th.dataset.col;
      delete colW[key]; store(W_KEY, colW);
      setW(th, DEF_W[key.split(':')[1]] || 0);
    });
  }

  /* ---------- Editor ---------- */
  function openEditor(files, presetSym) {
    if (!files.length) { alert('No layer to edit.'); return; }
    if (ov) ov.remove();
    scope = files; q = ''; symF = presetSym || ''; layerF = ''; page = 0; items = []; touched = false;
    const hasRoute = files.some(f => (f.routes || []).some(r => r.points.length));
    files.forEach(f => (f.wpts || []).forEach(w => items.push({ f, w, v: toVals(w) })));

    ov = document.createElement('div');
    ov.className = 'pt-ov';
    const single = files.length === 1;
    ov.innerHTML = `
      <div class="pt-box">
        <div class="pt-head">
          <h3>Edit POIs – ${single ? esc(files[0].name) : 'all layers'}</h3>
          <button type="button" id="ptTab" ${hasRoute ? '' : 'disabled title="No route points loaded"'}>Route points ›</button>
          <input type="text" id="ptQ" placeholder="Search…">
          ${single ? '' : '<select id="ptLayerF" title="Filter on layer"></select>'}
          <select id="ptSymF" title="Filter on symbol"></select>
          <button type="button" id="ptAdd" ${single ? '' : 'disabled title="Choose one layer to add POIs"'}>+ New POI</button>
          ${exportBar()}
        </div>
        <div class="pt-wrap"><table id="ptT"></table></div>
        <div class="pt-foot">
          <button type="button" id="ptPrev">‹</button><span id="ptPg"></span><button type="button" id="ptNext">›</button>
          <span class="st" id="ptSt" role="status"></span>
          <button type="button" id="ptCancel">Cancel</button>
          <button type="button" id="ptApply" class="pt-pri">Apply to layer</button>
        </div>
      </div>
      <datalist id="ptSym"></datalist>`;
    document.body.appendChild(ov);
    const syms = new Set();
    G.getFiles().forEach(f => (f.wpts || []).forEach(w => w.sym && syms.add(w.sym)));
    const dl = ov.querySelector('#ptSym');
    Array.from(syms).sort().forEach(s => dl.appendChild(new Option(s)));

    const $ = id => ov.querySelector('#' + id);
    $('ptQ').addEventListener('input', e => { q = e.target.value.toLowerCase(); page = 0; render(); });
    $('ptSymF').addEventListener('change', e => { symF = e.target.value; page = 0; render(); });
    if (!single) $('ptLayerF').addEventListener('change', e => { layerF = e.target.value; page = 0; fillFilters(); render(); });
    fillFilters();
    $('ptPrev').onclick = () => { page--; render(); };
    $('ptNext').onclick = () => { page++; render(); };
    $('ptCancel').onclick = close;
    $('ptTab').onclick = () => { if (touched && !confirm('Switch without applying? Unsaved changes in this table will be lost.')) return; close(); openRoute(files); };
    ov.addEventListener('mousedown', e => { if (e.target === ov && !isDirty()) close(); });
    $('ptAdd').onclick = () => {
      items.push({ f: scope[0], w: null, v: Object.assign(toVals({}), { name: 'New point', ele: '0', lat: '', lon: '' }) });
      q = ''; symF = ''; $('ptQ').value = '';
      fillFilters();
      page = Math.floor((items.length - 1) / PAGE);
      render();
      const last = ov.querySelector('tbody tr:last-child input'); if (last) last.focus();
    };
    $('ptApply').onclick = apply;
    wireExport(poiCsv);

    const tbl = $('ptT');
    wireResize(tbl);
    tbl.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.i === undefined) return;
      touched = true;
      const it = items[+t.dataset.i];
      it.v[t.dataset.k] = t.value;
      if (t.dataset.k === 'lat' || t.dataset.k === 'lon') {
        t.classList.toggle('bad', badCoord(it.v)[t.dataset.k]);
      }
      status('');
    });
    tbl.addEventListener('click', e => {
      const b = e.target.closest('button[data-del]');
      if (!b) return;
      items.splice(+b.dataset.del, 1);
      fillFilters();
      render();
    });
    render();
  }

  function isDirty() { return true; }   // keep it simple: overlay click does not close an open editor
  function close() { if (ov) { ov.remove(); ov = null; } }
  function status(t, err) {
    if (!ov) return;
    const s = ov.querySelector('#ptSt'); s.textContent = t || ''; s.className = 'st' + (err ? ' err' : '');
  }

  function fillFilters() {
    if (!ov) return;
    const sel = ov.querySelector('#ptSymF');
    const counts = new Map();
    items.forEach(it => {
      if (layerF !== '' && String(scope.indexOf(it.f)) !== layerF) return;
      const k = it.v.sym.trim().toLowerCase();
      const e = counts.get(k) || { label: it.v.sym.trim(), n: 0 };
      e.n++; counts.set(k, e);
    });
    sel.innerHTML = '';
    sel.add(new Option('All symbols (' + Array.from(counts.values()).reduce((a, e) => a + e.n, 0) + ')', ''));
    Array.from(counts.entries())
      .sort((a, b) => a[1].label.localeCompare(b[1].label, undefined, { sensitivity: 'base' }))
      .forEach(([k, e]) => sel.add(new Option((e.label || '(no symbol)') + ' (' + e.n + ')', k === '' ? '__none__' : k)));
    sel.value = Array.from(sel.options).some(o => o.value === symF) ? symF : (symF = '');
    const ls = ov.querySelector('#ptLayerF');
    if (ls && !ls.options.length) {
      ls.add(new Option('All layers', ''));
      scope.forEach((f, i) => ls.add(new Option(f.name, String(i))));
    }
  }

  function visibleIdx() {                       // indexes of the rows that pass the layer / symbol / search filter
    const idx = [];
    items.forEach((it, i) => {
      if (layerF !== '' && String(scope.indexOf(it.f)) !== layerF) return;
      if (symF !== '') {
        const sy = it.v.sym.trim().toLowerCase();
        if (symF === '__none__' ? sy !== '' : sy !== symF) return;
      }
      if (!q || Object.values(it.v).some(x => String(x).toLowerCase().includes(q))) idx.push(i);
    });
    return idx;
  }

  function poiCsv() {
    const multi = scope.length > 1, idx = visibleIdx();
    if (!idx.length) { status('No rows to save.', true); return; }
    const head = (multi ? ['Layer'] : []).concat(COLS.map(c => c[1]));
    const rows = idx.map(i => { const it = items[i]; return (multi ? [it.f.name] : []).concat(COLS.map(([k]) => it.v[k])); });
    let name = multi ? 'layers' : scope[0].name.replace(/\.[^.]+$/, '');
    if (multi && layerF !== '') name = scope[+layerF].name.replace(/\.[^.]+$/, '');
    if (symF !== '') name += '_' + (symF === '__none__' ? 'no-symbol' : (items[idx[0]].v.sym.trim() || symF));
    if (q) name += '_filtered';
    saveCsv(head, rows, name);
  }

  function render() {
    const multi = scope.length > 1;
    const idx = visibleIdx();
    const pages = Math.max(1, Math.ceil(idx.length / PAGE));
    if (page >= pages) page = pages - 1;
    const slice = idx.slice(page * PAGE, (page + 1) * PAGE);

    let h = '<thead><tr><th></th>' + (multi ? '<th' + thAttr('poi:layer') + '>Layer' + handle + '</th>' : '') +
      COLS.map(c => '<th' + thAttr('poi:' + c[0]) + '>' + c[1] + handle + '</th>').join('') + '</tr></thead><tbody>';
    slice.forEach(i => {
      const it = items[i], bad = badCoord(it.v);
      h += '<tr><td class="i"><button class="pt-x" data-del="' + i + '" title="Delete POI">×</button></td>';
      if (multi) h += '<td class="ly" title="' + esc(it.f.name) + '">' + esc(it.f.name) + '</td>';
      COLS.forEach(([k]) => {
        h += '<td><input data-i="' + i + '" data-k="' + k + '" value="' + esc(it.v[k]) + '"' +
          (k === 'sym' ? ' list="ptSym"' : '') + (bad[k] ? ' class="bad"' : '') + '></td>';
      });
      h += '</tr>';
    });
    ov.querySelector('#ptT').innerHTML = h + '</tbody>';
    ov.querySelector('#ptPg').textContent = 'Page ' + (page + 1) + ' / ' + pages + ' · ' + idx.length + ' POIs';
    ov.querySelector('#ptPrev').disabled = page <= 0;
    ov.querySelector('#ptNext').disabled = page >= pages - 1;
  }

  function apply() {
    const invalid = items.findIndex(it => { const b = badCoord(it.v); return b.lat || b.lon; });
    if (invalid >= 0) {
      q = ''; ov.querySelector('#ptQ').value = ''; page = Math.floor(invalid / PAGE); render();
      status('Latitude/longitude must be valid numbers (red cells).', true);
      return;
    }
    scope.forEach(f => {
      const list = items.filter(it => it.f === f).map(it => {
        const w = it.w || G.makeWpt({ lat: 0, lon: 0 });
        const v = it.v;
        w.lat = num(v.lat); w.lon = num(v.lon); w.ele = num(v.ele) || 0;
        w.name = v.name.trim(); w.desc = v.desc.trim(); w.sym = v.sym.trim();
        w.streets = [v.street1.trim(), v.street2.trim()].filter(Boolean);
        w.postal = v.postal.trim(); w.city = v.city.trim(); w.country = v.country.trim();
        w.phone = v.phone.trim(); w.email = v.email.trim();
        w.addr = [w.streets.join(', '), [w.postal, w.city].filter(Boolean).join(' '), w.country].filter(Boolean).join(', ');
        return w;
      });
      f.wpts.length = 0;
      f.wpts.push(...list);
      G.addWaypointsToFile(f, []);          // redraws the layer, updates list + saves
    });
    if (G.refreshWaypoints) G.refreshWaypoints();   // re-apply colour rules
    close();
  }

  /* ---------- Map legend: click a symbol to edit those POIs ---------- */
  const lcss = document.createElement('style');
  lcss.textContent = '.sym-legend>div:not(:last-child){cursor:pointer}.sym-legend>div:not(:last-child):hover{text-decoration:underline}';
  document.head.appendChild(lcss);
  document.addEventListener('click', e => {
    const row = e.target.closest && e.target.closest('.sym-legend > div:not(:last-child)');
    if (!row || e.target.closest('button')) return;
    const m = /^(.*) \((\d+)\)$/.exec(row.textContent.trim());
    if (!m) return;
    const label = m[1].trim();
    openEditor(G.getFiles(), label === 'No symbol' ? '__none__' : label.toLowerCase());
  });
  document.addEventListener('mouseover', e => {
    const row = e.target.closest && e.target.closest('.sym-legend > div:not(:last-child)');
    if (row && !row.title) row.title = 'Click to edit these POIs in a table';
  });

  /* ---------- Hook into the "Export as CSV" panel ---------- */
  function resolveScope(sel) {
    const files = G.getFiles();
    if (!sel) return files;
    const opt = sel.selectedOptions[0];
    const text = opt ? opt.textContent.trim() : '';
    if (/all layers/i.test(text) || sel.value === '*' || sel.value === 'all') return files;
    let m = files.filter(f => f.name === text);
    if (!m.length && /^\d+$/.test(sel.value) && files[Number(sel.value)]) m = [files[Number(sel.value)]];
    return m;
  }

  function findExportButton() {
    return Array.from(document.querySelectorAll('button')).find(b => /download csv/i.test(b.textContent) && !b.dataset.ptHooked);
  }

  function hook() {
    if (document.getElementById('ptEditBtn')) return true;
    const dl = findExportButton();
    if (!dl) return false;
    const holder = dl.closest('details') || dl.parentElement;
    const sel = Array.from(holder.querySelectorAll('select')).find(s =>
      Array.from(s.options).some(o => /all layers/i.test(o.textContent)));
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'ptEditBtn'; b.textContent = '✏️ Edit table';
    b.style.cssText = dl.style.cssText;
    b.className = dl.className;
    b.style.marginLeft = '6px';
    b.addEventListener('click', () => openEditor(resolveScope(sel)));
    dl.after(b);
    return true;
  }

  function init() {
    if (hook()) return;
    G.onChange(hook);                       // panel might be built later
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();


  /* ================= Route points (Via / Shaping) as a table ================= */
  const TYPE_LABEL = { via: 'Via point', shp: 'Shaping point', pt: 'Route point' };
  const rpKind = p => p.viaPoint ? 'via' : p.shapingPoint ? 'shp' : 'pt';
  let rItems = [], rq = '', rType = '', rPage = 0;

  function openRoute(files, presetType) {
    files = files || G.getFiles();
    rItems = []; rq = ''; rType = presetType || ''; rPage = 0; touched = false; scope = files;
    files.forEach(f => (f.routes || []).forEach(r => r.points.forEach(p => rItems.push({
      f, r, p,
      v: { type: rpKind(p), name: p.name || '', desc: p.desc || '', lat: String(p.lat ?? ''), lon: String(p.lon ?? ''), ele: String(p.ele ?? 0), route: r.name || '' }
    }))));
    if (!rItems.length) { alert('There are no route points (Via / Shaping points) in the loaded layers.'); return; }
    if (ov) ov.remove();
    const multi = files.length > 1;

    ov = document.createElement('div');
    ov.className = 'pt-ov';
    ov.innerHTML = `
      <div class="pt-box">
        <div class="pt-head">
          <h3>Route points – ${multi ? 'all layers' : esc(files[0].name)}</h3>
          <button type="button" id="ptTab">‹ POIs</button>
          <input type="text" id="ptQ" placeholder="Search…">
          <select id="ptTypeF" title="Filter on type" style="font:inherit;padding:5px">
            <option value="">All types</option><option value="via">Via points</option><option value="shp">Shaping points</option><option value="pt">Route points</option>
          </select>
          ${exportBar()}
        </div>
        <div class="pt-wrap"><table id="ptT"></table></div>
        <div class="pt-foot">
          <button type="button" id="ptPrev">‹</button><span id="ptPg"></span><button type="button" id="ptNext">›</button>
          <span class="st" id="ptSt" role="status"></span>
          <button type="button" id="ptCancel">Cancel</button>
          <button type="button" id="ptApply" class="pt-pri">Apply to layer</button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    const $ = id => ov.querySelector('#' + id);
    $('ptTypeF').value = rType;
    $('ptTypeF').addEventListener('change', e => { rType = e.target.value; rPage = 0; renderRoute(); });
    $('ptQ').addEventListener('input', e => { rq = e.target.value.toLowerCase(); rPage = 0; renderRoute(); });
    $('ptPrev').onclick = () => { rPage--; renderRoute(); };
    $('ptNext').onclick = () => { rPage++; renderRoute(); };
    $('ptCancel').onclick = close;
    $('ptTab').onclick = () => { if (touched && !confirm('Switch without applying? Unsaved changes in this table will be lost.')) return; close(); openEditor(files); };
    wireExport(routeCsv);
    $('ptApply').onclick = applyRoute;

    const tbl = $('ptT');
    wireResize(tbl);
    tbl.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.i === undefined) return;
      touched = true;
      const it = rItems[+t.dataset.i];
      it.v[t.dataset.k] = t.value;
      if (t.dataset.k === 'lat' || t.dataset.k === 'lon') t.classList.toggle('bad', badCoord(it.v)[t.dataset.k]);
      status('');
    });
    tbl.addEventListener('click', e => {
      const b = e.target.closest('button[data-del]');
      if (!b) return;
      touched = true;
      rItems.splice(+b.dataset.del, 1);
      renderRoute();
    });
    renderRoute();
  }

  function routeNumbers() {                      // running number per layer, in route order
    const cnt = new Map(), nr = new Map();
    rItems.forEach(it => { const n = (cnt.get(it.f) || 0) + 1; cnt.set(it.f, n); nr.set(it, n); });
    return nr;
  }

  function visibleRouteIdx() {
    const idx = [];
    rItems.forEach((it, i) => {
      if (rType && it.v.type !== rType) return;
      if (rq && ![it.v.name, it.v.desc, it.v.lat, it.v.lon, TYPE_LABEL[it.v.type], it.v.route].some(x => String(x).toLowerCase().includes(rq))) return;
      idx.push(i);
    });
    return idx;
  }

  function renderRoute() {
    const multi = scope.length > 1, nr = routeNumbers();
    const idx = visibleRouteIdx();
    const pages = Math.max(1, Math.ceil(idx.length / PAGE));
    if (rPage >= pages) rPage = pages - 1;
    const slice = idx.slice(rPage * PAGE, (rPage + 1) * PAGE);

    const rth = (k, t) => '<th' + thAttr('rp:' + k) + '>' + t + handle + '</th>';
    let h = '<thead><tr><th></th>' + (multi ? rth('layer', 'Layer') : '') + rth('nr', 'Number') + rth('type', 'Type') + rth('name', 'Name') +
      rth('desc', 'Description') + rth('lat', 'Latitude') + rth('lon', 'Longitude') + rth('ele', 'Elevation') + rth('route', 'Route') + '</tr></thead><tbody>';
    slice.forEach(i => {
      const it = rItems[i], v = it.v, bad = badCoord(v);
      h += '<tr><td class="i"><button class="pt-x" data-del="' + i + '" title="Delete point">×</button></td>';
      if (multi) h += '<td class="ly" title="' + esc(it.f.name) + '">' + esc(it.f.name) + '</td>';
      h += '<td class="i">' + nr.get(it) + '</td>';
      h += '<td><select data-i="' + i + '" data-k="type" style="font:inherit;border:0;padding:6px 4px;background:transparent">' +
        Object.keys(TYPE_LABEL).map(k => '<option value="' + k + '"' + (k === v.type ? ' selected' : '') + '>' + TYPE_LABEL[k] + '</option>').join('') + '</select></td>';
      ['name', 'desc', 'lat', 'lon', 'ele'].forEach(k => {
        h += '<td><input data-i="' + i + '" data-k="' + k + '" value="' + esc(v[k]) + '"' + ((k === 'lat' && bad.lat) || (k === 'lon' && bad.lon) ? ' class="bad"' : '') + '></td>';
      });
      h += '<td class="ly">' + esc(v.route) + '</td></tr>';
    });
    ov.querySelector('#ptT').innerHTML = h + '</tbody>';
    ov.querySelector('#ptPg').textContent = 'Page ' + (rPage + 1) + ' / ' + pages + ' · ' + idx.length + ' of ' + rItems.length + ' points';
    ov.querySelector('#ptPrev').disabled = rPage <= 0;
    ov.querySelector('#ptNext').disabled = rPage >= pages - 1;
  }

  function routeCsv() {
    const nr = routeNumbers(), idx = visibleRouteIdx();
    if (!idx.length) { status('No rows to save.', true); return; }
    const head = ['Number', 'Type', 'Name', 'Description', 'Latitude', 'Longitude', 'Elevation', 'Route'];
    const rows = idx.map(i => { const it = rItems[i]; return [nr.get(it), TYPE_LABEL[it.v.type], it.v.name, it.v.desc, it.v.lat, it.v.lon, it.v.ele, it.v.route]; });
    let name = (scope.length === 1 ? scope[0].name.replace(/\.[^.]+$/, '') : 'layers') + '_routepoints';
    if (rType) name += '_' + rType;
    saveCsv(head, rows, name);
  }

  function applyRoute() {
    const bad = rItems.findIndex(it => { const b = badCoord(it.v); return b.lat || b.lon; });
    if (bad >= 0) {
      rq = ''; rType = ''; ov.querySelector('#ptQ').value = ''; ov.querySelector('#ptTypeF').value = '';
      rPage = Math.floor(bad / PAGE); renderRoute();
      status('Latitude/longitude must be valid numbers (red cells).', true);
      return;
    }
    scope.forEach(f => {
      (f.routes || []).forEach(r => {
        const list = rItems.filter(it => it.f === f && it.r === r).map(it => {
          const p = it.p, v = it.v;
          p.lat = num(v.lat); p.lon = num(v.lon); p.ele = num(v.ele) || 0;
          p.name = v.name.trim(); p.desc = v.desc.trim();
          p.viaPoint = v.type === 'via'; p.shapingPoint = v.type === 'shp';
          p.pointType = v.type === 'via' ? 'ViaPoint' : v.type === 'shp' ? 'ShapingPoint' : '';
          return p;
        });
        r.points.length = 0;
        r.points.push(...list);
      });
      G.addWaypointsToFile(f, []);            // redraws the layer, updates the lists and saves
    });
    close();
  }

  window.PoiTable = { open: openEditor, openRoute: openRoute };
})();
