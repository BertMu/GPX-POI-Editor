/* MIT License

Copyright (c) 2026 Bert Muijtstege

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

/*
 * elevation-profile.js - elevation profile below the map of the GPX map (like in elevation-map.js)
 *
 * Load it AFTER gpx-map.js (and after track-edit.js if you use that):
 *   <script src="gpx-map.js"></script>
 *   <script src="track-edit.js"></script>
 *   <script src="elevation-profile.js"></script>
 *
 * Needs track points with a height: gpx-map.js must keep <ele> as the 3rd value of a point ([lat, lon, ele]).
 * As soon as a visible track with heights is loaded, a profile appears below the map. Hovering over the profile
 * shows the place on the map; hovering over the track on the map shows the place in the profile.
 * With track-edit.js the profile follows the chosen track, shows the S (new start) and the part that trimming
 * removes, and a click in the profile moves the S or the nearest of A and B.
 */
(function () {
  'use strict';

  const G = window.GpxMap;
  if (!G || !G.map || !G.getFiles || !G.onChange) {
    console.error('elevation-profile.js: load it after gpx-map.js (needs GpxMap.map, getFiles and onChange).');
    return;
  }
  const map = G.map;
  const HEIGHT = 104;                                         // half of the profile of elevation-map (205 px)
  const MARGIN = { l: 50, r: 14, t: 22, b: 18 };
  const COLOR = '#2e7d32';
  const RAD = Math.PI / 180;

  /* ---------- Styles ---------- */
  const css = document.createElement('style');
  css.id = 'elevation-profile-styles';
  css.textContent = `
    #epCol { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; }
    #epCol > #map { flex: 1; min-height: 0; height: auto; }
    #epBox { position: relative; flex: none; height: ${HEIGHT}px; background: #fff; border-top: 1px solid #cfd6dd; }
    #epBox[hidden] { display: none; }
    #epChart { display: block; width: 100%; height: 100%; cursor: crosshair; }
    #epSel { position: absolute; right: 150px; top: 2px; max-width: 260px; font: 12px Arial, Helvetica, sans-serif; padding: 1px 2px; }
    #epSel[hidden] { display: none; }`;
  document.head.appendChild(css);

  /* ---------- Layout: the map gets a column with the profile below it ---------- */
  const mapEl = map.getContainer();
  const col = document.createElement('div');
  col.id = 'epCol';
  mapEl.parentNode.insertBefore(col, mapEl);
  col.appendChild(mapEl);
  const box = document.createElement('div');
  box.id = 'epBox';
  box.hidden = true;
  box.innerHTML = '<canvas id="epChart"></canvas><select id="epSel" title="Track for the profile" hidden></select>';
  col.appendChild(box);
  const cv = box.querySelector('#epChart'), sel = box.querySelector('#epSel');
  map.invalidateSize();

  /* ---------- Data ---------- */
  function haversine(a, b) {
    const dLat = (b[0] - a[0]) * RAD, dLon = (b[1] - a[1]) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const hasEle = p => p && p.length > 2 && p[2] !== null && isFinite(p[2]);

  // visible tracks that have heights
  function eleTracks() {
    const out = [];
    G.getFiles().forEach(f => {
      if (f.hidden) return;
      (f.lines || []).forEach((l, i) => {
        if (l && l.length > 1 && l.filter(hasEle).length > 1) out.push({ f, i, label: f.name + (f.lines.length > 1 ? ' – segment ' + (i + 1) : '') });
      });
    });
    return out;
  }

  let cur = null;                                             // { f, i }
  let shown = null;                                           // { line, dist[], total }
  let hoverIdx = null;
  const hoverMarker = L.circleMarker([0, 0], { radius: 6, color: '#fff', weight: 2, fillColor: '#2962ff', fillOpacity: 1, interactive: false });

  const TE = () => window.TrackEdit && window.TrackEdit.state ? window.TrackEdit.state() : null;

  function refresh() {
    const list = eleTracks();
    // follow the track chosen in track-edit.js, if it has heights
    const st = TE();
    if (st && st.file) {
      const k = list.findIndex(t => t.f === st.file && t.i === st.index);
      if (k >= 0) cur = { f: list[k].f, i: list[k].i };
    }
    if (!cur || !list.some(t => t.f === cur.f && t.i === cur.i)) cur = list.length ? { f: list[0].f, i: list[0].i } : null;

    sel.innerHTML = '';
    list.forEach((t, k) => { sel.add(new Option(t.label, String(k))); if (t.f === cur.f && t.i === cur.i) sel.value = String(k); });
    sel.hidden = list.length < 2;

    const wasHidden = box.hidden;
    box.hidden = !cur;
    if (wasHidden !== box.hidden) map.invalidateSize({ animate: false, pan: false });
    if (!cur) { shown = null; setHover(null); return; }

    const line = cur.f.lines[cur.i], dist = new Array(line.length);
    dist[0] = 0;
    for (let k = 1; k < line.length; k++) dist[k] = dist[k - 1] + haversine(line[k - 1], line[k]);
    shown = { line, dist, total: dist[dist.length - 1] };
    if (hoverIdx !== null && hoverIdx >= line.length) hoverIdx = null;
    draw();
  }

  sel.addEventListener('change', () => {
    const t = eleTracks()[+sel.value];
    if (!t) return;
    cur = { f: t.f, i: t.i };
    if (window.TrackEdit && window.TrackEdit.select) window.TrackEdit.select(t.f, t.i);
    hoverIdx = null; hoverMarker.remove();
    refresh();
  });

  /* ---------- Drawing (same look as elevation-map.js) ---------- */
  function niceTicks(min, max, n) {
    const range = (max - min) || 1;
    const raw = range / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), norm = raw / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const ticks = [];
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(+v.toFixed(10));
    return ticks;
  }
  // total ascent / descent; changes smaller than 3 m are ignored to filter out GPS noise
  function climb(line) {
    let up = 0, down = 0, ref = null;
    line.forEach(p => {
      if (!hasEle(p)) return;
      if (ref === null) { ref = p[2]; return; }
      const d = p[2] - ref;
      if (d >= 3) { up += d; ref = p[2]; } else if (d <= -3) { down -= d; ref = p[2]; }
    });
    return { up, down };
  }

  function draw() {
    if (!shown || box.hidden) return;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const c = cv.getContext('2d');
    c.scale(dpr, dpr);
    c.clearRect(0, 0, w, h);

    const P = shown.line, D = shown.dist;
    const vals = P.filter(hasEle).map(p => p[2]);
    const vmin = Math.min.apply(null, vals), vmax = Math.max.apply(null, vals);
    const pad = Math.max(5, (vmax - vmin) * 0.08);
    const ymin = Math.floor((vmin - pad) / 10) * 10, ymax = Math.ceil((vmax + pad) / 10) * 10;
    const pw = w - MARGIN.l - MARGIN.r, ph = h - MARGIN.t - MARGIN.b;
    const sx = d => MARGIN.l + d / (shown.total || 1) * pw;
    const sy = v => MARGIN.t + ph - (v - ymin) / ((ymax - ymin) || 1) * ph;
    const base = MARGIN.t + ph;

    c.font = '11px Arial, Helvetica, sans-serif';
    c.lineWidth = 1;
    c.textAlign = 'right'; c.textBaseline = 'middle';
    niceTicks(ymin, ymax, 2).forEach(v => {
      const y = Math.round(sy(v)) + 0.5;
      c.strokeStyle = '#e3e7eb'; c.beginPath(); c.moveTo(MARGIN.l, y); c.lineTo(w - MARGIN.r, y); c.stroke();
      c.fillStyle = '#5f6b76'; c.fillText(String(v), MARGIN.l - 6, y);
    });
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    niceTicks(0, shown.total / 1000, Math.max(2, Math.floor(pw / 90))).forEach(v => { c.fillStyle = '#5f6b76'; c.fillText(String(v), sx(v * 1000), h - 4); });
    c.textAlign = 'right'; c.fillText('km', MARGIN.l - 6, h - 4);

    // track-edit.js: the part that trimming removes (grey), A and B, or the new start S
    const st = TE();
    const same = st && st.file === cur.f && st.index === cur.i;
    if (same && st.mode === 'trim') {
      c.fillStyle = 'rgba(110,120,130,0.28)';
      st.trimRanges.forEach(r => { const x0 = sx(D[r[0]]), x1 = sx(D[r[1]]); c.fillRect(x0, MARGIN.t, Math.max(1, x1 - x0), base - MARGIN.t); });
    }
    const vline = (idx, color, label) => {
      if (idx === null || idx === undefined || !P[idx]) return;
      const x = Math.round(sx(D[idx])) + 0.5;
      c.strokeStyle = color; c.lineWidth = 2; c.beginPath(); c.moveTo(x, MARGIN.t); c.lineTo(x, base); c.stroke();
      c.fillStyle = color; c.font = 'bold 11px Arial, Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
      c.fillText(label, x, MARGIN.t - 11);
      c.lineWidth = 1;
    };

    // runs of points with a height
    const runs = [];
    let run = null;
    P.forEach((p, i) => {
      if (!hasEle(p)) { run = null; return; }
      if (!run) { run = []; runs.push(run); }
      run.push({ x: sx(D[i]), y: sy(p[2]) });
    });
    runs.filter(r => r.length > 1).forEach(r => {
      c.beginPath(); c.moveTo(r[0].x, base);
      r.forEach(q => c.lineTo(q.x, q.y));
      c.lineTo(r[r.length - 1].x, base); c.closePath();
      c.fillStyle = COLOR + '30'; c.fill();
      c.beginPath(); r.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y));
      c.strokeStyle = COLOR; c.lineWidth = 1.5; c.stroke();
    });
    c.lineWidth = 1;

    if (same && st.mode === 'trim') { vline(st.trimA, '#188038', 'A'); vline(st.trimB, '#b3261e', 'B'); }
    if (same && st.mode === 'start') vline(st.startIdx, '#188038', 'S');
    if (same && st.mode === 'split') vline(st.splitIdx, '#e37400', '\u2702');

    // title
    const cl = climb(P);
    c.textAlign = 'left'; c.textBaseline = 'top'; c.fillStyle = COLOR; c.font = 'bold 12px Arial, Helvetica, sans-serif';
    c.fillText('Elevation (m)   min ' + Math.round(vmin) + ' · max ' + Math.round(vmax) +
      ' · ↑ ' + Math.round(cl.up) + ' m ↓ ' + Math.round(cl.down) + ' m · ' + (shown.total / 1000).toFixed(1) + ' km', MARGIN.l, 4);

    // hover line + readout
    if (hoverIdx !== null && P[hoverIdx]) {
      const p = P[hoverIdx], x = sx(D[hoverIdx]), ok = hasEle(p);
      c.strokeStyle = '#444'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(Math.round(x) + 0.5, MARGIN.t); c.lineTo(Math.round(x) + 0.5, base); c.stroke();
      if (ok) { c.fillStyle = COLOR; c.beginPath(); c.arc(x, sy(p[2]), 3.5, 0, 6.283); c.fill(); }
      c.textAlign = 'right'; c.textBaseline = 'top'; c.fillStyle = '#222'; c.font = '12px Arial, Helvetica, sans-serif';
      c.fillText((D[hoverIdx] / 1000).toFixed(2) + ' km · ' + (ok ? Math.round(p[2]) + ' m' : '–'), w - MARGIN.r, 4);
    }
  }

  function setHover(idx) {
    hoverIdx = idx;
    if (idx === null || !shown) hoverMarker.remove();
    else {
      hoverMarker.setLatLng(shown.line[idx]);
      if (!map.hasLayer(hoverMarker)) hoverMarker.addTo(map);
    }
    draw();
  }

  /* ---------- Interaction ---------- */
  function indexAtX(clientX) {
    const r = cv.getBoundingClientRect(), pw = r.width - MARGIN.l - MARGIN.r;
    const d = (clientX - r.left - MARGIN.l) / (pw || 1) * shown.total, D = shown.dist;
    let lo = 0, hi = D.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (D[mid] < d) lo = mid + 1; else hi = mid; }
    if (lo > 0 && Math.abs(D[lo - 1] - d) < Math.abs(D[lo] - d)) lo--;
    return lo;
  }
  cv.addEventListener('mousemove', e => { if (shown) setHover(indexAtX(e.clientX)); });
  cv.addEventListener('mouseleave', () => setHover(null));
  cv.addEventListener('click', e => {
    if (!shown) return;
    const idx = indexAtX(e.clientX);
    const st = TE();
    if (st && st.mode && st.file === cur.f && st.index === cur.i && window.TrackEdit.pick) window.TrackEdit.pick(idx);
    else map.panTo(shown.line[idx]);
  });

  // hovering over the track on the map: show the place in the profile
  let raf = 0, lastLL = null;
  map.on('mousemove', e => {
    lastLL = e.latlng;
    if (raf || !shown) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!shown || !lastLL) return;
      const L0 = shown.line, k = Math.cos(lastLL.lat * RAD);
      let best = 0, bd = Infinity;
      for (let i = 0; i < L0.length; i++) {
        const dx = (L0[i][1] - lastLL.lng) * k, dy = L0[i][0] - lastLL.lat, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
      const near = map.latLngToContainerPoint(lastLL).distanceTo(map.latLngToContainerPoint(L0[best])) <= 15;
      if (near) setHover(best); else if (hoverIdx !== null) setHover(null);
    });
  });
  map.on('mouseout', () => { if (hoverIdx !== null) setHover(null); });

  /* ---------- Keep up ---------- */
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(refresh, 30); };
  G.onChange(later);
  window.addEventListener('trackedit:change', () => {
    const st = TE();
    if (st && st.file && !(cur && st.file === cur.f && st.index === cur.i)) later(); else draw();
  });
  // a layer switched on or off (or drawn again): the list of tracks with heights may change
  map.on('layeradd layerremove', e => { if (G.getFiles().some(f => f.group === e.layer)) later(); });
  window.addEventListener('resize', draw);
  if (window.ResizeObserver) new ResizeObserver(draw).observe(box);
  refresh();

  window.ElevationProfile = { refresh, height: HEIGHT };
})();
