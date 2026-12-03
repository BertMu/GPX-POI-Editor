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
 * csv-import.js - imports CSV files as waypoints.
 *
 * Load it AFTER gpx-map.js:
 *   <script src="gpx-map.js"></script>
 *   <script src="csv-import.js"></script>
 *
 * Expected columns (same as the Google Sheets export):
 *   Latitude, Longitude, Elevation, Name, Description, Symbol,
 *   Street1, Street2, Postalcode, City, Country, Phone, Email  (+ optional Proximity)
 *
 * - Header row is recognised by name (case-insensitive, some Dutch/English aliases).
 *   Column order does not matter. Only Latitude and Longitude are required.
 * - Without a header row: if the third column is a number the default order above is assumed,
 *   otherwise the order is Latitude, Longitude, Name, Description, Symbol, ...
 * - Swapped coordinates: a "latitude" above 90 or below -90 is impossible, so the columns are swapped
 *   automatically. For a file without header (where both orders are possible) you are asked which
 *   order is correct. With a header row the header names are trusted.
 * - Delimiter (, ; or tab) is detected automatically. Quoted fields are supported.
 * - Decimal comma (52,1234) and a leading apostrophe (as written by the Sheets export) are accepted.
 * - UTF-8 and Windows-1252 files are both read correctly.
 */
(function () {
  'use strict';

  const G = window.GpxMap;
  if (!G || !G.registerFormat || !G.makeWpt) {
    console.error('csv-import.js: load gpx-map.js before it.');
    return;
  }

  const DEFAULT_ORDER = ['lat', 'lon', 'ele', 'name', 'desc', 'sym',
    'street1', 'street2', 'postal', 'city', 'country', 'phone', 'email'];

  const ALIASES = {
    lat:       ['latitude', 'lat', 'breedtegraad'],
    lon:       ['longitude', 'lon', 'lng', 'long', 'lengtegraad'],
    ele:       ['elevation', 'ele', 'altitude', 'hoogte'],
    name:      ['name', 'naam', 'title', 'titel'],
    desc:      ['description', 'desc', 'omschrijving', 'beschrijving', 'notes', 'comment'],
    sym:       ['symbol', 'sym', 'symbool', 'type'],
    street1:   ['street1', 'street', 'straat', 'address', 'adres'],
    street2:   ['street2', 'straat2'],
    postal:    ['postalcode', 'postal', 'postcode', 'zip', 'zipcode'],
    city:      ['city', 'plaats', 'stad', 'town'],
    country:   ['country', 'land'],
    phone:     ['phone', 'telefoon', 'tel', 'phonenumber'],
    email:     ['email', 'e-mail', 'mail'],
    proximity: ['proximity', 'nabijheid']
  };

  /* ---------- Decode: UTF-8, otherwise Windows-1252 ---------- */
  function decode(buf) {
    if (typeof buf === 'string') return buf.replace(/^\uFEFF/, '');
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { text = new TextDecoder('windows-1252').decode(buf); }
    return text.replace(/^\uFEFF/, '');
  }

  /* ---------- Delimiter detection (first line, outside quotes) ---------- */
  function detectDelimiter(text) {
    const counts = { ',': 0, ';': 0, '\t': 0 };
    let inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') inQ = !inQ;
      else if (!inQ) {
        if (c === '\n' || c === '\r') break;
        if (c in counts) counts[c]++;
      }
    }
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  }

  /* ---------- CSV parser (quotes, doubled quotes, newlines in fields) ---------- */
  function parseCsv(text, delim) {
    const rows = [];
    let row = [], field = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQ = false;
        } else field += c;
      } else if (c === '"') {
        inQ = true;
      } else if (c === delim) {
        row.push(field); field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(v => String(v).trim() !== ''));
  }

  const num = s => parseFloat(String(s == null ? '' : s).trim().replace(/^'/, '').replace(/\s+/g, '').replace(',', '.'));
  const norm = s => String(s).trim().toLowerCase().replace(/[\s_]+/g, '');

  /* ---------- Map header names to field keys ---------- */
  function mapHeader(row) {
    const idx = {};
    row.forEach((h, i) => {
      const n = norm(h);
      for (const key in ALIASES) {
        if (idx[key] === undefined && ALIASES[key].includes(n)) { idx[key] = i; break; }
      }
    });
    return idx;
  }

  function parse(buf, fileName) {
    const text = decode(buf);
    const rows = parseCsv(text, detectDelimiter(text));
    if (!rows.length) throw new Error('The CSV file is empty.');

    let idx = mapHeader(rows[0]);
    let start = 1;
    let headerless = false;
    if (idx.lat === undefined || idx.lon === undefined) {
      // No usable header: accept if the first row looks like data
      if (!isNaN(num(rows[0][0])) && !isNaN(num(rows[0][1]))) {
        headerless = true;
        start = 0;
        // Third column numeric -> elevation (Sheets layout); otherwise it is the name
        const order = isNaN(num(rows[0][2])) || String(rows[0][2]).trim() === ''
          ? ['lat', 'lon', 'name', 'desc', 'sym', 'street1', 'street2', 'postal', 'city', 'country', 'phone', 'email']
          : DEFAULT_ORDER;
        idx = {};
        order.forEach((k, i) => { idx[k] = i; });
      } else {
        throw new Error('CSV: columns "Latitude" and "Longitude" not found.');
      }
    }

    const get = (r, k) => idx[k] === undefined ? '' : String(r[idx[k]] == null ? '' : r[idx[k]]).trim();

    /* ---------- Check: are latitude and longitude swapped? ---------- */
    let latOut = 0, lonOut = 0, first = null;
    for (let i = start; i < rows.length; i++) {
      const a = num(get(rows[i], 'lat')), b = num(get(rows[i], 'lon'));
      if (isNaN(a) || isNaN(b)) continue;
      if (!first) first = [a, b];
      if (Math.abs(a) > 90) latOut++;
      if (Math.abs(b) > 90) lonOut++;
    }

    let swap = false;
    if (latOut > 0 && lonOut === 0) {
      // A "latitude" above 90 is impossible: the columns are certainly swapped
      swap = true;
      console.info('csv-import.js: latitude/longitude swapped automatically in ' + (fileName || 'CSV') + '.');
    } else if (headerless && first && latOut === 0 && lonOut === 0) {
      // Both interpretations are possible: ask the user
      swap = !window.confirm(
        'This CSV file has no header row, so the order of the coordinates is unknown.\n\n' +
        'The first point is now read as:\n' +
        '    Latitude  = ' + first[0] + '\n' +
        '    Longitude = ' + first[1] + '\n\n' +
        'OK = this is correct (latitude first)\n' +
        'Cancel = swap (longitude first, then latitude)');
    }

    const wpts = [];
    let skipped = 0;
    for (let i = start; i < rows.length; i++) {
      const r = rows[i];
      let lat = num(get(r, 'lat')), lon = num(get(r, 'lon'));
      if (swap) { const t = lat; lat = lon; lon = t; }
      if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) { skipped++; continue; }

      const prox = get(r, 'proximity');
      wpts.push(G.makeWpt({
        lat, lon,
        ele: num(get(r, 'ele')) || 0,
        name: get(r, 'name'),
        desc: get(r, 'desc'),
        sym: get(r, 'sym'),
        streets: [get(r, 'street1'), get(r, 'street2')].filter(Boolean),
        postal: get(r, 'postal'),
        city: get(r, 'city'),
        country: get(r, 'country'),
        phone: get(r, 'phone'),
        email: get(r, 'email'),
        proximity: prox !== '' && !isNaN(num(prox)) ? num(prox) : null
      }));
    }

    if (!wpts.length) throw new Error('CSV: no valid rows with coordinates found.');
    if (skipped) console.warn('csv-import.js: ' + skipped + ' row(s) skipped in ' + (fileName || 'CSV') + ' (invalid coordinates).');

    return { wpts, lines: [], routes: [] };
  }

  G.registerFormat({
    ext: 'csv',
    label: 'CSV',
    binary: true,     // we receive the raw ArrayBuffer and decode it ourselves
    parse
  });
})();
