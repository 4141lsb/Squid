/* AGENT.IO Terminal – Web-Prototyp
   Alles clientseitig simuliert: Welt, KI-Agenten, Dead Drops, Missions-Logik. */

'use strict';

/* ============ Statische Welt: Pilotsektor Berlin ============ */

const AGENCIES = {
  syndicate: {
    name: 'SYNDICATE',
    color: '#e05252',
    motto: 'Information ist Währung.',
    desc: 'Ein Netzwerk aus Schmugglern und Datenhändlern. Das Syndicate handelt mit allem, was sich beweisen lässt – und mit manchem, was sich nicht beweisen lässt.'
  },
  oracle: {
    name: 'ORACLE',
    color: '#48c4d8',
    motto: 'Wer sieht, gewinnt.',
    desc: 'Ex-Analysten, Krypto-Experten, Observateurs. Oracle sammelt Signale, wo andere Rauschen sehen – und schlägt präzise und ohne Vorwarnung zu.'
  },
  consortium: {
    name: 'KONSORTIUM',
    color: '#e8b23a',
    motto: 'Ordnung durch Zugriff.',
    desc: 'Gegründet von Ehemaligen aus Geheimdiensten und Konzern-Sicherheit. Das Konsortium glaubt an Struktur, Hierarchie – und an den langen Hebel.'
  }
};

const POIS = [
  { id: 'alex',     name: 'ALEXANDERPLATZ',      lat: 52.5219, lng: 13.4132 },
  { id: 'btor',     name: 'BRANDENBURGER TOR',   lat: 52.5163, lng: 13.3777 },
  { id: 'hbf',      name: 'HAUPTBAHNHOF',        lat: 52.5251, lng: 13.3694 },
  { id: 'potsd',    name: 'POTSDAMER PLATZ',     lat: 52.5097, lng: 13.3750 },
  { id: 'gend',     name: 'GENDARMENMARKT',      lat: 52.5137, lng: 13.3929 },
  { id: 'mauer',    name: 'MAUERPARK',           lat: 52.5400, lng: 13.4028, safe: true },
  { id: 'tempel',   name: 'TEMPELHOFER FELD',    lat: 52.4736, lng: 13.4017, safe: true },
  { id: 'ostbf',    name: 'OSTBAHNHOF',          lat: 52.5103, lng: 13.4348 },
  { id: 'hacke',    name: 'HACKESCHER MARKT',    lat: 52.5216, lng: 13.4021 },
  { id: 'gorli',    name: 'GÖRLITZER PARK',      lat: 52.4969, lng: 13.4364, safe: true },
  { id: 'museum',   name: 'MUSEUMSINSEL',        lat: 52.5169, lng: 13.3989 },
  { id: 'cpcharlie',name: 'CHECKPOINT CHARLIE',  lat: 52.5075, lng: 13.3903 },
  { id: 'treptow',  name: 'TREPTOWER PARK',      lat: 52.4913, lng: 13.4660, safe: true },
  { id: 'friedr',   name: 'U FRIEDRICHSTRASSE',  lat: 52.5205, lng: 13.3872 }
];

const PACKAGE_TYPES = ['MIKROFILM', 'DATENSTICK', 'ONE-TIME-PAD', 'AKTE "NACHTIGALL"', 'CHIFFRIERGERÄT', 'FILMKAPSEL'];

const PACKAGE_HUE = { 'MIKROFILM': 'Mikrofilm-Kapsel', 'DATENSTICK': 'verschlüsselter Datenstick' };

const WORLD = {
  center: [13.397, 52.514],
  zoom: 12.2,
  poiArriveRadius: 45,      // Meter – "am POI"
  safeRadius: 160,          // Meter – Safe-House-Zone
  enemySearchRadius: 220,   // Meter – Suchkreis Gegner
  exposureLimitMs: 6000,    // so lange darf man im Suchkreis getragen werden
  playerSpeedMin: 5,        // m/s
  playerSpeedMax: 28,       // m/s (Demo-Tempo)
  enemySpeed: 1.8,          // m/s
  walkSpeed: 1.6            // m/s – Fußweg-Annahme für Timer-Kalkül
};

/* ============ Spielzustand ============ */

const state = {
  started: false,
  agencyKey: null,
  codename: '',
  pos: { lat: 52.5163, lng: 13.3800 },   // Start: nahe Brandenburger Tor
  dest: null,
  integrity: 92,
  xp: 0,
  credits: 0,
  carrying: null,          // Paket-Objekt oder null
  activeMission: null,
  scanning: null,          // { startedAt } während 10s-Scan
  exposureMs: 0,
  enemies: [],
  drops: [],
  missions: [],
  filter: 'all',
  log: [],
  eventSeq: 0,
  gps: { active: false, watchId: null, accuracy: null, firstFixDone: false }
};

let missionSeq = 0;
let lastActiveSig = '';

/* ============ Geometrie-Helfer ============ */

function haversine(a, b) {
  const R = 6371000;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function circlePolygon(lng, lat, radiusM, steps = 56) {
  const pts = [];
  const latR = radiusM / 111320;
  const lngR = radiusM / (111320 * Math.cos(lat * Math.PI / 180));
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    pts.push([lng + Math.cos(t) * lngR, lat + Math.sin(t) * latR]);
  }
  return [pts];
}

function poiById(id) { return POIS.find(p => p.id === id); }

function inSafeHouse(pos) {
  return POIS.some(p => p.safe && haversine(pos, p) < WORLD.safeRadius);
}

/* ============ Karte ============ */

let map;
const markers = {};      // poiId -> POI-Label-Marker
const dropMarkers = {};  // dropId -> Marker
let selfMarker, destMarker = null, targetMarker = null, lastTargetPoiId = null;
const enemyMarkers = {};

const mapSource = {
  version: 8,
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {
    basemap: {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
        'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
        'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors © CARTO'
    }
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#0a0e12' } },
    { id: 'tiles', type: 'raster', source: 'basemap', paint: { 'raster-opacity': 0.85 } }
  ]
};

function initMap() {
  map = new maplibregl.Map({
    container: 'map',
    style: mapSource,
    center: WORLD.center,
    zoom: WORLD.zoom,
    attributionControl: false
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

  map.on('load', () => {
    // Safe Houses als Flächen
    const safeFeatures = POIS.filter(p => p.safe).map(p => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: circlePolygon(p.lng, p.lat, WORLD.safeRadius) }
    }));
    map.addSource('safehouses', { type: 'geojson', data: { type: 'FeatureCollection', features: safeFeatures } });
    map.addLayer({
      id: 'safe-fill', type: 'fill', source: 'safehouses',
      paint: { 'fill-color': '#2c6e4c', 'fill-opacity': 0.16 }
    });
    map.addLayer({
      id: 'safe-line', type: 'line', source: 'safehouses',
      paint: { 'line-color': '#4fd08a', 'line-width': 1, 'line-opacity': 0.5, 'line-dasharray': [2, 2] }
    });

    // Feindliche Suchkreise (dynamisch)
    map.addSource('enemyzones', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'enemy-fill', type: 'fill', source: 'enemyzones',
      paint: { 'fill-color': '#e05252', 'fill-opacity': 0.08 }
    });
    map.addLayer({
      id: 'enemy-line', type: 'line', source: 'enemyzones',
      paint: { 'line-color': '#e05252', 'line-width': 1, 'line-opacity': 0.55, 'line-dasharray': [3, 2] }
    });

    // POI-Labels
    POIS.forEach(p => {
      const el = document.createElement('div');
      el.className = 'poi-label';
      el.textContent = p.name;
      markers[p.id] = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([p.lng, p.lat])
        .addTo(map);
    });

    // Spieler
    const selfEl = document.createElement('div');
    selfEl.className = 'self-marker';
    selfEl.innerHTML = '<div class="ring"></div><div class="dot"></div>';
    selfMarker = new maplibregl.Marker({ element: selfEl })
      .setLngLat([state.pos.lng, state.pos.lat])
      .addTo(map);

    // GPS-Genauigkeitskreis (dynamisch)
    map.addSource('selfaccuracy', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'selfaccuracy-fill', type: 'fill', source: 'selfaccuracy',
      paint: { 'fill-color': '#4fd08a', 'fill-opacity': 0.10 }
    });
    map.addLayer({
      id: 'selfaccuracy-line', type: 'line', source: 'selfaccuracy',
      paint: { 'line-color': '#4fd08a', 'line-width': 1, 'line-opacity': 0.45, 'line-dasharray': [2, 3] }
    });

    // Gegner-Marker
    state.enemies.forEach(e => {
      const el = document.createElement('div');
      el.className = 'enemy-marker';
      el.innerHTML = '<div class="ring"></div><div class="dot"></div>';
      enemyMarkers[e.id] = new maplibregl.Marker({ element: el })
        .setLngLat([e.pos.lng, e.pos.lat])
        .addTo(map);
    });

    // Dead Drops
    state.drops.forEach(d => renderDrop(d));
  });

  map.on('click', e => {
    if (!state.started) return;
    if (state.gps.active) return;
    const target = { lat: e.lngLat.lat, lng: e.lngLat.lng };
    if (e.originalEvent.shiftKey) {
      state.pos = target;
      state.dest = null;
      clearDestMarker();
    } else {
      state.dest = target;
      setDestMarker(target);
    }
  });
}

function setDestMarker(p) {
  clearDestMarker();
  const el = document.createElement('div');
  el.className = 'dest-flag';
  el.textContent = '◇';
  destMarker = new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map);
}
function clearDestMarker() { if (destMarker) { destMarker.remove(); destMarker = null; } }

function updateTargetMarker() {
  let poi = null;
  const m = state.activeMission;
  if (m) {
    if (m.type === 'recon') poi = poiById(m.poiId);
    else if (state.carrying) poi = poiById(m.destPoiId);
    else poi = state.drops.find(d => d.id === m.dropId).poi;
  }
  if (!poi) {
    if (targetMarker) { targetMarker.remove(); targetMarker = null; }
    lastTargetPoiId = null;
    return;
  }
  if (targetMarker && lastTargetPoiId !== poi.id) { targetMarker.remove(); targetMarker = null; }
  if (!targetMarker) {
    const el = document.createElement('div');
    el.className = 'target-marker';
    el.textContent = '◎';
    targetMarker = new maplibregl.Marker({ element: el }).setLngLat([poi.lng, poi.lat]).addTo(map);
    lastTargetPoiId = poi.id;
  }
}

function renderDrop(d) {
  if (dropMarkers[d.id]) { dropMarkers[d.id].remove(); }
  const el = document.createElement('div');
  el.className = 'drop-marker' + (d.reserved ? ' reserved' : '');
  el.innerHTML = '<span>▦</span>';
  el.title = 'DEAD DROP ' + d.code;
  dropMarkers[d.id] = new maplibregl.Marker({ element: el })
    .setLngLat([d.poi.lng, d.poi.lat])
    .addTo(map);
}

function refreshEnemyZones() {
  if (!map || !map.getSource('enemyzones')) return;
  const features = state.enemies.map(e => ({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: circlePolygon(e.pos.lng, e.pos.lat, WORLD.enemySearchRadius) }
  }));
  map.getSource('enemyzones').setData({ type: 'FeatureCollection', features });
}

/* ============ Echtes GPS ============ */

function initGpsToggle() {
  document.getElementById('gps-toggle').addEventListener('click', () => {
    if (!state.started) return;
    if (state.gps.active) stopGps();
    else startGps();
  });
  updateHint();
}

function gpsAvailable() {
  return 'geolocation' in navigator && window.isSecureContext;
}

function startGps() {
  if (!gpsAvailable()) {
    setGpsButton('error', 'GPS: NICHT VERFÜGBAR');
    comm('alert', 'System: GPS benötigt eine sichere Verbindung (HTTPS oder localhost). Simulation bleibt aktiv.');
    updateHint();
    return;
  }
  state.gps.active = true;
  state.gps.firstFixDone = false;
  setGpsButton('on', 'GPS: AKTIV ...');
  comm('system', 'GPS-KOPPLUNG läuft … warte auf ersten Satelliten-Fix.');
  state.gps.watchId = navigator.geolocation.watchPosition(onGpsFix, onGpsError, {
    enableHighAccuracy: true,
    maximumAge: 2000,
    timeout: 20000
  });
  updateHint();
}

function stopGps() {
  if (state.gps.watchId !== null) {
    navigator.geolocation.clearWatch(state.gps.watchId);
    state.gps.watchId = null;
  }
  state.gps.active = false;
  state.gps.accuracy = null;
  setGpsButton('', 'GPS: AUS');
  clearAccuracyCircle();
  comm('system', 'GPS-KOPPLUNG getrennt. Simulation (Klick-Bewegung) wieder aktiv.');
  updateHint();
}

function onGpsFix(pos) {
  if (!state.gps.active) return;
  state.pos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
  state.gps.accuracy = pos.coords.accuracy;
  state.dest = null;
  clearDestMarker();
  if (selfMarker) selfMarker.setLngLat([state.pos.lng, state.pos.lat]);
  updateAccuracyCircle();
  if (!state.gps.firstFixDone) {
    state.gps.firstFixDone = true;
    setGpsButton('on', 'GPS: AKTIV ±' + Math.round(state.gps.accuracy) + 'M');
    comm('success', '✔ GPS-FIX erhalten: ±' + Math.round(state.gps.accuracy) + ' m. Dein Agent folgt jetzt deiner echten Position.');
    comm('alert', 'Hinweis: Kartenausschnitte werden live von CARTO geladen – daraus lässt sich deine ungefähre reale Position ableiten. Für den Prod-Betrieb: eigener Tile-Dienst (EU), siehe README.');
    if (map) map.flyTo({ center: [state.pos.lng, state.pos.lat], zoom: Math.max(map.getZoom(), 14), duration: 1200 });
  } else {
    setGpsButton('on', 'GPS: AKTIV ±' + Math.round(state.gps.accuracy) + 'M');
  }
  updateHint();
}

function onGpsError(err) {
  if (err.code === err.PERMISSION_DENIED) {
    comm('alert', 'System: GPS-Zugriff verweigert. Simulation bleibt aktiv.');
    stopGps();
    setGpsButton('error', 'GPS: VERWEIGERT');
  } else if (err.code === err.POSITION_UNAVAILABLE || err.code === err.TIMEOUT) {
    comm('alert', 'System: Kein GPS-Signal (' + (err.message || 'unbekannter Grund') + '). Weitere Versuche laufen …');
  }
  updateHint();
}

function updateAccuracyCircle() {
  if (!map || !map.getSource('selfaccuracy') || state.gps.accuracy == null) return;
  const features = [{
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: circlePolygon(state.pos.lng, state.pos.lat, Math.max(state.gps.accuracy, 5)) }
  }];
  map.getSource('selfaccuracy').setData({ type: 'FeatureCollection', features });
}

function clearAccuracyCircle() {
  if (map && map.getSource('selfaccuracy')) {
    map.getSource('selfaccuracy').setData({ type: 'FeatureCollection', features: [] });
  }
}

function setGpsButton(cls, label) {
  const btn = document.getElementById('gps-toggle');
  btn.className = cls;
  btn.textContent = label;
}

function updateHint() {
  const hint = document.getElementById('status-hint');
  if (state.gps.active) {
    hint.textContent = state.gps.accuracy == null
      ? 'GPS aktiv – warte auf ersten Fix (draußen geht es schneller).'
      : 'GPS AKTIV (±' + Math.round(state.gps.accuracy) + ' m) – dein Agent folgt deiner echten Position.';
  } else {
    hint.textContent = 'Klicke auf die Karte, um deinen Agenten zu bewegen. SHIFT+Klick = sofortige Verlegung (Demo).';
  }
}

/* ============ Weltgenerierung ============ */

function seedWorld() {
  // Dead Drops an nicht-Safe-House-POIs
  const dropPois = POIS.filter(p => !p.safe);
  const codes = 'KAPSEL-07;GLASFALL-2;NACHTBLICK-9;ROTBUCH-3;STAHLAKTE-5;WINTERFUNK-1;SCHWARZBRIEF-4;KRYPTON-8'.split(';');
  state.drops = dropPois.slice(0, 8).map((p, i) => ({
    id: 'drop' + i,
    code: codes[i % codes.length],
    poi: p,
    reserved: false
  }));

  // KI-Gegner der beiden anderen Agencies
  const others = Object.keys(AGENCIES).filter(k => k !== state.agencyKey);
  state.enemies = [0, 1, 2].map(i => {
    const start = dropPois[(i * 4 + 1) % dropPois.length];
    return {
      id: 'enemy' + i,
      agencyKey: others[i % others.length],
      codename: ['SCHATTEN-6', 'KIEBITZ', 'BLEISTIFT'][i],
      pos: { lat: start.lat, lng: start.lng },
      target: null
    };
  });
}

function missionTitle(type, poi, drop, destPoi) {
  if (type === 'recon') return 'SIGNAL-SCAN: ' + poi.name;
  return 'KURIER: ' + drop.code + ' → ' + destPoi.name;
}

function makeMission() {
  missionSeq++;
  const type = Math.random() < 0.45 ? 'recon' : 'courier';
  if (type === 'recon') {
    const poi = POIS[Math.floor(Math.random() * POIS.length)];
    const minutes = 12 + Math.floor(Math.random() * 10);
    return {
      id: 'm' + missionSeq,
      type: 'recon',
      title: missionTitle('recon', poi),
      desc: 'Erreiche den belebten POI und führe einen 10-sekündigen Signal-Scan durch. Erwartet: Verkehrsdaten, Gesichts-Dichte, Funksignaturen.',
      poiId: poi.id,
      reward: 80 + Math.floor(Math.random() * 60),
      xp: 20,
      expiresAt: Date.now() + minutes * 60000,
      minutes
    };
  }
  const freeDrops = state.drops.filter(d => !d.reserved);
  if (!freeDrops.length) return makeReconFallback();
  const drop = freeDrops[Math.floor(Math.random() * freeDrops.length)];
  const destPool = POIS.filter(p => p.id !== drop.poi.id);
  const destPoi = destPool[Math.floor(Math.random() * destPool.length)];
  const pkg = PACKAGE_TYPES[Math.floor(Math.random() * PACKAGE_TYPES.length)];
  const minutes = Math.max(10, Math.round(haversine(drop.poi, destPoi) / WORLD.walkSpeed / 60) + 6);
  return {
    id: 'm' + missionSeq,
    type: 'courier',
    title: missionTitle('courier', null, drop, destPoi),
    desc: 'Nimm ' + (PACKAGE_HUE[pkg] || 'das Paket') + ' (' + pkg + ') am Dead Drop auf und bring es zum Ziel-POI. Feindliche Suchkreise können dich enttarnen – nutze Safe Houses.',
    dropId: drop.id,
    destPoiId: destPoi.id,
    packageType: pkg,
    reward: 150 + Math.floor(Math.random() * 120),
    xp: 35,
    expiresAt: Date.now() + minutes * 60000,
    minutes
  };
}

function makeReconFallback() {
  missionSeq++;
  const poi = POIS[Math.floor(Math.random() * POIS.length)];
  return {
    id: 'm' + missionSeq,
    type: 'recon',
    title: missionTitle('recon', poi),
    desc: 'Erreiche den belebten POI und führe einen 10-sekündigen Signal-Scan durch.',
    poiId: poi.id,
    reward: 90,
    xp: 20,
    expiresAt: Date.now() + 15 * 60000,
    minutes: 15
  };
}

function replenishMissions() {
  while (state.missions.filter(m => m.status === 'available').length < 5) {
    const m = makeMission();
    m.status = 'available';
    state.missions.push(m);
  }
  state.missions = state.missions.filter(m => m.status === 'available' || m === state.activeMission);
}

/* ============ COMM-LINK ============ */

function comm(kind, text) {
  const agencyColor = state.agencyKey ? AGENCIES[state.agencyKey].color : '';
  state.log.unshift({ kind, text, agencyColor, time: new Date() });
  if (state.log.length > 60) state.log.pop();
  renderComm();
}

const WORLD_TICKER = [
  'ORACLE-Signal in Kreuzberg geortet – Quellendichte steigt.',
  'Konsortium-Konvoi zuletzt gesichtet: Hauptbahnhof, Gleis 14.',
  'Unbestätigte Meldung: Eine Mikrofilm-Kapsel soll in Mitte gewechselt haben.',
  'Sicherheitsstufe für Innenstadt angehoben. Größere Feindpräsenz möglich.',
  'Zwielichtige Figur am Gendarmenmarkt beobachtet – wem dient sie?',
  'Wetterdienst: Funksignaturen heute außergewöhnlich klar.',
  'Krypto-Zentrale Oslo meldet erhöhten Datenverkehr aus Berlin.',
  'Ein Datastick des Syndicates soll die Stadt nie erreicht haben.'
];

function startTicker() {
  setInterval(() => {
    if (!state.started) return;
    if (Math.random() < 0.5) comm('world', '» ' + WORLD_TICKER[Math.floor(Math.random() * WORLD_TICKER.length)]);
  }, 25000);
}

/* ============ UI-Rendering ============ */

function renderComm() {
  const el = document.getElementById('comm-log');
  el.textContent = '';
  state.log.forEach(m => {
    const msg = document.createElement('div');
    msg.className = 'comm-msg ' + m.kind;
    if (m.kind === 'agency') msg.style.setProperty('--agency', m.agencyColor);
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = m.time.toTimeString().slice(0, 8) + ' UTC+1';
    msg.appendChild(t);
    msg.appendChild(document.createTextNode(m.text));
    el.appendChild(msg);
  });
}

function fmtTimer(ms) {
  if (ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

function renderHeader() {
  const a = AGENCIES[state.agencyKey];
  document.getElementById('chip-agency').textContent = a.name;
  document.getElementById('chip-agency').style.color = a.color;
  document.getElementById('chip-codename').textContent = state.codename;
  const level = clearanceLevel();
  document.getElementById('chip-clearance').textContent = 'CLR ' + level + ' (' + state.xp + ' XP)';
  const chipI = document.getElementById('chip-integrity');
  chipI.textContent = 'INTEGRITÄT ' + state.integrity + '%';
  chipI.style.color = state.integrity >= 80 ? 'var(--green)' : 'var(--red)';
  document.getElementById('chip-credits').textContent = 'CYBER$ ' + state.credits;
}

function clearanceLevel() { return Math.floor(state.xp / 50) + 1; }

function renderMissions() {
  const list = document.getElementById('mission-list');
  const avail = state.missions.filter(m => m.status === 'available' && (state.filter === 'all' || m.type === state.filter));
  if (!avail.length) {
    list.innerHTML = '<div class="comm-msg world">Keine Aufträge im Sektor. Neue Meldungen folgen.</div>';
    return;
  }
  list.innerHTML = avail.map(m => {
    const typeLabel = m.type === 'recon' ? 'AUFKLÄRUNG' : 'KURIER / DEAD DROP';
    const dest = m.type === 'courier' ? poiById(m.destPoiId).name : poiById(m.poiId).name;
    return '<div class="mission-card" data-mission="' + m.id + '">' +
      '<div class="m-type ' + m.type + '">' + typeLabel + '</div>' +
      '<div class="m-title">' + m.title + '</div>' +
      '<div class="m-meta"><span class="hot">CYBER$ ' + m.reward + '</span>' +
      '<span>' + m.xp + ' XP</span><span>TIMER ' + m.minutes + ' MIN</span><span>' + dest + '</span></div>' +
      '</div>';
  }).join('');
  list.querySelectorAll('.mission-card').forEach(card => {
    card.addEventListener('click', () => acceptMission(card.dataset.mission));
  });
}

function renderActiveMission() {
  const box = document.getElementById('active-mission');
  const status = document.getElementById('status-mission');
  const m = state.activeMission;
  if (!m) { box.classList.add('hidden'); status.textContent = ''; lastActiveSig = ''; return; }
  box.classList.remove('hidden');
  const remain = m.expiresAt - Date.now();
  const poi = poiById(m.poiId || m.destPoiId);
  let objective, actionBtn = '';
  if (m.type === 'recon') {
    const near = haversine(state.pos, poiById(m.poiId)) < WORLD.poiArriveRadius;
    if (state.scanning) {
      objective = 'SIGNAL-SCAN läuft … nicht bewegen!';
    } else if (near) {
      objective = 'Position bestätigt: ' + poiById(m.poiId).name;
      actionBtn = '<button class="action-btn" id="scan-btn">SIGNAL-SCAN STARTEN (10 s)</button>';
    } else {
      objective = 'Bewege deinen Agenten zu: ' + poiById(m.poiId).name + ' (Klick auf die Karte)';
    }
  } else {
    const drop = state.drops.find(d => d.id === m.dropId);
    if (state.carrying && state.carrying.missionId === m.id) {
      const near = haversine(state.pos, poiById(m.destPoiId)) < WORLD.poiArriveRadius;
      if (near) {
        objective = 'Ziel erreicht: ' + poiById(m.destPoiId).name + ' – Paket ablegen.';
        actionBtn = '<button class="action-btn" id="drop-btn">PAKET ABLEGEN</button>';
      } else {
        objective = 'IM GEWÄHR: ' + m.packageType + ' → bring es zu ' + poiById(m.destPoiId).name;
      }
    } else {
      const near = haversine(state.pos, drop.poi) < WORLD.poiArriveRadius;
      if (near) {
        objective = 'Am Dead Drop ' + drop.code + ' (' + drop.poi.name + ')';
        actionBtn = '<button class="action-btn" id="pickup-btn">PAKET AUFNEHMEN</button>';
      } else {
        objective = 'Bewege deinen Agenten zum Dead Drop: ' + drop.poi.name;
      }
    }
  }
  const timerCls = remain < 120000 ? ' urgent' : '';
  const timerText = '⏱ ' + fmtTimer(remain);
  const bodyHtml =
    '<div class="m-title">' + m.title + '</div>' +
    '<div class="m-timer' + timerCls + '">' + timerText + '</div>' +
    '<div class="m-desc">' + m.desc + '</div>' +
    '<div class="m-objective">▶ ' + objective + '</div>' +
    (state.scanning ? '<div class="scan-progress"><div id="scan-bar"></div></div>' : '') +
    actionBtn;
  const sig = bodyHtml.replace(timerText, '@TIMER@');
  const bodyEl = document.getElementById('active-mission-body');
  if (lastActiveSig === sig && bodyEl) {
    const timerEl = bodyEl.querySelector('.m-timer');
    if (timerEl) {
      timerEl.textContent = timerText;
      timerEl.classList.toggle('urgent', remain < 120000);
    }
  } else {
    lastActiveSig = sig;
    bodyEl.innerHTML = bodyHtml;
    if (document.getElementById('scan-btn')) document.getElementById('scan-btn').addEventListener('click', startScan);
    if (document.getElementById('pickup-btn')) document.getElementById('pickup-btn').addEventListener('click', pickupPackage);
    if (document.getElementById('drop-btn')) document.getElementById('drop-btn').addEventListener('click', dropPackage);
  }
  status.textContent = 'AKTIV: ' + m.title + ' · ' + timerText;
}

function completeMission(m) {
  m.status = 'done';
  state.activeMission = null;
  state.scanning = null;
  state.integrity = Math.min(100, state.integrity + 1);
  state.xp += m.xp;
  state.credits += m.reward;
  comm('success', '✔ AUFTRAG ABGESCHLOSSEN: ' + m.title + ' — CYBER$ ' + m.reward + ', +' + m.xp + ' XP. Integrität ' + state.integrity + '%.');
  comm('agency', 'FUNK: "Paket gesichert. Sektor sauber."');
  failMissionCleanup(m, false);
  renderHeader();
  replenishMissions();
  renderMissions();
  renderActiveMission();
}

function failMission(m, reason) {
  m.status = 'failed';
  if (state.activeMission === m) state.activeMission = null;
  state.scanning = null;
  state.integrity = Math.max(0, state.integrity - 5);
  comm('alert', '✘ AUFTRAG GESCHEITERT: ' + m.title + ' — ' + reason + ' Integrität -5% → ' + state.integrity + '%.');
  failMissionCleanup(m, true);
  renderHeader();
  replenishMissions();
  renderMissions();
  renderActiveMission();
}

function failMissionCleanup(m, wasCarrying) {
  if (m.type === 'courier') {
    const drop = state.drops.find(d => d.id === m.dropId);
    if (drop) { drop.reserved = false; renderDrop(drop); }
    if (wasCarrying && state.carrying) state.carrying = null;
  }
}

/* ============ Aktionen ============ */

function acceptMission(id) {
  if (state.activeMission) {
    comm('alert', 'System: Es ist bereits ein Auftrag aktiv. Schließe ihn zuerst ab oder lass ihn ablaufen.');
    return;
  }
  const m = state.missions.find(x => x.id === id && x.status === 'available');
  if (!m) return;
  m.status = 'active';
  state.activeMission = m;
  if (m.type === 'courier') {
    const drop = state.drops.find(d => d.id === m.dropId);
    drop.reserved = true;
    renderDrop(drop);
  }
  comm('system', 'AUFTRAG ANGENOMMEN: ' + m.title);
  const target = poiById(m.poiId || (m.type === 'courier' ? state.drops.find(d => d.id === m.dropId).poi.id : m.destPoiId));
  flyTo(target);
  renderMissions();
  renderActiveMission();
}

function startScan() {
  if (state.scanning) return;
  state.scanning = { startedAt: Date.now(), lat: state.pos.lat, lng: state.pos.lng };
  comm('system', 'SIGNAL-SCAN initiiert … 10 Sekunden. Bleib in Position.');
  renderActiveMission();
}

function pickupPackage() {
  const m = state.activeMission;
  if (!m || m.type !== 'courier') return;
  state.carrying = { missionId: m.id, type: m.packageType };
  comm('agency', 'FUNK: "Paket aufgenommen. ' + m.packageType + ' im Gepäck. Beweg dich unauffällig."');
  renderActiveMission();
}

function dropPackage() {
  const m = state.activeMission;
  if (!m || !state.carrying) return;
  state.carrying = null;
  completeMission(m);
}

function flyTo(poi) {
  if (map) map.flyTo({ center: [poi.lng, poi.lat], zoom: Math.max(map.getZoom(), 14), duration: 1200 });
}

/* ============ Simulation ============ */

function movePlayer(dtMs) {
  if (!state.dest) return;
  const dist = haversine(state.pos, state.dest);
  if (dist < 2) { state.pos = state.dest; state.dest = null; clearDestMarker(); return; }
  const speed = Math.min(WORLD.playerSpeedMax, Math.max(WORLD.playerSpeedMin, dist / 25));
  const step = speed * dtMs / 1000;
  const f = Math.min(1, step / dist);
  state.pos = {
    lat: state.pos.lat + (state.dest.lat - state.pos.lat) * f,
    lng: state.pos.lng + (state.dest.lng - state.pos.lng) * f
  };
}

function moveEnemies(dtMs) {
  state.enemies.forEach(e => {
    if (!e.target || haversine(e.pos, e.target) < 8) {
      const p = POIS[Math.floor(Math.random() * POIS.length)];
      e.target = { lat: p.lat, lng: p.lng };
    }
    const dist = haversine(e.pos, e.target);
    const step = WORLD.enemySpeed * dtMs / 1000;
    const f = Math.min(1, step / dist);
    e.pos = {
      lat: e.pos.lat + (e.target.lat - e.pos.lat) * f,
      lng: e.pos.lng + (e.target.lng - e.pos.lng) * f
    };
  });
}

let lastTick = Date.now();

function tick() {
  const now = Date.now();
  const dt = Math.min(1000, now - lastTick);
  lastTick = now;
  if (!state.started || !map) return;

  if (!state.gps.active) movePlayer(dt);
  moveEnemies(dt);

  if (selfMarker) selfMarker.setLngLat([state.pos.lng, state.pos.lat]);
  state.enemies.forEach(e => {
    const mk = enemyMarkers[e.id];
    if (mk) mk.setLngLat([e.pos.lng, e.pos.lat]);
  });
  refreshEnemyZones();
  updateTargetMarker();

  // Scan-Fortschritt (Scan bricht ab, sobald der Agent sich bewegt)
  if (state.scanning) {
    const movedAway = state.dest ||
      haversine(state.pos, { lat: state.scanning.lat, lng: state.scanning.lng }) > WORLD.poiArriveRadius;
    if (movedAway) {
      state.scanning = null;
      comm('alert', 'SIGNAL-SCAN ABGEBROCHEN – Agent hat die Position verlassen.');
    } else {
      const el = document.getElementById('scan-bar');
      const p = Math.min(100, (now - state.scanning.startedAt) / 10000 * 100);
      if (el) el.style.width = p + '%';
      if (p >= 100) {
        const m = state.activeMission;
        if (m) completeMission(m);
      }
    }
  }

  // Timer
  if (state.activeMission && state.activeMission.expiresAt - now <= 0 && !state.scanning) {
    failMission(state.activeMission, 'Timer abgelaufen.');
  }

  // Gefahr: im feindlichen Suchkreis, während Paket getragen wird
  const danger = state.carrying && !inSafeHouse(state.pos) &&
    state.enemies.some(e => haversine(state.pos, e.pos) < WORLD.enemySearchRadius);
  const alertEl = document.getElementById('danger-alert');
  if (danger) {
    state.exposureMs += dt;
    alertEl.classList.remove('hidden');
    if (state.exposureMs >= WORLD.exposureLimitMs) {
      const m = state.activeMission;
      state.carrying = null;
      if (m) failMission(m, 'Paket von feindlichem Agenten abgefangen!');
    }
  } else {
    state.exposureMs = 0;
    alertEl.classList.add('hidden');
  }

  renderActiveMission();
  document.getElementById('chip-clock').textContent = new Date().toTimeString().slice(0, 8);
}

/* ============ Start: Agency-Wahl ============ */

function initAgencySelect() {
  const cards = document.getElementById('agency-cards');
  cards.innerHTML = Object.entries(AGENCIES).map(([key, a]) =>
    '<div class="agency-card" data-agency="' + key + '" style="--ac:' + a.color + '">' +
    '<img class="agency-logo" src="assets/logo-' + key + '.svg" alt="Agent.io Logo in ' + a.name + '-Farben" />' +
    '<div class="agency-name">' + a.name + '</div>' +
    '<div class="agency-motto">„' + a.motto + '“</div>' +
    '<div class="agency-desc">' + a.desc + '</div>' +
    '</div>'
  ).join('');

  cards.querySelectorAll('.agency-card').forEach(card => {
    card.addEventListener('click', () => {
      cards.querySelectorAll('.agency-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      state.agencyKey = card.dataset.agency;
      updateStartBtn();
    });
  });

  document.getElementById('codename').addEventListener('input', updateStartBtn);
  document.getElementById('start-btn').addEventListener('click', startGame);

  function updateStartBtn() {
    const name = document.getElementById('codename').value.trim();
    document.getElementById('start-btn').disabled = !(state.agencyKey && name.length >= 2);
  }
}

function startGame() {
  state.codename = document.getElementById('codename').value.trim().toUpperCase();
  state.started = true;
  document.getElementById('agency-select').classList.add('hidden');

  seedWorld();
  initMap();
  renderHeader();
  replenishMissions();
  renderMissions();

  const a = AGENCIES[state.agencyKey];
  comm('system', 'TERMINAL AKTIVIERT. Willkommen, ' + state.codename + ' von ' + a.name + '. Pilotsektor: BERLIN.');
  comm('agency', 'FUNK: "Agent ' + state.codename + ' auf dem Kanal. Wir haben Arbeit für dich – siehe Missions-Board."');
  comm('world', '» Globaler Ticker: Drei Agencies kämpfen um die Datenlage in Berlin. Erste Dead Drops sind scharf.');

  setInterval(tick, 250);
  startTicker();
  initGpsToggle();

  setInterval(() => { renderMissions(); }, 5000);
}

/* ============ Tabs & Filter ============ */

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-page').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('tab-' + tab.dataset.tab).classList.add('active');
  });
});

document.querySelectorAll('.filter').forEach(f => {
  f.addEventListener('click', () => {
    document.querySelectorAll('.filter').forEach(x => x.classList.remove('active'));
    f.classList.add('active');
    state.filter = f.dataset.filter;
    renderMissions();
  });
});

function hideSplash() {
  const splash = document.getElementById('splash');
  if (!splash || splash.classList.contains('done')) return;
  splash.classList.add('done');
  setTimeout(() => splash.remove(), 700);
}

if (document.readyState === 'complete') {
  setTimeout(hideSplash, 500);
} else {
  window.addEventListener('load', () => setTimeout(hideSplash, 500));
}

initAgencySelect();
