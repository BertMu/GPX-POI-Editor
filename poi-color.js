
/* =====================================================
   POI COLOR ADD-ON
   Automatische kleurtoekenning aan bekende waypoints
   ===================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'gpxMapAutoPinColors';

  // Kleuren per bekend GPX-symbool
  const SYMBOL_COLORS = {
    'hotel': 'orange',
    'lodging': 'orange',
    'restaurant': 'red',
    'bar': 'darkred',
    'cafe': 'orange',
    'campground': 'darkgreen',
    'summit': 'darkpurple',
    'scenic area': 'purple',
    'parking area': 'blue',
    'gas station': 'darkred',
    'information': 'cadetblue',
    'shopping center': 'orange',
    'museum': 'purple',
    'bike trail': 'green',
    'bicycle': 'green',
    'motorcycle': 'darkblue',
    'water': 'blue',
    'drinking water': 'blue',
    'flag, red': 'red',
    'flag, green': 'green',
    'flag, blue': 'blue',
    'pin, red': 'red',
    'pin, green': 'green',
    'pin, blue': 'blue',
    'restroom': 'purple',
    'picnic area': 'green',
    'car': 'cadetblue',
    'waterfall': 'blue',
    'mountain pass' : 'green'
  };

  // Automatische symbooltoekenning op basis van de POI-naam.
  // Dit wordt uitsluitend toegepast wanneer <sym> leeg is.
  // De toegewezen namen zijn bestaande/gebruikelijke GPX-symbolen.
  const SYMBOL_NAME_RULES = [
    { words: ['camping', 'campground', 'campingplatz'], sym: 'Campground', icon: 'tents' },
    { words: ['restaurant', 'eetcafe', 'eetcafé'], sym: 'Restaurant', icon: 'cutlery' },
    { words: ['cafe', 'café', 'coffee', 'koffiehuis', 'bakery', 'bakkerij'], sym: 'Cafe', icon: 'coffee' },
    { words: ['bar', 'pub', 'biercafe', 'biercafé'], sym: 'Bar', icon: 'beer' },
    { words: ['hotel', 'hostel', 'lodging', 'auberge', 'rifugio', 'refuge', 'berghütte'], sym: 'Hotel', icon: 'bed' },
    { words: ['parking', 'parkplatz', 'parkeerplaats'], sym: 'Parking Area', icon: 'car' },
    { words: ['gas station', 'fuel', 'tankstation', 'benzine'], sym: 'Gas Station', icon: 'gas-pump' },
    { words: ['museum','musée'], sym: 'Museum', icon: 'university' },
    { words: ['information', 'informatie', 'toeristeninfo', 'visitor center'], sym: 'Information', icon: 'info' },
    { words: ['shopping center', 'shopping centre', 'winkelcentrum'], sym: 'Shopping Center', icon: 'shopping-cart' },
    { words: ['bicycle', 'bike shop', 'fietsenmaker', 'fietsverhuur'], sym: 'Bicycle', icon: 'bicycle' },
    { words: ['scenic area', 'viewpoint', 'uitzichtpunt', 'uitkijkpunt', 'Aussichtspunkt'], sym: 'Scenic Area', icon: 'camera' },
    { words: ['drinking water', 'drinkwater', 'water point', 'watertappunt'], sym: 'Water', icon: 'water' },
    { words: ['Summit', 'col','mount', 'puerto', 'passo','Pass'], sym: 'Summit', icon: 'flag'},
    { words: ['cemetery', 'begraafplaats', 'graveyard', 'graveside', 'repository'], sym: 'Cemetery', icon: 'cross' },
    { words: ['church', 'chapel', 'kerk'], sym: 'Church', icon: 'church' },
    { words: ['waterfall', 'waterval', 'slap'], sym: 'Waterfall', icon: 'droplet' },
    { words: ['Pizza', 'pizzaria'], sym: 'Pizza', icon: 'pizza-slice' } ,
    { words: ['Water', 'Lake'], sym: 'Lake', icon: 'water' } 
  ];

  const registeredAutoSymbols = new Set();

  function containsNameTerm(name, term) {
    const escaped = normalize(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^a-z0-9])' + escaped + '($|[^a-z0-9])', 'i').test(name);
  }

  function assignMissingSymbols(wpts) {
    wpts.forEach(w => {
      // Een bestaand symbool (bijvoorbeeld 'Cafe') is altijd leidend.
      if (String(w.sym || '').trim()) return;

      const name = normalize(w.name);
      if (!name) return;

      for (const rule of SYMBOL_NAME_RULES) {
        if (rule.words.some(word => containsNameTerm(name, word))) {
          w.sym = rule.sym;
          const symbolKey = normalize(rule.sym);
          // Alleen een icoon registreren als het symbool nog geen eigen icoon heeft: anders zou bijv. 'Parking Area'
          // (square-parking uit gpx-map.js of symbols.json) door het icoon van deze regel worden overschreven.
          const hasIcon = typeof SYMBOL_ICON !== 'undefined' && !!SYMBOL_ICON[rule.sym.toLowerCase()];
          if (!hasIcon && !registeredAutoSymbols.has(symbolKey)) {
            GpxMap.registerSymbol(rule.sym, rule.icon);
            registeredAutoSymbols.add(symbolKey);
          }
          break;
        }
      }
    });
  }

  // Woorden waarop gezocht wordt als het symbool onbekend is
  const NAME_RULES = [
    { words: ['restaurant', 'food', 'eetcafe'], color: 'red' },
    { words: ['hotel', 'lodging', 'hostel'], color: 'blue' },
    { words: ['camping', 'campground'], color: 'darkgreen' },
    { words: ['museum','musée'], color: 'purple' },
    { words: ['parking', 'parkplatz'], color: 'gray' },
    { words: ['gas station', 'fuel', 'tankstation'], color: 'darkred' },
    { words: ['cafe', 'coffee', 'bakery', 'bakkerij'], color: 'orange' },
    { words: ['bar', 'pub'], color: 'darkred' },
    { words: ['water', 'drinking water'], color: 'blue' },
    { words: ['toilet', 'restroom', 'wc'], color: 'purple' },
    { words: ['bicycle', 'bike shop', 'fietsenmaker'], color: 'green' },
    { words: ['shopping', 'supermarket', 'supermarkt'], color: 'orange' },
    { words: ['viewpoint', 'scenic', 'uitzicht', 'Aussichtspunkt'], color: 'purple' },
    { words: ['information', 'info'], color: 'cadetblue' },
    { words: ['shelter', 'picnic'], color: 'green' },
    { words: ['webcam'], color: 'green' },
    { words: ['church', 'chapel', 'kerk'], color: 'gray' }
  ];

  let enabled = false;

  function normalize(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function isKnownColor(color) {
    return GpxMap.getPinColors().includes(color);
  }

  function getAutomaticColor(w) {

    // 1. Eerst het GPX-symbool controleren
    const sym = normalize(w.sym);

    if (sym && SYMBOL_COLORS[sym]) {
      return SYMBOL_COLORS[sym];
    }

    // 2. Als het symbool onbekend is: de naam controleren
    const name = normalize(w.name);

    for (const rule of NAME_RULES) {
      if (rule.words.some(word => name.includes(normalize(word)))) {
        return rule.color;
      }
    }

    // 3. Niet herkend: geen eigen kleur instellen
    return null;
  }

  function clearPreviousAutomaticColor(w) {
    // Alleen kleuren verwijderen die deze module zelf heeft ingesteld.
    // Handmatige kleuren en kleuren uit POI Search blijven behouden.
    if (w._poiAutoColor && w.color === w._poiAutoColor) {
      delete w.color;
    }
    if (w._poiAutoColorCss && w.colorCss === w._poiAutoColorCss) {
      delete w.colorCss;
    }
    delete w._poiAutoColor;
    delete w._poiAutoColorCss;
  }

  function colorWaypoints(wpts, source) {
    // Eerst ontbrekende symbolen aanvullen; bestaande symboolnamen blijven intact.
    assignMissingSymbols(wpts);

    wpts.forEach(w => {
      clearPreviousAutomaticColor(w);

      if (!enabled) return;

      // 1. Bestaande kleuren (bijvoorbeeld uit POI Search of handmatig)
      //    nooit overschrijven.
      if (w.color && isKnownColor(w.color)) return;

      // 2. Een kleur uit de GPX-extensie is expliciet en leidend.
      //    Deze wordt door de editor bijgewerkt en mag nooit door
      //    automatische symbool-/naamkleuren worden vervangen.
      if (w.gpxColorCss) {
        w.colorCss = w.gpxColorCss;
        return;
      }

      // 3. Alleen zonder expliciete GPX-kleur automatische regels toepassen.
      const color = getAutomaticColor(w);
      if (color && isKnownColor(color)) {
        w.color = color;
        w._poiAutoColor = color;
      }
    });
  }

  // Optie naast Remember in this Browser plaatsen
  function createOption() {

    const persist = document.getElementById('persist');

    if (!persist || document.getElementById('autoPinColors')) return;

    const oldLabel = persist.closest('label') || persist.parentElement;

    // zelfde opmaak als de andere vinkjes in het paneel (#panel label: blok, 10px erboven)
    const label = document.createElement('label');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = 'autoPinColors';
    checkbox.checked = enabled;

    const text = document.createElement('span');
    text.textContent = ' Color known symbols';

    label.append(checkbox, text);
    oldLabel.insertAdjacentElement('afterend', label);

    checkbox.addEventListener('change', () => {
      enabled = checkbox.checked;

      try {
        localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
      } catch (e) {
        console.warn('Could not save color preference.', e);
      }

      // Pas de keuze direct toe op reeds geladen waypoints.
      if (window.GpxMap && typeof GpxMap.refreshWaypoints === 'function') {
        GpxMap.refreshWaypoints();
      }
    });
  }

  // Instelling onafhankelijk van Remember in this Browser laden
  try {
    enabled = localStorage.getItem(STORAGE_KEY) === '1';
  } catch (e) {
    enabled = false;
  }

  // Registreren bij de GPX-kaart
  if (!window.GpxMap || !GpxMap.onWaypointsAdded) {
    console.error('POI Color: GpxMap API not available.');
    return;
  }

  GpxMap.onWaypointsAdded(colorWaypoints);

  createOption();

  // gpx-map.js herstelt browser-opgeslagen bestanden voordat deze module
  // wordt geladen. Pas de ingestelde kleurvoorkeur daarom ook daarop toe.
  if (typeof GpxMap.refreshWaypoints === 'function') {
    GpxMap.refreshWaypoints();
  }

})();
