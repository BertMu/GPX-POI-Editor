/* MIT License - Copyright (c) 2026 Bert Muijtstege (see gpx-map.js) */
/*
 * poi-tree.js - tree view in the left sidebar: Via points, Shaping points and POIs grouped by symbol.
 * Load it AFTER gpx-map.js (the updated one that exposes selectPoint/deselect/setLayerVisible).
 * - Not editing: click a point = zoom to it and show its popup.
 * - Edit mode:   click a point = zoom to it and open the edit form; after Save the form closes
 *                and the tree comes back with the last used group expanded.
 */
(function () {
  'use strict';
  const G = window.GpxMap;
  const $ = id => document.getElementById(id);
  if (!G || !G.selectPoint || !G.deselect) { console.error('poi-tree.js: use the updated gpx-map.js (exposes selectPoint and deselect).'); return; }
  const ed = $('editor');
  if (!ed) return;

  const css = document.createElement('style');
  css.textContent = `
  #ptree{margin-top:14px;border-top:1px solid #e3e7eb;padding-top:8px}
  body:not(.editing) #ptree{margin-top:0;border-top:0}
  #ptree h3{margin:0 0 6px;font-size:13px;color:#5f6b76}
  #ptree details{margin:0}
  #ptree summary{cursor:pointer;padding:4px 2px;font-weight:bold;list-style:none}
  #ptree summary::-webkit-details-marker{display:none}
  #ptree summary::before{content:"\\25B8";display:inline-block;width:14px;color:#6b7785}
  #ptree details[open]>summary::before{content:"\\25BE"}
  #ptree summary:hover{background:#f4f6f8}
  #ptree .n{font-weight:normal;color:#6b7785}
  #ptree .tb{float:right;padding:0 5px;line-height:1.4}
  #ptree .dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px}
  #ptree .pt-l{margin:0 0 4px 14px;border-left:2px solid #e3e7eb}
  #ptree .pt-i{padding:3px 6px;cursor:pointer;overflow-wrap:anywhere}
  #ptree .pt-i:hover{background:#eaf1fb}
  #ptree .pt-i.on{background:#fff3cd;font-weight:bold}
  #ptree .pt-i small{color:#8a94a0;margin-left:4px}
  body:not(.editing) #ptree{display:none!important}
  /* first screen: list of Via and Shaping points */
  body.editing #rplist,#rplist:empty{display:none}
  #rplist .rp-h{font-weight:bold;margin:0 0 6px}
  #rplist .rp-c{font-weight:normal;color:#6b7785;font-size:12px}
  #rplist .rp-i{display:flex;gap:10px;padding:8px 4px;border-bottom:1px solid #eef1f4;cursor:pointer}
  #rplist .rp-i:hover{background:#eaf1fb}
  #rplist .rp-i.on{background:#fff3cd}
  #rplist .rp-b{flex:none;width:26px;height:26px;border-radius:50%;color:#fff;font:bold 12px/26px Arial,sans-serif;text-align:center}
  #rplist .rp-b.via{background:#d93025}#rplist .rp-b.shp{background:#1a73e8}
  #rplist .rp-t{min-width:0}
  #rplist .rp-n{font-weight:bold;overflow-wrap:anywhere}
  #rplist .rp-g{font-size:10px;font-weight:bold;text-transform:uppercase;color:#6b7785;margin-left:5px}
  #rplist .rp-d{color:#5b6675;font-size:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  #rplist .rp-l{color:#8a94a0;font-size:11px}`;
  document.head.appendChild(css);

  const wrap = document.createElement('div');
  wrap.id = 'ptree';
  wrap.innerHTML = '<h3>Points</h3><div id="ptreeBody"></div>';
  ed.appendChild(wrap);
  const body = $('ptreeBody');

  const open = new Set();          // expanded group keys
  let lastW = null;                // last point that was opened
  const key = s => String(s || '').trim().toLowerCase();
  const isRP = w => !!w && ('viaPoint' in w);
  const rpKey = w => w.viaPoint ? '__via__' : w.shapingPoint ? '__shp__' : '__rp__';
  const gkey = w => isRP(w) ? rpKey(w) : key(w.sym);
  const RP = { __via__: ['Via points', '#d93025'], __shp__: ['Shaping points', '#1a73e8'], __rp__: ['Route points', '#5f6b76'] };
  const RP_ORDER = ['__via__', '__shp__', '__rp__'];

  function groups() {
    const m = new Map();
    G.getFiles().forEach(f => {
      let seq = 0;                                     // order along the route
      (f.routes || []).forEach(r => r.points.forEach(p => {
        const k = rpKey(p);                              // a route point is a route point, whatever properties it has
        const n = (p.viaPoint || p.shapingPoint) ? ++seq : 0;
        const g = m.get(k) || { label: RP[k][0], color: RP[k][1], rp: true, items: [] };
        g.items.push({ f, w: p, seq: n });
        m.set(k, g);
      }));
      (f.wpts || []).forEach(w => {
        const k = gkey(w);
        const g = m.get(k) || { label: String(w.sym || '').trim(), items: [] };
        g.items.push({ f, w });
        m.set(k, g);
      });
    });
    return m;
  }

  // find the marker of a point on the map (route points are circle markers, POIs are markers)
  function markerFor(f, w) {
    if (!f.group) return null;
    const rp = isRP(w);
    let found = null;
    // with poi-cluster.js the POI markers sit in a cluster group inside the layer
    const layers = window.PoiCluster ? window.PoiCluster.markersOf(f) : f.group.getLayers();
    layers.forEach(l => {
      if (found || !l.getLatLng) return;
      const ll = l.getLatLng();
      if (ll.lat !== w.lat || ll.lng !== w.lon) return;
      if (rp === (l instanceof L.CircleMarker)) found = l;
    });
    return found;
  }

  function go(f, w) {
    lastW = w;
    if (f.hidden && G.setLayerVisible) { G.setLayerVisible(f, true); G.addWaypointsToFile(f, []); }   // layer was switched off
    G.map.setView([w.lat, w.lon], Math.max(G.map.getZoom(), 14));
    if (document.body.classList.contains('editing')) G.selectPoint(f, w);
    else {
      const m = markerFor(f, w);
      if (m && window.PoiCluster) window.PoiCluster.show(m, () => m.openPopup());   // open the cluster first
      else if (m) m.openPopup();
    }
  }

  function fillList(box, g, multi) {
    if (box.dataset.filled) return;
    box.dataset.filled = '1';
    const list = g.rp ? g.items.slice()
      : g.items.slice().sort((a, b) => (a.w.name || '').localeCompare(b.w.name || '', undefined, { sensitivity: 'base' }));
    list.forEach(({ f, w, seq }) => {
      const el = document.createElement('div');
      el.className = 'pt-i' + (w === lastW ? ' on' : '');
      el.textContent = (seq ? seq + '. ' : '') + (w.name || '(no name)');
      if (multi) { const s = document.createElement('small'); s.textContent = f.name; el.appendChild(s); }
      el.addEventListener('click', () => {
        body.querySelectorAll('.pt-i.on').forEach(x => x.classList.remove('on'));
        el.classList.add('on');
        go(f, w);
      });
      box.appendChild(el);
    });
  }

  function build() {
    if (lastW) open.add(gkey(lastW));
    const multi = G.getFiles().filter(f => (f.wpts && f.wpts.length) || (f.routes && f.routes.length)).length > 1;
    body.innerHTML = '';
    const gs = groups();
    if (!gs.size) { body.textContent = 'No points loaded.'; return; }
    const entries = Array.from(gs.entries()).sort((a, b) => {
      const ia = RP_ORDER.indexOf(a[0]), ib = RP_ORDER.indexOf(b[0]);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);     // route groups first
      return a[1].label.localeCompare(b[1].label, undefined, { sensitivity: 'base' });
    });
    entries.forEach(([k, g]) => {
      const d = document.createElement('details');
      const sm = document.createElement('summary');
      if (g.color) { const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = g.color; sm.appendChild(dot); }
      sm.append((g.label || 'No symbol') + ' ');
      const n = document.createElement('span'); n.className = 'n'; n.textContent = '(' + g.items.length + ')';
      sm.appendChild(n);
      const tb = document.createElement('button');                 // open this group in the table editor
      tb.type = 'button'; tb.className = 'tb pp-btn pp-icon'; tb.innerHTML = '<i class="fa fa-table"></i>'; tb.title = 'Edit as table';
      tb.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        const T = window.PoiTable; if (!T) return;
        if (g.rp) T.openRoute(G.getFiles(), k === '__via__' ? 'via' : k === '__shp__' ? 'shp' : 'pt');
        else T.open(G.getFiles(), k === '' ? '__none__' : k);
      });
      sm.appendChild(tb);
      const box = document.createElement('div'); box.className = 'pt-l';
      d.append(sm, box);
      d.addEventListener('toggle', () => {
        if (d.open) { open.add(k); fillList(box, g, multi); } else open.delete(k);
      });
      if (open.has(k)) { fillList(box, g, multi); d.open = true; }
      body.appendChild(d);
    });
    const on = body.querySelector('.pt-i.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }

  /* ---------- first screen: only the Via and Shaping points ---------- */
  const rpBox = document.createElement('div');
  rpBox.id = 'rplist';
  ed.appendChild(rpBox);

  function buildRp() {
    rpBox.innerHTML = '';
    const items = [];
    G.getFiles().forEach(f => {
      let seq = 0;
      (f.routes || []).forEach(r => r.points.forEach(p => { if (p.viaPoint || p.shapingPoint) items.push({ f, w: p, seq: ++seq }); }));
    });
    if (!items.length) return;
    const multi = new Set(items.map(i => i.f)).size > 1;
    const nv = items.filter(i => i.w.viaPoint).length;
    const h = document.createElement('div'); h.className = 'rp-h'; h.textContent = 'Route points';
    const c = document.createElement('span'); c.className = 'rp-c'; c.textContent = ' \u00b7 ' + nv + ' via \u00b7 ' + (items.length - nv) + ' shaping';
    h.appendChild(c); rpBox.appendChild(h);
    items.forEach(({ f, w, seq }) => {
      const el = document.createElement('div');
      el.className = 'rp-i' + (w === lastW ? ' on' : '');
      const b = document.createElement('span'); b.className = 'rp-b ' + (w.viaPoint ? 'via' : 'shp'); b.textContent = seq;
      const t = document.createElement('div'); t.className = 'rp-t';
      const n = document.createElement('div'); n.className = 'rp-n'; n.textContent = w.name || '(no name)';
      const g = document.createElement('span'); g.className = 'rp-g'; g.textContent = w.viaPoint ? 'via point' : 'shaping point'; n.appendChild(g);
      t.appendChild(n);
      if (w.desc) { const d = document.createElement('div'); d.className = 'rp-d'; d.textContent = w.desc; t.appendChild(d); }
      if (multi) { const l = document.createElement('div'); l.className = 'rp-l'; l.textContent = f.name; t.appendChild(l); }
      el.append(b, t);
      el.addEventListener('click', () => {
        rpBox.querySelectorAll('.rp-i.on').forEach(x => x.classList.remove('on'));
        el.classList.add('on');
        go(f, w);
      });
      rpBox.appendChild(el);
    });
  }

  function sync() {
    const hidden = $('edForm').hidden;
    wrap.style.display = hidden ? '' : 'none';
    if (hidden) build();
  }

  new MutationObserver(sync).observe($('edForm'), { attributes: true, attributeFilter: ['hidden'] });
  let raf = 0;
  G.onChange(() => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      try { buildRp(); } catch (e) { console.error('poi-tree.js: route list failed', e); }     // first, and independent of the tree
      try { if ($('edForm').hidden) build(); } catch (e) { console.error('poi-tree.js: tree failed', e); }
    });
  });

  // After a successful Save: close the form, the tree comes back
  $('edSave').addEventListener('click', () => {
    const m = $('edMsg');
    if (m.textContent === 'Saved.' && m.className !== 'err') G.deselect();
  });

  sync();
  buildRp();
})();
