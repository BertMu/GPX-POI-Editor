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
 * poi-select.js - select POIs from the loaded layers by symbol name and add the ones close to a track
 *                 to the layer that holds that track.
 *
 * Load it AFTER gpx-map.js:
 *   <script src="gpx-map.js"></script>
 *   <script src="poi-select.js"></script>
 *
 * Needs GpxMap.addWaypointsToFile (see gpx-map.js).
 *
 * How it works: choose the layer with the track, a distance, the source layer(s) and the symbol names
 * you want (e.g. Hotel, Restaurant). Every waypoint with such a symbol within the distance of the track
 * is copied to a NEW layer (default) or to the layer of the track. The originals stay where they are.
 * Running it again with the same layer name adds to that layer.
 */
(function () {
  'use strict';

  const G = window.GpxMap;
  if (!G || !G.getFiles) { console.error('poi-select.js: load gpx-map.js before it.'); return; }
  if (!G.addWaypointsToFile) { console.error('poi-select.js: it needs the updated gpx-map.js (GpxMap.addWaypointsToFile).'); return; }

  /* ---------- Panel ---------- */
  const css = document.createElement('style');
  css.textContent = `
    .ps-box { margin-top: 12px; border-top: 1px solid #e3e7eb; padding-top: 8px; }
    .ps-box summary { cursor: pointer; font-weight: bold; }
    .ps-box label { display: block; margin: 6px 0 0; font-size: 13px; }
    .ps-box select, .ps-box input[type=text], .ps-box input[type=number] { font: inherit; font-size: 13px; padding: 3px 4px; max-width: 100%; box-sizing: border-box; }
    .ps-box input[type=number] { width: 60px; }
    .ps-box input[type=text] { width: 100%; }
    .ps-syms { margin-top: 6px; max-height: 200px; overflow-y: auto; border: 1px solid #e3e7eb; border-radius: 4px; padding: 2px 6px; }
    .ps-syms label { margin: 3px 0; cursor: pointer; }
    .ps-syms .ps-none { color: #6b7785; font-size: 12px; margin: 4px 0; }
    .ps-links { margin-top: 4px; font-size: 12px; }
    .ps-links a { color: #1a73e8; cursor: pointer; margin-right: 10px; }
    .ps-btns { display: flex; gap: 6px; margin-top: 8px; }
    .ps-status { margin-top: 6px; font-size: 12px; color: #188038; white-space: pre-line; }
    .ps-status.err { color: #b3261e; }`;
  document.head.appendChild(css);

  const box = document.createElement('details');
  box.className = 'ps-box';
  box.innerHTML = `
    <summary>POIs by symbol name</summary>
    <label>Track (target layer) <select id="psTrack"></select></label>
    <label>Take POIs from <select id="psSource"></select></label>
    <label>Add the POIs to
      <select id="psDest">
        <option value="new">a new layer</option>
        <option value="track">the track layer</option>
      </select>
    </label>
    <label id="psNameRow">Layer name <input id="psNewName" type="text" style="width:100%"></label>
    <label>Distance from the track <input id="psDist" type="number" min="0.05" max="50" step="0.05" value="1"> km</label>
    <div class="ps-links"><a id="psAll">Select all</a><a id="psNone">Select none</a></div>
    <div class="ps-syms" id="psSyms"></div>
    <label><input type="checkbox" id="psSkipDup" checked> Skip POIs that are already in the layer</label>
    <label><input type="checkbox" id="psAddDist"> Add the distance from the track to the description</label>
    <div class="ps-btns"><button id="psGo" type="button">Add POIs</button></div>
    <div class="ps-status" id="psStatus" role="status"></div>`;
  (document.getElementById('panel') || document.body).appendChild(box);

  const $ = id => document.getElementById(id);
  const setStatus = (t, err) => { $('psStatus').textContent = t || ''; $('psStatus').className = 'ps-status' + (err ? ' err' : ''); };
  const symKey = s => String(s || '').trim().toLowerCase();

  const checked = new Set();     // symbol keys that are ticked (kept when the lists are rebuilt)

  /* ---------- Lists ---------- */
  function currentTarget() {
    const v = $('psTrack').value;
    return v === '' ? null : G.getFiles()[Number(v)] || null;
  }

  let nameDirty = false;         // true when the user typed a layer name themselves
  const defaultName = t => 'POIs near ' + (t ? t.name.replace(/\.[a-z0-9]+$/i, '') : 'track') + '.gpx';
  function syncName() { if (!nameDirty) $('psNewName').value = defaultName(currentTarget()); }

  // Where the POIs go: { file: existing layer or null, name }
  function destination() {
    const track = currentTarget();
    if ($('psDest').value === 'track') return { file: track, name: track ? track.name : '' };
    const name = $('psNewName').value.trim() || defaultName(track);
    return { file: G.getFiles().find(f => f.name === name) || null, name };
  }

  // The destination layer is never used as a source
  function sourceFiles() {
    const files = G.getFiles(), dest = destination().file, v = $('psSource').value;
    if (v !== '*') { const f = files[Number(v)]; return f && f !== dest ? [f] : []; }
    return files.filter(f => f !== dest && f.wpts && f.wpts.length);
  }

  function fillTracks() {
    const sel = $('psTrack'), prev = sel.value;
    sel.innerHTML = '';
    const files = G.getFiles();
    let n = 0;
    files.forEach((f, i) => { if (f.lines && f.lines.length) { sel.add(new Option(f.name, String(i))); n++; } });
    if (!n) sel.add(new Option('(load a GPX with a track first)', ''));
    else if (Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }

  function fillSources() {
    const sel = $('psSource'), prev = sel.value;
    sel.innerHTML = '';
    sel.add(new Option('All other layers', '*'));
    const dest = destination().file;
    G.getFiles().forEach((f, i) => { if (f !== dest && f.wpts && f.wpts.length) sel.add(new Option(f.name, String(i))); });
    if (Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }

  function fillSymbols() {
    const cont = $('psSyms');
    cont.innerHTML = '';
    const counts = new Map();                       // key -> {label, n}
    sourceFiles().forEach(f => f.wpts.forEach(w => {
      const k = symKey(w.sym);
      const e = counts.get(k) || { label: String(w.sym || '').trim(), n: 0 };
      e.n++; counts.set(k, e);
    }));
    if (!counts.size) {
      const p = document.createElement('div');
      p.className = 'ps-none';
      p.textContent = 'No other layers with POIs.';
      cont.appendChild(p);
      return;
    }
    Array.from(counts.entries())
      .sort((a, b) => a[1].label.localeCompare(b[1].label, undefined, { sensitivity: 'base' }))
      .forEach(([k, e]) => {
        const l = document.createElement('label');
        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.value = k; cb.checked = checked.has(k);
        cb.addEventListener('change', () => { if (cb.checked) checked.add(k); else checked.delete(k); });
        l.append(cb, ' ' + (e.label || 'No symbol') + ' (' + e.n + ')');
        cont.appendChild(l);
      });
  }

  function showName() { $('psNameRow').style.display = $('psDest').value === 'new' ? '' : 'none'; }
  function refreshAll() { fillTracks(); syncName(); showName(); fillSources(); fillSymbols(); }
  refreshAll();
  G.onChange(refreshAll);
  $('psTrack').addEventListener('change', () => { syncName(); fillSources(); fillSymbols(); });
  $('psSource').addEventListener('change', fillSymbols);
  $('psDest').addEventListener('change', () => { showName(); fillSources(); fillSymbols(); });
  $('psNewName').addEventListener('input', () => { nameDirty = $('psNewName').value.trim() !== ''; });
  $('psNewName').addEventListener('change', () => { fillSources(); fillSymbols(); });

  function setAll(on) {
    $('psSyms').querySelectorAll('input[type=checkbox]').forEach(cb => {
      cb.checked = on;
      if (on) checked.add(cb.value); else checked.delete(cb.value);
    });
  }
  $('psAll').addEventListener('click', () => setAll(true));
  $('psNone').addEventListener('click', () => setAll(false));

  /* ---------- Geometry: distance from a point to a polyline (metres) ---------- */
  const M_LAT = 110574, M_LON = 111320;

  function distToLines(lat, lon, lines, limitM) {
    const cosLat = Math.cos(lat * Math.PI / 180) || 1e-6;
    const dLat = limitM / M_LAT, dLon = limitM / (M_LON * cosLat);
    let best = Infinity;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        // quick rejection with the bounding box of the segment (+ margin)
        if (Math.max(a[0], b[0]) < lat - dLat || Math.min(a[0], b[0]) > lat + dLat) continue;
        if (Math.max(a[1], b[1]) < lon - dLon || Math.min(a[1], b[1]) > lon + dLon) continue;

        // local flat projection around the point (point = origin)
        const ax = (a[1] - lon) * M_LON * cosLat, ay = (a[0] - lat) * M_LAT;
        const bx = (b[1] - lon) * M_LON * cosLat, by = (b[0] - lat) * M_LAT;
        const dx = bx - ax, dy = by - ay;
        const len2 = dx * dx + dy * dy;
        let t = len2 ? -(ax * dx + ay * dy) / len2 : 0;
        t = Math.max(0, Math.min(1, t));
        const px = ax + t * dx, py = ay + t * dy;
        const d = Math.sqrt(px * px + py * py);
        if (d < best) best = d;
      }
    }
    return best;
  }

  /* ---------- Add ---------- */
  const dupKey = w => symKey(w.name) + '|' + Number(w.lat).toFixed(5) + '|' + Number(w.lon).toFixed(5);

  function run() {
    const target = currentTarget();
    if (!target || !target.lines || !target.lines.length) { setStatus('Choose a layer with a track.', true); return; }
    const dest = destination();
    if (!checked.size) { setStatus('Choose at least one symbol.', true); return; }
    const sources = sourceFiles();
    if (!sources.length) { setStatus('There are no other layers with POIs.', true); return; }

    const km = Math.max(0.05, Math.min(50, parseFloat($('psDist').value) || 1));
    const radius = km * 1000;
    const skipDup = $('psSkipDup').checked;
    const addDist = $('psAddDist').checked;

    const seen = new Set();
    if (skipDup && dest.file) (dest.file.wpts || []).forEach(w => seen.add(dupKey(w)));

    const added = [], counts = {};
    let duplicates = 0, tested = 0;

    sources.forEach(f => f.wpts.forEach(w => {
      if (!checked.has(symKey(w.sym))) return;
      tested++;
      const d = distToLines(w.lat, w.lon, target.lines, radius);
      if (!(d <= radius)) return;
      if (skipDup) {
        const k = dupKey(w);
        if (seen.has(k)) { duplicates++; return; }
        seen.add(k);
      }
      const copy = JSON.parse(JSON.stringify(w));
      if (addDist) {
        const txt = (d / 1000).toFixed(1) + ' km from track';
        copy.desc = copy.desc ? copy.desc + ' [' + txt + ']' : '[' + txt + ']';
      }
      added.push(copy);
      const s = String(w.sym || '').trim() || 'No symbol';
      counts[s] = (counts[s] || 0) + 1;
    }));

    if (!added.length) {
      setStatus('Nothing added: of ' + tested + ' POIs with these symbols none is within ' + km + ' km of the track' +
        (duplicates ? ' (or they are already in the layer: ' + duplicates + ')' : '') + '.');
      return;
    }

    if (dest.file) G.addWaypointsToFile(dest.file, added);
    else G.addWaypointFile(dest.name, added, []);
    setStatus(added.length + ' POIs added to ' + (dest.file ? 'layer' : 'new layer') + ' "' + dest.name + '"\n' +
      Object.keys(counts).map(k => k + ' ' + counts[k]).join(' \u00b7 ') +
      (duplicates ? '\n' + duplicates + ' skipped (already in the layer)' : ''));
  }

  $('psGo').addEventListener('click', run);

  window.PoiSelect = { run: run, distToLines: distToLines };
})();
