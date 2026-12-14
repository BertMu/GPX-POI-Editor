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

/* ---------- Kaart ---------- */
var map = L.map('map', {
  center: [46.8, 11.5],
  zoom: 7,
  scrollWheelZoom: true,
  tap: false
});

/* ---------- Tile-lagen ---------- */
var outdoors = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
});


var cycle = L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <<a href="https://github.com/cyclosm/cyclosm-cartocss-style/releases" title="CyclOSM - Open Bicycle render">CyclOSM</a> | Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
});

var hot = L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, HOT'
});

var TopPlusOpen_Color = L.tileLayer('https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/{z}/{y}/{x}.png', {
  maxZoom: 18,
  attribution: 'Map data: &copy; <a href="https://www.govdata.de/dl-de/by-2-0">dl-de/by-2-0</a>'
});

var satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 19,
  attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
});

var light = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, &copy; <a href="https://carto.com/attribution">CARTO</a>'
});

var topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
  maxZoom: 17,
  attribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)'
});


    // =====================================
    // OVERLAY-KAARTEN: WAYMARKED TRAILS
    // =====================================

    var hikingTrails = L.tileLayer(
      'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '© Waymarked Trails'
      }
    );

    var cyclingTrails = L.tileLayer(
      'https://tile.waymarkedtrails.org/cycling/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '© Waymarked Trails'
      }
    );

  // Basiskaarten: er kan steeds maar één tegelijk actief zijn.
var baseMaps = {
  "OpenStreetMap": outdoors,
  "CycleOSM": cycle,
  "Humanitarian (HOT)": hot,
  "TopPlusOpen Color": TopPlusOpen_Color,
  "Topografisch (OpenTopoMap)": topo,
  "Satellite": satellite
};

    // Overlays: meerdere lagen kunnen tegelijk actief zijn.
    var overlayMaps = {
      "Waymarked Trails - wandelen": hikingTrails,
      "Waymarked Trails - fietsen": cyclingTrails
    };

outdoors.addTo(map);   // standaardlaag
L.control.layers(baseMaps, overlayMaps, {
  position: 'topleft',
  collapsed: true
}).addTo(map);


/* ---------- GPX-logica ---------- */
const COLORS = ['#d93025', '#1a73e8', '#188038', '#e37400', '#9334e6', '#00838f'];
const KEY = 'gpxMapFiles';
let files = [];            // [{name, color, wpts:[], lines:[[[lat,lon],...]], group}]

// Kleur voor een nieuwe laag: de eerste kleur uit COLORS die nog door geen enkele laag
// wordt gebruikt, zodat twee geladen tracks niet snel dezelfde kleur krijgen.
function nextColor() {
  const used = new Set(files.map(f => String(f.color || '').toLowerCase()));
  return COLORS.find(c => !used.has(c.toLowerCase())) || COLORS[files.length % COLORS.length];
}
const changeHooks = [];    // functions from plugins, called whenever the file list changes
const waypointAddHooks = [];

function notifyWaypointsAdded(wpts, source) {
  waypointAddHooks.forEach(fn => {
    try {
      fn(wpts, source);
    } catch (e) {
      console.error('Waypoint color add-on:', e);
    }
  });
}

const $ = id => document.getElementById(id);
const msg = t => { $('msg').textContent = t || ''; };

/* ---------- Awesome markers: icoon per symbool, kleur per bestand ---------- */
const AWESOME_COLORS = ['red', 'blue', 'green', 'orange', 'purple', 'cadetblue'];   // zelfde volgorde als COLORS
const DEFAULT_ICON = 'map-marker';
// [Symboolnaam in GPX (<sym>), Font Awesome 4-icoon] - hier kun je zelf regels bijvoegen
const SYMBOLS = [
  ['Hotel', 'bed'], ['Lodging', 'bed'], ['Restaurant', 'cutlery'], ['Bar', 'beer'], ['Cafe', 'coffee'],
  ['Campground', 'tent'], ['Summit', 'mountain'], ['Scenic Area', 'camera'], ['Parking Area', 'square-parking'],
  ['Gas Station', 'gas-pump'], ['Information', 'info'], ['Shopping Center', 'shopping-cart'], ['Convenience Store', 'shopping-cart'],
  ['Museum', 'university'], ['Bike Trail', 'bicycle'], ['Bicycle', 'bicycle'], ['Motorcycle', 'motorcycle'],
  ['Waterfall', 'droplet'], ['Flag', 'flag'], ['Flag, Red', 'flag'], ['Flag, Green', 'flag'], ['Flag, Blue', 'flag'],
  ['Pin', 'map-pin'], ['Monument', 'monument'],['City', 'city'], ['Car Repair', 'wrench'], ['RV Park', 'caravan'],
  ['Castle', 'chess-rook'], ['Cemetery', 'cross'], ['memorial', 'landmark'], ['Restroom', 'restroom'], ['Military', 'person-rifle'],
  ['Skiing Area', 'person-skiing'], ['Park', 'tree'], ['City', 'city'], ['Building', 'building'], ['Toll Booth', 'person-booth'],
  ['Pizza', 'pizza-slice'], ['Church', 'church'], ['Lake', 'water'], ['Bank', 'euro']
];
const SYMBOL_ICON = {};
SYMBOLS.forEach(([n, i]) => { SYMBOL_ICON[n.toLowerCase()] = i; });

function iconName(sym) { return SYMBOL_ICON[String(sym || '').trim().toLowerCase()] || DEFAULT_ICON; }
// Kleuren die de plug-in kent: [waarde, label in de zijbalk]
const PIN_COLORS = [
  ['red', 'Red'], ['darkred', 'Darkred'], ['lightred', 'Lightred'], ['orange', 'Orange'], ['beige', 'Beige'],
  ['green', 'Green'], ['darkgreen', 'Darkgreen'], ['lightgreen', 'Lightgreen'],
  ['blue', 'Blue'], ['darkblue', 'Darkblue'], ['lightblue', 'Lightblue'], ['cadetblue', 'Cadetblue'],
  ['purple', 'Purple'], ['darkpurple', 'Darkpurple'], ['pink', 'Pink'],
  ['white', 'White'], ['lightgray', 'Lightgray'], ['gray', 'Gray'], ['black', 'Black']
];

// CSS-kleuren voor de handmatige pin-kleurkeuze.
// De ARGB-waarde wordt als leidende kleur in de GPX opgeslagen.
const PIN_COLOR_HEX = {
  red: '#CB2B3E', darkred: '#8B0000', lightred: '#FF6666',
  orange: '#F69730', beige: '#F5DEB3',
  green: '#2AAD27', darkgreen: '#006400', lightgreen: '#9ACD32',
  blue: '#2A81CB', darkblue: '#00008B', lightblue: '#ADD8E6',
  cadetblue: '#5F9EA0', purple: '#9C2BCB', darkpurple: '#4B0082',
  pink: '#FF69B4', white: '#FFFFFF', lightgray: '#D3D3D3',
  gray: '#808080', black: '#222222'
};

function cssColorToArgb(css) {
  const match = String(css || '').trim().match(/^#?([0-9a-f]{6})$/i);
  return match ? '#FF' + match[1].toUpperCase() : '';
}

function markerColor(f, w) {
  if (w && w.color && PIN_COLORS.some(c => c[0] === w.color)) return w.color;   // eigen kleur van het punt
  const i = COLORS.indexOf(f.color);                                            // anders kleur van het bestand
  if (i >= 0) return AWESOME_COLORS[i];
  return paletteNameForCss(f.color) || AWESOME_COLORS[1];                       // laagkleur uit het pin-palet
}

// Willekeurige GPX-kleuren kunnen niet als markerColor aan AwesomeMarkers
// worden doorgegeven. Gebruik daarvoor een eigen Leaflet divIcon.
function ensureCustomMarkerStyles() {
  if (document.getElementById('gpx-custom-marker-styles')) return;

  const style = document.createElement('style');
  style.id = 'gpx-custom-marker-styles';
  style.textContent = `
    .gpx-custom-marker {
      width: 32px;
      height: 42px;
      box-sizing: border-box;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      clip-path: polygon(50% 100%, 7% 45%, 1% 34%, 0 23%, 3% 13%, 11% 5%, 22% 1%, 50% 0, 78% 1%, 89% 5%, 97% 13%, 100% 23%, 99% 34%, 93% 45%);
      filter: drop-shadow(0 1px 2px rgba(0,0,0,.55));
    }
    .gpx-custom-marker i {
      display: block;
      margin-top: 8px;
      color: #fff;
      font-size: 14px;
      line-height: 20px;
      text-align: center;
      text-shadow: 0 1px 1px rgba(0,0,0,.45);
    }
  `;
  document.head.appendChild(style);
}

// Naam van het palet-kleur waarvan de CSS-kleur gelijk is aan de gegeven kleur ('' als er geen is)
function paletteNameForCss(css) {
  const c = String(css || '').trim().toLowerCase();
  return Object.keys(PIN_COLOR_HEX).find(k => PIN_COLOR_HEX[k].toLowerCase() === c) || '';
}

function makeIcon(f, w) {
  let customCss = w && (w.colorCss || w.gpxColorCss);

  // Punt zonder eigen kleur in een laag met een zelfgekozen (vrije) kleur:
  // de marker krijgt dan dezelfde kleur als de track.
  const ownColor = w && w.color && PIN_COLORS.some(c => c[0] === w.color);
  if (!customCss && !ownColor && f && f.color &&
      COLORS.indexOf(f.color) < 0 && !paletteNameForCss(f.color)) {
    customCss = f.color;
  }

  // Een kleur uit het palet (ook als die uit een GPX-bestand komt) gebruikt dezelfde
  // marker-vorm als alle andere punten. Alleen echt vreemde kleuren krijgen een eigen icoon.
  const paletteColor = w && (
    (w.color && PIN_COLORS.some(c => c[0] === w.color)) ? w.color : paletteNameForCss(customCss)
  );

  if (customCss && !paletteColor) {
    ensureCustomMarkerStyles();
    return L.divIcon({
      className: 'gpx-custom-marker-wrapper',
      html: '<div class="gpx-custom-marker" style="background-color:' +
        customCss + '"><i class="fa fa-' + iconName(w.sym) + '"></i></div>',
      iconSize: [32, 42],
      iconAnchor: [16, 41],
      popupAnchor: [0, -38],
      tooltipAnchor: [1, -34]
    });
  }

  return L.AwesomeMarkers.icon({
    icon: iconName(w.sym), prefix: 'fa',
    markerColor: paletteColor || markerColor(f, w), iconColor: 'white',
    tooltipAnchor: [1, -34]
  });
}

/* Legenda: welke symbolen staan er op de kaart */
const legend = L.control({ position: 'bottomleft' });
ensureButtonStyles();
legend.onAdd = function () { return L.DomUtil.create('div', 'sym-legend'); };
legend.addTo(map);

function updateLegend() {
  const el = legend.getContainer();
  const counts = {};
  files.forEach(f => f.wpts.forEach(w => { const s = (w.sym || '').trim(); counts[s] = (counts[s] || 0) + 1; }));
  const keys = Object.keys(counts).sort();
  el.innerHTML = '';
  el.style.display = keys.length ? '' : 'none';
  if (!keys.length) return;
  const t = document.createElement('b');
  t.textContent = 'Symbols';
  el.appendChild(t);
  keys.forEach(k => {
    const row = document.createElement('div');
    const i = document.createElement('i');
    i.className = 'fa fa-' + iconName(k);
    row.append(i, ' ' + (k || 'No symbol') + ' (' + counts[k] + ')');
    el.appendChild(row);
  });

  const tools = document.createElement('div');
  tools.style.marginTop = '7px';
  const renameButton = makeButton('exchange', 'Search / replace symbols');
  renameButton.addEventListener('click', openSymbolRename);
  tools.appendChild(renameButton);
  el.appendChild(tools);
}


/* ---------- Symbolen zoeken en batchgewijs hernoemen ---------- */
function getSymbolCounts() {
  const counts = {};
  files.forEach(f => (f.wpts || []).forEach(w => {
    const symbol = String(w.sym || '').trim();
    counts[symbol] = (counts[symbol] || 0) + 1;
  }));
  return counts;
}

function openSymbolRename() {
  if (!Object.keys(getSymbolCounts()).length) return;
  if (document.getElementById('symbolRenameOverlay')) return;

  const overlay = document.createElement('div');
  overlay.id = 'symbolRenameOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:3000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:15px;';

  const box = document.createElement('div');
  box.style.cssText = 'background:#fff;color:#222;width:min(420px,100%);padding:18px;border-radius:8px;box-shadow:0 4px 20px rgba(0,0,0,.3);font:14px Arial,sans-serif;';

  const heading = document.createElement('h3');
  heading.textContent = 'Search and replace waypoint symbols';
  heading.style.margin = '0 0 14px';
  box.appendChild(heading);

  const makeField = (labelText, id, placeholder) => {
    const label = document.createElement('label');
    label.textContent = labelText;
    label.style.cssText = 'display:block;font-weight:bold;margin:10px 0 5px;';
    const input = document.createElement('input');
    input.id = id;
    input.type = 'text';
    input.placeholder = placeholder;
    input.autocomplete = 'off';
    input.style.cssText = 'box-sizing:border-box;width:100%;padding:8px;border:1px solid #aaa;border-radius:4px;';
    box.append(label, input);
    return input;
  };

  const from = makeField('Current symbol name', 'symbolRenameFrom', 'e.g., Bar');
  const to = makeField('New symbol name', 'symbolRenameTo', 'e.g., Cafe');
  const list = document.createElement('datalist');
  list.id = 'symbolRenameOptions';
  Object.keys(getSymbolCounts()).sort((a,b) => a.localeCompare(b, undefined, {sensitivity:'base'})).forEach(name => {
    if (name) list.appendChild(new Option(name));
  });
  from.setAttribute('list', list.id);
  to.setAttribute('list', 'symList');
  box.appendChild(list);

  const status = document.createElement('div');
  status.setAttribute('aria-live', 'polite');
  status.style.cssText = 'margin:12px 0;color:#444;min-height:18px;';
  const updateCount = () => {
    const query = from.value.trim().toLocaleLowerCase();
    if (!query) { status.textContent = 'Pick or type the current symbol name.'; return; }
    const count = Object.entries(getSymbolCounts()).reduce((sum, entry) =>
      sum + (entry[0].toLocaleLowerCase() === query ? entry[1] : 0), 0);
    status.textContent = count + ' waypoint(s) found with exactly this symbol name.';
  };
  from.addEventListener('input', updateCount);

  const buttons = document.createElement('div');
  buttons.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;margin-top:14px;';
  const cancel = makeButton('times', 'Cancel');
  const apply = makeButton('check', 'Replace', { cls: 'pp-primary' });
  const close = () => overlay.remove();
  cancel.addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  apply.addEventListener('click', () => {
    const oldName = from.value.trim();
    const newName = to.value.trim();
    if (!oldName) { status.textContent = 'Please enter the current symbol name.'; return; }
    if (!newName) { status.textContent = 'Please enter the new symbol name.'; return; }
    if (oldName.toLocaleLowerCase() === newName.toLocaleLowerCase()) {
      status.textContent = 'The old and new symbol names are the same.'; return;
    }

    let changed = 0;
    files.forEach(f => (f.wpts || []).forEach(w => {
      if (String(w.sym || '').trim().toLocaleLowerCase() === oldName.toLocaleLowerCase()) {
        w.sym = newName;
        changed++;
      }
    }));

    if (!changed) { status.textContent = 'No waypoints found with this symbol name.'; return; }

    // Registreer een nieuw symbool zodat de editor-suggesties en kaarticonen
    // dezelfde naam kennen. Een bestaand symbool behoudt zijn eigen icoon.
    if (!SYMBOL_ICON[newName.toLocaleLowerCase()]) registerSymbol(newName, DEFAULT_ICON);
    files.forEach(draw);
    renderList();
    save();
    if (selected) fillForm(selected.w);
    close();
    msg(changed + ' waypoint(s) changed: ' + oldName + ' → ' + newName + '.');
  });

  buttons.append(cancel, apply);
  box.append(status, buttons);
  overlay.appendChild(box);
  document.body.appendChild(overlay);
  updateCount();
  from.focus();
}


/* ---------- Inlezen en parsen ---------- */
function decodeXml(buffer) {
  const head = new TextDecoder('windows-1252').decode(buffer.slice(0, 200));
  const m = head.match(/encoding=["']([^"']+)["']/i);
  let text;
  try { text = new TextDecoder(m ? m[1].toLowerCase() : 'utf-8').decode(buffer); }
  catch (e) { text = new TextDecoder('utf-8').decode(buffer); }
  return text.replace(/^\uFEFF/, '');
}

function childText(el, name) {
  for (const c of el.children) if (c.localName === name) return c.textContent.trim();
  return '';
}
function descendants(el, name) {
  return Array.from(el.getElementsByTagName('*')).filter(e => e.localName === name);
}

// Lees de niet-standaard xsi:gpx-kleurconventie die in sommige GPX-bestanden
// wordt gebruikt. Acht cijfers worden geïnterpreteerd als #AARRGGBB.
function readGpxWaypointColor(wpt) {
  const XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance';
  const gpxNodes = Array.from(wpt.getElementsByTagNameNS(XSI_NS, 'gpx'));

  for (const gpxNode of gpxNodes) {
    const colorNode = Array.from(gpxNode.children)
      .find(node => node.localName === 'color');
    if (!colorNode) continue;

    const raw = colorNode.textContent.trim().toUpperCase();
    let match = raw.match(/^#?([0-9A-F]{6})$/);
    if (match) {
      return { raw: '#' + match[1], css: '#' + match[1] };
    }

    match = raw.match(/^#?([0-9A-F]{8})$/);
    if (match) {
      const value = match[1];
      const alpha = parseInt(value.slice(0, 2), 16) / 255;
      const red = parseInt(value.slice(2, 4), 16);
      const green = parseInt(value.slice(4, 6), 16);
      const blue = parseInt(value.slice(6, 8), 16);
      const css = alpha >= 1
        ? '#' + value.slice(2, 8)
        : 'rgba(' + red + ',' + green + ',' + blue + ',' +
          Number(alpha.toFixed(3)) + ')';
      return { raw: '#' + value, css };
    }
  }

  return { raw: '', css: '' };
}

function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('This is no valid GPX-file.');
  }

  const first = (el, n) =>
    descendants(el, n)[0]?.textContent.trim() || '';

  // Waypoints
  const wpts = Array.from(doc.getElementsByTagName('wpt')).map(w => {
    const streets = descendants(w, 'StreetAddress')
      .map(e => e.textContent.trim())
      .filter(Boolean);

    const postal = first(w, 'PostalCode');
    const city = first(w, 'City');
    const country = first(w, 'Country');

    const addr = [
      streets.join(', '),
      [postal, city].filter(Boolean).join(' '),
      country
    ].filter(Boolean).join(', ');

    const proximityText = first(w, 'Proximity');
    const gpxColor = readGpxWaypointColor(w);

    return {
      lat: parseFloat(w.getAttribute('lat')),
      lon: parseFloat(w.getAttribute('lon')),
      ele: parseFloat(childText(w, 'ele')) || 0,
      name: childText(w, 'name'),
      desc: childText(w, 'desc'),
      sym: childText(w, 'sym'),

      streets,
      postal,
      city,
      country,

      phone: first(w, 'PhoneNumber'),
      email: first(w, 'Email'),
      addr,

      // Kleur uit de xsi:gpx-extensie (indien aanwezig)
      gpxColor: gpxColor.raw,
      gpxColorCss: gpxColor.css,

      // Garmin waypoint extensions
      displayMode: first(w, 'DisplayMode'),
      proximity: proximityText !== ''
        ? Number(proximityText)
        : null
    };
  }).filter(w => !isNaN(w.lat) && !isNaN(w.lon));

  // Coördinaten omzetten
  // [lat, lon] or, when the point has an <ele>, [lat, lon, ele] (Leaflet reads the 3rd value as altitude)
  const pts = els => els.map(p => {
    const pt = [parseFloat(p.getAttribute('lat')), parseFloat(p.getAttribute('lon'))];
    const ele = parseFloat(childText(p, 'ele'));
    if (Number.isFinite(ele)) pt.push(ele);
    return pt;
  }).filter(p => !isNaN(p[0]) && !isNaN(p[1]));

  // Tracks
  const lines = [];

  Array.from(doc.getElementsByTagName('trkseg')).forEach(seg => {
    const l = pts(Array.from(seg.getElementsByTagName('trkpt')));
    if (l.length > 1) lines.push(l);
  });

  // Routes met afzonderlijke routepunten
  const routes = [];

  Array.from(doc.getElementsByTagName('rte')).forEach(r => {
    const route = {
      name: childText(r, 'name'),
      points: []
    };

    Array.from(r.children)
      .filter(e => e.localName === 'rtept')
      .forEach(p => {
        const lat = parseFloat(p.getAttribute('lat'));
        const lon = parseFloat(p.getAttribute('lon'));

        if (isNaN(lat) || isNaN(lon)) return;

        const hasViaPoint = descendants(p, 'ViaPoint').length > 0;
        const hasShapingPoint = descendants(p, 'ShapingPoint').length > 0;

        let pointType = '';

        if (hasViaPoint) {
          pointType = 'ViaPoint';
        } else if (hasShapingPoint) {
          pointType = 'ShapingPoint';
        }

        route.points.push({
          lat,
          lon,
          ele: parseFloat(childText(p, 'ele')) || 0,
          name: childText(p, 'name'),
          desc: childText(p, 'desc'),
          type: childText(p, 'type'),
          pointType,
          viaPoint: hasViaPoint,
          shapingPoint: hasShapingPoint
        });
      });

    if (route.points.length) {
      routes.push(route);
    }
  });

  if (!wpts.length && !lines.length && !routes.length) {
    throw new Error('No waypoints, tracks or routes found.');
  }

  return { wpts, lines, routes };
}

/* ---------- Tekenen ---------- */
function popupHtml(w, sourceFile) {
  const div = document.createElement('div');

  const add = (tag, text) => {
    if (text === undefined || text === null || text === '') return;

    const e = document.createElement(tag);
    e.textContent = text;
    div.appendChild(e);
  };

  add('b', w.name);
  add('div', w.desc);
  add('small', w.addr);

  if (w.displayMode) {
    add('div', 'Display mode: ' + w.displayMode);
  }

  if (w.proximity !== undefined && w.proximity !== null) {
    add('div', 'Proximity: ' + w.proximity + ' m');
  }

  if (w.pointType) {
    add('div', 'Route point: ' + w.pointType);
  }

  // Compacte actieknoppen (Copy / Move) alleen voor gewone POI's
  if (sourceFile && sourceFile.wpts.includes(w)) {
    ensurePopupStyles();

    const bar = document.createElement('div');
    bar.className = 'pp-actions';

    const addAction = (icon, label, title, handler, extraClass) => {
      const btn = makeButton(icon, label, { cls: extraClass, title });
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        handler();
      });
      bar.appendChild(btn);
    };

    addAction('pencil', 'Edit', 'Edit this POI', () => {
      map.closePopup();
      if (!editMode) setEdit(true);          // open the edit sidebar
      selectPoint(sourceFile, w);
    });
    addAction('clone', 'Copy', 'Copy to layer…', () => showCopyDialog(sourceFile, w));
    addAction('arrows', 'Move', 'Move POI', () => startPopupMove(sourceFile, w));
    addAction('trash', 'Delete', 'Delete this POI', () => {
      if (!confirm('Delete this point?')) return;
      if (!files.includes(sourceFile) || !sourceFile.wpts.includes(w)) return;
      map.closePopup();
      if (selected && selected.w === w) deselect();
      sourceFile.wpts.splice(sourceFile.wpts.indexOf(w), 1);
      draw(sourceFile);
      renderList();
      save();
    }, 'pp-del');

    div.appendChild(bar);
  }
  return div;
}

// Eén gedeelde knopstijl voor de hele applicatie (popup, paneel, editor, dashboard, plugins).
// Klassen: pp-btn (basis) + pp-primary (hoofdactie) / pp-del (verwijderen) / pp-icon (alleen icoon) / on (actief).
// Iconen: Font Awesome  <i class="fa fa-NAAM"></i>  (namen uit FA 4.7, werken ook met FA 6 + v4-shims).
function ensureButtonStyles() {
  if (document.getElementById('gpx-popup-styles')) return;
  const style = document.createElement('style');
  style.id = 'gpx-popup-styles';
  style.textContent = `
    .pp-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; padding-top: 8px; border-top: 1px solid #e3e7eb; }
    .pp-actions .pp-del { margin-left: auto; }
    .pp-btn, #panel button.pp-btn, #editor button.pp-btn, #dashView button.pp-btn, #list button.pp-btn, dialog button.pp-btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 3px 9px;
      font: 12px/1.5 Arial, Helvetica, sans-serif; color: #333; background: #fff;
      border: 1px solid #d0d5dc; border-radius: 5px; cursor: pointer; text-decoration: none; white-space: nowrap; }
    .pp-btn:hover, #panel button.pp-btn:hover, #editor button.pp-btn:hover, #dashView button.pp-btn:hover,
    #list button.pp-btn:hover, dialog button.pp-btn:hover { background: #eef3fb; border-color: #1a73e8; }
    .pp-btn i { color: #1a73e8; font-size: 12px; }
    .pp-btn[hidden], #panel button.pp-btn[hidden], #editor button.pp-btn[hidden], #dashView button.pp-btn[hidden] { display: none !important; }
    .pp-btn[disabled] { opacity: .5; cursor: default; }
    .pp-btn.pp-icon, #panel button.pp-btn.pp-icon, #editor button.pp-btn.pp-icon, #dashView button.pp-btn.pp-icon,
    #list button.pp-btn.pp-icon, dialog button.pp-btn.pp-icon { padding: 3px 7px; }
    /* hoofdactie */
    .pp-btn.pp-primary, #panel button.pp-btn.pp-primary, #editor button.pp-btn.pp-primary, #dashView button.pp-btn.pp-primary,
    dialog button.pp-btn.pp-primary { background: #1a73e8; border-color: #1a73e8; color: #fff; }
    .pp-btn.pp-primary i { color: #fff; }
    .pp-btn.pp-primary:hover, #panel button.pp-btn.pp-primary:hover, #editor button.pp-btn.pp-primary:hover,
    #dashView button.pp-btn.pp-primary:hover, dialog button.pp-btn.pp-primary:hover { background: #1765cc; border-color: #1765cc; }
    /* actief (Edit / Route open) */
    .pp-btn.on, .edit-toggle.pp-btn.on { background: #1a73e8; border-color: #1a73e8; color: #fff; }
    .pp-btn.on i { color: #fff; }
    /* verwijderen */
    .pp-del, #panel button.pp-del, #editor button.pp-del, #dashView button.pp-del, #list button.pp-del { color: #b3261e; border-color: #e3b8b4; }
    .pp-del i { color: #b3261e; }
    .pp-del:hover, #panel button.pp-del:hover, #editor button.pp-del:hover, #dashView button.pp-del:hover,
    #list button.pp-del:hover { background: #fdecea; border-color: #b3261e; }
    /* knoppen op de kaart (Edit / Route) */
    .edit-toggle.pp-btn { padding: 5px 10px; box-shadow: 0 1px 5px rgba(0,0,0,.4); }`;
  document.head.appendChild(style);
}
const ensurePopupStyles = ensureButtonStyles;
// Hulpfunctie voor plugins: window.GpxMap.button('pencil','Edit',{cls:'pp-primary',title:'…'})
function makeButton(icon, label, opts) {
  opts = opts || {};
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pp-btn' + (opts.cls ? ' ' + opts.cls : '') + (label ? '' : ' pp-icon');
  if (opts.title) b.title = opts.title;
  if (icon) { const i = document.createElement('i'); i.className = 'fa fa-' + icon; b.appendChild(i); }
  if (label) b.appendChild(document.createTextNode(label));
  return b;
}

/* =====================================================
   ADD-ON: POI VERPLAATSEN BINNEN DE BESTAANDE LAAG
   ===================================================== */

let movingPoi = null;

function startPopupMove(sourceFile, waypoint) {

  if (!files.includes(sourceFile) ||
      !sourceFile.wpts.includes(waypoint)) {
    msg('POI not found.');
    return;
  }

  movingPoi = {
    file: sourceFile,
    waypoint: waypoint
  };

  setAction('movePoi');

  msg(
    'click on the map for a new position. ' +
    '(Esc = cancel)'
  );

  // Sluit de popup zodat deze de kaart niet bedekt
  map.closePopup();
}

/* =====================================================
   ADD-ON: POI KOPIËREN NAAR EEN ANDERE LAAG
   ===================================================== */

// Toon popup waarin de gebruiker de doellaag kiest
function showCopyDialog(sourceFile, sourceWaypoint) {

  const dialog = document.createElement('dialog');

  dialog.style.cssText =
    'border:1px solid #aaa;border-radius:8px;' +
    'padding:20px;min-width:400px;max-width:90%;' +
    'box-shadow:0 4px 20px rgba(0,0,0,.25);';

  // Titel
  const title = document.createElement('h3');
  title.textContent = 'Copy POI';
  title.style.marginTop = '0';

  // Naam van de POI
  // Naam van de POI + de laag waar hij vandaan komt
  const info = document.createElement('p');
  const poiName = document.createElement('b');
  poiName.textContent = sourceWaypoint.name || 'Nameless POI';
  const from = document.createElement('span');
  from.style.cssText = 'color:#555;margin-left:6px;';
  const dot = document.createElement('span');
  dot.style.cssText = 'display:inline-block;width:10px;height:10px;border-radius:50%;margin:0 4px 0 6px;vertical-align:baseline;' +
    'background:' + ((sourceFile && sourceFile.color) || '#888');
  const srcName = document.createElement('span');
  srcName.textContent = (sourceFile && sourceFile.name) || '?';
  from.append('from layer', dot, srcName);
  info.append(poiName, from);

  // Label
  const label = document.createElement('label');
  label.textContent = 'To layer:';
  label.style.display = 'block';
  label.style.marginBottom = '6px';

  // Selectie
  const select = document.createElement('select');
  select.style.cssText =
    'width:100%;padding:8px;margin-bottom:15px;';

  // Bestaande lagen, behalve de bronlaag
  files.forEach((f, i) => {
    if (f === sourceFile) return;

    select.add(new Option(f.name, String(i)));
  });

  // Optie om een nieuwe laag te maken
  select.add(new Option('＋ Make new layer', 'new'));

  // Knoppen
  const buttons = document.createElement('div');
  buttons.style.cssText =
    'display:flex;justify-content:flex-end;gap:8px;';

  const cancel = makeButton('times', 'Cancel');
  const confirm = makeButton('clone', 'Copy', { cls: 'pp-primary' });

  buttons.append(cancel, confirm);

  dialog.append(title, info, label, select, buttons);
  document.body.appendChild(dialog);

  cancel.addEventListener('click', () => dialog.close());

  confirm.addEventListener('click', () => {

    if (select.value === 'new') {

      const defaultName =
        sourceFile.name.replace(/\.[^.]+$/, '') + '_Copy.gpx';

      const newName = prompt(
        'Name of the new layer:',
        defaultName
      );

      if (newName === null) return;

      if (!newName.trim()) {
        alert('Please enter a name for the new layer.');
        return;
      }

      copyWaypointToNewLayer(
        sourceFile,
        sourceWaypoint,
        newName.trim()
      );

    

    } else {

      const targetFile = files[Number(select.value)];

      if (!targetFile || targetFile === sourceFile) {
        alert('Invalid target layer.');
        return;
      }

      copyWaypointToLayer(
        sourceFile,
        sourceWaypoint,
        targetFile
      );
    }

    dialog.close();
  });

  dialog.addEventListener('close', () => dialog.remove());

  dialog.addEventListener('click', e => {
    if (e.target === dialog) dialog.close();
  });

  dialog.showModal();
}


// Maak een onafhankelijke kopie van een POI
function cloneWaypoint(w) {

  // JSON-kopie neemt ook alle aanvullende eigenschappen mee,
  // waaronder Garmin DisplayMode en Proximity.
  return JSON.parse(JSON.stringify(w));
}


// Kopieer naar een bestaande laag
function copyWaypointToLayer(sourceFile, sourceWaypoint, targetFile) {

  if (!files.includes(sourceFile) || !files.includes(targetFile)) {
    return;
  }

  if (sourceFile === targetFile) {
    alert('Choose a different layer than the source layer.');
    return;
  }

  const copy = cloneWaypoint(sourceWaypoint);

  targetFile.wpts.push(copy);

  // Doellaag opnieuw tekenen
  draw(targetFile);

  // Lijst, legenda en opslag bijwerken
  renderList();
  save();

  msg('POI gekopieerd naar: ' + targetFile.name);
}


// Kopieer naar een nieuwe laag
function copyWaypointToNewLayer(sourceFile, sourceWaypoint, newName) {

  const copy = cloneWaypoint(sourceWaypoint);

  const newFile = {
    name: newName,
    color: nextColor(),
    wpts: [copy],
    lines: [],
    routes: [],
    group: null
  };

  files.push(newFile);

  draw(newFile);
  renderList();
  save();

  msg('New Layer added: ' + newName);
}



function draw(f) {
  if (f.group) f.group.remove();

  f.group = L.featureGroup();
  if (!f.hidden) f.group.addTo(map);      // hidden layers stay off the map after a redraw

  // Tracks
  (f.lines || []).forEach(l => {
    L.polyline(l, {
      color: f.color,
      weight: 4,
      opacity: .85
    }).addTo(f.group);
  });

  // Waypoints
  (f.wpts || []).forEach(w => {
    const m = L.marker([w.lat, w.lon], {
      icon: makeIcon(f, w)
    })
      .bindPopup(() => popupHtml(w, f), {
        minWidth: 200,
        maxWidth: 520,
        autoPan: true     })
      .bindTooltip(() => w.name || '', {
        direction: 'top'
      })
      .addTo(f.group);

    m.on('click', e => {
      if (handleMultiSelectClick(e, f, w, m)) return;    // selectiemodus of Ctrl+klik
      if (editMode) {
        m.closePopup();
        selectPoint(f, w);
      }
    });
  });

  // Routes
  (f.routes || []).forEach(route => {
    const routeCoords = route.points.map(p => [p.lat, p.lon]);

    // Route als stippellijn
    if (routeCoords.length > 1) {
      L.polyline(routeCoords, {
        color: f.color,
        weight: 4,
        opacity: .9,
        dashArray: '8, 6'
      }).addTo(f.group);
    }

    // Afzonderlijke routepunten
    route.points.forEach(p => {
      let radius = 4;
      let fillColor = f.color;

      if (p.viaPoint) {
        radius = 8;
        fillColor = '#d93025';
      } else if (p.shapingPoint) {
        radius = 4;
        fillColor = '#1a73e8';
      }

      const marker = L.circleMarker([p.lat, p.lon], {
        radius: radius,
        color: '#ffffff',
        weight: 2,
        fillColor: fillColor,
        fillOpacity: 1
      });

      marker
        .bindPopup(() => popupHtml(p), {
          minWidth: 200,
          maxWidth: 520,
          autoPan: true
        })
        .bindTooltip(() => p.name || p.pointType || '', {
          direction: 'top'
        })
        .addTo(f.group);

      // In de bewerkmodus kan een routepunt (via / shaping) net als een POI worden bewerkt
      marker.on('click', () => {
        if (editMode) {
          marker.closePopup();
          selectPoint(f, p);
        }
      });
    });
  });
}

function renderList() {
  const ul = $('list');
  ul.innerHTML = '';
  files.forEach((f, i) => {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'lc';
    dot.style.background = f.color;
    dot.title = 'Change the colour of this layer';
    dot.tabIndex = 0;
    dot.onclick = e => { e.stopPropagation(); openLayerColorPicker(f, dot); };
    dot.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLayerColorPicker(f, dot); } };
    const nm = document.createElement('span');
    nm.className = 'nm'; nm.textContent = f.name; nm.title = f.name;
    const ct = document.createElement('span');
   ct.className = 'ct';

    const routePointCount = (f.routes || [])
      .reduce((sum, route) => sum + route.points.length, 0);

    ct.textContent =
      f.wpts.length + ' waypoints' +
      (routePointCount ? ', ' + routePointCount + ' routepoints' : '') +
      (f.lines.length ? ', ' + f.lines.length + ' tracks' : '');
    const rm = makeButton('times', '', { cls: 'rm pp-del', title: 'Remove' });
    rm.onclick = () => { if (selected && selected.f === f) deselect(); f.group && f.group.remove(); files.splice(i, 1); renderList(); save(); };
    nm.onclick = () => f.group && map.fitBounds(f.group.getBounds().pad(.1));
    nm.style.cursor = 'pointer';
    li.classList.toggle('off', !!f.hidden);

    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.className = 'lv'; cb.checked = !f.hidden;
    cb.title = 'Show / hide this layer';
    cb.onchange = () => { setLayerVisible(f, cb.checked); li.classList.toggle('off', !cb.checked); save(); };

    const zm = makeButton('crosshairs', '', { cls: 'zm', title: 'Zoom to this layer' });
    zm.onclick = () => {
      if (!f.group) return;
      if (f.hidden) { setLayerVisible(f, true); cb.checked = true; li.classList.remove('off'); save(); }
      map.fitBounds(f.group.getBounds().pad(.1));
    };

    li.append(cb, dot, nm, ct, zm, rm);
    ul.appendChild(li);
  });
  ensureLayerTools();
  $('layerTools').hidden = files.length === 0;
  updateSidebar();
  $('clear').hidden = files.length === 0;
  $('export').hidden = files.length === 0;
  fillTargets();
  updateLegend();
  changeHooks.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
}

/* ---------- Kleur van een laag (track, route en markers) wijzigen ---------- */
function setLayerColor(f, color) {
  if (!files.includes(f) || !/^#[0-9a-f]{6}$/i.test(String(color || ''))) return;
  f.color = color;
  draw(f);
  renderList();
  save();
}

// Swatches: de kleuren van nieuwe lagen + het palet van de POI-editor (zelfde kleuren als de pins)
function layerColorChoices() {
  const seen = new Set(), out = [];
  COLORS.concat(Object.values(PIN_COLOR_HEX)).forEach(c => {
    const k = c.toLowerCase();
    if (k === '#ffffff' || seen.has(k)) return;    // wit is onzichtbaar als track
    seen.add(k); out.push(c);
  });
  return out;
}

function closeLayerColorPicker() {
  const old = document.getElementById('layerColorPop');
  if (old) {
    old.remove();
    // Alleen een voorbeeld bekeken, niets gekozen: oude kleur terugzetten
    if (old._preview && !old._done && files.includes(old._file)) { draw(old._file); renderList(); }
  }
  document.removeEventListener('mousedown', layerColorOutside, true);
  document.removeEventListener('keydown', layerColorEsc, true);
}
function layerColorOutside(e) {
  const pop = document.getElementById('layerColorPop');
  if (pop && !pop.contains(e.target)) closeLayerColorPicker();
}
function layerColorEsc(e) { if (e.key === 'Escape') closeLayerColorPicker(); }

function ensureColorPopStyles() {
  if (document.getElementById('layerColorStyles')) return;
  const st = document.createElement('style');
  st.id = 'layerColorStyles';
  st.textContent = `
    #layerColorPop { position: fixed; z-index: 10000; background: #fff; border-radius: 8px; padding: 10px;
      box-shadow: 0 4px 18px rgba(0,0,0,.28); font: 12px/1.4 Arial, Helvetica, sans-serif; color: #333; width: 196px; }
    #layerColorPop .lcp-t { font-weight: bold; margin-bottom: 7px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #layerColorPop .lcp-g { display: grid; grid-template-columns: repeat(6, 24px); gap: 6px; }
    #layerColorPop .lcp-s { width: 24px; height: 24px; border-radius: 50%; border: 0; padding: 0; cursor: pointer;
      box-shadow: inset 0 0 0 1px rgba(0,0,0,.2); }
    #layerColorPop .lcp-s:hover { transform: scale(1.15); }
    #layerColorPop .lcp-s.sel { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #1a73e8; }
    #layerColorPop .lcp-c { display: flex; align-items: center; gap: 8px; margin-top: 10px; cursor: pointer; }
    #layerColorPop .lcp-o { display: flex; align-items: center; gap: 8px; width: 100%; margin: 0 0 8px; padding: 4px 6px;
      border: 1px solid #ddd; border-radius: 4px; background: #fff; font: inherit; color: #333; cursor: pointer; text-align: left; }
    #layerColorPop .lcp-o:hover { background: #eef3fb; border-color: #1a73e8; }
    #layerColorPop .lcp-o.sel { border-color: #1a73e8; box-shadow: 0 0 0 1px #1a73e8; }
    #layerColorPop .lcp-o span { flex: none; width: 16px; height: 16px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0,0,0,.2); }
    #layerColorPop .lcp-c input { width: 34px; height: 24px; padding: 0; border: 1px solid #ccc; border-radius: 4px; cursor: pointer; background: none; }`;
  document.head.appendChild(st);
}

function openLayerColorPicker(f, anchor) {
  const wasOpenFor = document.getElementById('layerColorPop');
  const same = wasOpenFor && wasOpenFor._file === f;
  closeLayerColorPicker();
  if (same) return;                                  // tweede klik op de stip sluit de kiezer

  ensureColorPopStyles();

  const pop = document.createElement('div');
  pop.id = 'layerColorPop';
  pop._file = f;
  const t = document.createElement('div');
  t.className = 'lcp-t';
  t.textContent = 'Colour: ' + f.name;
  t.title = f.name;
  const grid = document.createElement('div');
  grid.className = 'lcp-g';
  const cur = String(f.color || '').toLowerCase();
  layerColorChoices().forEach(c => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lcp-s' + (c.toLowerCase() === cur ? ' sel' : '');
    b.style.background = c;
    const name = paletteNameForCss(c);
    b.title = name ? name + ' (' + c + ')' : c;
    b.onclick = () => { pop._done = true; closeLayerColorPicker(); setLayerColor(f, c); };
    grid.appendChild(b);
  });

  // Vrije kleur via de kleurkiezer van de browser (live voorbeeld tijdens het kiezen)
  const custom = document.createElement('label');
  custom.className = 'lcp-c';
  const inp = document.createElement('input');
  inp.type = 'color';
  inp.value = /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : '#1a73e8';
  inp.oninput = () => {
    pop._preview = true;
    if (f.group) f.group.eachLayer(l => {
      if (l instanceof L.Polyline) l.setStyle({ color: inp.value });
    });
    anchor.style.background = inp.value;
  };
  inp.onchange = () => { pop._done = true; closeLayerColorPicker(); setLayerColor(f, inp.value); };
  custom.append(inp, 'Other colour…');

  pop.append(t, grid, custom);
  document.body.appendChild(pop);

  // Plaats de kiezer naast de stip, binnen het venster
  const r = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = r.left, top = r.bottom + 6;
  if (left + pw > window.innerWidth - 8) left = window.innerWidth - pw - 8;
  if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
  pop.style.left = Math.max(8, left) + 'px';
  pop.style.top = top + 'px';

  // de mousedown van de klik die de kiezer opende is al voorbij, dus direct luisteren kan
  document.addEventListener('mousedown', layerColorOutside, true);
  document.addEventListener('keydown', layerColorEsc, true);
}

/* ---------- Lagen aan/uit zetten ---------- */
function setLayerVisible(f, on) {
  if (!files.includes(f)) return;
  f.hidden = !on;
  if (!f.group) return;
  if (on) {
    if (!map.hasLayer(f.group)) f.group.addTo(map);
  } else {
    if (selected && selected.f === f) deselect();
    map.removeLayer(f.group);
  }
}

function ensureLayerTools() {
  if (document.getElementById('layerTools')) return;

  const style = document.createElement('style');
  style.textContent = `
    #layerTools { margin-top: 10px; font-size: 13px; }
    #layerTools a { color: #1a73e8; cursor: pointer; margin-right: 12px; text-decoration: none; }
    #layerTools a:hover { text-decoration: underline; }
    #list li.off .nm, #list li.off .ct { opacity: .45; }
    #list .lv { margin: 0; cursor: pointer; }
    #list .zm, #list .rm { padding: 1px 6px; line-height: 1.2; }
    #list .lc { flex: none; width: 12px; height: 12px; border-radius: 50%; cursor: pointer;
      box-shadow: 0 0 0 1px rgba(0,0,0,.25); transition: transform .1s; }
    #list .lc:hover, #list .lc:focus { transform: scale(1.35); outline: none; box-shadow: 0 0 0 2px #1a73e8; }`;
  document.head.appendChild(style);

  const box = document.createElement('div');
  box.id = 'layerTools';
  const all = (on) => () => {
    files.forEach(f => setLayerVisible(f, on));
    renderList();
    save();
  };
  [['Show all', true], ['Hide all', false]].forEach(([label, on]) => {
    const a = document.createElement('a');
    a.textContent = label;
    a.addEventListener('click', all(on));
    box.appendChild(a);
  });
  const ul = $('list');
  ul.parentNode.insertBefore(box, ul);
}

/* ---------- Zijbalk: eerste scherm = lijst met via/shaping points, tree + formulier = bewerkmodus ---------- */
/* De routelijst opent niet meer vanzelf bij het laden (dan verandert de kaart van grootte terwijl hij wordt opgebouwd).
   Zodra er een route met via/shaping points is, verschijnt de knop "Route" onder "Edit"; de zijbalk gaat pas open
   na een klik, net als bij Edit. body.has-route = er is een route (de knop is zichtbaar), body.route-open = zijbalk open. */
let routeControl = null;           // de Route-knop; wordt onderaan dit bestand gemaakt

function ensureSidebarStyles() {
  if (document.getElementById('gpx-sidebar-styles')) return;
  const style = document.createElement('style');
  style.id = 'gpx-sidebar-styles';
  style.textContent = `
    button.route-toggle { display: none; }
    body.has-route button.route-toggle { display: block; }
    body.has-route.route-open:not(.editing) #editor { display: block; }
    body:not(.editing) #editor h2,
    body:not(.editing) #editor .ed-bar,
    body:not(.editing) #editor #edHint,
    body:not(.editing) #editor #edForm,
    body:not(.editing) #editor #edMsg { display: none !important; }`;
  document.head.appendChild(style);
}

function updateSidebar() {
  try {
    ensureSidebarStyles();
    const has = files.some(f => (f.routes || []).some(r => r.points.some(p => p.viaPoint || p.shapingPoint)));
    document.body.classList.toggle('has-route', has);
    // No route (any more): close the route sidebar. It never opens by itself: only the Route button opens it.
    if (!has && document.body.classList.contains('route-open')) setRoutePanel(false);
  } catch (e) {
    console.error('Sidebar update failed:', e);      // never stop the loading of a file because of this
  }
}

// Opens or closes the route sidebar (the Route button). The map gets narrower/wider, so it is resized here.
function setRoutePanel(on) {
  const was = document.body.classList.contains('route-open');
  document.body.classList.toggle('route-open', on);
  syncRouteButton();
  if (on !== was && !document.body.classList.contains('editing')) map.invalidateSize({ animate: false, pan: false });
}

function syncRouteButton() {
  if (routeControl && routeControl._btn) {
    routeControl._btn.classList.toggle('on', document.body.classList.contains('route-open') && !editMode);
  }
}

function fitAll() {
  const g = L.featureGroup(files.map(f => f.group).filter(Boolean));
  if (g.getLayers().length) map.fitBounds(g.getBounds().pad(.1));
}

/* ---------- Bestanden toevoegen ---------- */
/* ---------- Format registry: plugins can add file formats (e.g. kml-import.js) ---------- */
const FORMATS = {
  gpx: { label: 'GPX', parse: text => parseGpx(text) }
};

function registerFormat(fmt) {
  FORMATS[fmt.ext.toLowerCase()] = fmt;
  $('fileInput').accept = Object.keys(FORMATS).map(e => '.' + e).join(',');
}

function formatOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? (FORMATS[m[1].toLowerCase()] || null) : null;
}

/* Complete waypoint object with defaults (used by plugins) */
function makeWpt(p) {
  const w = Object.assign({
    lat: NaN, lon: NaN, ele: 0, name: '', desc: '', sym: '',
    streets: [], postal: '', city: '', country: '', phone: '', email: '', addr: '', displayMode:'', proximity: null
  }, p);
  w.addr = makeAddr(w);
  return w;
}

/* ---------- API for plugins (kml-import.js, poi-search.js, ...) ---------- */
// Adds or changes the icon for a symbol name (Garmin <sym>)
function registerSymbol(name, icon) {
  const key = String(name).toLowerCase();
  const known = SYMBOLS.find(s => s[0].toLowerCase() === key);
  if (known) known[1] = icon; else SYMBOLS.push([name, icon]);
  SYMBOL_ICON[key] = icon;
  const dl = document.getElementById('symList');                      // suggestions in the editing sidebar
  if (dl && !Array.from(dl.options).some(o => o.value.toLowerCase() === key)) dl.appendChild(new Option(name));
  files.forEach(draw);
}

// Adds a ready-made set of waypoints (and lines) as a new file in the list
function addWaypointFile(name, wpts, lines, routes) {
  const f = {
    name,
    color: nextColor(),
    wpts: wpts || [],
    lines: lines || [],
    routes: routes || [],       // 4th parameter (e.g. poi-db.js): a layer with a route is built in one go
    group: null
  };

  notifyWaypointsAdded(f.wpts, 'plugin');
  
  files.push(f);
  draw(f);
  renderList();
  save();

  return f;
}

function removeFile(f) {
  const i = files.indexOf(f);
  if (i < 0) return;
  if (selected && selected.f === f) deselect();
  if (f.group) f.group.remove();
  files.splice(i, 1);
  renderList();
  save();
}

window.GpxMap = {
  registerFormat,
  selectPoint,   // used by poi-tree.js
  deselect,      // used by poi-tree.js
  setLayerVisible,
  askFileName,     // naamdialoog: GpxMap.askFileName('naam', '.gpx').then(n => ...)
  exportBaseName,  // standaardnaam: actieve laag + datum
  getSelection: () => multiSel.slice(),            // meervoudige selectie [{f, w}]
  clearSelection: () => clearMultiSelect(),
  setLayerColor,   // kleur van een laag wijzigen: GpxMap.setLayerColor(f, '#rrggbb')
  makeWpt,
  registerSymbol,
  button: makeButton,
  addWaypointFile,
  removeFile,

    // Voeg waypoints toe aan een bestaande laag (gebruikt door poi-select.js)
  addWaypointsToFile: (f, wpts) => {
    if (!files.includes(f)) return;
    notifyWaypointsAdded(wpts, 'plugin');
    f.wpts.push(...wpts);
    draw(f);
    renderList();
    save();
  },

  getFiles: () => files,
  map: map,

  onChange: fn => {
    changeHooks.push(fn);
  },

  // Hook voor het onderscheppen van nieuw toegevoegde waypoints
  onWaypointsAdded: fn => {
    waypointAddHooks.push(fn);
  },

  // Beschikbare markerkleuren ophalen
  getPinColors: () => PIN_COLORS.map(c => c[0]),

  // Kleurregels opnieuw toepassen op alle reeds geladen bestanden.
  refreshWaypoints: () => {
    files.forEach(f => notifyWaypointsAdded(f.wpts, 'refresh'));
    files.forEach(f => draw(f));
    save();
  }
  
};

function addFile(name, text) {
  const {
    wpts,
    lines,
    routes = []
  } = formatOf(name).parse(text, name);

  const f = {
    name,
    color: nextColor(),
    wpts,
    lines,
    routes,
    group: null
  };

  // Geef de ingelezen waypoints door aan de kleurmodule
  notifyWaypointsAdded(wpts, 'gpx');

  files.push(f);
  draw(f);
}

function handleFiles(fileList) {
  msg('');
  const list = Array.from(fileList).filter(f => formatOf(f.name));
  if (!list.length) { msg('Only ' + Object.keys(FORMATS).map(e => '.' + e).join(', ') + ' files are supported.'); return; }
  let pending = list.length;
  list.forEach(file => {
    const r = new FileReader();
    r.onerror = () => { msg('Could not read "' + file.name + '".'); };
    r.onload = () => {
      try { addFile(file.name, formatOf(file.name).binary ? r.result : decodeXml(r.result)); }
      catch (e) { msg(file.name + ': ' + e.message); }
      if (--pending === 0) { renderList(); fitAll(); save(); }
    };
    r.readAsArrayBuffer(file);
  });
}

/* ---------- Opslaan (optioneel) ---------- */
function save() {
  try {
    if ($('persist').checked) {
      localStorage.setItem(KEY, JSON.stringify(
  files.map(({ name, color, wpts, lines, routes, hidden }) => ({
    name,
    color,
    wpts,
    lines,
    routes: routes || [],
    hidden: !!hidden
  }))
));
      localStorage.setItem(KEY + ':on', '1');
    } else {
      localStorage.removeItem(KEY);
      localStorage.removeItem(KEY + ':on');
    }
  } catch (e) {
    msg('Saving in the browser failed (most likely too large).');
  }
}

function restore() {
  try {
    if (localStorage.getItem(KEY + ':on') !== '1') return;
    $('persist').checked = true;
    const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
    saved.forEach(s => { const f = { ...s, group: null }; files.push(f); draw(f); });
    renderList(); fitAll();
  } catch (e) { /* storage niet beschikbaar: stil negeren */ }
}

/* ---------- Exporteren als 1 GPX ---------- */
function xmlEsc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}



function buildGpx() {

  let g = '<?xml version="1.0" encoding="utf-8"?>\n';

  g += '<gpx creator="GPX POI Generator" version="1.1"\n';

  // Garmin schema locations
  g += ' xsi:schemaLocation="';
  g += 'http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd ';
  g += 'http://www.garmin.com/xmlschemas/WaypointExtension/v1 http://www8.garmin.com/xmlschemas/WaypointExtensionv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/TrackPointExtension/v1 http://www8.garmin.com/xmlschemas/TrackPointExtensionv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/GpxExtensions/v3 http://www8.garmin.com/xmlschemas/GpxExtensionsv3.xsd ';
  g += 'http://www.garmin.com/xmlschemas/ActivityExtension/v1 http://www8.garmin.com/xmlschemas/ActivityExtensionv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/AdventuresExtensions/v1 http://www8.garmin.com/xmlschemas/AdventuresExtensionv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/PressureExtension/v1 http://www8.garmin.com/xmlschemas/PressureExtensionv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/TripExtensions/v1 http://www8.garmin.com/xmlschemas/TripExtensionsv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/TripMetaDataExtensions/v1 http://www8.garmin.com/xmlschemas/TripMetaDataExtensionsv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/ViaPointTransportationModeExtensions/v1 http://www8.garmin.com/xmlschemas/ViaPointTransportationModeExtensionsv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/CreationTimeExtension/v1 http://www8.garmin.com/xmlschemas/CreationTimeExtensionsv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/AccelerationExtension/v1 http://www8.garmin.com/xmlschemas/AccelerationExtensionv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/PowerExtension/v1 http://www8.garmin.com/xmlschemas/PowerExtensionv1.xsd ';
  g += 'http://www.garmin.com/xmlschemas/VideoExtension/v1 http://www8.garmin.com/xmlschemas/VideoExtensionv1.xsd';
  g += '"\n';

  // XML namespaces
  g += ' xmlns="http://www.topografix.com/GPX/1/1"\n';
  g += ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n';
  g += ' xmlns:wptx1="http://www.garmin.com/xmlschemas/WaypointExtension/v1"\n';
  g += ' xmlns:gpxtrx="http://www.garmin.com/xmlschemas/GpxExtensions/v3"\n';
  g += ' xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1"\n';
  g += ' xmlns:gpxx="http://www.garmin.com/xmlschemas/GpxExtensions/v3"\n';
  g += ' xmlns:trp="http://www.garmin.com/xmlschemas/TripExtensions/v1"\n';
  g += ' xmlns:adv="http://www.garmin.com/xmlschemas/AdventuresExtensions/v1"\n';
  g += ' xmlns:prs="http://www.garmin.com/xmlschemas/PressureExtension/v1"\n';
  g += ' xmlns:tmd="http://www.garmin.com/xmlschemas/TripMetaDataExtensions/v1"\n';
  g += ' xmlns:vptm="http://www.garmin.com/xmlschemas/ViaPointTransportationModeExtensions/v1"\n';
  g += ' xmlns:ctx="http://www.garmin.com/xmlschemas/CreationTimeExtension/v1"\n';
  g += ' xmlns:gpxacc="http://www.garmin.com/xmlschemas/AccelerationExtension/v1"\n';
  g += ' xmlns:gpxpx="http://www.garmin.com/xmlschemas/PowerExtension/v1"\n';
  g += ' xmlns:vidx1="http://www.garmin.com/xmlschemas/VideoExtension/v1">\n';

  // --------------------------------------------------
  // Hierna volgen de bestaande WAYPOINTS, ROUTES
  // en TRACKS
  // --------------------------------------------------

 // ==================================================
 // 1. WAYPOINTS
 // ==================================================
 files.forEach(f => (f.wpts || []).forEach(w => {

   // Controleer coördinaten
   if (!Number.isFinite(Number(w.lat)) ||
       !Number.isFinite(Number(w.lon))) return;

   // Begin waypoint
   g += '  <wpt lat="' + Number(w.lat).toFixed(7) +
        '" lon="' + Number(w.lon).toFixed(7) + '">\n';

   // Elevation
   if (w.ele !== undefined && w.ele !== null) {
     g += '    <ele>' + (Number(w.ele) || 0) + '</ele>\n';
   }

   // Name
   if (w.name) {
     g += '    <name>' + xmlEsc(w.name) + '</name>\n';
   }

   // Description
   if (w.desc) {
     g += '    <desc>' + xmlEsc(w.desc) + '</desc>\n';
   }

   // Symbol
   if (w.sym) {
     g += '    <sym>' + xmlEsc(w.sym) + '</sym>\n';
   }

   // ==================================================
   // Controleer aanwezige extensies
   // ==================================================

   const hasProximity =
     w.proximity !== undefined &&
     w.proximity !== null &&
     w.proximity !== '' &&
     Number.isFinite(Number(w.proximity));

   const hasDisplayMode = !!w.displayMode;

   const streets = w.streets || [];

   const hasAddr =
     streets.length > 0 ||
     !!w.city ||
     !!w.state ||
     !!w.country ||
     !!w.postal;

   const hasContact =
     !!w.phone || !!w.email;

   const gpxColor = String(w.gpxColor || '').trim().toUpperCase();
   const hasGpxColor = /^#[0-9A-F]{6}$/.test(gpxColor) ||
                       /^#[0-9A-F]{8}$/.test(gpxColor);

   const hasExtensions =
     hasProximity ||
     hasDisplayMode ||
     hasAddr ||
     hasContact ||
     hasGpxColor;

   // ==================================================
   // Garmin extensions
   // Beide namespaces volledig vullen
   // ==================================================

   if (hasExtensions) {

     g += '    <extensions>\n';

     // Kleurconventie xsi:gpx/color. Gebruik de actuele waypointkleur,
     // inclusief een eventuele kleur die in de POI-editor is gewijzigd.
     if (hasGpxColor) {
       const colorValue = gpxColor.length === 7
         ? '#FF' + gpxColor.slice(1)
         : gpxColor;
       g += '      <xsi:gpx>\n';
       g += '        <color>' + colorValue + '</color>\n';
       g += '      </xsi:gpx>\n';
     }

     // Functie om een volledige Garmin WaypointExtension
     // op te bouwen met de opgegeven namespace.
     function appendWaypointExtension(prefix) {

       g += '      <' + prefix + ':WaypointExtension>\n';

       // Proximity
       if (hasProximity) {
         g += '        <' + prefix + ':Proximity>' +
              Number(w.proximity) +
              '</' + prefix + ':Proximity>\n';
       }

       // DisplayMode
       if (hasDisplayMode) {
         g += '        <' + prefix + ':DisplayMode>' +
              xmlEsc(w.displayMode) +
              '</' + prefix + ':DisplayMode>\n';
       }

       // Address
       if (hasAddr) {

         g += '        <' + prefix + ':Address>\n';

         // StreetAddress
         streets.forEach(s => {
           g += '          <' + prefix + ':StreetAddress>' +
                xmlEsc(s) +
                '</' + prefix + ':StreetAddress>\n';
         });

         // City
         if (w.city) {
           g += '          <' + prefix + ':City>' +
                xmlEsc(w.city) +
                '</' + prefix + ':City>\n';
         }

         // State (optioneel)
         if (w.state) {
           g += '          <' + prefix + ':State>' +
                xmlEsc(w.state) +
                '</' + prefix + ':State>\n';
         }

         // Country
         if (w.country) {
           g += '          <' + prefix + ':Country>' +
                xmlEsc(w.country) +
                '</' + prefix + ':Country>\n';
         }

         // PostalCode
         if (w.postal) {
           g += '          <' + prefix + ':PostalCode>' +
                xmlEsc(w.postal) +
                '</' + prefix + ':PostalCode>\n';
         }

         g += '        </' + prefix + ':Address>\n';
       }

       // Phone
       if (w.phone) {
         g += '        <' + prefix + ':PhoneNumber Category="Phone">' +
              xmlEsc(w.phone) +
              '</' + prefix + ':PhoneNumber>\n';
       }

       // Email
       if (w.email) {
         g += '        <' + prefix + ':Email>' +
              xmlEsc(w.email) +
              '</' + prefix + ':Email>\n';
       }

       g += '      </' + prefix + ':WaypointExtension>\n';
     }

     // 1. GpxExtensions v3
     appendWaypointExtension('gpxx');

     // 2. WaypointExtension v1
     appendWaypointExtension('wptx1');

     g += '    </extensions>\n';
   }

   // Einde waypoint
   g += '  </wpt>\n';

 }));



  // ==================================================
  // 2. ROUTES MET ROUTEPOINTS
  // ==================================================
  files.forEach(f => (f.routes || []).forEach(route => {

    if (!route.points || !route.points.length) return;

    g += '  <rte>\n';

    if (route.name) {
      g += '    <name>' + xmlEsc(route.name) + '</name>\n';
    }

    route.points.forEach(p => {

      if (!Number.isFinite(Number(p.lat)) ||
          !Number.isFinite(Number(p.lon))) return;

      g += '    <rtept lat="' + Number(p.lat).toFixed(7) +
           '" lon="' + Number(p.lon).toFixed(7) + '">\n';

      if (p.ele !== undefined && p.ele !== null) {
        g += '      <ele>' + (Number(p.ele) || 0) + '</ele>\n';
      }

      if (p.name) {
        g += '      <name>' + xmlEsc(p.name) + '</name>\n';
      }

      if (p.desc) {
        g += '      <desc>' + xmlEsc(p.desc) + '</desc>\n';
      }

      if (p.type) {
        g += '      <type>' + xmlEsc(p.type) + '</type>\n';
      }

      // Garmin routepoint extensions
      if (p.viaPoint || p.shapingPoint) {
        g += '      <extensions>\n';

        if (p.viaPoint) {
          g += '        <trp:ViaPoint/>\n';
        } else if (p.shapingPoint) {
          g += '        <trp:ShapingPoint/>\n';
        }

        g += '      </extensions>\n';
      }

      g += '    </rtept>\n';
    });

    g += '  </rte>\n';
  }));

  // ==================================================
  // 3. TRACKS
  // ==================================================
  files.forEach(f => {

    if (!f.lines || !f.lines.length) return;

    g += '  <trk>\n';

    g += '    <name>' +
         xmlEsc(f.name.replace(/\.[a-z0-9]+$/i, '')) +
         '</name>\n';

    f.lines.forEach(l => {

      if (!l || l.length < 2) return;

      g += '    <trkseg>\n';

      l.forEach(p => {
        if (!Number.isFinite(Number(p[0])) ||
            !Number.isFinite(Number(p[1]))) return;

        g += '      <trkpt lat="' + Number(p[0]).toFixed(7) +
             '" lon="' + Number(p[1]).toFixed(7) + '">' +
             (p.length > 2 && Number.isFinite(Number(p[2])) ? '<ele>' + Number(p[2]).toFixed(1) + '</ele>' : '') +
             '</trkpt>\n';
      });

      g += '    </trkseg>\n';
    });

    g += '  </trk>\n';
  });

  return g + '</gpx>\n';
}


function exportGpx() {
  if (!files.length) return;
  const blob = new Blob([buildGpx()], { type: 'application/gpx+xml' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = exportBaseName() + '.gpx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- Bestandsnaam kiezen bij opslaan ---------- */
// De "actieve" laag: de laag van het geselecteerde punt, anders (in de bewerkmodus) de doellaag,
// anders de eerste zichtbare laag, anders de eerste laag.
function activeLayer() {
  if (selected && files.includes(selected.f)) return selected.f;
  if (editMode) {
    const t = $('edTarget'), i = t ? Number(t.value) : -1;
    if (i >= 0 && files[i]) return files[i];
  }
  return files.find(f => !f.hidden) || files[0] || null;
}

// Standaardnaam: laagnaam (zonder extensie) + datum, bv. "Treffen am Ossiacher See_12122026"
function exportBaseName() {
  const d = new Date();
  const stamp = String(d.getDate()).padStart(2, '0') + String(d.getMonth() + 1).padStart(2, '0') + d.getFullYear();
  const f = activeLayer();
  const base = f ? String(f.name || '').replace(/\.(gpx|kml|kmz|csv|gpi|fit|tcx|geojson|json)$/i, '').trim() : '';
  return safeFileName(base || 'export') + '_' + stamp;
}

function safeFileName(n) {
  return String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim();
}

// Toont een dialoog waarin de gebruiker de bestandsnaam kan aanpassen.
// Geeft een Promise met de volledige naam (met extensie), of null bij Annuleren.
function askFileName(defaultName, ext) {
  ext = ext || '';
  return new Promise(resolve => {
    const dlg = document.createElement('dialog');
    dlg.id = 'saveNameDlg';
    dlg.style.cssText = 'border:0;border-radius:8px;padding:18px;width:min(440px,92vw);box-shadow:0 4px 20px rgba(0,0,0,.3);font:14px Arial,sans-serif;color:#222;';
    dlg.innerHTML =
      '<form method="dialog">' +
      '<div style="font-weight:bold;font-size:15px;margin-bottom:10px">Save file as</div>' +
      '<div style="display:flex;align-items:center;gap:6px">' +
      '<input id="saveNameInp" type="text" style="flex:1;min-width:0;padding:6px 8px;font:inherit;border:1px solid #bbb;border-radius:4px">' +
      '<span id="saveNameExt" style="color:#666"></span></div>' +
      '<div id="saveNameErr" style="color:#b3261e;font-size:12px;min-height:16px;margin-top:4px"></div>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">' +
      '<button type="button" class="pp-btn" value="cancel" id="saveNameNo">Cancel</button>' +
      '<button type="submit" class="pp-btn pp-primary" value="ok" id="saveNameOk"><i class="fa fa-download"></i> Save</button>' +
      '</div></form>';
    document.body.appendChild(dlg);
    const inp = dlg.querySelector('#saveNameInp');
    dlg.querySelector('#saveNameExt').textContent = ext;
    inp.value = defaultName;
    let result = null;
    dlg.querySelector('#saveNameNo').onclick = () => dlg.close();
    dlg.querySelector('form').onsubmit = e => {
      const n = safeFileName(inp.value).replace(new RegExp(ext.replace('.', '\\.') + '$', 'i'), '');
      if (!n) { e.preventDefault(); dlg.querySelector('#saveNameErr').textContent = 'Please enter a name.'; return; }
      result = n + ext;
    };
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    dlg.showModal();
    inp.focus();
    inp.select();
  });
}

// Alle downloads van gpx-map.js en de plug-ins (GPX, GPI, CSV, ...) lopen via een <a download>.
// Die klik wordt hier onderschept, zodat er altijd eerst de naamdialoog verschijnt.
(function interceptDownloads() {
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const href = this.href || '';
    if (!this.hasAttribute('download') || this._nameAsked || !/^(blob|data):/.test(href)) {
      return origClick.apply(this, arguments);
    }
    const proposed = this.getAttribute('download') || '';
    const m = /(\.[a-z0-9]{1,5})$/i.exec(proposed);
    const ext = m ? m[1].toLowerCase() : '';
    // De plug-ins geven de blob-URL na ca. 1 s vrij; haal de inhoud daarom meteen op.
    const content = fetch(href).then(r => r.blob());
    content.catch(() => {});
    askFileName(exportBaseName(), ext).then(name => {
      if (!name) return;
      content.then(blob => {
        const a = document.createElement('a');
        a._nameAsked = true;
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        origClick.call(a);
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }).catch(e => { console.error(e); msg('Saving failed: ' + e.message); });
    });
  };
})();

/* ---------- Bewerken (zijbalk) ---------- */
let editMode = false;
let selected = null;       // { f: bestand, w: waypoint }
let mapAction = null;      // null | 'add' | 'move'

const FIELDS = [
  { k: 'name',    l: 'Name' },
  { k: 'desc',    l: 'Description', area: true },
  { k: 'sym',     l: 'Symbol' },
  { k: 'lat',     l: 'Latitude' },
  { k: 'lon',     l: 'Longitude' },
  { k: 'ele',     l: 'Elevation' },
  { k: 'proximity', l: 'Proximity (m)' },
  { k: 'street1', l: 'Street1' },
  { k: 'street2', l: 'Street2' },
  { k: 'postal',  l: 'Postalcode' },
  { k: 'city',    l: 'City' },
  { k: 'country', l: 'Country' },
  { k: 'phone',   l: 'Phone' },
  { k: 'email',   l: 'Email' }
];

const selMark = L.circleMarker([0, 0], { radius: 10, color: '#f9ab00', weight: 3, fill: false, interactive: false });

function buildForm() {
  const box = $('edFields');
  FIELDS.forEach(fd => {
    const lab = document.createElement('label');
    lab.textContent = fd.l;
    lab.dataset.k = fd.k;
    const inp = document.createElement(fd.area ? 'textarea' : 'input');
    if (fd.area) {
      inp.rows = 2;
    } else {
      inp.type = fd.k === 'proximity' ? 'number' : 'text';

      if (fd.k === 'proximity') {
        inp.min = 0;
        inp.step = 1;
      }
}
    inp.id = 'ed_' + fd.k;
    if (fd.k === 'sym') inp.setAttribute('list', 'symList');
    lab.appendChild(inp);
    box.appendChild(lab);
  });
  const clab = document.createElement('label');
  clab.textContent = 'Pin color';
  clab.dataset.k = 'color';
  const csel = document.createElement('select');
  csel.id = 'ed_color';
  csel.hidden = true;                    // bewaart de waarde; je kiest via de knop hieronder
  csel.style.display = 'none';           // ook verbergen als de CSS selects zichtbaar maakt
  csel.add(new Option('(color of the file)', ''));
  PIN_COLORS.forEach(([v, l]) => csel.add(new Option(l, v)));
  const cbtn = document.createElement('button');
  cbtn.type = 'button';
  cbtn.id = 'ed_colorBtn';
  cbtn.className = 'pp-btn';
  cbtn.style.cssText = 'display:flex;align-items:center;justify-content:flex-start;gap:8px;width:100%;margin-top:3px;text-align:left;';
  cbtn.innerHTML = '<span class="pc-dot" style="flex:none;width:16px;height:16px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)"></span><span class="pc-lbl"></span>';
  cbtn.onclick = e => { e.preventDefault(); openPinColorPicker(cbtn); };
  clab.append(csel, cbtn);
  box.appendChild(clab);
  // Alleen voor routepunten: type wijzigen
  const tlab = document.createElement('label');
  tlab.textContent = 'Point type';
  tlab.dataset.k = 'ptype';
  tlab.style.display = 'none';
  const tsel = document.createElement('select');
  tsel.id = 'ed_ptype';
  [['via', 'Via point'], ['shp', 'Shaping point'], ['pt', 'Route point']].forEach(([v, l]) => tsel.add(new Option(l, v)));
  tlab.appendChild(tsel);
  box.appendChild(tlab);

  const dl = document.createElement('datalist');
  dl.id = 'symList';
  SYMBOLS.forEach(([n]) => dl.appendChild(new Option(n)));
  box.appendChild(dl);
}

function getVal(w, k) {
  if (k === 'street1') return (w.streets && w.streets[0]) || '';
  if (k === 'street2') return (w.streets && w.streets[1]) || '';
  return w[k] === undefined || w[k] === null ? '' : w[k];
}

/* ---------- Pin color in de editor: zelfde kleurkiezer als bij de lagen ---------- */
// CSS-kleur en omschrijving van een waarde van #ed_color ('' = kleur van de laag, '__gpx__', palet-naam of #rrggbb)
function pinColorInfo(v) {
  const f = selected && selected.f, w = selected && selected.w;
  if (!v) return { css: (f && f.color) || '#1a73e8', label: '(color of the file)' };
  if (v === '__gpx__') {
    const css = (w && (w.colorCss || w.gpxColorCss)) || '#888';
    return { css, label: 'Keep current colour (' + css.toUpperCase() + ')' };
  }
  if (PIN_COLOR_HEX[v]) {
    const p = PIN_COLORS.find(c => c[0] === v);
    return { css: PIN_COLOR_HEX[v], label: p ? p[1] : v };
  }
  return { css: v, label: 'Own colour ' + v.toUpperCase() };
}

function setPinColorValue(v) {
  const sel = $('ed_color');
  if (v && !Array.from(sel.options).some(o => o.value === v)) {
    sel.add(new Option(v.toUpperCase(), v));     // vrije kleur (#rrggbb)
  }
  sel.value = v;
  updatePinColorButton();
}

function updatePinColorButton() {
  const btn = $('ed_colorBtn');
  if (!btn) return;
  const info = pinColorInfo($('ed_color').value);
  btn.querySelector('.pc-dot').style.background = info.css;
  btn.querySelector('.pc-lbl').textContent = info.label;
}

function openPinColorPicker(anchor) {
  const open = document.getElementById('layerColorPop');
  const same = open && open._pin;
  closeLayerColorPicker();
  if (same) return;
  ensureColorPopStyles();

  const sel = $('ed_color');
  const cur = sel.value;
  const pick = v => { pop._done = true; closeLayerColorPicker(); setPinColorValue(v); };

  const pop = document.createElement('div');
  pop.id = 'layerColorPop';
  pop._pin = true;
  const t = document.createElement('div');
  t.className = 'lcp-t';
  t.textContent = 'Pin color';

  // Bovenaan: "kleur van de laag" en, indien aanwezig, de bestaande GPX-kleur
  const opts = [''];
  if (Array.from(sel.options).some(o => o.value === '__gpx__')) opts.push('__gpx__');
  const rows = opts.map(v => {
    const info = pinColorInfo(v);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lcp-o' + (v === cur ? ' sel' : '');
    const dot = document.createElement('span');
    dot.style.background = info.css;
    b.append(dot, info.label);
    b.onclick = () => pick(v);
    return b;
  });

  const grid = document.createElement('div');
  grid.className = 'lcp-g';
  PIN_COLORS.forEach(([v, l]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lcp-s' + (v === cur ? ' sel' : '');
    b.style.background = PIN_COLOR_HEX[v];
    b.title = l;
    b.onclick = () => pick(v);
    grid.appendChild(b);
  });

  const custom = document.createElement('label');
  custom.className = 'lcp-c';
  const inp = document.createElement('input');
  inp.type = 'color';
  inp.value = /^#[0-9a-f]{6}$/i.test(pinColorInfo(cur).css) ? pinColorInfo(cur).css : '#1a73e8';
  inp.onchange = () => pick(inp.value.toLowerCase());
  custom.append(inp, 'Other colour…');

  pop.append(t, ...rows, grid, custom);
  document.body.appendChild(pop);

  const r = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = r.left, top = r.bottom + 6;
  if (left + pw > window.innerWidth - 8) left = window.innerWidth - pw - 8;
  if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
  pop.style.left = Math.max(8, left) + 'px';
  pop.style.top = top + 'px';
  document.addEventListener('mousedown', layerColorOutside, true);
  document.addEventListener('keydown', layerColorEsc, true);
}

// Een routepunt (via / shaping / gewoon) heeft viaPoint/shapingPoint-eigenschappen; een POI niet.
function isRoutePoint(w) { return !!w && ('viaPoint' in w); }

function setRoutePointType(w, t) {
  w.viaPoint = t === 'via';
  w.shapingPoint = t === 'shp';
  w.pointType = t === 'via' ? 'ViaPoint' : t === 'shp' ? 'ShapingPoint' : '';
}

// Toon alleen de velden die bij het geselecteerde punt horen
function adaptFormToPoint(w) {
  const rp = isRoutePoint(w);
  const wptOnly = ['sym', 'proximity', 'street1', 'street2', 'postal', 'city', 'country', 'phone', 'email', 'color'];
  $('edFields').querySelectorAll('label').forEach(l => {
    const k = l.dataset.k;
    l.style.display = rp ? (wptOnly.includes(k) ? 'none' : '') : (k === 'ptype' ? 'none' : '');
  });
  $('edGeo').style.display = rp ? 'none' : '';
  if ($('edCopy')) $('edCopy').style.display = rp ? 'none' : '';    // kopiëren kan alleen bij POI's
  if (rp) $('ed_ptype').value = w.viaPoint ? 'via' : w.shapingPoint ? 'shp' : 'pt';
}

function fillForm(w) {
  FIELDS.forEach(fd => { $('ed_' + fd.k).value = getVal(w, fd.k); });
  adaptFormToPoint(w);

  const colorSelect = $('ed_color');
  Array.from(colorSelect.options)
    .filter(option => option.value === '__gpx__' || option.value.startsWith('#'))
    .forEach(option => option.remove());
  if (document.getElementById('layerColorPop')) closeLayerColorPicker();

  if (PIN_COLORS.some(c => c[0] === w.color)) {
    colorSelect.value = w.color;
  } else if (w.gpxColor) {
    colorSelect.add(new Option('Keep current GPX color', '__gpx__'));
    colorSelect.value = '__gpx__';
  } else {
    colorSelect.value = '';
  }
  updatePinColorButton();
}

function makeAddr(w) {
  return [
    (w.streets || []).join(', '),
    [w.postal, w.city].filter(Boolean).join(' '),
    w.country
  ].filter(Boolean).join(', ');
}

function edMsg(t, err) { const e = $('edMsg'); e.textContent = t || ''; e.className = err ? 'err' : ''; }

function showSel() {
  if (!selected) return;
  selMark.setLatLng([selected.w.lat, selected.w.lon]);
  if (!map.hasLayer(selMark)) selMark.addTo(map);
}

function selectPoint(f, w) {
  selected = { f, w };
  setAction(null);
  fillForm(w);
  $('edHint').hidden = true;
  $('edForm').hidden = false;
  edMsg('');
  showSel();
  const ll = L.latLng(w.lat, w.lon);
  if (!map.getBounds().contains(ll)) map.panTo(ll);
}

function deselect() {
  selected = null;
  selMark.remove();
  $('edForm').hidden = true;
  $('edHint').hidden = false;
}

function setAction(a) {
  mapAction = a;
  $('map').classList.toggle('picking', !!a);
}

function applyForm() {
  if (!selected) return;
  const num = s => parseFloat(String(s).trim().replace(',', '.'));
  const lat = num($('ed_lat').value), lon = num($('ed_lon').value);
  if (isNaN(lat) || lat < -90 || lat > 90)   { edMsg('Latitude must be a number between -90 and 90.', true); return; }
  if (isNaN(lon) || lon < -180 || lon > 180) { edMsg('Longitude must be a number between -180 and 180.', true); return; }

  const v = k => $('ed_' + k).value.trim();
  const w = selected.w;
  w.lat = lat;
  w.lon = lon;
  w.ele = num(v('ele')) || 0;

  // Routepunt (via / shaping): alleen naam, omschrijving, positie, hoogte en type
  if (isRoutePoint(w)) {
    w.name = v('name');
    w.desc = v('desc');
    setRoutePointType(w, $('ed_ptype').value);
    draw(selected.f);
    renderList();
    showSel();
    save();
    edMsg('Saved.');
    return;
  }

  // Garmin Proximity
  const proximityText = v('proximity');
  const proximity = proximityText === '' ? null : num(proximityText);

  if (proximity !== null && (!Number.isFinite(proximity) || proximity < 0)) {
    edMsg('Proximity must be a valid non-negative number.', true);
    return;
  }

  w.proximity = proximity;

  w.name = v('name');
  w.desc = v('desc');
  w.sym = v('sym');
  w.streets = [v('street1'), v('street2')].filter(Boolean);
  w.postal = v('postal'); w.city = v('city'); w.country = v('country');
  w.phone = v('phone'); w.email = v('email');

  // De gekozen editor-kleur wordt de nieuwe leidende GPX-kleur.
  // '__gpx__' betekent: de bestaande (eventueel zelf geïmporteerde)
  // GPX-kleur ongewijzigd behouden.
  const selectedColor = $('ed_color').value;
  if (selectedColor !== '__gpx__') {
    if (selectedColor && PIN_COLOR_HEX[selectedColor]) {
      const css = PIN_COLOR_HEX[selectedColor];
      w.gpxColor = cssColorToArgb(css);
      w.gpxColorCss = css;
      w.colorCss = css;
      w.color = selectedColor;
    } else if (/^#[0-9a-f]{6}$/i.test(selectedColor)) {
      // Vrije kleur uit "Other colour…": eigen marker in die kleur
      w.gpxColor = cssColorToArgb(selectedColor);
      w.gpxColorCss = selectedColor;
      w.colorCss = selectedColor;
      delete w.color;
    } else {
      // Terug naar de kleur van de laag: expliciete GPX-/pin-kleur wissen.
      delete w.gpxColor;
      delete w.gpxColorCss;
      delete w.colorCss;
      delete w.color;
    }
  }

  // Een handmatige editor-save mag niet later als automatische
  // symboolkleur worden verwijderd of overschreven.
  delete w._poiAutoColor;
  delete w._poiAutoColorCss;

  w.addr = makeAddr(w);

  draw(selected.f);
  renderList();
  showSel();
  save();
  edMsg('Saved.');
}

function deletePoint() {
  if (!selected) return;
  if (!confirm('Delete this point?')) return;
  const { f, w } = selected;
  if (isRoutePoint(w)) {
    (f.routes || []).forEach(r => {
      const i = r.points.indexOf(w);
      if (i >= 0) r.points.splice(i, 1);
    });
  } else {
    f.wpts.splice(f.wpts.indexOf(w), 1);
  }
  deselect();
  draw(f);
  renderList();
  save();
}

function fillTargets() {
  const sel = $('edTarget');
  const prev = sel.value;
  sel.innerHTML = '';
  if (!files.length) {
    sel.add(new Option('New file', '-1'));
  } else {
    files.forEach((f, i) => sel.add(new Option(f.name, String(i))));
    if (prev && Number(prev) < files.length) sel.value = prev;
  }
}

function onMapClickEdit(e) {
  if ( !mapAction) return;
    // POI verplaatsen vanuit de popup
  if (mapAction === 'movePoi' && movingPoi) {
    const { file, waypoint } = movingPoi;

    if (!files.includes(file) || !file.wpts.includes(waypoint)) {
      movingPoi = null;
      setAction(null);
      msg('POI niet meer gevonden.');
      return;
    }

    waypoint.lat = +e.latlng.lat.toFixed(6);
    waypoint.lon = +e.latlng.lng.toFixed(6);

    // Verwijder de tijdelijke verplaatsstatus
    movingPoi = null;
    setAction(null);

    // Laag opnieuw tekenen en gegevens opslaan
    draw(file);
    renderList();
    save();

    msg('POI succesvol verplaatst.');
    return;
  }

  // De overige kaartacties alleen in de bewerkmodus
  if (!editMode) return;
  const lat = +e.latlng.lat.toFixed(6), lon = +e.latlng.lng.toFixed(6);

  if (mapAction === 'add') {
    let f = files[Number($('edTarget').value)];
    if (!f) {
      f = { name: 'New points.gpx', color: nextColor(), wpts: [], lines: [], routes:[], group: null };
      files.push(f);
    }
    const w = { lat, lon, ele: 0, name: 'New point', desc: '', sym: '', streets: [], postal: '', city: '', country: '', phone: '', email: '', addr: '' };
    f.wpts.push(w);
    draw(f);
    renderList();
    save();
    selectPoint(f, w);
  } else if (mapAction === 'move' && selected) {
    selected.w.lat = lat; selected.w.lon = lon;
    fillForm(selected.w);
    draw(selected.f);
    showSel();
    save();
    setAction(null);
    edMsg('Point moved.');
  }
}

/* ---------- Adres uit coordinaten (Nominatim / OpenStreetMap) ---------- */
const NOMINATIM_LANG = 'en';   // taal van plaats- en provincienamen (bijv. 'nl', 'de', 'it')

async function addressFromPosition() {
  const num = s => parseFloat(String(s).trim().replace(',', '.'));
  const lat = num($('ed_lat').value), lon = num($('ed_lon').value);
  if (isNaN(lat) || isNaN(lon)) { edMsg('Please enter valid Latitude and Longitude.', true); return; }

  const btn = $('edGeo');
  btn.disabled = true;
  edMsg('Looking up address…');
  try {
    const url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18' +
      '&accept-language=' + encodeURIComponent(NOMINATIM_LANG) +
      '&lat=' + lat + '&lon=' + lon;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Server returned status ' + res.status);
    const data = await res.json();
    if (data.error || !data.address) { edMsg('No address found for this position.', true); return; }

    const a = data.address;
    const road = a.road || a.pedestrian || a.footway || a.path || a.cycleway || a.hamlet || '';
    const street = [road, a.house_number].filter(Boolean).join(' ');
    const place = a.city || a.town || a.village || a.municipality || a.hamlet || '';
    const region = a.state || a.region || '';
    const city = place + (region ? (place ? ' ' : '') + '(' + region + ')' : '');

    $('ed_street1').value = street;
    $('ed_street2').value = '';
    $('ed_postal').value = a.postcode || '';
    $('ed_city').value = city;
    $('ed_country').value = (a.country_code || '').toUpperCase();
    edMsg('Address filled in. Click Save to store it.');
  } catch (e) {
    edMsg('Failed to look up address: ' + e.message, true);
  } finally {
    btn.disabled = false;
  }
}

/* Bewerken-knop in de kaart */
const EditControl = L.Control.extend({
  options: { position: 'topleft' },
  onAdd: function () {
    const b = L.DomUtil.create('button', 'leaflet-bar edit-toggle pp-btn');
    b.type = 'button';
    b.innerHTML = '<i class="fa fa-pencil"></i> Edit';
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, 'click', () => setEdit(!editMode));
    this._btn = b;
    return b;
  }
});
const editControl = new EditControl().addTo(map);

/* Route-knop in de kaart (onder Edit): toont de zijbalk met de via- en shaping points van de route. */
const RouteControl = L.Control.extend({
  options: { position: 'topleft' },
  onAdd: function () {
    const b = L.DomUtil.create('button', 'leaflet-bar edit-toggle route-toggle pp-btn');
    b.type = 'button';
    b.innerHTML = '<i class="fa fa-compass"></i> Route';
    b.title = 'Show the route points';
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, 'click', () => {
      const open = document.body.classList.contains('route-open') && !editMode;
      if (open) { setRoutePanel(false); return; }
      if (editMode) setEdit(false);          // from edit mode to the route list
      setRoutePanel(true);
    });
    this._btn = b;
    return b;
  }
});
routeControl = new RouteControl().addTo(map);
syncRouteButton();

/* =====================================================
   MEERDERE POI'S SELECTEREN EN IN ÉÉN KEER KOPIËREN
   - Knop "Select" op de kaart: klik op POI's om ze te (de)selecteren
   - Ctrl+klik (Mac: Cmd+klik) werkt ook zonder selectiemodus
   - In de selectiemodus: Shift+slepen = kader trekken
   - Geselecteerde POI's krijgen een oranje ring; het venster rechtsonder toont de lijst
   ===================================================== */
let multiMode = false;
let multiSel = [];                                  // [{ f: laag, w: waypoint }]
const multiRings = L.layerGroup().addTo(map);
let selectControl = null;
let boxMode = false;                                // "Box"-knop: slepen = kader, ook zonder Shift

function handleMultiSelectClick(e, f, w, m) {
  const oe = e && e.originalEvent;
  if (!multiMode && !(oe && (oe.ctrlKey || oe.metaKey))) return false;
  if (!f.wpts.includes(w)) return false;            // alleen gewone POI's, geen routepunten
  m.closePopup();
  toggleMultiSelect(f, w);
  return true;
}

function toggleMultiSelect(f, w) {
  const i = multiSel.findIndex(s => s.w === w);
  if (i >= 0) multiSel.splice(i, 1); else multiSel.push({ f, w });
  updateMultiSelect();
}

function addMultiSelect(list) {
  list.forEach(({ f, w }) => { if (!multiSel.some(s => s.w === w)) multiSel.push({ f, w }); });
  updateMultiSelect();
}

function clearMultiSelect() {
  multiSel = [];
  updateMultiSelect();
}

function setMultiMode(on) {
  multiMode = on;
  document.body.classList.toggle('multi-select', on);
  if (selectControl) selectControl._btn.classList.toggle('on', on);
  if (on) map.closePopup(); else setBoxMode(false);
  updateMultiSelect();
}

function updateMultiSelect() {
  // punten die niet meer bestaan (laag of POI verwijderd) uit de selectie halen
  multiSel = multiSel.filter(s => files.includes(s.f) && s.f.wpts.includes(s.w));
  multiRings.clearLayers();
  multiSel.forEach(s => {
    // oranje ring om de kop van de pin (de pin staat met zijn punt op de coördinaat)
    L.marker([s.w.lat, s.w.lon], {
      interactive: false, keyboard: false, zIndexOffset: -1000,
      icon: L.divIcon({
        className: 'ms-ring', iconSize: [40, 40], iconAnchor: [20, 47],
        html: '<div style="width:40px;height:40px;box-sizing:border-box;border:4px solid #f57c00;border-radius:50%;' +
              'box-shadow:0 0 0 2px rgba(255,255,255,.85),0 0 6px rgba(0,0,0,.35)"></div>'
      })
    }).addTo(multiRings);
  });
  renderMultiPanel();
}

function ensureMultiStyles() {
  if (document.getElementById('multiSelStyles')) return;
  const st = document.createElement('style');
  st.id = 'multiSelStyles';
  st.textContent = `
    #multiPanel { position: fixed; right: 14px; bottom: 28px; z-index: 1200; width: 330px; max-width: calc(100vw - 28px);
      background: #fff; border-radius: 8px; box-shadow: 0 4px 18px rgba(0,0,0,.3); padding: 12px;
      font: 13px/1.4 Arial, Helvetica, sans-serif; color: #222; display: flex; flex-direction: column; max-height: 60vh; }
    #multiPanel .ms-h { display: flex; align-items: center; gap: 8px; font-weight: bold; font-size: 14px; }
    #multiPanel .ms-h span { flex: 1; }
    #multiPanel .ms-hint { color: #6b7785; font-size: 12px; margin: 4px 0 8px; }
    #multiPanel ul { list-style: none; margin: 0 0 8px; padding: 0; overflow: auto; border-top: 1px solid #eee; min-height: 0; }
    #multiPanel li { display: flex; align-items: center; gap: 6px; padding: 4px 0; border-bottom: 1px solid #eee; }
    #multiPanel li .ms-n { flex: 1; min-width: 0; cursor: pointer; }
    #multiPanel li .ms-n b, #multiPanel li .ms-n small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #multiPanel li .ms-n small { color: #6b7785; }
    #multiPanel li .ms-d { flex: none; width: 10px; height: 10px; border-radius: 50%; }
    #multiPanel li button { padding: 1px 6px; }
    #multiPanel .ms-empty { color: #6b7785; padding: 6px 0; }
    #multiPanel select { width: 100%; padding: 5px; margin: 3px 0 10px; }
    #multiPanel .ms-btns { display: flex; justify-content: flex-end; gap: 8px; }
    .ms-ring { background: none; border: 0; pointer-events: none; }
    body.multi-select .leaflet-marker-icon { cursor: copy; }
    #map.ms-boxmode, #map.ms-boxmode .leaflet-interactive, .ms-boxmode.leaflet-container { cursor: crosshair; }`;
  document.head.appendChild(st);
}

function renderMultiPanel() {
  let panel = document.getElementById('multiPanel');
  if (!multiMode && !multiSel.length) { if (panel) panel.remove(); return; }
  ensureMultiStyles();
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'multiPanel';
    L.DomEvent.disableClickPropagation(panel);
    L.DomEvent.disableScrollPropagation(panel);
    document.body.appendChild(panel);
  }
  const prevTarget = panel.querySelector('select') ? panel.querySelector('select').value : '';
  panel.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'ms-h';
  const ht = document.createElement('span');
  ht.textContent = 'Selected POIs (' + multiSel.length + ')';
  const boxBtn = makeButton('square-o', 'Box', { title: 'Drag on the map to select with a box (key B). Click again to pan the map.' });
  boxBtn.id = 'msBoxBtn';
  boxBtn.classList.toggle('on', boxMode);
  boxBtn.onclick = () => setBoxMode(!boxMode);
  const close = makeButton('times', '', { title: 'Stop selecting and clear the selection' });
  close.onclick = () => { clearMultiSelect(); setMultiMode(false); };
  head.append(ht, boxBtn, close);

  const hint = document.createElement('div');
  hint.className = 'ms-hint';
  hint.textContent = multiMode
    ? 'Click POIs to add or remove them. Box button (or key B) on + drag = select with a box. Shift + drag also works with a mouse.'
    : 'Ctrl + click a POI to add or remove it. Key B = box selection.';

  const ul = document.createElement('ul');
  if (!multiSel.length) {
    const li = document.createElement('li');
    li.className = 'ms-empty';
    li.textContent = 'Nothing selected yet.';
    ul.appendChild(li);
  }
  multiSel.forEach(sel => {
    const li = document.createElement('li');
    const d = document.createElement('span');
    d.className = 'ms-d';
    d.style.background = sel.f.color;
    const n = document.createElement('div');
    n.className = 'ms-n';
    n.title = 'Show on the map';
    const b = document.createElement('b');
    b.textContent = sel.w.name || 'Nameless POI';
    const sm = document.createElement('small');
    sm.textContent = 'from layer ' + sel.f.name;
    n.append(b, sm);
    n.onclick = () => map.panTo([sel.w.lat, sel.w.lon]);
    const rm = makeButton('times', '', { cls: 'pp-del', title: 'Remove from the selection' });
    rm.onclick = () => toggleMultiSelect(sel.f, sel.w);
    li.append(d, n, rm);
    ul.appendChild(li);
  });

  const lab = document.createElement('label');
  lab.textContent = 'Copy to layer:';
  const sel = document.createElement('select');
  files.forEach((f, i) => sel.add(new Option(f.name, String(i))));
  sel.add(new Option('＋ Make new layer', 'new'));
  if (prevTarget && Array.from(sel.options).some(o => o.value === prevTarget)) sel.value = prevTarget;
  else sel.value = 'new';
  lab.appendChild(sel);

  const btns = document.createElement('div');
  btns.className = 'ms-btns';
  const clr = makeButton('eraser', 'Clear', { title: 'Clear the selection' });
  clr.onclick = clearMultiSelect;
  clr.disabled = !multiSel.length;
  const cp = makeButton('clone', 'Copy ' + multiSel.length + ' POIs', { cls: 'pp-primary' });
  cp.disabled = !multiSel.length;
  cp.onclick = () => copyMultiSelection(sel.value);
  btns.append(clr, cp);

  panel.append(head, hint, ul, lab, btns);
}

function copyMultiSelection(target) {
  if (!multiSel.length) return;
  let targetFile, skipped = 0;
  if (target === 'new') {
    const first = multiSel[0].f.name.replace(/\.[^.]+$/, '');
    const sameSource = multiSel.every(s => s.f === multiSel[0].f);
    const name = prompt('Name of the new layer:', (sameSource ? first : 'Selection') + '_Copy.gpx');
    if (name === null) return;
    if (!name.trim()) { alert('Please enter a name for the new layer.'); return; }
    targetFile = { name: name.trim(), color: nextColor(), wpts: [], lines: [], routes: [], group: null };
    files.push(targetFile);
  } else {
    targetFile = files[Number(target)];
    if (!targetFile) return;
  }
  multiSel.forEach(s => {
    if (s.f === targetFile) { skipped++; return; }    // staat al in die laag
    targetFile.wpts.push(cloneWaypoint(s.w));
  });
  const n = multiSel.length - skipped;
  draw(targetFile);
  clearMultiSelect();
  setMultiMode(false);
  renderList();
  save();
  msg(n + ' POI' + (n === 1 ? '' : 's') + ' copied to: ' + targetFile.name +
      (skipped ? ' (' + skipped + ' skipped: already in that layer)' : ''));
}

/* Kader trekken: Shift + slepen (altijd), of gewoon slepen als de "Box"-knop aan staat.
   Leaflets eigen Shift-zoomkader (boxZoom) wordt daarvoor uitgezet.
   De handlers staan in de capture-fase op window, zodat ze vóór Leaflet en vóór
   andere plug-ins komen (anders gaat de kaart pannen). */
function setBoxMode(on) {
  boxMode = !!on;
  map.getContainer().classList.toggle('ms-boxmode', boxMode);
  const b = document.getElementById('msBoxBtn');
  if (b) b.classList.toggle('on', boxMode);
}

// Sneltoets B: kadermodus aan/uit (zet zo nodig ook de selectiemodus aan).
// Handig op een touchpad: Windows negeert touchpad-klikken vaak zolang er een toets
// (zoals Shift) wordt ingedrukt, waardoor Shift + slepen daar niet werkt.
window.addEventListener('keydown', e => {
  if (e.key !== 'b' && e.key !== 'B') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  if (document.querySelector('dialog[open]')) return;
  e.preventDefault();
  if (!multiMode) setMultiMode(true);
  setBoxMode(!boxMode);
});

(function boxSelect() {
  map.boxZoom.disable();
  const box = map.getContainer();
  let start = null, rect = null, shiftHeld = false;
  window.addEventListener('keydown', e => { if (e.key === 'Shift') shiftHeld = true; }, true);
  window.addEventListener('keyup', e => { if (e.key === 'Shift') shiftHeld = false; }, true);
  window.addEventListener('blur', () => { shiftHeld = false; });

  function wantsBox(e) {
    if (e.button !== 0 || !box.contains(e.target)) return false;
    if (e.target.closest && e.target.closest('.leaflet-control, .leaflet-popup')) return false;
    return e.shiftKey || shiftHeld || boxMode;
  }
  function onDown(e) {
    if (!wantsBox(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();                   // geen kaart verslepen, geen andere handlers
    if (rect) return;                               // pointerdown en mousedown: maar één keer starten
    map.dragging.disable();
    start = map.mouseEventToLatLng(e);
    rect = L.rectangle([start, start], { color: '#f57c00', weight: 2, dashArray: '5 4', fillOpacity: .08, interactive: false }).addTo(map);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('mouseup', onUp, true);
  }
  window.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') onDown(e); }, true);
  window.addEventListener('mousedown', onDown, true);

  function onMove(e) { if (rect) { e.preventDefault(); rect.setBounds([start, map.mouseEventToLatLng(e)]); } }
  function onUp(e) {
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('mouseup', onUp, true);
    map.dragging.enable();
    if (!rect) return;
    const b = L.latLngBounds(start, map.mouseEventToLatLng(e));
    rect.remove(); rect = null; start = null;
    const a = map.latLngToContainerPoint(b.getNorthWest()), z = map.latLngToContainerPoint(b.getSouthEast());
    if (Math.abs(a.x - z.x) < 4 && Math.abs(a.y - z.y) < 4) return;   // alleen een klik
    // klik die na het slepen volgt niet als kaart-/markerklik laten tellen
    const swallow = ev => { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener('click', swallow, true);
    setTimeout(() => window.removeEventListener('click', swallow, true), 60);
    const hits = [];
    files.forEach(f => { if (!f.hidden) f.wpts.forEach(w => { if (b.contains([w.lat, w.lon])) hits.push({ f, w }); }); });
    addMultiSelect(hits);
    if (!hits.length) msg('No POIs in the box.');
  }
})();

/* Select-knop in de kaart (onder Edit / Route) */
const SelectControl = L.Control.extend({
  options: { position: 'topleft' },
  onAdd: function () {
    const b = L.DomUtil.create('button', 'leaflet-bar edit-toggle pp-btn');
    b.type = 'button';
    b.innerHTML = '<i class="fa fa-object-group"></i> Select';
    b.title = 'Select several POIs to copy them in one go';
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, 'click', () => setMultiMode(!multiMode));
    this._btn = b;
    return b;
  }
});
selectControl = new SelectControl().addTo(map);
changeHooks.push(() => { if (multiSel.length || multiMode) updateMultiSelect(); });

function setEdit(on) {
  editMode = on;
  document.body.classList.toggle('editing', on);
  editControl._btn.classList.toggle('on', on);
  if (!on) { setAction(null); deselect(); edMsg(''); }
  syncRouteButton();
  map.invalidateSize();
}

buildForm();
fillTargets();
map.on('click', onMapClickEdit);
$('edSave').addEventListener('click', applyForm);
$('edGeo').addEventListener('click', addressFromPosition);
$('edDel').addEventListener('click', deletePoint);
$('edCancel').addEventListener('click', () => {
  // Discard unsaved changes in the form and close it
  movingPoi = null;
  setAction(null);
  edMsg('');
  deselect();
});
// Copy-knop in het Edit POI-venster (zelfde als Copy in de marker-popup).
// Staat de knop nog niet in index.html, dan wordt hij hier na "Move" toegevoegd.
(function addEditorCopyButton() {
  let btn = $('edCopy');
  if (!btn) {
    btn = makeButton('clone', 'Copy', { title: 'Copy this POI to a layer…' });
    btn.id = 'edCopy';
    $('edMove').after(btn);
  }
  btn.addEventListener('click', () => {
    if (!selected || !files.includes(selected.f) || !selected.f.wpts.includes(selected.w)) return;
    showCopyDialog(selected.f, selected.w);
  });
})();

$('edMove').addEventListener('click', () => { setAction('move'); edMsg('Click on the map for the new position (Esc = cancel).'); });
$('edAdd').addEventListener('click', () => { setAction('add'); edMsg('Click on the map to place a new point (Esc = cancel).'); });
$('edClose').addEventListener('click', () => setEdit(false));
window.addEventListener('keydown', e => {
  if (e.key === 'Escape' && mapAction) {
    movingPoi = null;
    setAction(null);
    msg('');
    edMsg('');
  }
});

/* ---------- Events ---------- */
$('persist').addEventListener('change', save);
$('export').addEventListener('click', exportGpx);
$('pick').addEventListener('click', () => $('fileInput').click());

/* ---------- Nieuwe, lege laag (knop naast "Choose file…") ---------- */
// De naam wordt in een dialoogvenster opgegeven. De laag is daarna het doel voor "New POI" in de bewerkmodus,
// en wordt net als geladen bestanden bewaard (Remember in this browser) en geëxporteerd.
function showNewLayerDialog() {
  const dialog = document.createElement('dialog');
  dialog.style.cssText = 'border:1px solid #aaa;border-radius:8px;padding:20px;min-width:340px;max-width:90%;' +
    'box-shadow:0 4px 20px rgba(0,0,0,.25);font:14px Arial,Helvetica,sans-serif;';
  const title = document.createElement('h3');
  title.textContent = 'New layer';
  title.style.marginTop = '0';
  const label = document.createElement('label');
  label.textContent = 'Name of the layer:';
  label.style.cssText = 'display:block;margin-bottom:6px;';
  const input = document.createElement('input');
  input.type = 'text';
  input.style.cssText = 'width:100%;box-sizing:border-box;padding:8px;margin-bottom:6px;font:inherit;';
  let n = 1;
  while (files.some(f => f.name.toLowerCase() === ('new layer ' + n + '.gpx'))) n++;
  input.value = 'New layer ' + n;
  const err = document.createElement('div');
  err.style.cssText = 'color:#b3261e;font-size:12px;min-height:16px;margin-bottom:8px;';
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
  const cancel = makeButton('times', 'Cancel');
  const ok = makeButton('check', 'Create', { cls: 'pp-primary' });
  buttons.append(cancel, ok);
  dialog.append(title, label, input, err, buttons);
  document.body.appendChild(dialog);

  const create = () => {
    let name = input.value.trim().replace(/[\\/:*?"<>|]+/g, '');
    if (!name) { err.textContent = 'Give the layer a name.'; input.focus(); return; }
    if (!/\.[a-z0-9]{2,4}$/i.test(name)) name += '.gpx';
    if (files.some(f => f.name.toLowerCase() === name.toLowerCase())) { err.textContent = 'There is already a layer with this name.'; input.focus(); return; }
    dialog.close();
    const f = addWaypointFile(name, [], [], []);
    const sel = $('edTarget');                              // new POIs go to this layer
    if (sel) sel.value = String(files.indexOf(f));
    msg('New layer added: ' + name + '. Use Edit → New POI to add points.');
  };
  cancel.addEventListener('click', () => dialog.close());
  ok.addEventListener('click', create);
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); create(); }
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.showModal();
  input.select();
}

(function addNewLayerButton() {
  const pick = $('pick');
  if (!pick || $('newLayer')) return;
  const b = makeButton('plus', 'New layer', { title: 'Make a new, empty layer' });
  b.id = 'newLayer';
  b.style.marginLeft = '6px';
  b.addEventListener('click', showNewLayerDialog);
  pick.insertAdjacentElement('afterend', b);
  // ook op het dashboard (startpagina), want zonder lagen ligt dat over de kaart
  const dRow = document.querySelector('#dashView .d-row');
  if (dRow && !$('dNewLayer')) {
    const d = makeButton('plus', 'New layer', { title: 'Make a new, empty layer' });
    d.id = 'dNewLayer';
    d.addEventListener('click', showNewLayerDialog);
    dRow.appendChild(d);
  }
})();
$('fileInput').addEventListener('change', e => { handleFiles(e.target.files); e.target.value = ''; });
$('clear').addEventListener('click', () => {
  files.forEach(f => f.group && f.group.remove());
  files = []; deselect(); renderList(); save(); msg('');
});

let depth = 0;
window.addEventListener('dragenter', e => { e.preventDefault(); depth++; $('overlay').classList.add('on'); });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('dragleave', e => { e.preventDefault(); if (--depth <= 0) { depth = 0; $('overlay').classList.remove('on'); } });
window.addEventListener('drop', e => {
  e.preventDefault(); depth = 0; $('overlay').classList.remove('on');
  handleFiles(e.dataTransfer.files);
});

// Vangnet: knoppen van andere scripts (bv. "Export as GPI") die nog geen pp-btn-stijl hebben, krijgen die alsnog,
// met een passend Font Awesome-icoon als de tekst daarop lijkt.
(function upgradeButtons() {
  const ICONS = [[/export|upload/i, 'upload'], [/import|download/i, 'download'], [/choose|browse|open file|kies/i, 'folder-open-o'],
    [/clear|delete|remove|wis|verwijder/i, 'trash'], [/save|opslaan/i, 'floppy-o'], [/cancel|stop|annuleer/i, 'times'],
    [/search|zoek|find/i, 'search'], [/dashboard/i, 'home'], [/manual|help/i, 'info-circle'], [/move|verplaats/i, 'arrows'],
    [/copy|kopi/i, 'clone'], [/edit|bewerk/i, 'pencil'], [/new|add|nieuw|toevoeg/i, 'plus']];
  const upgrade = b => {
    if (b.classList.contains('pp-btn') || b.closest('.leaflet-control-zoom, .leaflet-popup, .pdb-tabs')) return;
    b.classList.add('pp-btn');
    if (b.querySelector('i.fa, svg')) return;
    const txt = b.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim();
    if (!txt) return;
    const hit = ICONS.find(([re]) => re.test(txt));
    if (!hit) return;
    b.textContent = '';
    const i = document.createElement('i'); i.className = 'fa fa-' + hit[1];
    b.append(i, ' ' + txt);
  };
  const scan = root => (root.matches && root.matches('button') ? [root] : []).concat(
    root.querySelectorAll ? Array.from(root.querySelectorAll('button')) : []).forEach(upgrade);
  const roots = ['panel', 'editor'].map(id => document.getElementById(id)).filter(Boolean);
  roots.forEach(r => {
    scan(r);
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && scan(n)))).observe(r, { childList: true, subtree: true });
  });
})();

restore();
