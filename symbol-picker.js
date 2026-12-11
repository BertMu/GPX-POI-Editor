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
 * symbol-picker.js - a real drop-down list for the Symbol field in the Edit POI form
 *
 * Load it after gpx-map.js. The Symbol field of gpx-map.js uses a <datalist> for suggestions; browsers only
 * show those suggestions that match what is typed, and some browsers show them badly or not at all. This adds a
 * small list button next to the field with every symbol: the known symbols (gpx-map.js, plugins, the POI database
 * when it is running) plus the symbols that are used in the loaded layers. It works with or without the server.
 * Typing in the field keeps working as before.
 *
 * symbols.json (optional, next to index.html): your own list of symbols, e.g.
 *   { "symbols": [ { "name": "Hotel", "icon": "bed" }, { "name": "Gas Station", "icon": "gas-pump" }, { "name": "Viewpoint" } ] }
 * name = the GPX <sym> name, icon = Font Awesome icon name without "fa-" (may be left out: then only in the list).
 * The names are added to the list; an icon is registered with GpxMap.registerSymbol, so it is also used on the map.
 * If the file is missing or wrong (or the page is opened as a file:// without a web server), the built-in list
 * of gpx-map.js is used, as before.
 */
(function () {
  'use strict';

  const G = window.GpxMap;
  if (!G || !G.getFiles) { console.error('symbol-picker.js: load it after gpx-map.js.'); return; }

  const css = document.createElement('style');
  css.textContent = `
    .sp-row { display: flex; gap: 4px; align-items: stretch; }
    .sp-row > input { flex: 1; min-width: 0; }
    #editor .sp-row > select { flex: none; width: 34px; padding-left: 2px; padding-right: 2px; cursor: pointer; }
    /* hide the browser's own datalist arrow in the Symbol field: the list button next to it replaces it
       (suggestions while typing still work) */
    #ed_sym::-webkit-calendar-picker-indicator { display: none !important; opacity: 0; }
    #ed_sym::-webkit-list-button { display: none !important; }`;
  document.head.appendChild(css);

  const JSON_FILE = 'symbols.json';
  let jsonNames = [];                                         // names from symbols.json (empty if there is no such file)

  // every symbol name we know: symbols.json + the datalist of gpx-map.js (built from its SYMBOLS list in buildForm(),
  // plus what plugins add with registerSymbol) + the symbols in the loaded layers
  function allSymbols() {
    const seen = new Map();
    const add = s => { s = String(s || '').trim(); if (s && !seen.has(s.toLowerCase())) seen.set(s.toLowerCase(), s); };
    jsonNames.forEach(add);
    const dl = document.getElementById('symList');
    if (dl) Array.from(dl.options).forEach(o => add(o.value));
    G.getFiles().forEach(f => (f.wpts || []).forEach(w => add(w.sym)));
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }

  // symbols from the loaded layers also go into the datalist, so typing suggests them too
  function syncDatalist() {
    const dl = document.getElementById('symList');
    if (!dl) return;
    const have = new Set(Array.from(dl.options).map(o => o.value.toLowerCase()));
    G.getFiles().forEach(f => (f.wpts || []).forEach(w => {
      const s = String(w.sym || '').trim();
      if (s && !have.has(s.toLowerCase())) { have.add(s.toLowerCase()); dl.appendChild(new Option(s)); }
    }));
  }

  function attach() {
    const inp = document.getElementById('ed_sym');
    if (!inp || document.getElementById('ed_symPick')) return !!inp;
    const row = document.createElement('div');
    row.className = 'sp-row';
    inp.parentNode.insertBefore(row, inp);
    row.appendChild(inp);
    const sel = document.createElement('select');
    sel.id = 'ed_symPick';
    sel.title = 'Choose a symbol';
    row.appendChild(sel);
    const fill = () => {
      sel.innerHTML = '';
      sel.add(new Option('', ''));                           // empty first row: the button shows only the arrow
      allSymbols().forEach(s => sel.add(new Option(s, s)));
      sel.value = '';
    };
    fill();
    sel.addEventListener('mousedown', fill);                  // always the current list
    sel.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown') fill(); });
    sel.addEventListener('change', () => {
      if (!sel.value) return;
      inp.value = sel.value;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      sel.value = '';
      inp.focus();
    });
    return true;
  }

  // the form is built by gpx-map.js at start-up; try again a few times if it is not there yet
  let tries = 0;
  (function wait() { if (!attach() && ++tries < 50) setTimeout(wait, 200); })();
  syncDatalist();
  if (G.onChange) G.onChange(syncDatalist);

  /* ---------- symbols.json ---------- */
  async function loadJson() {
    let data;
    try {
      const r = await fetch(JSON_FILE, { cache: 'no-cache' });
      if (!r.ok) return;                                      // no file: keep the built-in list
      data = await r.json();
    } catch (e) {
      if (location.protocol !== 'file:') console.warn('symbol-picker.js: ' + JSON_FILE + ' could not be read (' + e.message + '); the built-in list is used.');
      return;
    }
    const list = Array.isArray(data) ? data : (data && data.symbols);
    if (!Array.isArray(list)) { console.warn('symbol-picker.js: ' + JSON_FILE + ' has no "symbols" list.'); return; }
    const names = [];
    list.forEach(e => {
      const name = String(typeof e === 'string' ? e : (e && e.name) || '').trim();
      if (!name) return;
      names.push(name);
      const icon = e && typeof e === 'object' ? String(e.icon || '').trim().replace(/^fa-/, '') : '';
      // only when the icon is new or different (registerSymbol draws all layers again)
      const current = typeof window.iconName === 'function' ? window.iconName(name) : null;
      if (icon && G.registerSymbol && current !== icon) {
        try { G.registerSymbol(name, icon); } catch (err) { console.error(err); }
      } else {
        const dl = document.getElementById('symList');
        if (dl && !Array.from(dl.options).some(o => o.value.toLowerCase() === name.toLowerCase())) dl.appendChild(new Option(name));
      }
    });
    jsonNames = names;
  }
  loadJson();
  window.SymbolPicker = { symbols: allSymbols, reload: loadJson };
})();
