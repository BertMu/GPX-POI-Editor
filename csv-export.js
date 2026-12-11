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
 * csv-export.js - exports the waypoints of one layer (or all layers) as a CSV file.
 *
 * Load it AFTER gpx-map.js (and preferably after csv-import.js):
 *   <script src="gpx-map.js"></script>
 *   <script src="csv-import.js"></script>
 *   <script src="csv-export.js"></script>
 *
 * Columns (same as csv-import.js and the Google Sheets headers):
 *   Latitude, Longitude, Elevation, Name, Description, Symbol,
 *   Street1, Street2, Postalcode, City, Country, Phone, Email, Proximity
 *
 * The file is UTF-8 with a BOM, so Excel shows accents correctly.
 * Choose "," or ";" as delimiter (";" is what Dutch/German Excel expects).
 * Tracks and routes are not exported; a CSV only holds points.
 */
(function () {
  'use strict';

  const G = window.GpxMap;
  if (!G || !G.getFiles || !G.onChange) { console.error('csv-export.js: load gpx-map.js before it.'); return; }

  const HEADERS = ['Latitude', 'Longitude', 'Elevation', 'Name', 'Description', 'Symbol',
    'Street1', 'Street2', 'Postalcode', 'City', 'Country', 'Phone', 'Email', 'Proximity'];

  /* ---------- Panel ---------- */
  const css = document.createElement('style');
  css.textContent = `
    .ce-box { margin-top: 12px; border-top: 1px solid #e3e7eb; padding-top: 8px; }
    .ce-box summary { cursor: pointer; font-weight: bold; }
    .ce-box label { display: block; margin: 6px 0 0; font-size: 13px; }
    .ce-box select { font: inherit; font-size: 13px; padding: 3px 4px; max-width: 100%; box-sizing: border-box; }
    .ce-btns { display: flex; gap: 6px; margin-top: 8px; }
    .ce-status { margin-top: 6px; font-size: 12px; color: #188038; }
    .ce-status.err { color: #b3261e; }`;
  document.head.appendChild(css);

  const box = document.createElement('details');
  box.className = 'ce-box';
  box.hidden = true;
  box.innerHTML = `
    <summary>Export as CSV</summary>
    <label>Layer <select id="ceLayer"></select></label>
    <label>Delimiter
      <select id="ceDelim">
        <option value=",">, (comma)</option>
        <option value=";">; (semicolon)</option>
      </select>
    </label>
    <div class="ce-btns"><button id="ceGo" type="button">Download CSV</button></div>
    <div class="ce-status" id="ceStatus" role="status"></div>`;
  (document.getElementById('panel') || document.body).appendChild(box);

  const $ = id => document.getElementById(id);
  const setStatus = (t, err) => { $('ceStatus').textContent = t || ''; $('ceStatus').className = 'ce-status' + (err ? ' err' : ''); };

  /* ---------- Layer list ---------- */
  function fillLayers() {
    const sel = $('ceLayer'), prev = sel.value;
    sel.innerHTML = '';
    const files = G.getFiles().filter(f => f.wpts && f.wpts.length);
    box.hidden = files.length === 0;
    if (!files.length) return;
    sel.add(new Option('All layers', '*'));
    G.getFiles().forEach((f, i) => {
      if (f.wpts && f.wpts.length) sel.add(new Option(f.name + ' (' + f.wpts.length + ')', String(i)));
    });
    if (Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  }
  fillLayers();
  G.onChange(fillLayers);

  /* ---------- CSV ---------- */
  function cell(v, delim) {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",;\t\r\n]/.test(s) || s.indexOf(delim) >= 0 ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function coord(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n.toFixed(6) : '';
  }

  function buildCsv(wpts, delim) {
    const lines = [HEADERS.map(h => cell(h, delim)).join(delim)];
    wpts.forEach(w => {
      const streets = w.streets || [];
      const prox = w.proximity !== undefined && w.proximity !== null && w.proximity !== '' && Number.isFinite(Number(w.proximity))
        ? Number(w.proximity) : '';
      const row = [
        coord(w.lat), coord(w.lon), Number(w.ele) || 0,
        w.name, w.desc, w.sym,
        streets[0] || '', streets[1] || '',
        w.postal, w.city, w.country, w.phone, w.email, prox
      ];
      lines.push(row.map(v => cell(v, delim)).join(delim));
    });
    return lines.join('\r\n') + '\r\n';
  }

  function stamp() {
    const d = new Date();
    return String(d.getDate()).padStart(2, '0') + String(d.getMonth() + 1).padStart(2, '0') + d.getFullYear();
  }

  function run() {
    const files = G.getFiles();
    const v = $('ceLayer').value;
    let wpts, base;

    if (v === '*') {
      wpts = [];
      files.forEach(f => (f.wpts || []).forEach(w => wpts.push(w)));
      base = 'pois_' + stamp();
    } else {
      const f = files[Number(v)];
      if (!f) { setStatus('Layer not found.', true); return; }
      wpts = f.wpts || [];
      base = f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[^\w\-]+/g, '_') + '_' + stamp();
    }

    if (!wpts.length) { setStatus('There are no waypoints to export.', true); return; }

    const csv = '\uFEFF' + buildCsv(wpts, $('ceDelim').value);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = base + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);

    setStatus(wpts.length + ' waypoints exported to ' + a.download);
  }

  $('ceGo').addEventListener('click', run);

  window.CsvExport = { run: run, buildCsv: buildCsv };
})();
