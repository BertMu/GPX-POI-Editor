/* poi-db.js – koppelt gps-map aan de GPS-server
 *
 *  - zoekt POI's in Overture Maps (DuckDB op de server), in de eigen database, of met Overpass
 *    langs een track (hergebruikt PoiCore uit poi-core.js, net als poi-search.js; laad dat script eerder)
 *  - bewaart lagen (waypoints, tracks, routes) in de database en laadt ze weer terug
 *
 * Gebruik: laad dit script NA gpx-map.js:
 *     <script src="gpx-map.js"></script>
 *     <script src="poi-db.js"></script>
 * Staat gps-map niet op dezelfde server? Zet dan vooraf:
 *     <script>window.POI_DB_API = 'http://192.168.1.50:8000/api';</script>
 * (en zet "cors": true in config.json van de server).
 *
 * Gebruikt alleen de publieke API window.GpxMap; gpx-map.js hoeft niet gewijzigd te worden.
 * Routes (via-/shaping-punten) uit de database worden ook geladen: de kaart tekent ze en de knop "Route" onder
 * "Edit" verschijnt. Met de nieuwe gpx-map.js gaat dat in één keer (4e parameter 'routes' van addWaypointFile);
 * met een oudere gpx-map.js werkt het via een terugvaloptie.
 */
(function () {
  'use strict';
  if (!window.GpxMap || !window.L) { console.error('poi-db.js: load this script after gpx-map.js'); return; }

  const G = window.GpxMap, map = G.map;
  const API = String(window.POI_DB_API ||
    (/^https?:$/.test(location.protocol) ? location.origin + '/api' : 'http://127.0.0.1:8000/api')).replace(/\/+$/, '');
  const TOKEN_KEY = 'poiDbToken';

  let categories = [], dbLayers = [], busy = false, started = false, lastFile = null, currentTab = 'search', currentSearch = null;

  /* ---------- hulpfuncties ---------- */
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };

  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    kids.flat().forEach(c => { if (c != null) e.append(c); });
    return e;
  }

  // Knoppen in dezelfde stijl als de popup van gps-map: klasse pp-btn + Font Awesome 5-icoon.
  // icon = 'naam' (solid, fas) of een volledige klasse zoals 'far fa-save' (regular).
  const faCls = icon => /\s/.test(icon) ? icon : 'fas fa-' + icon;
  // opts.cls = extra klassen (pp-primary, pp-del, pp-icon); overige opts gaan als attributen mee.
  function setBtn(b, icon, label) {
    b.textContent = '';
    if (icon) b.append(el('i', { class: faCls(icon) }));
    if (label) b.append(document.createTextNode(label));
    b.classList.toggle('pp-icon', !label);
  }
  function btn(icon, label, opts) {
    const o = Object.assign({}, opts);
    const cls = 'pp-btn' + (o.cls ? ' ' + o.cls : '') + (o.class ? ' ' + o.class : '');
    delete o.cls; delete o.class;
    const b = el('button', Object.assign({ type: 'button', class: cls }, o));
    setBtn(b, icon, label);
    return b;
  }

  async function api(path, opts, retried) {
    const { method = 'GET', json, signal } = opts || {};
    const headers = {};
    const token = store.get(TOKEN_KEY);
    if (token) headers.Authorization = 'Bearer ' + token;
    const init = { method, headers, signal };
    if (json !== undefined) { init.body = JSON.stringify(json); headers['Content-Type'] = 'application/json'; }
    let res;
    try { res = await fetch(API + path, init); }
    catch (e) {
      if (e && e.name === 'AbortError') throw e;
      console.error('poi-db.js: request failed', API + path, e);
      const err = new Error('Server not reachable (' + API + ').');
      err.hint = 'Is the GPS server running? If gps-map is not served by that server (or the file was opened directly), set "cors": true in config.json and restart the server.';
      throw err;
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* geen JSON */ }
    if (res.status === 401 && !retried) {
      const t = prompt('This server is protected. Enter the token (see config.json):');
      if (t) { store.set(TOKEN_KEY, t.trim()); return api(path, opts, true); }
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || ('Error ' + res.status));
      err.hint = data && data.hint;
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  const fmtDate = s => (s || '').replace('T', ' ').slice(0, 16);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  /* ---------- Overture-resultaat -> gps-map waypoint ---------- */
  function poiToWpt(p, cat) {
    const label = cat ? cat.label : '';
    const w = G.makeWpt({
      lat: p.lat, lon: p.lon, name: p.name || '', sym: cat ? cat.sym || '' : '',
      desc: label + (p.website ? ' (' + p.website + ')' : ''),
      streets: p.street ? [p.street] : [], postal: p.postcode || '', city: p.city || '', country: p.country || ''
    });
    // extra velden: blijven bewaard in de database, gps-map negeert ze
    w.category = p.category || '';
    w.website = p.website || '';
    w.source = p.source || 'overture';
    w.sourceId = p.source_id || '';
    if (p.confidence != null) w.confidence = p.confidence;
    return w;
  }

  /* ---------- stijl ---------- */
  function addStyles() {
    if (document.getElementById('pdb-styles')) return;
    document.head.appendChild(el('style', { id: 'pdb-styles' }, `
      .pdb-btn{width:30px;height:30px;line-height:30px;text-align:center;font-size:16px;background:#fff;cursor:pointer;display:block;text-decoration:none;color:#222}
      .pdb-btn.on{background:#e8f0fe}
      .pdb-panel{position:fixed;top:6px;left:6px;width:270px;max-width:calc(100vw - 12px);max-height:calc(100vh - 12px);max-height:calc(100dvh - 12px);display:flex;flex-direction:column;overflow:hidden;z-index:3000;background:#fff;border:1px solid #dadce0;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.3);font:13px/1.4 system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif;color:#202124}
      .pdb-scroll{flex:1 1 auto;min-height:0;overflow:auto}
      .pdb-foot{flex:none;background:#fff}
      .pdb-actions{margin:0;padding:8px 12px 6px;flex-wrap:wrap;border-top:1px solid #eee}
      .pdb-catlist{max-height:min(30vh,230px);overflow:auto;border:1px solid #eee;border-radius:6px;padding:2px 8px}
      .pdb-catlist:empty{display:none}
      .pdb-tools{font-size:12px;margin:0 0 4px}
      .pdb-tools a{color:#1a73e8;cursor:pointer;margin-right:10px;text-decoration:none}
      .pdb-tools a:hover{text-decoration:underline}
      .pdb-panel[hidden]{display:none}
      .pdb-tabs{display:flex;flex:none;border-bottom:1px solid #dadce0;background:#fff}
      .pdb-tabs button{flex:1;padding:9px 6px;border:0;border-bottom:2px solid transparent;background:none;cursor:pointer;font:inherit;color:inherit}
      .pdb-tabs .pdb-x{flex:none;width:38px;font-size:16px;line-height:1;color:#5f6368}
      .pdb-tabs .pdb-x:hover{background:#f1f3f4;color:#202124}
      .pdb-tabs button.on{border-bottom-color:#1a73e8;color:#1a73e8;font-weight:600}
      .pdb-body{padding:10px 12px}
      .pdb-body h4{margin:10px 0 4px;font-size:13px}
      .pdb-body h4:first-child{margin-top:0}
      .pdb-body input[type=search],.pdb-body select{width:100%;padding:6px 8px;border:1px solid #bbb;border-radius:4px;font:inherit;box-sizing:border-box;background:#fff;color:inherit}
      .pdb-row{display:flex;gap:6px;align-items:center;margin:6px 0}
      .pdb-cat{display:flex;gap:6px;align-items:center;padding:3px 0;cursor:pointer}
      .pdb-tabs button i{margin-right:4px}
      .pdb-body button[disabled]{cursor:wait}
      .pdb-list{list-style:none;margin:0;padding:0;border:1px solid #eee;border-radius:6px;max-height:210px;overflow:auto}
      .pdb-list li{display:flex;gap:6px;align-items:center;padding:5px 8px;border-bottom:1px solid #f0f0f0}
      .pdb-list li:last-child{border-bottom:0}
      .pdb-list .nm{flex:1;min-width:0}
      .pdb-list .nm b{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pdb-list .ct{display:block;color:#777;font-size:11px}
      .pdb-empty{color:#777;padding:6px 8px}
      .pdb-body input[type=number]{width:90px;padding:6px 8px;border:1px solid #bbb;border-radius:4px;font:inherit;box-sizing:border-box;background:#fff;color:inherit}
      .pdb-msg{white-space:pre-line;padding:8px 12px;color:#444;border-top:1px solid #eee}
      .pdb-msg:empty{display:none}
      .pdb-msg.err{color:#b3261e;background:#fdecea}
      .pdb-msg.ok{color:#137333;background:#e6f4ea}
      .pdb-msg small{display:block;color:#777}
      .pdb-modal{position:fixed;inset:0;z-index:4000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.35);font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#202124}
      .pdb-mbox{background:#fff;border-radius:8px;padding:16px 18px;width:440px;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:auto;box-shadow:0 4px 20px rgba(0,0,0,.35)}
      .pdb-mbox h3{margin:0 0 8px;font-size:15px}
      .pdb-mbox p{margin:0 0 8px}
      .pdb-mbtns{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:12px}
      .pdb-dmsg{white-space:pre-line;margin-top:10px;font-size:13px}
      .pdb-dmsg:empty{display:none}
      .pdb-dmsg.err{color:#b3261e}
      .pdb-dmsg.ok{color:#137333}
    `));
  }

  /* ---------- paneel ---------- */
  const ui = {};

  // "Show all / Hide all" boven een lijst met aanvinkvakjes (zoals bij de lagen in gps-map)
  function tools(container) {
    const link = (label, on) => el('a', { href: '#', role: 'button', text: label, onclick: e => {
      e.preventDefault();
      container.querySelectorAll('input[type=checkbox]').forEach(i => { i.checked = on; });
    } });
    return el('div', { class: 'pdb-tools' }, link('Show all', true), link('Hide all', false));
  }

  // Bestaat dit Font Awesome 5-icoon (solid) echt? Anders zou registerSymbol het icoon van gps-map leeg maken.
  function faName(raw) { return String(raw || '').trim().toLowerCase().replace(/\s+/g, '-'); }
  function faExists(name) {
    if (!/^[a-z][a-z0-9-]*$/.test(name)) return false;
    const i = document.createElement('i');
    i.className = 'fas fa-' + name;
    i.style.cssText = 'position:absolute;visibility:hidden';
    document.body.appendChild(i);
    const c = getComputedStyle(i, '::before').content;
    i.remove();
    return !!c && c !== 'none' && c !== 'normal' && c !== '""' && c !== "''";
  }

  function setMsg(text, isErr, hint, isOk) {
    ui.msg.className = 'pdb-msg' + (isErr ? ' err' : isOk ? ' ok' : '');
    ui.msg.textContent = text || '';
    if (hint) ui.msg.append(el('small', { text: hint }));
    if (ui.dashMsg) {                                   // dezelfde melding op het dashboard
      ui.dashMsg.className = 'pdb-dmsg' + (isErr ? ' err' : isOk ? ' ok' : '');
      ui.dashMsg.textContent = text ? text + (hint ? ' ' + hint : '') : '';
    }
  }

  function setBusy(on, text) {
    busy = on;
    ui.go.disabled = on;
    ui.cancel.hidden = !on;
    if (text) setMsg(text);
  }

  function showTab(name) {
    currentTab = name;
    ui.tabs.forEach(t => t.btn.classList.toggle('on', t.name === name));
    ui.pages.search.hidden = name !== 'search';
    ui.pages.db.hidden = name !== 'db';
    ui.actions.hidden = name !== 'search';
    if (name === 'db') { renderMapList(); refreshDbLayers(); }
  }

  function buildPanel() {
    ui.msg = el('div', { class: 'pdb-msg', 'aria-live': 'polite' });

    // --- tab Zoeken
    ui.source = el('select', { 'aria-label': 'Source' },
      el('option', { value: 'overture', text: 'Overture Maps (online)' }),
      el('option', { value: 'local', text: 'My database (local)' }));
    ui.q = el('input', { type: 'search', placeholder: 'Name (optional)', autocomplete: 'off', 'aria-label': 'Search by name' });
    ui.q.addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
    ui.cats = el('div', { class: 'pdb-catlist' });
    ui.go = btn('search', 'Search map area', { cls: 'pp-primary', onclick: doSearch });
    ui.cancel = btn('times', 'Cancel', { hidden: true, title: 'Abort the search', onclick: cancelSearch });
    ui.saveLast = btn('far fa-save', 'Save', { hidden: true, onclick: () => lastFile && saveFile(lastFile) });
    ui.grpMain = el('div', {},
      el('h4', { text: 'Search' }), ui.q,
      el('h4', { text: 'Categories' }), tools(ui.cats), ui.cats);
    // Overpass: zoeken langs een track (zelfde keuzes als poi-search.js)
    ui.opTrack = el('select', { 'aria-label': 'Track' });
    ui.opDist = el('input', { type: 'number', min: '0.1', max: '5', step: '0.1', value: '1', 'aria-label': 'Distance to the track in km' });
    ui.opCats = el('div', { class: 'pdb-catlist' });
    ui.opThin = el('input', { type: 'checkbox', checked: true });
    ui.grpOverpass = el('div', { hidden: true },
      el('h4', { text: 'Track' }), ui.opTrack,
      el('h4', { text: 'Distance to the track (km)' }), ui.opDist,
      el('h4', { text: 'Kinds of places' }), tools(ui.opCats), ui.opCats,
      el('label', { class: 'pdb-cat' }, ui.opThin, el('span', { text: 'Merge places that are close together' })),
      el('div', { class: 'pdb-empty', text: 'Data © OpenStreetMap contributors, via the Overpass API.' }));
    ui.source.addEventListener('change', updateSourceUI);
    ui.pages = {
      search: el('div', { class: 'pdb-body' },
        el('h4', { text: 'Source' }), ui.source,
        ui.grpMain, ui.grpOverpass,
        el('div', { class: 'pdb-empty', text: 'The result is added to the map as a new layer. You can store it in the database with Save after searching, or on the Database tab.' }))
    };

    // --- tab Database
    ui.mapList = el('ul', { class: 'pdb-list' });
    ui.dbFilter = el('input', { type: 'search', placeholder: 'Filter layers in the database…', 'aria-label': 'Filter' });
    ui.dbFilter.addEventListener('input', renderDbList);
    ui.dbList = el('ul', { class: 'pdb-list' });
    ui.pages.db = el('div', { class: 'pdb-body', hidden: true },
      el('h4', { text: 'On the map' }), ui.mapList,
      el('div', { class: 'pdb-row' }, btn('far fa-save', 'Save all', { onclick: saveAll })),
      el('h4', { text: 'In the database' }), ui.dbFilter, ui.dbList,
      el('div', { class: 'pdb-row' }, btn('sync-alt', 'Refresh', { onclick: refreshDbLayers })));

    ui.actions = el('div', { class: 'pdb-row pdb-actions' }, ui.go, ui.cancel, ui.saveLast);
    ui.tabs = [['search', 'Search'], ['db', 'Database']].map(([name, label]) => ({
      name, btn: el('button', { type: 'button', onclick: () => showTab(name) }, el('i', { class: 'fas fa-' + (name === 'db' ? 'database' : 'search') }), label)
    }));

    ui.panel = el('div', { class: 'pdb-panel', hidden: true, role: 'dialog', 'aria-label': 'POI-database' },
      el('div', { class: 'pdb-tabs' }, ui.tabs.map(t => t.btn),
        el('button', { type: 'button', class: 'pdb-x', title: 'Close (Esc)', 'aria-label': 'Close', onclick: closePanel }, el('i', { class: 'fas fa-times' }))),
      el('div', { class: 'pdb-scroll' }, ui.pages.search, ui.pages.db),
      el('div', { class: 'pdb-foot' }, ui.actions, ui.msg));      // onderkant blijft altijd zichtbaar

    // toetsen in invoervelden mogen gps-map niet bereiken
    ['keydown', 'keyup', 'keypress'].forEach(t => ui.panel.addEventListener(t, e => e.stopPropagation()));
    ui.panel.addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(); });
    // Direct in <body>, linksboven: boven de Edit-/routebalk van gps-map en niet afhankelijk van de kaart.
    document.body.appendChild(ui.panel);
  }

  // De knop komt in de knoppenrij van het gps-map-paneel (naast Dashboard en Manual). Dat paneel ligt
  // rechtsboven over de kaart, dus een Leaflet-knop rechtsboven zou er achter verdwijnen.
  function addControl() {
    const bar = document.querySelector('#panel .p-top');
    if (bar) {
      ui.toggle = btn('database', 'Database', { id: 'pDb', title: 'POI database: search and save', onclick: toggle });
      bar.append(ui.toggle);
      return;
    }
    const Ctl = L.Control.extend({
      options: { position: 'topleft' },
      onAdd() {
        const box = L.DomUtil.create('div', 'leaflet-bar');
        const a = L.DomUtil.create('a', 'pdb-btn', box);
        a.href = '#'; a.title = 'POI database: search and save'; a.setAttribute('role', 'button');
        a.innerHTML = '<i class="fas fa-database"></i>';
        ui.toggle = a;
        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.on(a, 'click', e => { L.DomEvent.preventDefault(e); toggle(); });
        return box;
      }
    });
    new Ctl().addTo(map);
  }

  function closePanel() {
    ui.panel.hidden = true;
    if (ui.toggle) ui.toggle.classList.remove('on');
  }

  // Opent het paneel. Staat het dashboard van gps-map nog voor de kaart, dan wordt eerst de kaart getoond.
  async function openPanel(tab) {
    if (window.PoiDashboard && window.PoiDashboard.setView) window.PoiDashboard.setView(false);
    ui.panel.hidden = false;
    if (ui.toggle) ui.toggle.classList.add('on');
    ensureOverpass();
    showTab(tab || currentTab);
    if (!started) { started = true; await loadCategories(); }
  }

  function toggle() { return ui.panel.hidden ? openPanel() : closePanel(); }

  /* ---------- categorieën ---------- */
  async function loadCategories() {
    try {
      categories = await api('/categories');
    } catch (e) { started = false; setMsg(e.message, true, e.hint); return; }
    ui.cats.textContent = '';
    const seen = new Set();
    categories = categories.filter(c => c && c.id && !seen.has(c.id) && seen.add(c.id));
    categories.forEach(c => {
      ui.cats.append(el('label', { class: 'pdb-cat' },
        el('input', { type: 'checkbox', value: c.id }),                    // standaard uit: kies zelf wat je zoekt
        el('span', { text: (c.icon || '') + ' ' + (c.label || c.id) })));
      const fa = faName(c.fa);
      if (c.sym && fa) {
        if (faExists(fa)) G.registerSymbol(c.sym, fa);                     // icoon voor dit symbool in gps-map
        else console.warn('poi-db.js: "' + c.fa + '" (category ' + c.id + ') is not a Font Awesome 5 (solid) icon; the icon of "' + c.sym + '" is left unchanged.');
      }
    });
    try {
      const st = await api('/status');
      setMsg('Connected to the server: ' + plural(st.stats.layers, 'layer', 'layers') + ' in the database' +
             (st.write_protected ? ' (writing needs a token)' : '') + '.', false, '', true);
    } catch (e) { setMsg(e.message, true, e.hint); }
  }

  /* ---------- zoeken ---------- */
  async function doSearch() {
    if (ui.source.value === 'overpass') return doOverpass();
    if (busy) return;
    const cats = Array.from(ui.cats.querySelectorAll('input:checked')).map(i => i.value);
    if (!cats.length) { setMsg('Select at least one category.', true); return; }
    const b = map.getBounds();
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const bbox = [clamp(b.getWest(), -180, 180), clamp(b.getSouth(), -90, 90),
                  clamp(b.getEast(), -180, 180), clamp(b.getNorth(), -90, 90)].map(x => x.toFixed(5)).join(',');
    const source = ui.source.value, q = ui.q.value.trim();
    const params = new URLSearchParams({ source, bbox, cats: cats.join(',') });
    if (q) params.set('q', q);

    const rid = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    params.set('request_id', rid);                       // zodat de server de zoekopdracht kan stoppen
    const mine = currentSearch = { rid, ctrl: new AbortController() };
    setBusy(true, source === 'overture' ? 'Searching Overture Maps… this can take 10 to 60 seconds. Use Cancel to abort.' : 'Searching…');
    try {
      const res = await api('/search?' + params, { signal: mine.ctrl.signal });
      if (!res.pois.length) { setMsg('Nothing found in this map area.'); return; }
      const byId = Object.fromEntries(categories.map(c => [c.id, c]));
      const wpts = res.pois.map(p => (res.source === 'local' && p.wpt) ? p.wpt : poiToWpt(p, byId[p.category]));
      const labels = cats.map(id => (byId[id] || {}).label || id).join(', ');
      const name = (source === 'overture' ? 'Overture: ' : 'Database: ') + labels + (q ? ' “' + q + '”' : '') + ' ' + fmtDate(new Date().toISOString());
      lastFile = G.addWaypointFile(name, wpts, []);
      setBtn(ui.saveLast, 'far fa-save', 'Save');
      ui.saveLast.hidden = false;
      setMsg(plural(wpts.length, 'place', 'places') + ' found and added as a layer.' +
             (res.truncated ? ' There are more; zoom in for a complete result.' : ''), false,
             res.release ? 'Overture release ' + res.release : '');
    } catch (e) {
      if (e && (e.name === 'AbortError' || mine.cancelled)) setMsg('Search aborted.');
      else setMsg(e.message, true, e.hint);
    } finally {
      if (currentSearch === mine) { currentSearch = null; setBusy(false); }
    }
  }

  // Breekt het verzoek meteen af en zegt de server dat hij de query moet stoppen.
  function cancelSearch() {
    const cur = currentSearch;
    if (!cur) return;
    cur.cancelled = true;
    cur.ctrl.abort();
    if (cur.rid) api('/search/cancel', { method: 'POST', json: { id: cur.rid } }).catch(() => {});
  }

  /* ---------- Overpass: zoeken langs een track (via PoiCore uit poi-core.js) ---------- */
  let overpassReady = false;
  const trackFiles = () => G.getFiles().filter(f => f.lines && f.lines.length);

  function updateSourceUI() {
    const op = ui.source.value === 'overpass';
    ui.grpMain.hidden = op;
    ui.grpOverpass.hidden = !op;
    setBtn(ui.go, 'search', op ? 'Search along track' : 'Search map area');
    if (op) fillOpTracks();
  }

  function fillOpTracks() {
    const sel = ui.opTrack, prev = sel.value;
    sel.textContent = '';
    const list = trackFiles();
    if (!list.length) { sel.add(new Option('(load a GPX with a track first)', '')); return; }
    list.forEach(f => sel.add(new Option(f.name, f.name)));
    if (list.length > 1) sel.add(new Option('All tracks', '*'));
    if (Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }

  // Voegt de bron "Overpass" toe zodra poi-core.js geladen is (maakt niet uit of dat voor of na dit script was).
  function ensureOverpass() {
    const C = window.PoiCore;
    if (overpassReady || !C || !C.CATEGORIES) return;
    overpassReady = true;
    ui.source.append(el('option', { value: 'overpass', text: 'Overpass (OpenStreetMap, along a track)' }));
    const on = C.DEFAULT_ON || {};
    C.CATEGORIES.forEach(c => ui.opCats.append(el('label', { class: 'pdb-cat' },
      el('input', { type: 'checkbox', value: c.key, checked: !!on[c.key] }), el('span', { text: c.label }))));
    [['Drinking Water', 'tint'], ['Gas Station', 'fire'], ['Restroom', 'male'], ['Picnic Area', 'umbrella'], ['Car', 'wrench']]
      .forEach(([n, i]) => G.registerSymbol(n, i));                  // dezelfde iconen als poi-search.js
    fillOpTracks();
  }

  async function doOverpass() {
    if (busy) return;
    const C = window.PoiCore;
    if (!C) { setMsg('poi-core.js is not loaded, so searching with Overpass is not possible.', true); return; }
    const cats = C.CATEGORIES.filter(c => ui.opCats.querySelector('input[value="' + c.key + '"]').checked);
    if (!cats.length) { setMsg('Select at least one kind of place.', true); return; }
    const which = ui.opTrack.value;
    const src = which === '*' ? trackFiles() : trackFiles().filter(f => f.name === which);
    if (!src.length) { setMsg('Load a GPX file with a track first.', true); return; }
    const radius = Math.round(Math.max(0.1, Math.min(5, parseFloat(ui.opDist.value) || 1)) * 1000);
    const lines = [].concat.apply([], src.map(f => f.lines));
    const parts = C.buildChunks(lines, radius).length;
    if (parts > C.options.confirmAbove &&
        !confirm('This track needs ' + parts + ' requests to the Overpass server. Continue?')) return;

    const mine = currentSearch = { rid: null, ctrl: new AbortController() };
    setBusy(true, 'Searching with Overpass…');
    try {
      const res = await C.search({
        lines, cats, radiusM: radius, thin: ui.opThin.checked, signal: mine.ctrl.signal,
        onProgress: p => setMsg('Overpass: part ' + p.part + ' of ' + p.parts + '…')
      });
      const name = 'POIs – ' + (which === '*' ? 'all tracks' : which);
      if (!res.pois.length) {        // een eerder resultaat blijft staan: een leeg antwoord kan een hapering van de server zijn
        setMsg('Nothing found within ' + (radius / 1000) + ' km of the track.\nOverpass: ' + C.summary(res.stats) +
               '\nThe servers are not always reliable. If you expect results, try again.');
        return;
      }
      const wpts = res.pois.map(p => {
        const w = G.makeWpt({ lat: p.lat, lon: p.lon, ele: 0, name: p.name, desc: p.desc, sym: p.sym, color: p.color });
        w.source = 'overpass';
        return w;
      });
      G.getFiles().filter(f => f.name === name).forEach(f => G.removeFile(f));   // een nieuwe zoekopdracht vervangt de oude
      lastFile = G.addWaypointFile(name, wpts, []);
      setBtn(ui.saveLast, 'far fa-save', 'Save');
      ui.saveLast.hidden = false;
      const counts = {};
      wpts.forEach(w => { counts[w.sym] = (counts[w.sym] || 0) + 1; });
      setMsg(wpts.length + ' places added as “' + name + '”\n' +
             Object.keys(counts).map(k => k + ' ' + counts[k]).join(', ') + '\nOverpass: ' + C.summary(res.stats), false, '', true);
    } catch (e) {
      if (e && (e.name === 'AbortError' || mine.cancelled)) setMsg('Search aborted.');
      else setMsg(e.message, true);
    } finally {
      if (currentSearch === mine) { currentSearch = null; setBusy(false); }
    }
  }

  /* ---------- lagen op de kaart / in de database ---------- */
  // aantal uit een getal (database-overzicht) of uit een lijst (complete laag / bestand op de kaart)
  const count = (...vals) => {
    for (const v of vals) if (v != null) return Array.isArray(v) ? v.length : v;
    return 0;
  };

  function layerSummary(o) {
    const parts = [plural(count(o.pois, o.wpts), 'POI', 'POIs')];
    const t = count(o.tracks, o.lines), r = count(o.routes);
    if (t) parts.push(plural(t, 'track', 'tracks'));
    if (r) parts.push(plural(r, 'route', 'routes'));
    return parts.join(', ');
  }

  function renderMapList() {
    if (!ui.mapList) return;
    ui.mapList.textContent = '';
    const files = G.getFiles();
    if (!files.length) { ui.mapList.append(el('li', { class: 'pdb-empty', text: 'Nothing on the map yet.' })); return; }
    files.forEach(f => {
      ui.mapList.append(el('li', {},
        el('span', { class: 'nm' }, el('b', { text: f.name, title: f.name }),
          el('span', { class: 'ct', text: layerSummary({ wpts: f.wpts, lines: f.lines, routes: f.routes }) })),
        btn('far fa-save', '', { title: 'Save to the database', onclick: () => saveFile(f) })));
    });
  }

  function renderDbList() {
    if (!ui.dbList) return;
    const needle = ui.dbFilter.value.trim().toLowerCase();
    const rows = dbLayers.filter(l => !needle || l.name.toLowerCase().includes(needle));
    ui.dbList.textContent = '';
    if (!rows.length) {
      ui.dbList.append(el('li', { class: 'pdb-empty', text: dbLayers.length ? 'No layers found.' : 'The database is still empty.' }));
      return;
    }
    rows.forEach(l => {
      ui.dbList.append(el('li', {},
        el('span', { class: 'nm' }, el('b', { text: l.name, title: l.name }),
          el('span', { class: 'ct', text: layerSummary(l) + ' · ' + fmtDate(l.updated) })),
        btn('far fa-folder-open', 'Load', { title: 'Load this layer onto the map', onclick: () => loadLayer(l) }),
        btn('pencil-alt', '', { title: 'Rename this layer', onclick: () => renameLayer(l) }),
        btn('trash-alt', '', { cls: 'pp-del', title: 'Delete from the database', onclick: () => removeLayer(l) })));
    });
  }

  async function refreshDbLayers() {
    try { dbLayers = await api('/layers'); renderDbList(); renderDashList(); }
    catch (e) { setMsg(e.message, true, e.hint); }
  }

  /* ---------- controle op dubbele POI's bij het opslaan ---------- */
  // Vraagt de server welke POI's al (met hetzelfde symbool, vlakbij) in een andere laag staan.
  async function checkDuplicates(f) {
    if (!f.wpts || !f.wpts.length) return null;
    try {
      return await api('/layers/check', {
        method: 'POST',
        json: { name: f.name, wpts: f.wpts.map(w => ({ lat: w.lat, lon: w.lon, name: w.name, sym: w.sym,
                                                          source: w.source, sourceId: w.sourceId, dbId: w.dbId })) }
      });
    } catch (e) {
      console.warn('poi-db.js: duplicate POI check not available (older server?); saving without the check.', e);
      return null;
    }
  }

  // Algemeen meldingsvenster. buttons: [{label, value, primary}]. Geeft de gekozen waarde terug; Esc geeft 'cancel'.
  function showModal({ title, text, rows, more, note, buttons, focus }) {
    return new Promise(resolve => {
      const done = v => { document.removeEventListener('keydown', onKey, true); wrap.remove(); resolve(v); };
      const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done('cancel'); }
        else if (e.key === 'Tab') {                                            // focus blijft in de melding
          const b = Array.from(wrap.querySelectorAll('button')), at = b.indexOf(document.activeElement);
          e.preventDefault();
          b[(at + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus();
        }
      };
      const btns = buttons.map(b => btn(b.icon, b.label, { cls: b.primary ? 'pp-primary' : '', onclick: () => done(b.value) }));
      const wrap = el('div', { class: 'pdb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        el('div', { class: 'pdb-mbox' },
          el('h3', { text: title }),
          el('p', { text }),
          rows && rows.length ? el('ul', { class: 'pdb-list' }, rows) : null,
          more ? el('p', { class: 'pdb-empty', text: more }) : null,
          note ? el('p', { class: 'pdb-empty', text: note }) : null,
          el('div', { class: 'pdb-mbtns' }, btns)));
      document.addEventListener('keydown', onKey, true);
      document.body.append(wrap);
      btns[focus == null ? btns.length - 1 : focus].focus();
    });
  }

  const row = (name, detail) => el('li', {}, el('span', { class: 'nm' }, el('b', { text: name || '(no name)' }), el('span', { class: 'ct', text: detail })));

  // Mogelijk dubbele POI's. Geeft 'use', 'all' of 'cancel'.
  function askDuplicates(layerName, res) {
    const shown = res.duplicates.slice(0, 6);
    return showModal({
      title: 'Possible duplicate POIs',
      text: plural(res.count, 'POI', 'POIs') + ' of the ' + res.checked + ' in “' + layerName + '” ' +
        (res.count === 1 ? 'lies' : 'lie') + ' within ' + res.distance_m + ' m of a POI with the same symbol that is already in the database (or ' +
        (res.count === 1 ? 'has' : 'have') + ' the same source id).',
      rows: shown.map(d => row(d.name, (d.sym || 'no symbol') + ': ' +
        (d.reason === 'id' ? 'same source id as' : d.distance_m + ' m from') +
        ' “' + (d.existing.name || '(no name)') + '” in layer “' + d.existing.layer + '”')),
      more: res.count > shown.length ? '… and ' + (res.count - shown.length) + ' more.' : null,
      note: 'Use existing: the POI in “' + layerName + '” is replaced by the POI from the database and linked to it. ' +
        'A change then applies to every layer that contains that POI, also on the map. Save all: nothing changes; the POI is stored separately.',
      buttons: [{ label: 'Cancel', value: 'cancel', icon: 'times' }, { label: 'Save all', value: 'all', icon: 'far fa-save' },
                { label: 'Use existing (' + res.count + ')', value: 'use', primary: true, icon: 'link' }]
    });
  }

  // POI's die in de database zijn gewijzigd én door jou zijn aangepast. Geeft 'db', 'mine' of 'cancel'.
  function askConflicts(layerName, conflicts) {
    const shown = conflicts.slice(0, 6);
    return showModal({
      title: 'Conflicting changes',
      text: plural(conflicts.length, 'POI', 'POIs') + ' in “' + layerName + '” ' + (conflicts.length === 1 ? 'was' : 'were') +
        ' changed in the database since you loaded the layer, and you also changed ' + (conflicts.length === 1 ? 'it' : 'them') + ' yourself.',
      rows: shown.map(c => row(c.name, 'in the database now version ' + c.db.version + ', changed on ' + fmtDate(c.db.updated) + ' (UTC)')),
      more: conflicts.length > shown.length ? '… and ' + (conflicts.length - shown.length) + ' more.' : null,
      note: 'Keep database: your change to ' + (conflicts.length === 1 ? 'this POI is' : 'these POIs is') +
        ' lost and the map gets the version from the database. My version: the database is updated, also for the other layers that contain ' +
        (conflicts.length === 1 ? 'it' : 'them') + '.',
      buttons: [{ label: 'Cancel', value: 'cancel', icon: 'times' }, { label: 'Keep database', value: 'db', icon: 'database' }, { label: 'My version', value: 'mine', icon: 'pencil-alt' }],
      focus: 0
    });
  }

  // Vervangt de dubbele POI's in de laag door de bestaande POI's uit de database. Die hebben een dbId, dus ze worden
  // gekoppeld in plaats van gekopieerd. Liggen er meer POI's van de laag bij dezelfde bestaande POI, dan blijft er één over.
  function useExisting(wpts, dup) {
    const byIndex = new Map(dup.duplicates.map(d => [d.index, d]));
    const used = new Set(), out = [];
    let linked = 0, merged = 0;
    wpts.forEach((w, i) => {
      const d = byIndex.get(i);
      if (!d) { out.push(w); return; }
      if (used.has(d.existing.id)) { merged++; return; }
      used.add(d.existing.id);
      out.push(JSON.parse(JSON.stringify(d.existing.wpt)));
      linked++;
    });
    return { wpts: out, linked, merged };
  }

  // Zet de nummers uit de database op de waypoints van de kaartlaag en vervangt verouderde POI's door de versie uit
  // de database. Daarna tekent gps-map de laag opnieuw, werkt de lijsten bij en bewaart de laag in de browser.
  function applyResult(f, sent, places) {
    const next = sent.slice();
    (places || []).forEach(p => {
      if (p.action === 'duplicate' || p.action === 'skip') return;
      if (p.action === 'from_db' && p.wpt) next[p.index] = p.wpt;
      else if (next[p.index]) { next[p.index].dbId = p.id; next[p.index].dbVer = p.ver; next[p.index].dbHash = p.hash; }
    });
    f.wpts = next;
    if (G.addWaypointsToFile) G.addWaypointsToFile(f, []);
    else G.refreshWaypoints();
  }

  // Slaat één laag op, na de controle op dubbele POI's. Geeft het antwoord van de server, of null als de gebruiker annuleert.
  async function persist(f, exists) {
    let wpts = f.wpts, swap = null;
    const dup = await checkDuplicates(f);
    if (dup && dup.count) {
      const choice = await askDuplicates(f.name, dup);
      if (choice === 'cancel') return null;
      if (choice === 'use') { swap = useExisting(f.wpts, dup); wpts = swap.wpts; }
    }
    const routes = f.routes || [];
    if (!wpts.length && !(f.lines || []).length && !routes.length) return { empty: true, linked: 0, merged: 0, updated: 0, from_db: 0 };
    let resolutions, r;
    for (;;) {
      try {
        r = await api('/layers', {
          method: 'POST',
          json: { name: f.name, color: f.color, hidden: !!f.hidden, mode: exists ? 'replace' : 'create',
                  wpts, lines: f.lines, routes, resolutions }
        });
        break;
      } catch (e) {
        if (e.status === 409 && e.data && e.data.conflicts) {          // sommige POI's botsen: laat de gebruiker kiezen
          const choice = await askConflicts(f.name, e.data.conflicts);
          if (choice === 'cancel') return null;
          resolutions = {};
          e.data.conflicts.forEach(c => { resolutions[String(c.id)] = choice; });
          continue;
        }
        throw e;
      }
    }
    r.linked = swap ? swap.linked : 0;
    r.merged = swap ? swap.merged : 0;
    applyResult(f, wpts, r.places);
    return r;
  }

  // " (2 bijgewerkt, 1 gekoppeld aan een bestaande POI)"
  function detailText(r) {
    const parts = [];
    if (r.updated) parts.push(r.updated + ' updated');
    if (r.linked) parts.push(r.linked + ' linked to an existing POI');
    if (r.merged) parts.push(r.merged + ' merged');
    if (r.from_db) parts.push(r.from_db + ' taken over from the database');
    return parts.length ? ' (' + parts.join(', ') + ')' : '';
  }

  async function saveFile(f) {
    try {
      setMsg('Saving…');
      await refreshDbLayers();
      const exists = dbLayers.find(l => l.name === f.name);
      if (exists && !confirm('“' + f.name + '” is already in the database (' + layerSummary(exists) + ').\nOverwrite with the version on the map?')) { setMsg(''); return; }
      const r = await persist(f, exists);
      if (!r) { setMsg('Saving cancelled.'); return; }
      if (r.empty) { setMsg('There was nothing to save.'); return; }
      setMsg('Saved: ' + layerSummary(r) + detailText(r) + '.', false, '', true);
      await refreshDbLayers();
    } catch (e) { console.error('poi-db.js: saving failed', e); setMsg(e.message, true, e.hint); }
  }

  async function saveAll() {
    const files = G.getFiles();
    if (!files.length) { setMsg('There is nothing on the map.'); return; }
    if (!confirm('Save ' + plural(files.length, 'layer', 'layers') + '? Existing layers with the same name are overwritten.')) return;
    try {
      await refreshDbLayers();
      const sum = { updated: 0, linked: 0, merged: 0, from_db: 0 };
      let done = 0;
      for (const f of files.slice()) {           // kopie: persist werkt de kaartlaag bij
        const r = await persist(f, dbLayers.find(l => l.name === f.name));
        if (!r) { setMsg('Stopped after ' + plural(done, 'saved layer', 'saved layers') + '.'); await refreshDbLayers(); return; }
        if (!r.empty) done++;
        Object.keys(sum).forEach(k => { sum[k] += r[k] || 0; });
      }
      setMsg(plural(done, 'layer', 'layers') + ' saved' + detailText(sum) + '.', false, '', true);
      await refreshDbLayers();
    } catch (e) { console.error('poi-db.js: saving failed', e); setMsg(e.message, true, e.hint); }
  }

  async function loadLayer(l) {
    try {
      const same = G.getFiles().find(f => f.name === l.name);
      if (same) {
        if (!confirm('“' + l.name + '” is already on the map. Replace it with the version from the database?')) return;
        G.removeFile(same);
      }
      setMsg('Laden…');
      const d = await api('/layers/' + l.id);
      const f = G.addWaypointFile(d.name, d.wpts, d.lines, d.routes);
      if (d.routes.length && !(f.routes && f.routes.length)) {
        // Oudere gpx-map.js: addWaypointFile kent de 4e parameter 'routes' niet en maakt een bestand zonder routes.
        // Zet ze er dan alsnog in en laat gps-map opnieuw tekenen en de lijsten bijwerken, zodat de routepunten op de
        // kaart staan en de knop "Route" verschijnt. (Met de nieuwe gpx-map.js is dit niet nodig: de laag is dan al
        // in één keer opgebouwd.)
        f.routes = d.routes;
        if (G.addWaypointsToFile) G.addWaypointsToFile(f, []);   // = draw + renderList + opslaan, zonder iets toe te voegen
        else G.refreshWaypoints();
      }
      if (f.group && f.group.getBounds().isValid()) map.fitBounds(f.group.getBounds().pad(.1));
      setMsg('Loaded: ' + layerSummary(d) + '.', false, '', true);
    } catch (e) { setMsg(e.message, true, e.hint); }
  }

  // Renames a layer in the database (names are unique). A layer on the map with the old name gets the new name too,
  // otherwise saving it again would create a second layer under the old name.
  async function renameLayer(l) {
    const input = prompt('New name for this layer:', l.name);
    if (input == null) return;
    const name = input.trim();
    if (!name || name === l.name) return;
    try {
      const r = await api('/layers/' + l.id + '/rename', { method: 'POST', json: { name } });
      G.getFiles().filter(f => f.name === r.old_name).forEach(f => { f.name = r.name; G.addWaypointsToFile(f, []); });
      setMsg('Renamed to “' + r.name + '”.', false, '', true);
      await refreshDbLayers();
    } catch (e) { setMsg(e.status === 409 ? 'A layer named “' + name + '” already exists in the database.' : e.message, true, e.hint); }
  }

  async function removeLayer(l) {
    if (!confirm('Delete “' + l.name + '” permanently from the database?\n(The layer on the map stays.)')) return;
    try { await api('/layers/' + l.id, { method: 'DELETE' }); setMsg('Deleted.', false, '', true); await refreshDbLayers(); }
    catch (e) { setMsg(e.message, true, e.hint); }
  }

  /* ---------- dashboard (startpagina van gps-map) ---------- */
  function renderDashList() {
    if (!ui.dashList) return;
    ui.dashList.textContent = '';
    if (!dbLayers.length) {
      ui.dashList.append(el('div', { class: 'd-f' }, el('small', { text: 'The database is still empty.' })));
      return;
    }
    dbLayers.forEach(l => ui.dashList.append(el('div', { class: 'd-f' },
      el('span', { class: 'n', text: l.name }),
      el('small', { text: layerSummary(l) }),
      btn('far fa-folder-open', 'Load', { title: 'Load this layer onto the map', onclick: () => loadLayer(l) }),
      btn('pencil-alt', '', { title: 'Rename this layer', onclick: () => renameLayer(l) }),
      btn('trash-alt', '', { cls: 'pp-del', title: 'Delete from the database', onclick: () => removeLayer(l) }))));
  }

  function buildDashCard() {
    const main = document.querySelector('#dashView .d-main');
    if (!main) return;                                   // geen dashboard: alleen het paneel op de kaart
    ui.dashMsg = el('div', { class: 'pdb-dmsg', role: 'status' });
    ui.dashList = el('div');
    ui.dashSaveAll = btn('far fa-save', 'Save loaded layers', { onclick: saveAll });
    ui.dashSaveAll.disabled = !G.getFiles().length;
    main.insertBefore(el('section', { class: 'd-card', id: 'pdb-dash' },
      el('h2', { text: 'Database' }),
      ui.dashList,
      el('div', { class: 'd-row' }, ui.dashSaveAll,
        btn('search', 'Search Overture…', { onclick: () => openPanel('search') }),
        btn('sync-alt', 'Refresh', { onclick: refreshDbLayers })),
      ui.dashMsg), null);               // at the end: the dashboard stays above the database card
    refreshDbLayers();
  }

  // Opslaan-knop bij elke geladen laag in de lijst "Loaded layers" van het dashboard
  function hookDashFiles() {
    const box = document.getElementById('dFiles');
    if (!box) return;
    const obs = new MutationObserver(addButtons);
    function addButtons() {
      obs.disconnect();
      G.getFiles().forEach((f, i) => {
        const row = box.children[i];
        if (!row || row.querySelector('.pdb-save')) return;
        row.insertBefore(btn('far fa-save', '', { cls: 'pdb-save', title: 'Save to the database', onclick: () => saveFile(f) }), row.querySelector('button'));
      });
      obs.observe(box, { childList: true });
    }
    addButtons();
  }

  /* ---------- start ---------- */
  addStyles();
  buildPanel();
  addControl();
  buildDashCard();
  hookDashFiles();
  const dashEl = document.getElementById('dashView');      // het dashboard dekt de kaart af: dan hoort dit paneel dicht
  if (dashEl) new MutationObserver(() => { if (!dashEl.classList.contains('d-hide')) closePanel(); })
    .observe(dashEl, { attributes: true, attributeFilter: ['class'] });
  G.onChange(() => {
    if (!ui.panel.hidden && !ui.pages.db.hidden) renderMapList();
    if (ui.dashSaveAll) ui.dashSaveAll.disabled = !G.getFiles().length;
    if (overpassReady) fillOpTracks();
  });
  ensureOverpass();
})();
