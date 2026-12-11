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
 * poi-cluster.js - clusters the POIs (waypoints) on the map with Leaflet.markercluster
 *
 * Load Leaflet.markercluster (css + js) and then this file directly AFTER gpx-map.js:
 *   <link rel="stylesheet" href=".../leaflet.markercluster/1.5.3/MarkerCluster.css">
 *   <link rel="stylesheet" href=".../leaflet.markercluster/1.5.3/MarkerCluster.Default.css">
 *   <script src=".../leaflet.markercluster/1.5.3/leaflet.markercluster.js"></script>
 *   <script src="gpx-map.js"></script>
 *   <script src="poi-cluster.js"></script>
 *
 * Every layer (file) gets its own cluster group inside its layer group, so switching a layer on/off, removing it,
 * editing and moving points keep working as before. A cluster has the colour of its layer. Tracks, routes and
 * route points are not clustered. From zoom level 17 the points are shown one by one; points on exactly the
 * same spot are spread out ("spiderfy") when you click the cluster. A layer with fewer than 20 POIs is not clustered
 * (opts.min), and a cluster whose POIs all have the same symbol shows that icon with the number as a badge.
 * The checkbox "Cluster POIs" in the panel switches clustering on or off (remembered in this browser).
 */
(function () {
  'use strict';

  const G = window.GpxMap;
  if (!G || !G.map || !G.getFiles) { console.error('poi-cluster.js: load it after gpx-map.js.'); return; }
  if (!L.markerClusterGroup) { console.error('poi-cluster.js: load leaflet.markercluster.js first.'); return; }
  const map = G.map;
  const STORE = 'gpxPoiCluster';
  const opts = { on: true, radius: 45, untilZoom: 17, min: 20 };   // min: a layer with fewer POIs is not clustered
  try { Object.assign(opts, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch (e) { /* ignore */ }
  const saveOpts = () => { try { localStorage.setItem(STORE, JSON.stringify(opts)); } catch (e) { /* ignore */ } };

  /* ---------- Styles: round cluster in the colour of the layer ---------- */
  const css = document.createElement('style');
  css.textContent = `
    .pc-cluster { background: transparent; }
    .pc-cluster div { position: relative; box-sizing: border-box; width: 100%; height: 100%; border-radius: 50%; color: #fff;
      border: 3px solid rgba(255,255,255,.85); box-shadow: 0 1px 4px rgba(0,0,0,.45);
      display: flex; align-items: center; justify-content: center; font: bold 12px Arial, Helvetica, sans-serif; }
    .pc-cluster div i { font-size: 13px; }
    .pc-cluster div b { position: absolute; top: -7px; right: -9px; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box;
      border-radius: 9px; background: #fff; color: #222; border: 1px solid rgba(0,0,0,.25); font: bold 11px/16px Arial, Helvetica, sans-serif; text-align: center; }
    #pcRow { display: block; margin: 10px 0 0; cursor: pointer; }`;
  document.head.appendChild(css);

  // Font Awesome icon name of a POI marker (awesome marker or the custom-colour marker of gpx-map.js)
  function iconOf(m) {
    const o = m.options && m.options.icon && m.options.icon.options;
    if (!o) return '';
    if (o.icon && typeof o.icon === 'string') return o.icon;
    const hit = /fa-([a-z0-9-]+)/.exec(o.html || '');
    return hit ? hit[1] : '';
  }

  // a cluster of POIs that all have the same symbol shows that icon with the number as a badge,
  // so it is clear that e.g. two parking places are together; a mixed cluster shows only the number
  function clusterIcon(color) {
    return c => {
      const n = c.getChildCount(), size = n < 10 ? 30 : n < 100 ? 36 : n < 1000 ? 42 : 48;
      const icons = new Set(c.getAllChildMarkers().map(iconOf));
      const one = icons.size === 1 ? Array.from(icons)[0] : '';
      const html = one && /^[a-z0-9-]+$/.test(one)
        ? '<div style="background:' + color + '"><i class="fa fa-' + one + '"></i><b>' + n + '</b></div>'
        : '<div style="background:' + color + '">' + n + '</div>';
      return L.divIcon({ className: 'pc-cluster', iconSize: [size, size], html });
    };
  }

  /* ---------- Put the POI markers of one layer in a cluster group ---------- */
  function clusterize(f) {
    if (!f || !f.group || f._pcFor === f.group) return;        // nothing drawn yet, or this drawing is done already
    f._pcFor = f.group;
    f._cluster = null;
    if (!opts.on) return;
    const markers = [];
    f.group.eachLayer(l => { if (l instanceof L.Marker) markers.push(l); });   // POIs; route points are circle markers
    if (markers.length < Math.max(2, opts.min || 0)) return;      // a small layer: every POI stays visible
    const cg = L.markerClusterGroup({
      maxClusterRadius: opts.radius, disableClusteringAtZoom: opts.untilZoom,
      spiderfyOnMaxZoom: true, showCoverageOnHover: false, chunkedLoading: true,
      iconCreateFunction: clusterIcon(f.color || '#1a73e8')
    });
    markers.forEach(m => f.group.removeLayer(m));
    cg.addLayers(markers);
    f.group.addLayer(cg);
    f._cluster = cg;
  }
  const clusterAll = () => G.getFiles().forEach(f => { try { clusterize(f); } catch (e) { console.error(e); } });

  // gpx-map.js draws a layer with the global function draw(f): wrap it, so every new drawing is clustered at once.
  if (typeof window.draw === 'function' && !window.draw._pc) {
    const orig = window.draw;
    const wrapped = function (f) { const r = orig.apply(this, arguments); try { clusterize(f); } catch (e) { console.error(e); } return r; };
    wrapped._pc = true;
    window.draw = wrapped;
  }
  // safety net (e.g. if draw is not global in a later version): check after every change of a layer
  map.on('layeradd', e => { if (G.getFiles().some(f => f.group === e.layer)) setTimeout(clusterAll, 0); });
  G.onChange && G.onChange(clusterAll);

  /* ---------- Checkbox in the panel ---------- */
  function redrawAll() {
    G.getFiles().forEach(f => { f._pcFor = null; G.addWaypointsToFile(f, []); });   // draws every layer again
  }
  const persist = document.getElementById('persist');
  const row = document.createElement('label');
  row.id = 'pcRow';
  row.innerHTML = '<input type="checkbox" id="pcOn"> Cluster POIs';
  if (persist && persist.closest('label')) persist.closest('label').after(row);
  else (document.getElementById('panel') || document.body).appendChild(row);
  const cb = row.querySelector('input');
  cb.checked = !!opts.on;
  cb.addEventListener('change', () => { opts.on = cb.checked; saveOpts(); redrawAll(); });

  /* ---------- For other scripts ---------- */
  // the cluster group that holds this marker (or null)
  function clusterOf(marker) {
    let found = null;
    G.getFiles().forEach(f => { if (!found && f._cluster && f._cluster.hasLayer(marker)) found = f._cluster; });
    return found;
  }
  // all POI markers of a layer, clustered or not
  function markersOf(f) {
    const out = [];
    if (!f || !f.group) return out;
    f.group.eachLayer(l => { if (l instanceof L.MarkerClusterGroup) out.push(...l.getLayers()); else out.push(l); });
    return out;
  }
  // zoom/spiderfy until the marker is visible, then call done (e.g. to open its popup)
  function show(marker, done) {
    const cg = clusterOf(marker);
    if (cg && map.hasLayer(cg)) cg.zoomToShowLayer(marker, done || (() => {}));
    else if (done) done();
  }

  clusterAll();
  window.PoiCluster = { clusterize, markersOf, show, clusterOf, options: opts, redraw: redrawAll };
})();
