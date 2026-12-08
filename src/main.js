import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import { CAPITALS } from './capitals.js';

const ROUND_SIZE = 10;
const ROUND_TIME = 30; // seconds per capital
const MAX_ACCURACY = 2000; // pin: accuracy points · name: base points for a correct answer
const MAX_SPEED = 1000;
const LOW_TIME = 8;

// Name mode: start close enough to see the city fabric, each hint steps outward.
const NAME_ZOOMS = [12, 9, 6, 4];
const HINT_COST = 400;
const NAME_TILE_WAIT_MS = 3000; // start the clock once the first view has loaded (capped)
const PREFETCH_MAX_TILES = 24;

const WORLD_VIEW = { center: [20, 8], zoom: 2 };
const TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

const MODES = {
  pin: {
    lede:
      'Ten capitals, thirty seconds each. Drop a pin on the satellite map and see how close you get — no borders, no labels, just coastlines and your memory.',
    foot: '195 capitals of the world · up to 2,000 points for accuracy plus a 1,000 point speed bonus',
  },
  name: {
    lede:
      'Ten capitals, thirty seconds each. The map opens right above a capital city — no labels, just rooftops, rivers and coastline. Work out which capital you are looking at.',
    foot: `2,000 points for a correct answer plus a 1,000 point speed bonus · each zoom-out hint costs ${HINT_COST}`,
  },
};

const LEVELS = [
  {
    key: 'easy',
    name: 'Easy',
    title: 'Famous capitals',
    blurb: 'London, Tokyo, Cairo — the ones everyone should know.',
    nameFormat: 'choices',
  },
  {
    key: 'medium',
    name: 'Medium',
    title: 'Well-known capitals',
    blurb: 'Regional capitals and mid-sized countries.',
    nameFormat: 'choices',
  },
  {
    key: 'hard',
    name: 'Hard',
    title: 'The tricky ones',
    blurb: 'Microstates, Pacific atolls and brand-new capitals.',
    nameFormat: 'typed',
  },
  {
    key: 'world',
    name: 'World',
    title: 'Every capital',
    blurb: 'All 195 capitals drawn from one pool.',
    nameFormat: 'typed',
  },
];

// Common alternate / local spellings accepted in typed answers. Diacritics,
// case, punctuation and "St." vs "Saint" are already handled by normalize().
const ALIASES = {
  'Washington, D.C.': ['Washington', 'Washington DC'],
  Kyiv: ['Kiev'],
  Beijing: ['Peking'],
  'New Delhi': ['Delhi'],
  'Mexico City': ['Ciudad de Mexico', 'Mexico'],
  'Guatemala City': ['Guatemala', 'Ciudad de Guatemala'],
  'Panama City': ['Panama', 'Ciudad de Panama'],
  'Kuwait City': ['Kuwait'],
  'Vatican City': ['Vatican'],
  'South Tarawa': ['Tarawa'],
  'Andorra la Vella': ['Andorra'],
  Rome: ['Roma'],
  Prague: ['Praha'],
  Warsaw: ['Warszawa'],
  Vienna: ['Wien'],
  Lisbon: ['Lisboa'],
  Copenhagen: ['Kobenhavn'],
  Brussels: ['Bruxelles', 'Brussel'],
  Athens: ['Athina'],
  Moscow: ['Moskva'],
  Bucharest: ['Bucuresti'],
  Belgrade: ['Beograd'],
  Bern: ['Berne'],
  Algiers: ['Alger'],
  Havana: ['La Habana', 'Habana'],
  Tbilisi: ['Tiflis'],
  Ulaanbaatar: ['Ulan Bator', 'Ulaan Baatar'],
  Kathmandu: ['Katmandu'],
  Tehran: ['Teheran'],
  Sanaa: ["Sana'a"],
  Hanoi: ['Ha Noi'],
  Naypyidaw: ['Nay Pyi Taw', 'Naypyitaw'],
  Ashgabat: ['Ashkhabad'],
  Tashkent: ['Toshkent'],
  Chișinău: ['Kishinev'],
  Astana: ['Nur-Sultan'],
  Mogadishu: ['Muqdisho'],
  'Ciudad de la Paz': ['Oyala'],
};

const $ = (id) => document.getElementById(id);

const el = {
  game: $('game'),
  map: $('map'),
  srStatus: $('srStatus'),
  brandBtn: $('brandBtn'),
  menuBtn: $('menuBtn'),
  unitBtn: $('unitBtn'),
  score: $('scoreValue'),
  progress: $('progressLabel'),
  timerLabel: $('timerLabel'),
  timerFill: $('timerFill'),
  city: $('cityName'),
  country: $('countryName'),
  note: $('cityNote'),
  hint: $('hintText'),
  actionbar: $('actionbar'),
  lockBtn: $('lockBtn'),
  lockHint: $('lockHint'),
  answerPanel: $('answerPanel'),
  choices: $('choices'),
  typedForm: $('typedForm'),
  answerInput: $('answerInput'),
  suggestList: $('suggestList'),
  submitBtn: $('submitBtn'),
  zoomBtn: $('zoomBtn'),
  zoomHint: $('zoomHint'),
  reveal: $('reveal'),
  revealBadge: $('revealBadge'),
  revealPoints: $('revealPoints'),
  revealCity: $('revealCity'),
  revealDistance: $('revealDistance'),
  revealNote: $('revealNote'),
  nextBtn: $('nextBtn'),
  menuScreen: $('menuScreen'),
  menuLede: $('menuLede'),
  menuFoot: $('menuFoot'),
  modeSwitch: $('modeSwitch'),
  levels: $('levels'),
  summaryScreen: $('summaryScreen'),
  summaryTier: $('summaryTier'),
  summaryScore: $('summaryScore'),
  summaryHeadline: $('summaryHeadline'),
  statALabel: $('statALabel'),
  statA: $('statA'),
  statBLabel: $('statBLabel'),
  statB: $('statB'),
  statTime: $('statTime'),
  resultsList: $('resultsList'),
  againBtn: $('againBtn'),
  levelsBtn: $('levelsBtn'),
};

const state = {
  mode: readStored('pincapital.mode') === 'name' ? 'name' : 'pin',
  level: 'easy',
  round: [],
  index: 0,
  score: 0,
  phase: 'idle', // idle | guessing | revealed
  guess: null, // pin mode: L.LatLng
  choices: [], // name mode (easy/medium): capital objects
  hints: 0, // name mode: zoom-out steps taken this question
  suggestions: [],
  activeSuggestion: -1,
  remaining: ROUND_TIME,
  elapsedMs: 0,
  timerArmed: false,
  timerId: null,
  timerToken: 0,
  lowAnnounced: false,
  startedAt: 0,
  totalTime: 0,
  results: [],
  units: 'km',
  prefetched: new Set(),
};

let map = null;
let tiles = null;
let zoomControl = null;
let guessMarker = null;
let answerMarker = null;
let guessLine = null;

const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointerQuery = window.matchMedia('(pointer: fine)');
const reduceMotion = () => reduceMotionQuery.matches;

const guessIcon = L.divIcon({
  className: 'pin pin-guess',
  html: '<span class="pin-dot"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const answerIcon = L.divIcon({
  className: 'pin pin-answer',
  html: '<span class="pin-dot"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

/* ---------------- helpers ---------------- */

function readStored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* storage unavailable — values stay in memory */
  }
}

const shuffle = (list) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const poolFor = (levelKey) =>
  levelKey === 'world' ? CAPITALS : CAPITALS.filter((c) => c.tier === levelKey);

const levelInfo = (levelKey) => LEVELS.find((l) => l.key === levelKey) || LEVELS[0];

const nameFormat = () => levelInfo(state.level).nameFormat;

function haversineKm(a, b) {
  const R = 6371.0088;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function fmtDistance(km) {
  if (km == null) return '—';
  const value = state.units === 'mi' ? km / 1.609344 : km;
  const unit = state.units === 'mi' ? 'mi' : 'km';
  const rounded = value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString();
  return `${rounded} ${unit}`;
}

function fmtTime(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

function qualityOf(km) {
  if (km == null) return { label: 'No pin', tone: 'bad' };
  if (km < 25) return { label: 'Bullseye', tone: 'great' };
  if (km < 150) return { label: 'Nailed it', tone: 'great' };
  if (km < 500) return { label: 'Very close', tone: 'good' };
  if (km < 1500) return { label: 'Right region', tone: 'ok' };
  if (km < 4000) return { label: 'Way off', tone: 'bad' };
  return { label: 'Wrong continent', tone: 'bad' };
}

// Pin-mode keys stay exactly as before so existing records survive.
const bestKey = (mode, levelKey) =>
  mode === 'pin' ? `pincapital.best.${levelKey}` : `pincapital.best.${mode}.${levelKey}`;

const readBest = (mode, levelKey) => Number(readStored(bestKey(mode, levelKey))) || 0;
const writeBest = (mode, levelKey, value) => writeStored(bestKey(mode, levelKey), value);

let announceTimer = 0;
function announce(text) {
  // Clear first so repeated identical messages are still read out.
  el.srStatus.textContent = '';
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => {
    el.srStatus.textContent = text;
  }, 60);
}

/* ---------------- name matching ---------------- */

function normalize(text) {
  return String(text)
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/ß/g, 'ss')
    .replace(/[đð]/g, 'd')
    .replace(/ł/g, 'l')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’‘`´.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the /, '')
    .replace(/\bst\b/g, 'saint');
}

const NAME_INDEX = CAPITALS.map((capital) => ({
  capital,
  keys: [capital.city, ...(ALIASES[capital.city] || [])].map(normalize),
}));

function findCapitalExact(text) {
  const q = normalize(text);
  if (!q) return null;
  const hit = NAME_INDEX.find((entry) => entry.keys.includes(q));
  if (hit) return hit.capital;
  // "Paris, France" → try the part before the comma.
  const comma = String(text).indexOf(',');
  if (comma > 0) return findCapitalExact(String(text).slice(0, comma));
  return null;
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

// Resolve a typed answer against the target: exact (incl. aliases), close
// spelling of the target, another known capital, or unknown text.
function judgeTyped(text, target) {
  const exact = findCapitalExact(text);
  if (exact) return { correct: exact === target, answer: exact, close: false };

  const q = normalize(text);
  const keys = NAME_INDEX.find((entry) => entry.capital === target).keys;
  const tolerance = (len) => (len >= 9 ? 2 : len >= 5 ? 1 : 0);
  const close = keys.some((key) => levenshtein(q, key) <= tolerance(key.length));
  if (close) return { correct: true, answer: target, close: true };
  return { correct: false, answer: null, close: false };
}

function suggestionsFor(text) {
  const q = normalize(text);
  if (!q) return [];
  const ranked = [];
  for (const { capital, keys } of NAME_INDEX) {
    let rank = Infinity;
    keys.forEach((key, i) => {
      // 0: city starts with query · 1: alias starts with it · 2: a later word does.
      if (key.startsWith(q)) rank = Math.min(rank, i === 0 ? 0 : 1);
      else if (key.split(' ').some((word) => word.startsWith(q))) rank = Math.min(rank, 2);
    });
    if (rank !== Infinity) ranked.push({ capital, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || a.capital.city.localeCompare(b.capital.city));
  return ranked.slice(0, 6).map((r) => r.capital);
}

/* ---------------- map ---------------- */

function initMap() {
  if (map) return;

  map = L.map(el.map, {
    center: WORLD_VIEW.center,
    zoom: WORLD_VIEW.zoom,
    minZoom: 2,
    maxZoom: 18,
    zoomSnap: 0.5,
    zoomControl: false,
    attributionControl: true,
    worldCopyJump: false,
    fadeAnimation: !reduceMotion(),
    maxBounds: [
      [-85, -180],
      [85, 180],
    ],
    maxBoundsViscosity: 1,
  });

  tiles = L.tileLayer(TILE_URL, {
    maxZoom: 18,
    noWrap: true,
    keepBuffer: 1, // we jump across the world every question; don't hold on to old rows
    updateWhenZooming: false, // no tile requests for intermediate zoom levels during flyTo
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
  }).addTo(map);

  zoomControl = L.control.zoom({ position: 'bottomright' });

  map.on('click', (event) => {
    if (state.phase !== 'guessing' || state.mode !== 'pin') return;
    setGuess(event.latlng);
  });
}

// Finish a pending CSS zoom animation so the next setView isn't swallowed
// (Leaflet ignores view changes while one is in flight, then snaps back to
// the old target). With halt, also cancel a running flyTo without animating —
// map.stop() would itself start a snap-zoom animation mid-flight.
function settleMap({ halt = false } = {}) {
  if (map._animatingZoom && typeof map._onZoomTransitionEnd === 'function') {
    map._onZoomTransitionEnd();
  }
  if (halt) map.setView(map.getCenter(), map.getZoom(), { animate: false });
}

function setMapLocked(locked) {
  const handlers = ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard'];
  handlers.forEach((name) => {
    const handler = map[name];
    if (handler) locked ? handler.disable() : handler.enable();
  });
  if (locked) zoomControl.remove();
  else if (!zoomControl._map) zoomControl.addTo(map);
  el.map.classList.toggle('is-locked', locked);
}

function flyToView(center, zoom, duration = 1) {
  if (reduceMotion()) map.setView(center, zoom, { animate: false });
  else map.flyTo(center, zoom, { duration });
}

function flyToFit(bounds, maxZoom, duration = 0.9) {
  if (reduceMotion()) map.fitBounds(bounds, { maxZoom, animate: false });
  else map.flyToBounds(bounds, { maxZoom, duration });
}

function clearMapMarks() {
  if (guessMarker) {
    guessMarker.remove();
    guessMarker = null;
  }
  if (answerMarker) {
    answerMarker.remove();
    answerMarker = null;
  }
  if (guessLine) {
    guessLine.remove();
    guessLine = null;
  }
}

function setGuess(latlng) {
  state.guess = L.latLng(latlng.lat, latlng.lng);

  if (!guessMarker) {
    guessMarker = L.marker(state.guess, {
      icon: guessIcon,
      draggable: true,
      keyboard: false,
      zIndexOffset: 200,
    }).addTo(map);
    guessMarker.on('dragend', () => {
      if (state.phase === 'guessing') state.guess = guessMarker.getLatLng();
    });
  } else {
    guessMarker.setLatLng(state.guess);
  }

  el.lockBtn.disabled = false;
  el.lockHint.textContent = 'Click again to move it';
  el.hint.textContent = 'Happy with your pin? Lock it in — you can still drag it first.';
}

// Warm the browser cache for the next Name-mode question: only the tiles of
// the first (closest) view, capped, skipped on data-saver connections.
function prefetchNameTiles(capital) {
  if (!capital || state.prefetched.has(capital.city)) return;
  const conn = navigator.connection;
  if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ''))) return;
  state.prefetched.add(capital.city);

  const z = NAME_ZOOMS[0];
  const size = map.getSize();
  const centre = map.project([capital.lat, capital.lon], z);
  const max = 2 ** z - 1;
  const x0 = Math.max(0, Math.floor((centre.x - size.x / 2) / 256));
  const x1 = Math.min(max, Math.floor((centre.x + size.x / 2 - 1) / 256));
  const y0 = Math.max(0, Math.floor((centre.y - size.y / 2) / 256));
  const y1 = Math.min(max, Math.floor((centre.y + size.y / 2 - 1) / 256));

  let count = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (count++ >= PREFETCH_MAX_TILES) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = L.Util.template(TILE_URL, { x, y, z });
    }
  }
}

/* ---------------- timer ---------------- */

function startTimer(token) {
  if (token !== state.timerToken || state.phase !== 'guessing' || state.timerArmed) return;
  state.timerArmed = true;
  state.elapsedMs = 0;
  resumeTimer();
}

function resumeTimer() {
  if (!state.timerArmed || state.timerId || state.phase !== 'guessing' || document.hidden) return;
  state.startedAt = performance.now() - state.elapsedMs;
  const token = state.timerToken;
  state.timerId = window.setInterval(() => tick(token), 100);
}

function pauseTimer() {
  if (!state.timerId) return;
  state.elapsedMs = performance.now() - state.startedAt;
  window.clearInterval(state.timerId);
  state.timerId = null;
}

function stopTimer() {
  if (state.timerId) {
    window.clearInterval(state.timerId);
    state.timerId = null;
  }
  state.timerArmed = false;
}

function tick(token) {
  if (token !== state.timerToken || state.phase !== 'guessing') {
    stopTimer();
    return;
  }
  state.elapsedMs = performance.now() - state.startedAt;
  state.remaining = Math.max(0, ROUND_TIME - state.elapsedMs / 1000);
  paintTimer();
  if (state.remaining <= LOW_TIME && !state.lowAnnounced) {
    state.lowAnnounced = true;
    announce(`${LOW_TIME} seconds left.`);
  }
  if (state.remaining <= 0) timeUp();
}

function paintTimer() {
  const low = state.remaining <= LOW_TIME;
  el.timerFill.style.width = `${Math.max(0, Math.min(1, state.remaining / ROUND_TIME)) * 100}%`;
  el.timerLabel.textContent = `${Math.ceil(state.remaining)}s`;
  el.timerLabel.classList.toggle('low', low);
  el.timerFill.classList.toggle('low', low);
}

function timeUp() {
  if (state.mode === 'pin') {
    lockIn();
  } else if (nameFormat() === 'typed' && el.answerInput.value.trim()) {
    submitTyped(); // whatever is typed counts at the buzzer, like an unlocked pin
  } else {
    answerName(null);
  }
}

/* ---------------- round flow ---------------- */

function startLevel(levelKey) {
  state.level = levelKey;
  el.menuScreen.hidden = true;
  el.summaryScreen.hidden = true;
  el.game.hidden = false;
  el.game.dataset.mode = state.mode;
  initMap();

  state.round = shuffle(poolFor(levelKey)).slice(0, ROUND_SIZE);
  state.index = 0;
  state.score = 0;
  state.results = [];
  state.totalTime = 0;
  state.prefetched.clear();
  el.score.textContent = '0';

  // The map lives in a container that was hidden until now; a synchronous
  // invalidateSize() keeps the round start independent of animation frames.
  map.invalidateSize({ animate: false });
  loadCapital();
}

function loadCapital() {
  stopTimer();
  settleMap();
  clearMapMarks();
  closeSuggestions();
  state.timerToken += 1;
  const token = state.timerToken;

  state.phase = 'guessing';
  state.guess = null;
  state.hints = 0;
  state.remaining = ROUND_TIME;
  state.elapsedMs = 0;
  state.lowAnnounced = false;

  const target = state.round[state.index];
  const isPin = state.mode === 'pin';

  el.progress.textContent = `Capital ${state.index + 1} of ${state.round.length}`;
  el.reveal.hidden = true;
  el.map.classList.remove('is-revealed');
  el.nextBtn.textContent = 'Next capital';
  paintTimer();

  el.actionbar.hidden = !isPin;
  el.answerPanel.hidden = isPin;
  setMapLocked(!isPin);

  if (isPin) {
    el.city.textContent = target.city;
    el.country.textContent = target.country;
    el.country.hidden = false;
    el.note.textContent = target.note || '';
    el.note.hidden = !target.note;
    el.hint.textContent = 'Click the map where you think this capital is.';
    el.lockBtn.disabled = true;
    el.lockHint.textContent = 'Click the map to drop a pin';

    // Back to a neutral world view for every capital (no animation, so the
    // clock starts from a settled map every time).
    map.setView(WORLD_VIEW.center, WORLD_VIEW.zoom, { animate: false });
    startTimer(token);
    announce(
      `Capital ${state.index + 1} of ${state.round.length}: ${target.city}, ${target.country}. ${ROUND_TIME} seconds.`,
    );
    return;
  }

  // ---- Name mode ----
  el.city.textContent = 'Which capital is this?';
  el.country.hidden = true;
  el.note.hidden = true;
  setupNameAnswer(target);
  updateZoomButton();

  // Start the clock once the close-up has loaded (capped), so slow tile
  // loads don't eat into the player's time.
  let done = false;
  const arm = () => {
    if (done) return;
    done = true;
    tiles.off('load', arm);
    window.clearTimeout(fallback);
    if (token !== state.timerToken) return;
    startTimer(token);
    prefetchNameTiles(state.round[state.index + 1]);
  };
  tiles.on('load', arm);
  const fallback = window.setTimeout(arm, NAME_TILE_WAIT_MS);
  map.setView([target.lat, target.lon], NAME_ZOOMS[0], { animate: false });

  announce(
    `Capital ${state.index + 1} of ${state.round.length}. Which capital is this? ` +
      (nameFormat() === 'choices'
        ? 'Choose one of four answers, keys 1 to 4.'
        : 'Type the name of the capital.'),
  );
}

function setupNameAnswer(target) {
  const typed = nameFormat() === 'typed';
  el.choices.hidden = typed;
  el.typedForm.hidden = !typed;

  if (typed) {
    el.hint.textContent = 'Type the capital’s name — suggestions will help with spelling.';
    el.answerInput.value = '';
    el.answerInput.disabled = false;
    el.submitBtn.disabled = true;
    // Don't pop up a phone keyboard over the map; desktop gets focus right away.
    if (finePointerQuery.matches) el.answerInput.focus({ preventScroll: true });
    return;
  }

  el.hint.textContent = finePointerQuery.matches
    ? 'Pick the capital you are looking at — keys 1–4.'
    : 'Pick the capital you are looking at.';
  state.choices = pickChoices(target);
  el.choices.replaceChildren(
    ...state.choices.map((capital, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice';
      btn.setAttribute('aria-keyshortcuts', String(i + 1));

      const key = document.createElement('span');
      key.className = 'choice-key';
      key.setAttribute('aria-hidden', 'true');
      key.textContent = String(i + 1);

      const text = document.createElement('span');
      text.className = 'choice-text';
      const city = document.createElement('span');
      city.className = 'choice-city';
      city.textContent = capital.city;
      const country = document.createElement('span');
      country.className = 'choice-country';
      country.textContent = capital.country;
      text.append(city, country);

      btn.append(key, text);
      btn.addEventListener('click', () => answerName(capital));
      return btn;
    }),
  );
}

// Three decoys: same region within the level's pool first, then the rest of
// the pool, then any capital. Never duplicates.
function pickChoices(target) {
  const pool = poolFor(state.level);
  const picked = [target];
  const take = (candidates) => {
    for (const c of shuffle(candidates)) {
      if (picked.length >= 4) return;
      if (!picked.some((p) => p.city === c.city)) picked.push(c);
    }
  };
  take(pool.filter((c) => c.region === target.region));
  take(pool);
  take(CAPITALS);
  return shuffle(picked);
}

function updateZoomButton() {
  const atMax = state.hints >= NAME_ZOOMS.length - 1;
  el.zoomBtn.disabled = atMax || state.phase !== 'guessing';
  el.zoomBtn.textContent = atMax ? 'Fully zoomed out' : `Zoom out · −${HINT_COST}`;
  const keys = finePointerQuery.matches;
  el.zoomHint.textContent = atMax
    ? `${state.hints} hints used`
    : state.hints
      ? `${state.hints} hint${state.hints > 1 ? 's' : ''} used${keys ? ' · press Z for more' : ''}`
      : keys
        ? 'Press Z · costs points if you answer right'
        : 'Costs points if you answer right';
}

function zoomOutHint() {
  if (state.mode !== 'name' || state.phase !== 'guessing') return;
  if (state.hints >= NAME_ZOOMS.length - 1) return;
  state.hints += 1;
  const target = state.round[state.index];
  settleMap();
  flyToView([target.lat, target.lon], NAME_ZOOMS[state.hints], 0.7);
  updateZoomButton();
  announce(`Zoomed out. ${state.hints} hint${state.hints > 1 ? 's' : ''} used.`);
}

function lockIn() {
  if (state.phase !== 'guessing' || state.mode !== 'pin') return;

  state.phase = 'revealed';
  stopTimer();

  const target = state.round[state.index];
  const hasGuess = Boolean(state.guess);
  const timedOut = state.remaining <= 0;
  state.totalTime += Math.min(ROUND_TIME, ROUND_TIME - state.remaining);

  let distanceKm = null;
  let accuracy = 0;
  let speed = 0;

  if (hasGuess) {
    distanceKm = haversineKm(
      { lat: state.guess.lat, lng: state.guess.lng },
      { lat: target.lat, lng: target.lon },
    );
    accuracy = Math.round(MAX_ACCURACY * Math.exp(-Math.pow(distanceKm / 1500, 1.5)));
    speed = Math.round(MAX_SPEED * (state.remaining / ROUND_TIME) * (accuracy / MAX_ACCURACY));
  }

  if (guessMarker) guessMarker.dragging?.disable();

  const result = {
    mode: 'pin',
    city: target.city,
    country: target.country,
    note: target.note,
    distanceKm,
    accuracy,
    speed,
    points: accuracy + speed,
    timedOut,
  };

  const bounds = [[target.lat, target.lon]];
  if (hasGuess) {
    bounds.push([state.guess.lat, state.guess.lng]);
    guessLine = drawLine(state.guess, target);
  }
  finishQuestion(result, target, bounds);
}

function answerName(capital, { typedText = '', close = false } = {}) {
  if (state.phase !== 'guessing' || state.mode !== 'name') return;

  state.phase = 'revealed';
  stopTimer();
  closeSuggestions();

  const target = state.round[state.index];
  const correct = capital === target;
  const timedOut = state.remaining <= 0;
  state.totalTime += Math.min(ROUND_TIME, ROUND_TIME - state.remaining);

  let accuracy = 0;
  let speed = 0;
  if (correct) {
    accuracy = MAX_ACCURACY - state.hints * HINT_COST;
    speed = Math.round(MAX_SPEED * (state.remaining / ROUND_TIME) * (accuracy / MAX_ACCURACY));
  }

  let distanceKm = null;
  const bounds = [[target.lat, target.lon]];
  if (capital && !correct) {
    const at = L.latLng(capital.lat, capital.lon);
    distanceKm = haversineKm(at, { lat: target.lat, lng: target.lon });
    guessMarker = L.marker(at, { icon: guessIcon, keyboard: false, zIndexOffset: 200 })
      .addTo(map)
      .bindTooltip(capital.city, {
        permanent: true,
        direction: 'top',
        offset: [0, -14],
        className: 'pin-tooltip pin-tooltip-guess',
      });
    guessLine = drawLine(at, target);
    bounds.push([capital.lat, capital.lon]);
  }

  el.answerInput.disabled = true;
  el.zoomBtn.disabled = true;

  const result = {
    mode: 'name',
    city: target.city,
    country: target.country,
    note: target.note,
    correct,
    close,
    answerCity: capital ? capital.city : null,
    answerCountry: capital ? capital.country : null,
    typedText: capital ? '' : typedText,
    hints: state.hints,
    distanceKm,
    accuracy,
    speed,
    points: accuracy + speed,
    timedOut,
  };
  finishQuestion(result, target, bounds);
}

function submitTyped() {
  if (state.phase !== 'guessing' || state.mode !== 'name') return;
  const text = el.answerInput.value.trim();
  if (!text) {
    if (state.remaining <= 0) answerName(null);
    return;
  }
  const target = state.round[state.index];
  const verdict = judgeTyped(text, target);
  answerName(verdict.answer, { typedText: text, close: verdict.close });
}

function drawLine(from, target) {
  return L.polyline(
    [
      [from.lat, from.lng],
      [target.lat, target.lon],
    ],
    { color: '#ffffff', weight: 2, opacity: 0.75, dashArray: '4 9', interactive: false },
  ).addTo(map);
}

function finishQuestion(result, target, bounds) {
  state.score += result.points;
  el.score.textContent = state.score.toLocaleString();
  state.results.push(result);

  answerMarker = L.marker([target.lat, target.lon], {
    icon: answerIcon,
    keyboard: false,
    zIndexOffset: 300,
  })
    .addTo(map)
    .bindTooltip(target.city, {
      permanent: true,
      direction: 'top',
      offset: [0, -14],
      className: 'pin-tooltip',
    });

  settleMap();
  if (result.mode === 'name' && bounds.length === 1) {
    // Pull out to show where the city sits (never zoom back in after hints).
    flyToView([target.lat, target.lon], Math.min(5, map.getZoom()), 1.2);
  } else {
    flyToFit(L.latLngBounds(bounds).pad(0.45), 6);
  }

  if (result.mode === 'name') setMapLocked(false); // free to explore after answering

  renderReveal(result);
  el.reveal.hidden = false;
  el.actionbar.hidden = true;
  el.answerPanel.hidden = true;
  el.map.classList.add('is-revealed');
  el.nextBtn.textContent = state.index === state.round.length - 1 ? 'See results' : 'Next capital';

  // Move focus into the reveal card so Tab reaches "Next" and Space/Enter
  // (handled globally) keep working.
  el.reveal.focus({ preventScroll: true });
  announce(
    `${el.revealBadge.textContent}. ${el.revealCity.textContent}. ${el.revealPoints.textContent} points. ${el.revealDistance.textContent}`,
  );
}

function renderReveal(result) {
  el.revealPoints.textContent = `+${result.points.toLocaleString()}`;
  el.revealCity.textContent = `${result.city}, ${result.country}`;
  el.revealNote.textContent = result.mode === 'name' && result.note ? result.note : '';
  el.revealNote.hidden = !el.revealNote.textContent;

  if (result.mode === 'pin') {
    const quality = qualityOf(result.distanceKm);
    el.revealBadge.textContent = quality.label;
    el.revealBadge.dataset.tone = quality.tone;

    if (result.distanceKm == null) {
      el.revealDistance.textContent = result.timedOut
        ? 'Time ran out before you placed a pin.'
        : 'No pin placed — zero points this round.';
      return;
    }
    const parts = [
      `${fmtDistance(result.distanceKm)} away`,
      `${result.accuracy.toLocaleString()} accuracy`,
    ];
    if (result.speed > 0) parts.push(`+${result.speed.toLocaleString()} speed`);
    if (result.timedOut) parts.push('locked at the buzzer');
    el.revealDistance.textContent = parts.join(' · ');
    return;
  }

  // Name mode
  const parts = [];
  if (result.correct) {
    el.revealBadge.textContent = result.hints ? 'Correct' : 'Spot on';
    el.revealBadge.dataset.tone = result.hints >= 2 ? 'good' : 'great';
    parts.push(`${MAX_ACCURACY.toLocaleString()} for the answer`);
    if (result.hints) parts.push(`−${(result.hints * HINT_COST).toLocaleString()} for zooming out`);
    if (result.speed > 0) parts.push(`+${result.speed.toLocaleString()} speed`);
    if (result.close) parts.push('spelling accepted');
    if (result.timedOut) parts.push('answered at the buzzer');
  } else if (result.answerCity) {
    el.revealBadge.textContent = 'Not quite';
    el.revealBadge.dataset.tone = result.distanceKm < 1500 ? 'ok' : 'bad';
    parts.push(`You said ${result.answerCity}, ${result.answerCountry}`);
    parts.push(`${fmtDistance(result.distanceKm)} away`);
  } else if (result.typedText) {
    el.revealBadge.textContent = 'Not quite';
    el.revealBadge.dataset.tone = 'bad';
    parts.push(`“${result.typedText}” isn’t a capital we know`);
  } else {
    el.revealBadge.textContent = result.timedOut ? 'Time’s up' : 'No answer';
    el.revealBadge.dataset.tone = 'bad';
    parts.push('No answer — zero points this round.');
  }
  el.revealDistance.textContent = parts.join(' · ');
}

function nextCapital() {
  if (state.phase !== 'revealed') return;
  if (state.index >= state.round.length - 1) {
    finishRound();
    return;
  }
  state.index += 1;
  loadCapital();
}

function pinStats() {
  const scored = state.results.filter((r) => r.distanceKm != null);
  const avg = scored.length
    ? scored.reduce((sum, r) => sum + r.distanceKm, 0) / scored.length
    : null;
  const best = scored.length ? Math.min(...scored.map((r) => r.distanceKm)) : null;
  return { avg, best };
}

function renderSummaryStats() {
  if (state.mode === 'pin') {
    const { avg, best } = pinStats();
    el.statALabel.textContent = 'Average miss';
    el.statA.textContent = fmtDistance(avg);
    el.statBLabel.textContent = 'Best pin';
    el.statB.textContent = fmtDistance(best);
  } else {
    const correct = state.results.filter((r) => r.correct).length;
    const hints = state.results.reduce((sum, r) => sum + r.hints, 0);
    el.statALabel.textContent = 'Correct';
    el.statA.textContent = `${correct} / ${state.results.length}`;
    el.statBLabel.textContent = 'Zoom-outs used';
    el.statB.textContent = String(hints);
  }
  el.statTime.textContent = fmtTime(state.totalTime);

  [...el.resultsList.querySelectorAll('.r-dist')].forEach((node, i) => {
    node.textContent = resultDetail(state.results[i]);
  });
}

function resultDetail(r) {
  if (!r) return '';
  if (r.mode === 'pin') return r.distanceKm == null ? 'no pin' : fmtDistance(r.distanceKm);
  if (r.correct) return r.hints ? `correct · ${r.hints} zoom-out${r.hints > 1 ? 's' : ''}` : 'correct';
  if (r.answerCity) return `said ${r.answerCity}`;
  if (r.typedText) return 'unknown name';
  return 'no answer';
}

function finishRound() {
  stopTimer();
  settleMap({ halt: true });
  state.phase = 'idle';

  const level = levelInfo(state.level);
  const modeLabel = state.mode === 'pin' ? 'Pin it' : 'Name it';
  el.summaryTier.textContent = `${modeLabel} · ${level.name} · ${state.results.length} capitals`;
  el.summaryScore.textContent = state.score.toLocaleString();

  let headline;
  let sharp;
  if (state.mode === 'pin') {
    const { avg } = pinStats();
    sharp = avg != null && avg < 1500;
    if (avg == null) headline = 'No pins placed this round. Give it another go.';
    else if (avg < 150) headline = 'Cartographer level. Almost every pin landed.';
    else if (avg < 600) headline = 'Strong geography — you know where things are.';
    else if (avg < 1800) headline = 'Solid effort. A few capitals got away from you.';
    else if (avg < 4000) headline = 'Roughly the right hemisphere, mostly.';
    else headline = 'The world is big — another round will help.';
  } else {
    const correct = state.results.filter((r) => r.correct).length;
    const ratio = correct / Math.max(1, state.results.length);
    sharp = ratio >= 0.7;
    if (ratio === 1) headline = 'Flawless — you could navigate by satellite.';
    else if (ratio >= 0.8) headline = 'Sharp eyes. Most cities gave themselves away.';
    else if (ratio >= 0.5) headline = 'Solid — you know your cities from above.';
    else if (ratio >= 0.2) headline = 'Tough from orbit. Zooming out costs less than a miss.';
    else headline = 'Cities look alike from space. Another round will help.';
  }

  if (state.score > readBest(state.mode, state.level)) {
    writeBest(state.mode, state.level, state.score);
    headline = sharp ? 'New personal best — and sharp geography.' : 'New personal best.';
  }
  el.summaryHeadline.textContent = headline;

  el.resultsList.replaceChildren(
    ...state.results.map((r) => {
      const li = document.createElement('li');

      const city = document.createElement('span');
      city.className = 'r-city';
      city.textContent = r.city;
      const country = document.createElement('small');
      country.textContent = r.country;
      city.append(country);

      const dist = document.createElement('span');
      dist.className = 'r-dist';

      const pts = document.createElement('span');
      pts.className = r.points > 0 ? 'r-pts' : 'r-pts miss';
      pts.textContent = r.points.toLocaleString();

      li.append(city, dist, pts);
      return li;
    }),
  );
  renderSummaryStats();

  el.game.hidden = true;
  el.summaryScreen.hidden = false;
  el.summaryScreen.scrollTop = 0;
  // Focus the screen, not "Play again": a Space keyup landing on that button
  // would immediately restart the round.
  el.summaryScreen.focus({ preventScroll: true });
  announce(`Round complete. ${state.score.toLocaleString()} points. ${headline}`);
}

/* ---------------- typed answer: combobox ---------------- */

function renderSuggestions() {
  const text = el.answerInput.value;
  el.submitBtn.disabled = !text.trim();
  state.suggestions = suggestionsFor(text);
  state.activeSuggestion = -1;

  if (!state.suggestions.length || state.phase !== 'guessing') {
    closeSuggestions();
    return;
  }

  el.suggestList.replaceChildren(
    ...state.suggestions.map((capital, i) => {
      const li = document.createElement('li');
      li.id = `suggest-${i}`;
      li.className = 'suggest-item';
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      const city = document.createElement('span');
      city.textContent = capital.city;
      const country = document.createElement('small');
      country.textContent = capital.country;
      li.append(city, country);
      // mousedown + preventDefault keeps focus in the input.
      li.addEventListener('mousedown', (event) => {
        event.preventDefault();
        chooseSuggestion(i);
      });
      return li;
    }),
  );
  el.suggestList.hidden = false;
  el.answerInput.setAttribute('aria-expanded', 'true');
  el.answerInput.removeAttribute('aria-activedescendant');
}

function closeSuggestions() {
  el.suggestList.hidden = true;
  el.suggestList.replaceChildren();
  el.answerInput.setAttribute('aria-expanded', 'false');
  el.answerInput.removeAttribute('aria-activedescendant');
  state.activeSuggestion = -1;
  state.suggestions = [];
}

function setActiveSuggestion(index) {
  const items = el.suggestList.children;
  if (!items.length) return;
  const n = items.length;
  state.activeSuggestion = ((index % n) + n) % n;
  [...items].forEach((item, i) => {
    const active = i === state.activeSuggestion;
    item.setAttribute('aria-selected', String(active));
    item.classList.toggle('is-active', active);
  });
  const active = items[state.activeSuggestion];
  el.answerInput.setAttribute('aria-activedescendant', active.id);
  active.scrollIntoView({ block: 'nearest' });
}

function chooseSuggestion(index) {
  const capital = state.suggestions[index];
  if (!capital) return;
  el.answerInput.value = capital.city;
  el.submitBtn.disabled = false;
  closeSuggestions();
}

el.answerInput.addEventListener('input', renderSuggestions);

el.answerInput.addEventListener('keydown', (event) => {
  const open = !el.suggestList.hidden;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    if (!open) renderSuggestions();
    setActiveSuggestion(state.activeSuggestion + 1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    if (open) setActiveSuggestion(state.activeSuggestion - 1);
  } else if (event.key === 'Escape') {
    if (open) {
      event.preventDefault();
      closeSuggestions();
    }
  } else if (event.key === 'Enter' && open && state.activeSuggestion >= 0) {
    event.preventDefault(); // first Enter picks the highlighted suggestion
    chooseSuggestion(state.activeSuggestion);
  }
});

el.answerInput.addEventListener('blur', closeSuggestions);

el.typedForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitTyped();
});

/* ---------------- menu ---------------- */

function applyModeCopy() {
  el.menuLede.textContent = MODES[state.mode].lede;
  el.menuFoot.textContent = MODES[state.mode].foot;
  const radio = el.modeSwitch.querySelector(`input[value="${state.mode}"]`);
  if (radio) radio.checked = true;
}

function buildLevelCards() {
  applyModeCopy();
  el.levels.replaceChildren(
    ...LEVELS.map((level) => {
      const count = poolFor(level.key).length;
      const best = readBest(state.mode, level.key);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card';
      card.addEventListener('click', () => startLevel(level.key));

      const top = document.createElement('span');
      top.className = 'level-top';
      const name = document.createElement('span');
      name.className = 'level-name';
      name.textContent = level.name;
      const countEl = document.createElement('span');
      countEl.className = 'level-count';
      countEl.textContent = `${count} capitals`;
      top.append(name, countEl);

      const title = document.createElement('span');
      title.className = 'level-title';
      title.textContent = level.title;

      const blurb = document.createElement('span');
      blurb.className = 'level-blurb';
      blurb.textContent = level.blurb;

      card.append(top, title, blurb);

      if (state.mode === 'name') {
        const format = document.createElement('span');
        format.className = 'level-format';
        format.textContent = level.nameFormat === 'choices' ? '4 choices' : 'Type the name';
        card.append(format);
      }

      const bestEl = document.createElement('span');
      bestEl.className = 'level-best';
      bestEl.textContent = best ? `Best ${best.toLocaleString()}` : 'No score yet';
      card.append(bestEl);
      return card;
    }),
  );
}

function showMenu() {
  stopTimer();
  state.timerToken += 1; // invalidate any pending tile-load timer start
  state.phase = 'idle';
  if (map) {
    settleMap({ halt: true }); // don't keep flying (and loading tiles) behind the menu
    clearMapMarks();
  }
  closeSuggestions();
  el.game.hidden = true;
  el.summaryScreen.hidden = true;
  el.menuScreen.hidden = false;
  buildLevelCards();
}

el.modeSwitch.addEventListener('change', (event) => {
  const value = event.target.value;
  if (value !== 'pin' && value !== 'name') return;
  state.mode = value;
  writeStored('pincapital.mode', value);
  buildLevelCards();
});

/* ---------------- events ---------------- */

el.lockBtn.addEventListener('click', () => {
  el.lockBtn.blur();
  lockIn();
});

el.zoomBtn.addEventListener('click', zoomOutHint);

el.nextBtn.addEventListener('click', () => {
  el.nextBtn.blur();
  nextCapital();
});

el.againBtn.addEventListener('click', () => startLevel(state.level));

el.levelsBtn.addEventListener('click', showMenu);
el.menuBtn.addEventListener('click', showMenu);
el.brandBtn.addEventListener('click', showMenu);

el.unitBtn.addEventListener('click', () => {
  state.units = state.units === 'km' ? 'mi' : 'km';
  el.unitBtn.textContent = state.units;
  el.unitBtn.title = state.units === 'km' ? 'Switch to miles' : 'Switch to kilometres';

  const last = state.results[state.results.length - 1];
  if (!el.reveal.hidden && last) renderReveal(last);
  if (!el.summaryScreen.hidden) renderSummaryStats();
});

const isTextField = (node) =>
  node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node?.isContentEditable;

window.addEventListener('keydown', (event) => {
  if (el.game.hidden || event.altKey || event.ctrlKey || event.metaKey) return;
  const active = document.activeElement;
  if (isTextField(active)) return; // the combobox handles its own keys

  // Name mode shortcuts: 1–4 choose, Z zooms out.
  if (state.phase === 'guessing' && state.mode === 'name') {
    if (/^[1-4]$/.test(event.key) && nameFormat() === 'choices') {
      const btn = el.choices.children[Number(event.key) - 1];
      if (btn && !event.repeat) {
        event.preventDefault();
        btn.click();
      }
      return;
    }
    if (event.key === 'z' || event.key === 'Z') {
      if (!event.repeat) zoomOutHint();
      return;
    }
  }

  if (event.code !== 'Space' && event.code !== 'Enter' && event.code !== 'NumpadEnter') return;
  if (active instanceof HTMLButtonElement) return; // native activation handles it
  if (event.repeat) {
    event.preventDefault(); // holding Space must not skip through reveals
    return;
  }

  if (state.phase === 'revealed') {
    event.preventDefault();
    nextCapital();
  } else if (state.phase === 'guessing' && state.mode === 'pin' && state.guess) {
    event.preventDefault();
    lockIn();
  }
});

// Don't let the clock run while the tab is in the background.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseTimer();
  else resumeTimer();
});

buildLevelCards();
