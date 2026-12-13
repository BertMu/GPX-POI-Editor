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
 * track-edit.js - track tools for the GPX map (port of the track functions of elevation-map.js)
 *
 * Load it AFTER gpx-map.js (the stylesheet track-edit.css is optional: the same styles are built in):
 *   <script src="gpx-map.js"></script>
 *   <script src="track-edit.js"></script>
 *
 * A "Track" button appears on the map (under Edit) as soon as a file with a track is loaded. Its panel has:
 *  - Kilometre markers: numbered circles every 1, 2, 5, 10 ... km ("Auto" picks the distance from the zoom level).
 *  - Direction arrows: small arrows halfway between the circles that show which way the track goes.
 *  - Change start point: treat the track as a loop; drag the green S along the track (or click on the track),
 *    then click the S (or OK). The part after the new start comes first, the part before it follows.
 *  - Split: cut the track in two at a point (part 2 as a new layer or as a 2nd segment), e.g. for two days.
 *  - Reverse: the finish becomes the start and the other way round.
 *  - Trim: cut a part off the start or the end, or out of the middle, between the markers A and B.
 *  - Dotted line between route points: show or hide the dashed line that connects the points of a route.
 *  - Undo: puts back the track as it was before the last change.
 * Changes are written into the loaded file (GpxMap file.lines), so they are saved in the browser and exported
 * with "Export as 1 GPX" like the rest.
 */
(function () {
  'use strict';

  const G = window.GpxMap;
  if (!G || !G.map || !G.getFiles || !G.addWaypointsToFile) {
    console.error('track-edit.js: load it after gpx-map.js (needs GpxMap.map, getFiles and addWaypointsToFile).');
    return;
  }
  const map = G.map;
  const $ = id => document.getElementById(id);
  const STORE = 'gpxTrackEdit';

  /* ---------- Styles ---------- */
  if (!document.querySelector('link[href*="track-edit.css"]')) {
    const css = document.createElement('style');
    css.id = 'track-edit-styles';
    css.textContent = `
    #tePanel { position: absolute; top: 10px; left: 120px; z-index: 1000; width: 330px; max-height: calc(100% - 20px); overflow-y: auto;
      box-sizing: border-box; padding: 10px; background: #fff; border-radius: 6px; box-shadow: 0 1px 6px rgba(0,0,0,.4);
      font: 13px/1.4 Arial, Helvetica, sans-serif; color: #222; cursor: default; }
    #tePanel[hidden], #tePanel [hidden] { display: none !important; }
    #tePanel button, #tePanel select, #tePanel input[type=number] { font: inherit; font-size: 13px; }
    #tePanel button { padding: 4px 8px; border: 1px solid #b8c0c8; border-radius: 4px; background: #f6f8fa; cursor: pointer; }
    #tePanel button:hover { background: #eaeef2; }
    #tePanel button:disabled { opacity: .5; cursor: default; }
    #tePanel button.primary, #tePanel button.pp-primary { background: #1a73e8; border-color: #1a73e8; color: #fff; }
    #tePanel select { max-width: 100%; padding: 3px 4px; }
    #tePanel input[type=number] { width: 64px; padding: 3px 4px; box-sizing: border-box; }
    #tePanel label { display: block; margin: 4px 0; cursor: pointer; }
    .te-head { display: flex; align-items: center; margin-bottom: 8px; font-size: 14px; }
    .te-head button { margin-left: auto; padding: 0 8px !important; }
    .te-sel { display: flex; align-items: center; gap: 6px; }
    .te-sel select { flex: 1; min-width: 0; }
    .te-info { color: #6b7785; font-size: 12px; margin: 4px 0 6px; }
    .te-box { border: 1px solid #e3e7eb; border-radius: 4px; margin: 8px 0; padding: 4px 8px 6px; }
    .te-box legend { font-weight: bold; padding: 0 4px; }
    .te-btns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .te-hint { color: #6b7785; font-size: 12px; margin: 6px 0; }
    .te-slider { display: grid; grid-template-columns: 18px 1fr 64px 20px; gap: 6px; align-items: center; margin: 8px 0; }
    .te-slider b { text-align: center; color: #fff; border-radius: 50%; width: 18px; height: 18px; line-height: 18px; font-size: 11px; }
    .te-slider input[type=range] { width: 100%; }
    .te-a { background: #188038; } .te-b { background: #b3261e; }
    #teSummary { margin: 8px 0 4px; font-weight: bold; white-space: pre-line; }
    #teMsg { margin-top: 6px; font-size: 12px; color: #188038; white-space: pre-line; }
    #teMsg.err { color: #b3261e; }
    button.te-toggle.on { background: #1a73e8; color: #fff; }

    .te-km-marker { box-sizing: border-box; background: #fff; border: 2px solid #333; border-radius: 12px; color: #111;
      font: bold 11px/18px Arial, Helvetica, sans-serif; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,.35); }
    .te-dir-arrow svg { display: block; }
    .te-handle { box-sizing: border-box; color: #fff; border: 3px solid #fff; border-radius: 50%; box-shadow: 0 1px 6px rgba(0,0,0,.55);
      font: bold 14px/22px Arial, Helvetica, sans-serif; text-align: center; cursor: grab; }
    .te-handle.s, .te-handle.a { background: #188038; }
    .te-handle.b { background: #b3261e; }
    .te-handle.x { background: #e37400; font-size: 15px; }`;
    document.head.appendChild(css);
  }

  /* ---------- Geometry (a track line is [[lat, lon], ...]) ---------- */
  const RAD = Math.PI / 180;
  function haversine(a, b) {                                  // metres
    const dLat = (b[0] - a[0]) * RAD, dLon = (b[1] - a[1]) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function bearing(a, b) {                                    // degrees, 0 = north, clockwise
    const y = Math.sin((b[1] - a[1]) * RAD) * Math.cos(b[0] * RAD);
    const x = Math.cos(a[0] * RAD) * Math.sin(b[0] * RAD) - Math.sin(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.cos((b[1] - a[1]) * RAD);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }
  function cumDist(line) {                                    // distance from the start for every point
    const d = new Array(line.length);
    d[0] = 0;
    for (let i = 1; i < line.length; i++) d[i] = d[i - 1] + haversine(line[i - 1], line[i]);
    return d;
  }
  function posAt(line, D, d) {                                // position at d metres from the start (between two points)
    const last = line.length - 1;
    if (d <= 0) return line[0];
    if (d >= D[last]) return line[last];
    let lo = 0, hi = last;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (D[mid] < d) lo = mid + 1; else hi = mid; }
    const a = line[lo - 1], b = line[lo], span = D[lo] - D[lo - 1], t = span > 0 ? (d - D[lo - 1]) / span : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  function idxAtDist(D, d) {                                  // first point at or beyond d metres
    let lo = 0, hi = D.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (D[mid] < d) lo = mid + 1; else hi = mid; }
    return lo;
  }
  function nearestIdx(line, ll) {                             // index of the track point closest to a map position
    const k = Math.cos(ll.lat * RAD);
    let best = 0, bd = Infinity;
    for (let i = 0; i < line.length; i++) {
      const dx = (line[i][1] - ll.lng) * k, dy = line[i][0] - ll.lat, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  const km = m => (m / 1000).toFixed(m < 10000 ? 2 : 1);

  /* ---------- Settings (kept in this browser) ---------- */
  const opts = { km: false, dir: false, step: 'auto', all: true, routeLine: true, ends: true };
  try { Object.assign(opts, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch (e) { /* ignore */ }
  const saveOpts = () => { try { localStorage.setItem(STORE, JSON.stringify(opts)); } catch (e) { /* ignore */ } };

  /* ---------- Tracks ---------- */
  let cur = null;                                             // chosen track: { f: file, i: index in f.lines }
  const undoStack = [];                                       // { f, i, line, what }

  function trackList() {
    const out = [];
    G.getFiles().forEach(f => (f.lines || []).forEach((l, i) => {
      if (l && l.length > 1) out.push({ f, i, label: f.name + (f.lines.length > 1 ? ' – segment ' + (i + 1) : '') });
    }));
    return out;
  }
  const curLine = () => (cur && G.getFiles().includes(cur.f) && cur.f.lines && cur.f.lines[cur.i] && cur.f.lines[cur.i].length > 1)
    ? cur.f.lines[cur.i] : null;

  /* ---------- Kilometre markers and direction arrows ---------- */
  const markLayer = L.layerGroup().addTo(map);

  function autoStep() {                                       // km between the circles: at least about 80 pixels apart
    const z = map.getZoom(), lat = map.getCenter().lat;
    if (typeof z !== 'number' || !isFinite(z)) return 5;
    const need = 80 * 156543.03 * Math.cos(lat * RAD) / Math.pow(2, z) / 1000;
    return [1, 2, 5, 10, 20, 50, 100, 200].find(s => s >= need) || 500;
  }

  function markLine(line, view) {
    const D = cumDist(line), total = D[D.length - 1];
    if (!(total > 0)) return;
    let step = opts.step === 'auto' ? autoStep() : (parseFloat(opts.step) || 1);
    while (total / 1000 / step > 400) step *= 2;              // never more than about 400 circles per track
    const n = Math.floor(total / 1000 / step);
    if (opts.km) {
      for (let k = 1; k <= n; k++) {
        const pos = posAt(line, D, k * step * 1000);
        if (!view.contains(pos)) continue;
        const label = String(+(k * step).toFixed(3));
        L.marker(pos, {
          interactive: false, keyboard: false, zIndexOffset: 100,
          icon: L.divIcon({ className: 'te-km-marker', html: label, iconSize: [label.length > 2 ? 36 : 26, 22] })
        }).addTo(markLayer);
      }
    }
    if (opts.dir) {                                           // arrows halfway between the circles
      for (let k = 0; (k + 0.5) * step * 1000 < total; k++) {
        const d = (k + 0.5) * step * 1000, pos = posAt(line, D, d);
        if (!view.contains(pos)) continue;
        const brg = Math.round(bearing(posAt(line, D, Math.max(0, d - 25)), posAt(line, D, Math.min(total, d + 25))));
        L.marker(pos, {
          interactive: false, keyboard: false,
          icon: L.divIcon({
            className: 'te-dir-arrow', iconSize: [18, 18],
            html: '<svg viewBox="0 0 18 18" width="18" height="18" style="transform:rotate(' + brg + 'deg)"><path d="M9 1 L15 15 L9 11.5 L3 15 Z" fill="#fff" stroke="#0b57d0" stroke-width="1.6" stroke-linejoin="round"/></svg>'
          })
        }).addTo(markLayer);
      }
    }
  }

  // green dot at the start and red dot at the finish of a track (also of every segment after a split)
  function markEnds(line, f, i) {
    const label = f.name.replace(/\.[a-z0-9]{2,4}$/i, '') + (f.lines.length > 1 ? ' \u2013 segment ' + (i + 1) : '');
    L.circleMarker(line[0], { radius: 6, color: '#fff', weight: 2, fillColor: '#188038', fillOpacity: 1 })
      .bindTooltip('Start: ' + label).addTo(markLayer);
    L.circleMarker(line[line.length - 1], { radius: 6, color: '#fff', weight: 2, fillColor: '#b3261e', fillOpacity: 1 })
      .bindTooltip('Finish: ' + label).addTo(markLayer);
  }

  function drawMarks() {
    markLayer.clearLayers();
    if (!opts.km && !opts.dir && !opts.ends) return;
    let view;
    try { view = map.getBounds().pad(0.25); } catch (e) { return; }    // map not ready yet
    const one = (f, l, i) => {
      if (opts.km || opts.dir) markLine(l, view);
      if (opts.ends) markEnds(l, f, i);
    };
    if (opts.all) {
      G.getFiles().forEach(f => { if (!f.hidden) (f.lines || []).forEach((l, i) => { if (l && l.length > 1) one(f, l, i); }); });
    } else {
      const l = curLine();
      if (l && !cur.f.hidden) one(cur.f, l, cur.i);
    }
  }
  let markTimer = 0;
  const redrawMarks = () => { clearTimeout(markTimer); markTimer = setTimeout(() => { drawMarks(); applyRouteLines(); }, 30); };

  /* ---------- Dotted line between route points (on / off) ---------- */
  // gpx-map.js draws every route as a dashed polyline in the layer of its file; only that line is hidden, the
  // route points themselves stay. Applied again after every redraw of a layer.
  const hasRoutes = () => G.getFiles().some(f => (f.routes || []).some(r => r.points && r.points.length > 1));
  function applyRouteLines() {
    G.getFiles().forEach(f => {
      if (!f.group) return;
      f.group.eachLayer(l => {
        if (l instanceof L.Polyline && !(l instanceof L.Polygon) && l.options && l.options.dashArray) {
          l.setStyle({ opacity: opts.routeLine ? 0.9 : 0 });
          if (l._path) l._path.style.pointerEvents = opts.routeLine ? '' : 'none';
        }
      });
    });
  }
  map.on('moveend', redrawMarks);
  // a layer is drawn again (draw()) or switched on/off: follow it
  map.on('layeradd layerremove', e => { if (G.getFiles().some(f => f.group === e.layer)) redrawMarks(); });

  /* ---------- Map button ---------- */
  const TrackControl = L.Control.extend({
    options: { position: 'topleft' },
    onAdd: function () {
      const b = L.DomUtil.create('button', 'leaflet-bar edit-toggle te-toggle pp-btn');
      b.type = 'button';
      b.innerHTML = '<i class="fa fa-road"></i> Track';
      b.title = 'Track tools: kilometres, arrows, start point, trim';
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, 'click', () => setPanel(panel.hidden));
      this._btn = b;
      return b;
    }
  });
  const control = new TrackControl().addTo(map);

  /* ---------- Panel ---------- */
  const panel = document.createElement('div');
  panel.id = 'tePanel';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="te-head"><b><i class="fa fa-road"></i> Track tools</b>
      <button type="button" id="teClose" class="pp-btn pp-icon" title="Close"><i class="fa fa-times"></i></button></div>
    <div class="te-sel">Track <select id="teTrack"></select>
      <button type="button" id="teZoom" class="pp-btn pp-icon" title="Zoom to this track"><i class="fa fa-crosshairs"></i></button></div>
    <div class="te-info" id="teInfo"></div>
    <fieldset class="te-box"><legend>On the map</legend>
      <label><input type="checkbox" id="teKm"> Kilometre markers</label>
      <label><input type="checkbox" id="teDir"> Direction arrows</label>
      <label>Every <select id="teStep">
        <option value="auto">Auto</option><option value="1">1</option><option value="2">2</option><option value="5">5</option>
        <option value="10">10</option><option value="20">20</option><option value="50">50</option></select> km</label>
      <label><input type="checkbox" id="teEnds"> Start and finish markers</label>
      <label><input type="checkbox" id="teAll"> On all tracks (off: only the chosen track)</label>
      <label id="teRouteRow"><input type="checkbox" id="teRoute"> Dotted line between route points</label>
    </fieldset>
    <div class="te-btns" id="teMain">
      <button type="button" id="teStart" class="pp-btn"><i class="fa fa-flag"></i> Change start point</button>
      <button type="button" id="teTrim" class="pp-btn"><i class="fa fa-scissors"></i> Trim</button>
      <button type="button" id="teReverse" class="pp-btn" title="Reverse the direction: the finish becomes the start"><i class="fa fa-exchange"></i> Reverse</button>
      <button type="button" id="teSplit" class="pp-btn" title="Split the track in two, e.g. for two days"><i class="fa fa-code-fork"></i> Split</button>
      <button type="button" id="teUndo" class="pp-btn" hidden><i class="fa fa-undo"></i> Undo</button>
    </div>
    <div id="teStartBox" hidden>
      <div class="te-hint">Drag the green <b>S</b> along the track (or click on the track), then click the S or press OK. Esc cancels.</div>
      <div class="te-btns">
        <button type="button" id="teStartOk" class="pp-btn pp-primary primary"><i class="fa fa-check"></i> OK</button>
        <button type="button" id="teStartCancel" class="pp-btn"><i class="fa fa-times"></i> Cancel</button>
      </div>
    </div>
    <div id="teSplitBox" hidden>
      <div class="te-hint">Drag the orange <b>&#9986;</b> along the track (or click on the track or in the profile) to the place where the track
        must be split. The split point becomes the finish of part 1 and the start of part 2.</div>
      <label><input type="radio" name="teSplitAs" value="layer" checked> Part 2 as a new layer: own colour, a separate track in the export (e.g. one per day)</label>
      <label><input type="radio" name="teSplitAs" value="segment"> Both parts in this layer: same colour, one track with two segments in the export</label>
      <div id="teSplitInfo" style="font-weight:bold;margin:6px 0"></div>
      <div class="te-btns">
        <button type="button" id="teSplitOk" class="pp-btn pp-primary primary"><i class="fa fa-check"></i> Split</button>
        <button type="button" id="teSplitCancel" class="pp-btn"><i class="fa fa-times"></i> Cancel</button>
      </div>
    </div>
    <div id="teTrimBox" hidden>
      <label><input type="radio" name="teKind" value="remove" checked> Remove the part between A and B</label>
      <label><input type="radio" name="teKind" value="keep"> Keep only the part between A and B</label>
      <div class="te-slider"><b class="te-a">A</b><input type="range" id="teSA" min="0" value="0"><input type="number" id="teKA" min="0" step="0.1" title="km from the start"><span>km</span></div>
      <div class="te-slider"><b class="te-b">B</b><input type="range" id="teSB" min="0" value="0"><input type="number" id="teKB" min="0" step="0.1" title="km from the start"><span>km</span></div>
      <div class="te-hint">Drag A and B on the map, use the sliders, type a km, or click on the track (the nearest marker moves).</div>
      <div id="teSummary"></div>
      <div class="te-btns">
        <button type="button" id="teTrimApply" class="pp-btn pp-primary primary"><i class="fa fa-check"></i> Apply</button>
        <button type="button" id="teTrimCancel" class="pp-btn"><i class="fa fa-times"></i> Cancel</button>
      </div>
    </div>
    <div id="teMsg" role="status"></div>`;
  map.getContainer().appendChild(panel);
  L.DomEvent.disableClickPropagation(panel);
  L.DomEvent.disableScrollPropagation(panel);

  const setMsg = (t, err) => { $('teMsg').textContent = t || ''; $('teMsg').className = err ? 'err' : ''; };

  $('teKm').checked = !!opts.km; $('teDir').checked = !!opts.dir; $('teStep').value = String(opts.step); $('teAll').checked = !!opts.all; $('teEnds').checked = !!opts.ends; $('teRoute').checked = !!opts.routeLine;
  if ($('teStep').value !== String(opts.step)) { $('teStep').value = 'auto'; opts.step = 'auto'; }
  $('teKm').addEventListener('change', e => { opts.km = e.target.checked; saveOpts(); drawMarks(); });
  $('teDir').addEventListener('change', e => { opts.dir = e.target.checked; saveOpts(); drawMarks(); });
  $('teStep').addEventListener('change', e => { opts.step = e.target.value; saveOpts(); drawMarks(); });
  $('teAll').addEventListener('change', e => { opts.all = e.target.checked; saveOpts(); drawMarks(); });
  $('teEnds').addEventListener('change', e => { opts.ends = e.target.checked; saveOpts(); drawMarks(); });
  $('teRoute').addEventListener('change', e => { opts.routeLine = e.target.checked; saveOpts(); applyRouteLines(); });

  // start (green) and finish (red) of the chosen track, while the panel is open
  const selLayer = L.layerGroup().addTo(map);
  function drawEnds() {
    selLayer.clearLayers();
    const l = curLine();
    if (panel.hidden || !l) return;
    const a = l[0], z = l[l.length - 1];
    L.circleMarker(a, { radius: 7, color: '#fff', weight: 2, fillColor: '#188038', fillOpacity: 1 }).bindTooltip('Start').addTo(selLayer);
    L.circleMarker(z, { radius: 7, color: '#fff', weight: 2, fillColor: '#b3261e', fillOpacity: 1 }).bindTooltip('Finish').addTo(selLayer);
  }

  function showInfo() {
    const l = curLine();
    $('teInfo').textContent = l ? km(cumDist(l)[l.length - 1]) + ' km · ' + l.length + ' points' : '';
  }

  function fillTracks() {
    const sel = $('teTrack'), list = trackList();
    sel.innerHTML = '';
    if (!list.length) {
      sel.add(new Option('(load a file with a track first)', ''));
      cur = null;
    } else {
      list.forEach((t, k) => sel.add(new Option(t.label, String(k))));
      let k = cur ? list.findIndex(t => t.f === cur.f && t.i === cur.i) : -1;
      if (k < 0) k = 0;
      sel.value = String(k);
      cur = { f: list[k].f, i: list[k].i };
    }
    const routes = hasRoutes();
    control._btn.style.display = (list.length || routes) ? '' : 'none';
    $('teRouteRow').hidden = !routes;
    if (!list.length && !routes && !panel.hidden) setPanel(false);
    showInfo(); drawEnds(); updateButtons();
  }

  $('teTrack').addEventListener('change', e => {
    const t = trackList()[+e.target.value];
    cancelMode();
    cur = t ? { f: t.f, i: t.i } : null;
    showInfo(); drawEnds(); drawMarks(); notify();
  });
  $('teZoom').addEventListener('click', () => { const l = curLine(); if (l) map.fitBounds(L.latLngBounds(l).pad(0.1)); });
  $('teClose').addEventListener('click', () => setPanel(false));

  function setPanel(on) {
    if (!on) cancelMode();
    panel.hidden = !on;
    control._btn.classList.toggle('on', on);
    if (on) { fillTracks(); setMsg(''); }
    drawEnds();
  }

  /* ---------- Modes ---------- */
  let mode = null;                                            // null | 'start' | 'trim'

  // other plugins (elevation-profile.js) follow the chosen track, the S and A/B through this event
  const notify = () => { try { window.dispatchEvent(new CustomEvent('trackedit:change')); } catch (e) { /* ignore */ } };

  function updateButtons() {
    const has = !!curLine();
    $('teMain').hidden = !!mode;
    $('teStart').disabled = $('teTrim').disabled = $('teReverse').disabled = $('teSplit').disabled = !has;
    $('teSplitBox').hidden = mode !== 'split';
    $('teUndo').hidden = !undoStack.length;
    $('teTrack').disabled = !!mode;
    $('teStartBox').hidden = mode !== 'start';
    $('teTrimBox').hidden = mode !== 'trim';
  }

  function cancelMode() {
    if (mode === 'start') exitStart();
    if (mode === 'trim') exitTrim();
    if (mode === 'split') exitSplit();
  }

  // write a changed line into the file, redraw it, update the lists and save
  function commit(newLine, what) {
    undoStack.push({ f: cur.f, i: cur.i, line: cur.f.lines[cur.i], what });
    cur.f.lines[cur.i] = newLine;
    G.addWaypointsToFile(cur.f, []);                          // redraws the layer, updates the list and saves
  }

  $('teUndo').addEventListener('click', () => {
    cancelMode();
    while (undoStack.length) {
      const u = undoStack.pop();
      if (!G.getFiles().includes(u.f) || !u.f.lines || u.i >= u.f.lines.length) continue;   // file was removed meanwhile
      if (u.addedFile && G.getFiles().includes(u.addedFile) && G.removeFile) G.removeFile(u.addedFile);   // split: new layer
      if (u.addedSegment && u.f.lines[u.i + 1] === u.addedSegment) u.f.lines.splice(u.i + 1, 1);       // split: 2nd segment
      u.f.lines[u.i] = u.line;
      cur = { f: u.f, i: u.i };
      G.addWaypointsToFile(u.f, []);
      setMsg(u.what + ' undone.');
      return;
    }
    updateButtons();
    setMsg('Nothing to undo.', true);
  });

  // clicks on the map near the chosen track move the S, or the nearest of A and B
  map.on('click', e => {
    if (!mode) return;
    const l = curLine();
    if (!l) return;
    const i = nearestIdx(l, e.latlng);
    if (map.latLngToContainerPoint(e.latlng).distanceTo(map.latLngToContainerPoint(l[i])) > 40) return;
    if (mode === 'start') moveHandle(i); else if (mode === 'split') moveSplit(i); else trimNear(i);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && mode) { cancelMode(); setMsg(''); } });

  /* ---------- Change the start point ---------- */
  // The track is treated as a loop: finish and start are connected (grey dashed line). The green S starts at the
  // old start; drag it along the track (it snaps to the track points) and click it to confirm.
  let handle = null, closeLine = null, handleIdx = 0;

  function enterStart() {
    const l = curLine();
    if (!l || mode) return;
    mode = 'start';
    closeLine = L.polyline([l[l.length - 1], l[0]], { color: '#6b7785', weight: 3, dashArray: '6 8', interactive: false }).addTo(map);
    handleIdx = 0;
    handle = L.marker(l[0], {
      draggable: true, zIndexOffset: 2000, title: 'Drag along the track, click to set as start',
      icon: L.divIcon({ className: 'te-handle s', html: 'S', iconSize: [28, 28] })
    }).addTo(map);
    handle.on('drag', () => moveHandle(nearestIdx(curLine(), handle.getLatLng())));
    handle.on('dragend', () => moveHandle(handleIdx));
    handle.on('click', confirmStart);
    setMsg('');
    updateButtons();
    notify();
  }

  function exitStart() {
    if (handle) { handle.remove(); handle = null; }
    if (closeLine) { closeLine.remove(); closeLine = null; }
    mode = null;
    updateButtons();
    notify();
  }

  function moveHandle(i) {
    const l = curLine();
    if (!handle || !l) return;
    handleIdx = i;
    handle.setLatLng(l[i]);
    setMsg('New start at km ' + km(cumDist(l)[i]));
    notify();
  }

  function confirmStart() {
    const l = curLine();
    if (mode !== 'start' || !l) return;
    const k = handleIdx, n = l.length;
    if (k <= 0 || k >= n - 1) { setMsg('That is the start or the finish of the track. Move the S further along the track.', true); return; }
    const gap = haversine(l[n - 1], l[0]);
    const D = cumDist(l);
    let text = 'Make this the new start of the track?\n\nNew start: km ' + km(D[k]) +
      '\n\nThe track is split here: the part after this point comes first, followed by the part before it.';
    if (gap > 50) text += '\n\nNote: the old start and finish are ' + Math.round(gap) + ' m apart; they will be connected by a straight line.';
    if (!confirm(text)) return;
    // closed loop (finish = start): leave out the doubled point and close the loop at the new start
    const out = gap < 1 ? l.slice(k).concat(l.slice(1, k + 1)) : l.slice(k).concat(l.slice(0, k));
    exitStart();
    commit(out.map(p => p.slice()), 'New start point');
    setMsg('New start set at km ' + km(D[k]) + '.');
  }

  $('teStart').addEventListener('click', enterStart);

  /* ---------- Split the track ---------- */
  // Part 1 runs from the start to the split point, part 2 from the split point to the finish (the split point is in
  // both, so part 2 starts where part 1 ends). Part 2 goes to a new layer or becomes a 2nd segment of this layer.
  let splitHandle = null, splitIdx = 0, splitD = null;

  function enterSplit() {
    const l = curLine();
    if (!l || mode) return;
    if (l.length < 3) { setMsg('This track is too short to split.', true); return; }
    mode = 'split';
    splitD = cumDist(l);
    splitIdx = idxAtDist(splitD, splitD[l.length - 1] / 2);          // start halfway
    splitIdx = Math.max(1, Math.min(l.length - 2, splitIdx));
    splitHandle = L.marker(l[splitIdx], {
      draggable: true, zIndexOffset: 2000, title: 'Drag along the track to the split point',
      icon: L.divIcon({ className: 'te-handle x', html: '&#9986;', iconSize: [28, 28] })
    }).addTo(map);
    splitHandle.on('drag', () => moveSplit(nearestIdx(curLine(), splitHandle.getLatLng())));
    splitHandle.on('dragend', () => moveSplit(splitIdx));
    setMsg('');
    updateButtons();
    moveSplit(splitIdx);
  }

  function exitSplit() {
    if (splitHandle) { splitHandle.remove(); splitHandle = null; }
    splitD = null;
    mode = null;
    updateButtons();
    notify();
  }

  function moveSplit(i) {
    const l = curLine();
    if (!splitHandle || !l) return;
    splitIdx = Math.max(1, Math.min(l.length - 2, i));
    splitHandle.setLatLng(l[splitIdx]);
    const D = splitD, total = D[l.length - 1];
    $('teSplitInfo').textContent = 'Part 1: ' + km(D[splitIdx]) + ' km \u00b7 part 2: ' + km(total - D[splitIdx]) + ' km';
    notify();
  }

  function applySplit() {
    const l = curLine();
    if (mode !== 'split' || !l) return;
    const k = splitIdx, D = splitD;
    const asLayer = document.querySelector('input[name=teSplitAs]:checked').value === 'layer';
    const p1 = l.slice(0, k + 1).map(p => p.slice()), p2 = l.slice(k).map(p => p.slice());
    const f = cur.f, i = cur.i;
    const base = f.name.replace(/\.[a-z0-9]{2,4}$/i, ''), ext = (/\.[a-z0-9]{2,4}$/i.exec(f.name) || ['.gpx'])[0];
    let name2 = base + ' (part 2)' + ext, n = 2;
    while (G.getFiles().some(x => x.name.toLowerCase() === name2.toLowerCase())) name2 = base + ' (part 2-' + (n++) + ')' + ext;
    if (!confirm('Split the track at km ' + km(D[k]) + '?\n\nPart 1: ' + km(D[k]) + ' km (stays in "' + f.name + '")\nPart 2: ' +
        km(D[l.length - 1] - D[k]) + ' km ' + (asLayer ? '(new layer "' + name2 + '")' : '(second track segment in the same layer)'))) return;
    exitSplit();
    const u = { f, i, line: l, what: 'Split' };
    f.lines[i] = p1;
    if (asLayer) {
      G.addWaypointsToFile(f, []);                                   // redraw part 1 first
      u.addedFile = G.addWaypointFile(name2, [], [p2], []);          // waypoints stay in the original layer
    } else {
      f.lines.splice(i + 1, 0, p2);
      u.addedSegment = p2;
      G.addWaypointsToFile(f, []);
    }
    undoStack.push(u);
    cur = { f, i };
    fillTracks();
    setMsg('Split at km ' + km(D[k]) + ': part 1 ' + km(D[k]) + ' km, part 2 ' + km(D[l.length - 1] - D[k]) + ' km.');
  }

  $('teSplit').addEventListener('click', enterSplit);
  $('teSplitOk').addEventListener('click', applySplit);
  $('teSplitCancel').addEventListener('click', () => { exitSplit(); setMsg(''); });

  /* ---------- Reverse the track ---------- */
  // The finish becomes the start and the other way round (heights stay with their points).
  $('teReverse').addEventListener('click', () => {
    const l = curLine();
    if (!l || mode) return;
    commit(l.slice().reverse().map(p => p.slice()), 'Reverse');
    setMsg('Track reversed: the old finish is now the start.');
  });
  $('teStartOk').addEventListener('click', confirmStart);
  $('teStartCancel').addEventListener('click', () => { exitStart(); setMsg(''); });

  /* ---------- Trim the track ---------- */
  // Cuts a part off the start or the end, or out of the middle (A and B mark the part).
  let trimKind = 'remove', trimA = 0, trimB = 0, trimHA = null, trimHB = null, trimD = null;
  const trimLayer = L.layerGroup().addTo(map);

  function trimRanges() {                                     // index ranges that will be removed
    const n = curLine().length, r = [];
    if (trimKind === 'keep') { if (trimA > 0) r.push([0, trimA - 1]); if (trimB < n - 1) r.push([trimB + 1, n - 1]); }
    else r.push([trimA, trimB]);
    return r;
  }

  function setTrim(which, idx) {
    const l = curLine();
    if (!l) return;
    const n = l.length, gap = trimKind === 'keep' ? 1 : 0;
    idx = Math.max(0, Math.min(n - 1, idx));
    if (which === 'A') trimA = Math.max(0, Math.min(idx, trimB - gap)); else trimB = Math.min(n - 1, Math.max(idx, trimA + gap));
    syncTrim();
  }
  function trimNear(idx) { setTrim(Math.abs(idx - trimA) <= Math.abs(idx - trimB) ? 'A' : 'B', idx); }

  function syncTrim() {
    const l = curLine();
    if (mode !== 'trim' || !l) return;
    const P = l, n = P.length, D = trimD;
    $('teSA').value = trimA; $('teSB').value = trimB;
    $('teKA').value = (D[trimA] / 1000).toFixed(2); $('teKB').value = (D[trimB] / 1000).toFixed(2);
    if (trimHA) trimHA.setLatLng(P[trimA]);
    if (trimHB) trimHB.setLatLng(P[trimB]);
    trimLayer.clearLayers();                                  // grey dashes over the part that will be removed
    const ranges = trimRanges();
    ranges.forEach(r => {
      const part = P.slice(Math.max(0, r[0] - (r[0] > 0 ? 1 : 0)), r[1] + 2);
      if (part.length > 1) L.polyline(part, { color: '#6b7785', weight: 7, opacity: 0.95, dashArray: '2 8', interactive: false }).addTo(trimLayer);
    });
    const removedPts = ranges.reduce((s, r) => s + r[1] - r[0] + 1, 0), left = n - removedPts;
    const total = D[n - 1];
    let kept;
    if (trimKind === 'keep') kept = D[trimB] - D[trimA];
    else if (trimA === 0) kept = trimB >= n - 1 ? 0 : total - D[trimB + 1];
    else if (trimB >= n - 1) kept = D[trimA - 1];
    else kept = D[trimA - 1] + total - D[trimB + 1] + haversine(P[trimA - 1], P[trimB + 1]);   // joined with a straight line
    $('teSummary').textContent = 'Keeps ' + km(Math.max(0, kept)) + ' of ' + km(total) + ' km (' + left + ' of ' + n + ' points).' +
      (left < 2 ? '\nToo little is left: at least 2 points are needed.' : '');
    $('teTrimApply').disabled = left < 2;
    notify();
  }

  function makeTrimHandle(label, cls, which) {
    const m = L.marker([0, 0], {
      draggable: true, zIndexOffset: 2500, title: 'Drag along the track',
      icon: L.divIcon({ className: 'te-handle ' + cls, html: label, iconSize: [28, 28] })
    }).addTo(map);
    m.on('drag', () => setTrim(which, nearestIdx(curLine(), m.getLatLng())));
    m.on('dragend', syncTrim);
    return m;
  }

  function enterTrim() {
    const l = curLine();
    if (!l || mode) return;
    mode = 'trim';
    const n = l.length;
    trimD = cumDist(l);
    $('teSA').max = $('teSB').max = n - 1;
    trimKind = 'remove';
    document.querySelector('input[name=teKind][value=remove]').checked = true;
    trimHA = makeTrimHandle('A', 'a', 'A'); trimHB = makeTrimHandle('B', 'b', 'B');
    trimA = Math.floor((n - 1) * 0.9); trimB = n - 1;
    setMsg('');
    updateButtons();
    syncTrim();
  }

  function exitTrim() {
    if (trimHA) { trimHA.remove(); trimHA = null; }
    if (trimHB) { trimHB.remove(); trimHB = null; }
    trimLayer.clearLayers();
    trimD = null;
    mode = null;
    updateButtons();
    notify();
  }

  function applyTrim() {
    const l = curLine();
    if (mode !== 'trim' || !l) return;
    const n = l.length, D = trimD;
    let a = trimA, b = trimB, kind = trimKind;
    if (kind === 'remove') {                                  // a cut at an end is the same as keeping the other part
      if (a === 0 && b >= n - 1) { setMsg('That would remove the whole track.', true); return; }
      if (a === 0) { kind = 'keep'; a = b + 1; b = n - 1; }
      else if (b >= n - 1) { kind = 'keep'; b = a - 1; a = 0; }
    }
    const out = kind === 'keep' ? l.slice(a, b + 1) : l.slice(0, a).concat(l.slice(b + 1));
    if (out.length < 2) { setMsg('Too little is left: at least 2 points are needed.', true); return; }
    const before = D[n - 1], after = cumDist(out)[out.length - 1];
    if (!confirm('Remove ' + km(before - after) + ' km from the track?\n\nThe track keeps ' + km(after) + ' km (' + out.length + ' of ' + n + ' points).' +
        (kind === 'remove' ? '\nThe two remaining parts are joined with a straight line.' : ''))) return;
    exitTrim();
    commit(out.map(p => p.slice()), 'Trim');
    setMsg('Trimmed: ' + km(before - after) + ' km removed.');
  }

  $('teTrim').addEventListener('click', enterTrim);
  $('teTrimApply').addEventListener('click', applyTrim);
  $('teTrimCancel').addEventListener('click', () => { exitTrim(); setMsg(''); });
  $('teSA').addEventListener('input', e => setTrim('A', +e.target.value));
  $('teSB').addEventListener('input', e => setTrim('B', +e.target.value));
  $('teKA').addEventListener('change', e => setTrim('A', idxAtDist(trimD, (parseFloat(String(e.target.value).replace(',', '.')) || 0) * 1000)));
  $('teKB').addEventListener('change', e => setTrim('B', idxAtDist(trimD, (parseFloat(String(e.target.value).replace(',', '.')) || 0) * 1000)));
  document.querySelectorAll('input[name=teKind]').forEach(r => r.addEventListener('change', e => {
    trimKind = e.target.value;
    if (trimKind === 'keep' && trimA === trimB) { if (trimB < curLine().length - 1) trimB++; else trimA--; }
    syncTrim();
  }));

  /* ---------- Keep up with the file list ---------- */
  G.onChange(() => {
    if (mode && !curLine()) cancelMode();                     // the track was removed during an action
    fillTracks();
    redrawMarks();
  });
  fillTracks();
  redrawMarks();

  /* ---------- Manual: add a short section if the page has one ---------- */
  const hl = document.querySelector('#hb .hl');
  if (hl) {
    const tip = hl.querySelector('.tip');
    const sec = document.createElement('div');
    sec.innerHTML = '<h3>Track tools</h3><ul>' +
      '<li><b>Track</b> button on the map (appears when a track is loaded): choose a track.</li>' +
      '<li><b>Kilometre markers / Direction arrows:</b> numbered circles every 1, 2, 5 … km and arrows that show the direction. <i>Auto</i> picks the distance from the zoom level.</li>' +
      '<li><b>Change start point:</b> drag the green S along the track and click it. The part after the new start comes first.</li>' +
      '<li><b>Split:</b> drag the orange scissors to a point and split the track in two, e.g. one part per day.</li>' +
      '<li><b>Reverse:</b> turns the direction of the track around; the finish becomes the start.</li>' +
      '<li><b>Trim:</b> move A and B and remove the part between them, or keep only that part.</li>' +
      '<li><b>Dotted line between route points:</b> shows or hides the dashed line of a route; the route points stay.</li>' +
      '<li><b>Undo</b> puts back the last change. Export as 1 GPX writes the changed track.</li></ul>';
    hl.insertBefore(sec, tip || null);
  }

  window.TrackEdit = {
    redrawMarks: drawMarks, open: () => setPanel(true), close: () => setPanel(false),
    // state for other plugins: chosen track, current action, position of the S, the parts that trimming removes
    state: () => ({
      file: cur && cur.f, index: cur && cur.i, mode,
      startIdx: mode === 'start' ? handleIdx : null,
      splitIdx: mode === 'split' ? splitIdx : null,
      trimA: mode === 'trim' ? trimA : null, trimB: mode === 'trim' ? trimB : null,
      trimRanges: mode === 'trim' && curLine() ? trimRanges() : []
    }),
    // choose a track (file + index in file.lines), e.g. from the elevation profile
    select: (f, i) => {
      if (mode) return false;
      const k = trackList().findIndex(t => t.f === f && t.i === i);
      if (k < 0) return false;
      cur = { f, i }; $('teTrack').value = String(k);
      showInfo(); drawEnds(); drawMarks(); notify();
      return true;
    },
    // a point of the chosen track was picked elsewhere (the profile): move the S, or the nearest of A and B
    pick: idx => { if (mode === 'start') moveHandle(idx); else if (mode === 'trim') trimNear(idx); else if (mode === 'split') moveSplit(idx); return !!mode; }
  };
})();
