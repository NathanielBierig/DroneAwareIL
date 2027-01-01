import { fromDegrees, rayEllipsoid, toLonLatH } from '../../geo/ellipsoid.js';
import { rectangleCenter } from '../../geo/rectangle.js';
import { toDegrees, toRadians } from '../../geo/vector.js';
import { drawOf, findCamera } from '../../render/rendererOf.js';
import { formatNumber, msg, onLocaleChange, t, tn } from '../../i18n/index.js';

/** Legend counts are hexes: say so (UX review 2026-12-13). */
const hexUnit = (n) =>
  tn(n, '{count} hex', '{count} hexes', { count: formatNumber(n) });
const readingUnit = (n) =>
  tn(n, '{count} reading', '{count} readings', { count: formatNumber(n) });
import { translateFeedError } from '../../ui/statusText.js';
import {
  GNSS_SMALL_H3_RESOLUTION,
  GNSS_WINDOW_MS,
  accumulateGnssObservations,
  binGnssCells,
  gnssCellKey,
  gnssCellRing,
  gnssProvenance,
  pruneGnssObservations,
  replaceWithCellTallies,
  cellsFromTallies,
} from './records.js';
export * from './records.js';
export { createAdsbGnssSource } from './source.js';
import {
  COVERAGE_MIN_AIRCRAFT,
  coverageCellShape,
  coverageCells,
  coverageSummary,
  regionCells,
} from './coverage.js';
import {
  GNSS_RECENT_MS,
  GNSS_VIOLET,
  createGnssLook,
  lookKind,
  recencyKind,
  shareKind,
  stripeScale,
  zoomFade,
} from './look.js';
import { hexColor } from '../../render/color.js';
import { inputFor as defaultInputFor } from '../../input/dispatcher.js';
import { israelScoreNote, israelScores } from './israelScore.js';
import { explainGnssHex } from './explain.js';
import {
  TONE_COLORS,
  UNUSUAL_ACCENT,
  clusterMarkerText,
  dayView,
  liveView,
} from './interference.js';
import { LABEL_TEXT } from './labels.js';
import {
  REPLAY_HOURS,
  REPLAY_STRIP_MIN_OBSERVED,
  dayShare,
  hourShares,
  replayCells,
  startHour,
  stripTrack,
} from './replay.js';
import {
  israelClockHours,
  recordedHours,
  recordedRanges,
} from './recentDays.js';
import { createEventsList } from './eventsList.js';
import { featuredDateText, recentDateText } from './recentDayText.js';

/**
 * The draw set the cells are drawn in starts with this; each layer has its
 * own (`gnss-integrity:1`, …), so several can share a renderer.
 */
export const GNSS_SET_PREFIX = 'gnss-integrity';
/** Camera height when an event is clicked: its patch and the coast around it. */
const EVENT_FLY_HEIGHT_M = 300_000;
/** World-overlay source of the card a click on a purple hex shows (ticket 11). */
export const GNSS_HEX_CARD_SOURCE_ID = 'gnss-hex';
const HEX_CARD_HOST_OPTIONS = Object.freeze({
  cohortLimit: 1,
  collisionCapacity: 1,
  moving: false,
});
let instances = 0;

/** Legend swatch colour and pattern of each level (see look.js). */
const LEVEL_SWATCH = Object.freeze({
  low: GNSS_VIOLET.normal,
  medium: GNSS_VIOLET.medium,
  high: GNSS_VIOLET.high,
});
const LEVEL_PATTERN = Object.freeze({
  low: 'none',
  medium: 'dots',
  high: 'solid',
});
/**
 * The live key, one row a recency look (look.js). Missing data is never
 * worded as clear: those rows are the coverage rows.
 */
const RECENCY_LEGEND = Object.freeze([
  {
    kind: 'recent',
    color: GNSS_VIOLET.high,
    pattern: 'solid',
    label: msg('Interference indicators in the last {hours} h'),
  },
  {
    kind: 'earlier-unseen',
    color: GNSS_VIOLET.medium,
    pattern: 'hatch',
    label: msg('Indicators earlier in 24 h, no aircraft since'),
  },
  {
    kind: 'earlier-cleared',
    color: GNSS_VIOLET.faint,
    pattern: 'none',
    label: msg('Indicators earlier in 24 h, newer reports looked normal'),
  },
  {
    kind: 'normal',
    color: GNSS_VIOLET.normal,
    pattern: 'none',
    label: msg('Aircraft seen, no indicators in 24 h'),
  },
]);
/** The "24 h" rows of that key while the window is still filling (issue 129). */
const FILLING_RECENCY_LABELS = Object.freeze({
  'earlier-unseen': msg('Indicators earlier in {hours} h, no aircraft since'),
  'earlier-cleared': msg(
    'Indicators earlier in {hours} h, newer reports looked normal',
  ),
  normal: msg('Aircraft seen, no indicators in {hours} h'),
});
/** The live key of the small hexes. Empty is explained in words, not drawn. */
const SHARE_LEGEND = Object.freeze([
  ['share-high', msg('Last {hours} h: high, low-accuracy share over 20%')],
  ['share-mid', msg('Last {hours} h: medium, low-accuracy share 10–20%')],
  ['share-low', msg('Last {hours} h: low, low-accuracy share up to 10%')],
  ['share-earlier', msg('Indicators earlier in 24 h')],
  ['share-normal', msg('Aircraft seen, no indicators in 24 h')],
]);
/** The two "24 h" key rows while the window is still filling (issue 129). */
const FILLING_LEGEND_LABELS = Object.freeze({
  'share-earlier': msg('Indicators earlier in {hours} h'),
  'share-normal': msg('Aircraft seen, no indicators in {hours} h'),
});
const SHARE_RECENT_KINDS = Object.freeze(
  new Set(['share-high', 'share-mid', 'share-low']),
);
const SHARE_SWATCH = Object.freeze({
  'share-high': GNSS_VIOLET.high,
  'share-mid': `${GNSS_VIOLET.high}aa`,
  'share-low': `${GNSS_VIOLET.high}66`,
  'share-earlier': GNSS_VIOLET.medium,
  'share-normal': GNSS_VIOLET.normal,
});
export const SMALL_BLURB = msg(
  'Each small hex shows the share of aircraft within 20 km that reported low accuracy in the last 24 h. One degraded aircraft is discounted. Not a detection of jamming or spoofing.',
);
export const SMALL_EMPTY = msg(
  'Empty: not enough aircraft. Not the same as clear.',
);
/** The same words for a recorded day, whose counts start with the day. */
export const REPLAY_BLURB = msg(
  'Each small hex shows the share of aircraft within 20 km that reported low accuracy, counted from the start of the recorded day to the chosen hour. One degraded aircraft is discounted. Not a detection of jamming or spoofing.',
);
const REPLAY_LEGEND_LABELS = Object.freeze({
  'share-earlier': msg('Indicators earlier on this recorded day'),
  'share-normal': msg('Aircraft seen, no indicators so far that day'),
});
const SHARE_CARD = msg('Low-accuracy share {percent}% within 20 km in 24 h');
const REPLAY_CARD = msg(
  'Low-accuracy share {percent}% within 20 km, that day up to this hour',
);
const HOUR_MS = 3_600_000;
/** Hours in the info line: "24 h", or "0.8 h" while the window fills. */
const HOURS_FORMAT = Object.freeze({ maximumFractionDigits: 1 });
const LEVEL_LABELS = Object.freeze({
  low: msg('Low-accuracy score < 2%'),
  medium: msg('Low-accuracy score 2–10%'),
  high: msg('Low-accuracy score > 10%'),
});

/**
 * The words of each label, wrapped for the translation catalogue. The English
 * is the fixed wording of labels.js (a test keeps the two equal); the marker
 * sentence is the owner-approved text with the aircraft count as {n}.
 */
export const LABEL_MESSAGES = Object.freeze({
  'spoofing-like': msg(
    'Spoofing-like indicators: aircraft reported the same position. This shows where false positions point, not where a transmitter is.',
  ),
  'jamming-like': msg(
    'Jamming-like indicators: many aircraft reported low position accuracy. Old transponders and avionics faults look the same, so this is the weakest label.',
  ),
  mixed: msg(
    'Mixed indicators: low accuracy and shared reported positions both appear. One can look like the other, so this is not a diagnosis.',
  ),
  'none-in-held-data': msg(
    'No indicators in the data we hold. This is not a clearance: the feed barely sees low altitudes.',
  ),
  'not-enough-data': msg(
    'Not enough aircraft to say anything here. Not the same as clear.',
  ),
});
export const REGION_COUNT_MESSAGE = msg(
  '{count} of {observed} observed hexes with low-accuracy indicators. Not a clearance: the feed barely sees low altitudes.',
);
export const REGION_CLUSTER_MESSAGE = msg(
  'Largest reported-position cluster: {count} aircraft on {hours} hours. This shows where false positions point, not where a transmitter is.',
);
export const MARKER_MESSAGE = msg(
  'Reported-position cluster: {n} aircraft reported the same position. This shows where false positions point, not where a transmitter is.',
);
export const REPLAY_NOT_CLEARANCE = msg(
  'Not a clearance: the feed barely sees low altitudes.',
);
export const LABEL_DISCLAIMER = msg(
  'Interference indicators, not a diagnosis. Awareness only, not for flight decisions.',
);
export const BASELINE_MESSAGE = msg(
  'compared with September 2023 until a rolling baseline exists',
);
const CONFIDENCE_MESSAGES = Object.freeze({
  high: msg(
    'High confidence: 10 or more aircraft, seen in 2 or more separate hours.',
  ),
  medium: msg('Medium confidence: 5 to 9 aircraft, or seen in only one hour.'),
});
void LABEL_TEXT;

/** A cluster marker: a ring (a spoofing-like cluster), with a centre dot when mixed. */
function markerSvg(tone) {
  const colour = TONE_COLORS[tone] ?? TONE_COLORS.spoofing;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">' +
    '<circle cx="15" cy="15" r="11" fill="none" stroke="#0b0f17" stroke-opacity="0.65" stroke-width="6.5"/>' +
    `<circle cx="15" cy="15" r="11" fill="none" stroke="${colour}" stroke-width="3.5"/>` +
    (tone === 'mixed'
      ? `<circle cx="15" cy="15" r="3.6" fill="${colour}" stroke="#e5e7eb" stroke-width="1"/>`
      : '') +
    '</svg>'
  );
}

/** The middle of a degree rectangle, across the antimeridian too. */
function degreesCentre(rect) {
  const { lon, lat } = rectangleCenter({
    west: toRadians(rect.west),
    south: toRadians(rect.south),
    east: toRadians(rect.east),
    north: toRadians(rect.north),
  });
  return { lon: toDegrees(lon), lat: toDegrees(lat) };
}

/**
 * Degrees at the centre of the current view, or null before the camera
 * settles: where the eye's line of sight (the ray through the screen
 * centre) meets the ellipsoid, else the middle of the view rectangle, else
 * the point under the eye.
 */
export function defaultGnssViewAnchor(viewer) {
  const camera = findCamera(viewer);
  if (!camera) return null;
  const pose = camera.pose();
  // At globe scale the visible rectangle can be the whole world, whose
  // midpoint is unrelated to the place under the screen centre.
  const centre = rayEllipsoid({
    origin: pose.position,
    direction: pose.direction,
  });
  const rectangle = !centre && camera.viewRectangle();
  const at = centre
    ? toLonLatH(centre)
    : rectangle
      ? degreesCentre(rectangle)
      : pose;
  const latitude = at?.lat;
  const longitude = at?.lon;
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    ? { latitude, longitude }
    : null;
}

/** Camera height above the ellipsoid in metres, or null without a camera. */
const viewHeight = (viewer) => findCamera(viewer)?.pose().height ?? null;

/**
 * Own one GNSS navigation-integrity display: rolling integrity observations
 * around the views the user visits, binned into H3 hexagons coloured by the
 * gpsjam low-accuracy score. Share links retain token 3.
 */
export function createGnssIntegrityLayer({
  source,
  viewAnchor = defaultGnssViewAnchor,
  now = () => Date.now(),
  // The end of the window shown; retries and receipt times stay on `now`.
  worldNow = now,
  monotonicNow = () => performance.now(),
  windowMs: requestedWindowMs,
  // A degree bbox. When set, every cell in it is drawn: cells with too few
  // aircraft to call clear are grey, and cells with none are a faint wash,
  // so empty data is never shown as clear. Null keeps the upstream display.
  coverageBbox = null,
  // Draws the pattern tiles; tests pass a fake. With no canvas the patterned
  // cells fall back to a flat colour (look.js).
  createCanvas,
  // Recorded days the key row can replay: `{days: [{day, label, kind, source?}],
  // loadPack: async (day) => pack}`. Null means no replay controls. While a
  // day is replayed the live feed is paused and never mixed in (replay.js).
  replay = null,
  // Place names for the events list: `[{name, nameHe?, lat, lon}]`.
  places = [],
  // Loads the per-day aggregates (cells and position clusters) for the
  // recorded days: `async () => ({days: {'YYYY-MM-DD': aggregate}})`. Without it
  // replay has no labels, markers or "unusual" outline.
  loadAggregates = null,
  // Loads the September 2023 reference baseline: `async () => Map<cell, number[]>`
  // (baseline.js). Only asked for when the "unusual" switch is turned on.
  loadBaseline = null,
  // Flagged this recently (or less) draws solid purple live; older is
  // striped or a faint outline (look.js). A positive duration in ms.
  recentMs: requestedRecentMs,
  // A click on a purple hex shows a card explaining it (ticket 11). The
  // world-overlay host and the shared pick registry, as for the zone layer;
  // without them the layer listens to no clicks.
  overlayHost = null,
  inputFor = defaultInputFor,
  picking = null,
} = {}) {
  if (typeof source?.getSnapshot !== 'function')
    throw new TypeError('GNSS integrity layer requires a snapshot source');
  // A source may set its own evidence window; anything but a positive finite
  // duration keeps the default.
  const windowMs =
    Number.isFinite(requestedWindowMs) && requestedWindowMs > 0
      ? requestedWindowMs
      : GNSS_WINDOW_MS;
  const recentMs =
    Number.isFinite(requestedRecentMs) && requestedRecentMs > 0
      ? requestedRecentMs
      : GNSS_RECENT_MS;
  let _viewer = null;
  let _fills = null;
  let _markers = null;
  let _unusual = null;
  // Key-card switches. Clusters are on by default (they are the new family of
  // indicators); "unusual" is off by default, as the owner decided.
  let _clustersOn = true;
  let _unusualOn = false;
  let _aggregates = null;
  let _baseline = null;
  let _baselineState = 'idle';
  let _view = null;
  let _request = null;
  let _enabled = false;
  let _cells = [];
  // The server's small hexes (issue 41), or null when it sends big ones.
  let _smallCells = null;
  let _smallTotal = null;
  // All of Israel in one tally (israelScore.js), from the last answer.
  let _israel = null;
  let _signature = null;
  let _lastUpdate = null;
  let _lastError = null;
  let _stale = false;
  let _manager = null;
  let _cameraTimer = null;
  let _backgroundRefresh = null;
  let _lastQueryKey = null;
  let _lastRequestAt = -Infinity;
  let _removeCameraEnd = null;
  let _removeCameraChanged = null;
  // How far the fills are faded for the camera height (issue 49).
  let _fade = 0;
  // How many times more the stripes repeat, so they stay thin on screen.
  let _scale = 1;
  let _removeFade = [];
  let _coverage = null;
  let _retryTimer = null;
  let _retryAt = 0;
  let _failureCount = 0;
  const _observations = new Map();
  // How full the server's rolling window is, from its last answer (null when
  // the source sent none).
  let _windowState = null;
  // How long ago each hex was last flagged and last seen, from the server's
  // last answer, and when that answer came (null without a server window).
  let _ages = null;
  let _agesAt = 0;
  // The look of each hex as last drawn, so a click explains what is on screen.
  let _drawnKinds = new Map();
  let _clickSubscription = null;
  let _hexCardShown = false;
  // Where the card on show was clicked, to word it again in a new language.
  let _hexCardAt = null;
  let _offLocale = null;
  // Replay: the chosen recorded day and hour, the packs loaded so far, the day
  // being fetched, the last load failure, and who wants to hear about changes.
  const replayDays = Array.isArray(replay?.days) ? replay.days : [];
  const _packs = new Map();
  let _replay = null;
  let _replayLoading = null;
  let _replayError = false;
  let _replayToken = 0;
  let _replayPending = Promise.resolve();
  let _rowControlsListener = null;
  const _replayListeners = new Set();
  // "Today's events" (issue 50), or the replayed day's (eventsList.js).
  const events = createEventsList({
    places,
    loadLast24: replay?.loadLast24,
    now,
    onChange: () => notifyRowControls(),
  });
  const eventList = () =>
    events.list(
      _replay
        ? { pack: _packs.get(_replay.day), local: isRecentDay(_replay.day) }
        : null,
    );
  const look = createGnssLook(createCanvas ? { createCanvas } : {});
  const provenance = gnssProvenance({ windowMs });

  const queryKey = (anchor) =>
    anchor
      ? `${Math.round(anchor.latitude)},${Math.round(anchor.longitude)}`
      : null;

  /** Redraw when a zoom crosses a fade step; replay days too. */
  function refreshFade() {
    if (!_enabled || !_fills) return;
    const height = viewHeight(_viewer);
    if (zoomFade(height) !== _fade || stripeScale(height) !== _scale) render();
  }

  function scheduleCameraRefresh() {
    if (!_enabled || !_fills || _replay) return;
    if (now() < _retryAt) return;
    const key = queryKey(viewAnchor(_viewer));
    if (!key || key === _lastQueryKey) return;
    clearTimeout(_cameraTimer);
    // Debounce drags and bound moving/follow cameras to at most 24 requests
    // per minute. Nearby views share the proxy's whole-degree cache key.
    _cameraTimer = setTimeout(
      async () => {
        _cameraTimer = null;
        if (!_enabled || _backgroundRefresh || _request) return;
        const key = queryKey(viewAnchor(_viewer));
        if (!key || key === _lastQueryKey) return;
        await refreshInBackground();
      },
      Math.max(600, 2500 - (monotonicNow() - _lastRequestAt)),
    );
  }

  async function refreshInBackground() {
    if (!_enabled || _backgroundRefresh) return;
    const controller = new AbortController();
    _backgroundRefresh = controller;
    try {
      if (_manager)
        await _manager.refreshLayer(layer.id, { signal: controller.signal });
      else await layer.update(undefined, { signal: controller.signal });
    } finally {
      if (_backgroundRefresh === controller) {
        _backgroundRefresh = null;
        scheduleCameraRefresh();
        scheduleRetry();
      }
    }
  }

  function scheduleRetry() {
    clearTimeout(_retryTimer);
    _retryTimer = null;
    if (!_enabled || !_retryAt) return;
    // Long provider cooldowns keep their full deadline. Browser timers cannot
    // exceed ~24 days, so wake in bounded chunks without fetching early.
    _retryTimer = setTimeout(
      () => {
        _retryTimer = null;
        void refreshInBackground();
      },
      Math.min(2147483647, Math.max(0, _retryAt - now())),
    );
    _retryTimer?.unref?.();
  }

  /** Age the store without new evidence, so expired cells leave the globe. */
  function expire() {
    // A replayed hour is recorded history: the live window never ages it.
    if (_replay) return;
    pruneGnssObservations(_observations, worldNow(), { windowMs });
    // Small hexes are dated by the answer they came in.
    if (_smallCells && now() - _agesAt > windowMs) _smallCells = [];
    _cells = _smallCells ?? binGnssCells(_observations);
    render();
  }

  /** Region cells with their coverage state, or null without a coverage bbox. */
  function coverageView() {
    return coverageBbox ? coverageCells(_cells, { bbox: coverageBbox }) : null;
  }

  /** Live with the server's ages: the recency looks. Otherwise the level looks. */
  const recencyMode = () => Boolean(_ages) && !_replay;

  /** Small hexes are on screen: live from the server, or a recorded day. */
  const smallMode = () => Boolean(_replay || _smallCells);

  /** Live, and no answer from the feed yet (still loading, or it failed). */
  const waiting = () =>
    !_replay && !_smallCells && _lastUpdate === null && _cells.length === 0;

  const smallKind = (cell) => {
    // A recorded hour has fixed ages: they do not grow while it is on screen.
    if (_replay) return shareKind(cell, cell.flaggedAgoMs, recentMs);
    const age = _ages?.get(cell.id);
    // The ages were measured when the answer came; they grow since then.
    const since = Math.max(0, now() - _agesAt);
    return shareKind(
      cell,
      age?.flaggedAgoMs == null ? null : age.flaggedAgoMs + since,
      recentMs,
    );
  };

  /** The look of one hex; `entry` is its coverage entry, if any. */
  function kindOf(entry, cell) {
    if (!recencyMode()) return lookKind(entry, cell);
    const id = cell?.id ?? entry?.id;
    const age = _ages.get(id);
    // The ages were measured when the answer came; they grow since then.
    const since = Math.max(0, now() - _agesAt);
    return recencyKind(
      entry,
      cell,
      age && {
        flaggedAgoMs:
          age.flaggedAgoMs == null ? null : age.flaggedAgoMs + since,
        observedAgoMs: age.observedAgoMs + since,
      },
      recentMs,
    );
  }

  /** Purple looks live: any hex flagged in the window, however long ago. */
  const PURPLE_KINDS = new Set(['recent', 'earlier-unseen', 'earlier-cleared']);

  /**
   * Live, the region count follows the map: observed hexes drawn purple,
   * not the 24-hour level (one flagged hour can be diluted over a day).
   */
  function flaggedObservedCount() {
    const observed = new Set(
      (_view?.cells ?? []).filter((c) => c.percent != null).map((c) => c.cell),
    );
    return _cells.filter(
      (cell) =>
        observed.has(cell.id) && PURPLE_KINDS.has(kindOf(undefined, cell)),
    ).length;
  }

  /** Cells not drawn for thin evidence: sparse and nothing to show. */
  const isSparseLow = (entry, cell) =>
    entry.state === 'sparse' && kindOf(entry, cell) === 'sparse';

  /** The indicator view of what is on screen: a recorded day, or the live window. */
  function computeView() {
    if (_replay) {
      const aggregate = _aggregates?.days?.[_replay.day];
      return aggregate
        ? dayView(aggregate, { baseline: _unusualOn ? _baseline : null })
        : null;
    }
    return liveView(_cells);
  }

  const ringPositions = (id, cell) => {
    const ring = gnssCellRing(cell ?? coverageCellShape(id));
    const positions = [];
    for (let i = 0; i < ring.length; i += 2)
      positions.push({ lon: ring[i], lat: ring[i + 1] });
    return positions;
  };

  /** Cluster markers and the "unusual" outline: their own sets, beside the fills. */
  function syncOverlays() {
    _view = computeView();
    if (!_markers || !_unusual) return;
    // Live has no clusters or "unusual" judgement: going back to live
    // clears both sets.
    const markers = _clustersOn && _replay && _view ? _view.markers : [];
    _markers.set(
      markers.map((m) => ({
        id: `${layer.id}:${m.id}`,
        pos: { lon: m.lon, lat: m.lat },
        height: 'clampGround',
        image: { svg: markerSvg(m.tone) },
        size: [30, 30],
        pickable: false,
        disableDepthTest: Infinity,
      })),
    );
    const outlined =
      _unusualOn && _replay && _view ? [..._view.unusualCells] : [];
    _unusual.set(
      outlined.map((id) => ({
        id: `${layer.id}:unusual:${id}`,
        geometry: { kind: 'polygon', rings: [ringPositions(id)] },
        fill: null,
        outline: hexColor(UNUSUAL_ACCENT, 0.95),
        outlineWidth: 3,
        outlineOnly: true,
        height: 'clampGround',
      })),
    );
  }

  async function ensureBaseline() {
    if (_baseline || _baselineState === 'loading' || !loadBaseline) {
      if (!loadBaseline) _baselineState = 'failed';
      return;
    }
    _baselineState = 'loading';
    notifyRowControls();
    try {
      _baseline = await loadBaseline();
      _baselineState = 'loaded';
    } catch (e) {
      console.warn('[Data:GNSS] baseline load error:', e);
      _baselineState = 'failed';
    }
    if (_fills) syncOverlays();
    notifyRowControls();
  }

  function setClusters(on) {
    _clustersOn = on;
    syncOverlays();
    notifyRowControls();
  }

  function setUnusual(on) {
    _unusualOn = on;
    if (on) void ensureBaseline();
    syncOverlays();
    notifyRowControls();
  }

  /** Whether the live window holds less than its full span (issues 118, 129). */
  const stillFilling = () => !_replay && _windowState?.filling === true;
  /** The hours of `spanMs` the data really covers, to a tenth. */
  function heldHours(spanMs) {
    if (!stillFilling()) return spanMs / 3_600_000;
    const ms = Math.min(spanMs, _windowState.filledMs);
    return Math.max(0.1, Math.floor(ms / 360_000) / 10);
  }

  /** The quiet-day note's numbers (ui/gnssNote.js); null when it must hide. */
  function reportLive() {
    const hours = heldHours(recentMs);
    const view = !_replay && _enabled && !_stale ? coverageView() : null;
    const byId = new Map(_cells.map((cell) => [cell.id, cell]));
    let detail = view && {
      observed: view.filter((entry) => entry.state === 'observed').length,
      recent: view.filter(
        (entry) => kindOf(entry, byId.get(entry.id)) === 'recent',
      ).length,
      hours,
    };
    if (!_replay && smallMode() && _enabled && !_stale) {
      detail = {
        observed: _cells.length,
        recent: _cells.filter((cell) => SHARE_RECENT_KINDS.has(smallKind(cell)))
          .length,
        hours,
      };
    }
    globalThis.window?.dispatchEvent(
      new CustomEvent('gnss:live-summary', { detail }),
    );
  }

  function render() {
    syncOverlays();
    reportLive();
    _fade = zoomFade(viewHeight(_viewer));
    _scale = stripeScale(viewHeight(_viewer));
    if (smallMode()) {
      const kinds = _cells.map(smallKind);
      _drawnKinds = new Map(_cells.map((cell, n) => [cell.id, kinds[n]]));
      const signature = JSON.stringify([
        _fade,
        _scale,
        _cells.map((cell, n) => [cell.id, kinds[n]]),
      ]);
      if (signature === _signature) return;
      _signature = signature;
      _fills.set(
        _cells.map((cell, n) => ({
          id: `${layer.id}:${cell.id}`,
          geometry: { kind: 'polygon', rings: [ringPositions(cell.id, cell)] },
          ...look.style(kinds[n], _fade, _scale),
          height: 'clampGround',
        })),
      );
      return;
    }
    const view = coverageView();
    const byId = new Map(_cells.map((cell) => [cell.id, cell]));
    const kinds = view
      ? view.map((entry) => kindOf(entry, byId.get(entry.id)))
      : _cells.map((cell) => kindOf(undefined, cell));
    _drawnKinds = new Map(
      (view ?? _cells).map((item, index) => [item.id, kinds[index]]),
    );
    // Only the id, look and coverage state change what is drawn; counts alone
    // do not. The look includes recency, so a hex ageing past 3 h redraws.
    const signature = JSON.stringify([
      _fade,
      _scale,
      view
        ? view.map(({ id, state }, index) => [id, state, kinds[index]])
        : _cells.map(({ id }, index) => [id, kinds[index]]),
    ]);
    if (signature === _signature) return;
    _signature = signature;
    if (view) {
      // Owner decision 2026-11-29: no grey hexes on the map. Thin and empty
      // cells are never drawn; hexes appear only where there is enough data.
      // "Not enough data" is explained in the key (counts and the line "Not
      // the same as clear"), so an undrawn area is never read as clear.
      const drawn = [];
      view.forEach((entry, index) => {
        const kind = kinds[index];
        if (kind === 'sparse' || kind === 'no-data') return;
        const cell = byId.get(entry.id);
        const ring = gnssCellRing(cell ?? coverageCellShape(entry.id));
        const positions = [];
        for (let i = 0; i < ring.length; i += 2)
          positions.push({ lon: ring[i], lat: ring[i + 1] });
        drawn.push({
          id: `${layer.id}:${entry.id}`,
          geometry: { kind: 'polygon', rings: [positions] },
          // Violet, with patterns for the blanks (look.js).
          ...look.style(kind, _fade, _scale),
          height: 'clampGround',
        });
      });
      _fills.set(drawn);
      return;
    }
    _fills.set(
      _cells.map((cell, index) => {
        const ring = gnssCellRing(cell);
        const positions = [];
        for (let i = 0; i < ring.length; i += 2)
          positions.push({ lon: ring[i], lat: ring[i + 1] });
        return {
          id: `${layer.id}:${cell.id}`,
          // H3 edges are great-circle arcs, as a polygon's edges are drawn.
          geometry: { kind: 'polygon', rings: [positions] },
          ...look.style(kinds[index], _fade, _scale),
          height: 'clampGround',
        };
      }),
    );
  }

  // ---- Replay of recorded days (replay.js has the logic; this is the wiring) ----
  const isHourValue = (hour) =>
    Number.isInteger(hour) && hour >= 0 && hour < REPLAY_HOURS;
  const knownDay = (day) => replayDays.find((entry) => entry.day === day);
  const validPack = (pack) =>
    Boolean(pack) &&
    typeof pack === 'object' &&
    Boolean(pack.hours) &&
    typeof pack.hours === 'object' &&
    !Array.isArray(pack.hours);
  // Yesterday and the days before (issue 38): not in the day list, read from
  // the server's held hours, and shown in Israel clock time.
  const isRecentDay = (day) =>
    Boolean(replay?.loadRecent) &&
    !knownDay(day) &&
    /^\d{4}-\d{2}-\d{2}$/.test(day ?? '');
  async function loadRecentPack(day) {
    const pack = (await replay.loadRecent())?.days?.[day];
    return recordedHours(pack).length ? pack : null;
  }
  const replayState = () => {
    if (!_replay) return null;
    const state = { day: _replay.day, hour: _replay.hour };
    if (!isRecentDay(_replay.day)) return state;
    return {
      ...state,
      local: true,
      recorded: recordedHours(_packs.get(_replay.day)),
      total: israelClockHours(_replay.day).length,
    };
  };

  function notifyRowControls() {
    try {
      _rowControlsListener?.();
    } catch (e) {
      console.warn('[Data:GNSS] row controls listener error:', e);
    }
  }

  function notifyReplay() {
    const state = replayState();
    for (const listener of _replayListeners) {
      try {
        listener(state);
      } catch (e) {
        console.warn('[Data:GNSS] replay listener error:', e);
      }
    }
    notifyRowControls();
  }

  /** Draw the chosen recorded hour in place of the live cells. */
  function showReplayHour() {
    _cells = replayCells(_packs.get(_replay.day), _replay.hour);
    _signature = null;
    // A hex card open for other data (live, or another hour) closes.
    if (canExplain()) showHexCard(null);
    if (_fills) render();
  }

  /** Leave replay without touching the network; true when something changed. */
  function endReplay({ restoreLive }) {
    _replayToken += 1;
    _replayLoading = null;
    const wasReplaying = _replay !== null;
    const hadError = _replayError;
    _replay = null;
    _replayError = false;
    _signature = null;
    if (wasReplaying && canExplain()) showHexCard(null);
    if (wasReplaying && restoreLive && _fills) expire();
    if (wasReplaying || hadError) notifyReplay();
    return wasReplaying;
  }

  /** Remember a pending replay change so tests and callers can wait for it. */
  function trackReplay(promise) {
    const settled = Promise.resolve(promise).then(
      () => {},
      () => {},
    );
    _replayPending = Promise.all([_replayPending, settled]).then(() => {});
    return promise;
  }

  let _preloading = false;
  /** Fetch the other recorded days so the day label can compare them. */
  async function preloadOthers() {
    if (_preloading || !replay) return;
    _preloading = true;
    try {
      for (const entry of replayDays) {
        if (!_replay) break;
        if (_packs.has(entry.day)) continue;
        try {
          const pack = await replay.loadPack(entry.day);
          if (validPack(pack)) {
            _packs.set(entry.day, pack);
            notifyRowControls();
          }
        } catch {
          // A comparison that fails to load is simply not listed.
        }
      }
    } finally {
      _preloading = false;
    }
  }

  async function setReplay({ day, hour } = {}) {
    const recent = isRecentDay(day);
    if (!replay || !(recent || knownDay(day))) return false;
    if (hour !== undefined && !isHourValue(hour)) return false;
    const token = ++_replayToken;
    _replayError = false;
    // A recent day is read afresh each time: its oldest hours keep dropping.
    let pack = recent ? null : _packs.get(day);
    if (!pack) {
      _replayLoading = day;
      notifyRowControls();
      try {
        pack = await (recent ? loadRecentPack(day) : replay.loadPack(day));
      } catch (e) {
        console.warn('[Data:GNSS] replay pack load error:', e);
        pack = null;
      }
      // A newer choice (or going back to live) owns the state now.
      if (token !== _replayToken) return false;
      _replayLoading = null;
      if (!validPack(pack)) {
        _replayError = true;
        notifyRowControls();
        return false;
      }
      _packs.set(day, pack);
    }
    // The day's labels and clusters (a small second file). Without them the
    // day still replays; it just carries no labels or markers.
    if (!_aggregates && loadAggregates) {
      try {
        _aggregates = await loadAggregates();
      } catch (e) {
        console.warn('[Data:GNSS] day aggregates load error:', e);
      }
      if (token !== _replayToken) return false;
    }
    let first = hour ?? startHour(pack);
    // Never open a part day on one of its missing hours.
    if (recent && hour === undefined && !recordedHours(pack).includes(first))
      first = recordedHours(pack)[0];
    _replay = { day, hour: first };
    showReplayHour();
    notifyReplay();
    void preloadOthers();
    return true;
  }

  async function clearReplay() {
    const changed = endReplay({ restoreLive: true });
    if (changed && _enabled) void refreshInBackground();
    return true;
  }

  /** "13 Jun 2025, 07:00 UTC" for a replay state, in the page language. */
  const replayWhen = ({ day, hour }) =>
    t('{date}, {time} UTC', {
      date: featuredDateText(day),
      time: `${String(hour).padStart(2, '0')}:00`,
    });

  /** The words and numbers about the recorded day shown in the key row. */
  function replayInfo() {
    if (isRecentDay(_replay.day)) return recentInfo();
    const entry = knownDay(_replay.day);
    const pack = _packs.get(_replay.day);
    const when = replayWhen(_replay);
    const day = dayShare(pack, recentMs);
    const hour = hourShares(pack, recentMs)[_replay.hour];
    const hours = formatNumber(recentMs / 3_600_000);
    const others = replayDays
      .filter((other) => other.day !== _replay.day && _packs.has(other.day))
      .map((other) => {
        const { shareRecent } = dayShare(_packs.get(other.day), recentMs);
        return shareRecent === null
          ? `${featuredDateText(other.day)} –`
          : `${featuredDateText(other.day)} ${formatNumber(Math.round(shareRecent * 100))}%`;
      });
    return [
      t('Replay of {when}. Recorded data, not live.', { when }) +
        (entry?.reason ? ` (${t(entry.reason)})` : ''),
      entry?.kind === 'report'
        ? t(
            'A dated crew report exists for this day (source: {source}). It is a FIR-level report, not a measurement of any one spot.',
            { source: entry.source?.name ?? '' },
          )
        : t(
            'No documented event for this day in our set; shown for comparison.',
          ),
      day.shareRecent === null
        ? t(
            'No hex had enough aircraft to read on this recorded day. Not the same as clear.',
          )
        : t(
            'Across this recorded day, {percent}% of hexes with enough aircraft showed indicators in the last {hours} h. An estimate, not proof of interference.',
            { percent: formatNumber(Math.round(day.shareRecent * 100)), hours },
          ),
      hour.observed > 0
        ? hourLine(hour)
        : t(
            'This hour: no hex had enough aircraft to read. Not the same as clear.',
          ),
      ...(others.length
        ? [
            t('Same measure on the other recorded days: {list}', {
              list: others.join('; '),
            }),
          ]
        : []),
    ].join(' · ');
  }

  /** How many hexes of one recorded hour are drawn solid. */
  const hourLine = (hour) =>
    t(
      'This hour: {recent} of {observed} hexes with enough aircraft show indicators in the last {hours} h.',
      {
        recent: formatNumber(hour.recent),
        observed: formatNumber(hour.observed),
        hours: formatNumber(recentMs / 3_600_000),
      },
    );

  /** The same words for yesterday and the days before: no curated day facts. */
  function recentInfo() {
    const { day, hour, recorded, total } = replayState();
    const pack = _packs.get(day);
    const seen = hourShares(pack, recentMs)[hour];
    return [
      t('Replay of {when}. Recorded data, not live.', {
        when: t('{date}, {time} Israel time', {
          date: recentDateText(day),
          time: `${String(hour).padStart(2, '0')}:00`,
        }),
      }),
      ...(recorded.length < total
        ? [
            t('Only {ranges} is recorded; the other hours have no data.', {
              ranges: recordedRanges(recorded),
            }),
          ]
        : []),
      !recorded.includes(hour)
        ? t('No record for this hour. Not the same as clear.')
        : seen.observed > 0
          ? hourLine(seen)
          : t(
              'This hour: no hex had enough aircraft to read. Not the same as clear.',
            ),
    ].join(' · ');
  }

  /** The hour slider under the day menu; its track is the per-hour strip. */
  function replaySlider() {
    const pack = _packs.get(_replay.day);
    const local = isRecentDay(_replay.day);
    const time = `${String(_replay.hour).padStart(2, '0')}:00`;
    return {
      id: 'replay-hour',
      label: local
        ? t('Hour of the recorded day (Israel time)')
        : t('Hour of the recorded day (UTC)'),
      ariaLabel: local
        ? t('Hour of the recorded day, Israel time')
        : t('Hour of the recorded day, UTC'),
      valueText: local
        ? t('{time} Israel time', { time })
        : t('{time} UTC', { time }),
      min: 0,
      max: REPLAY_HOURS - 1,
      step: 1,
      value: _replay.hour,
      track: stripTrack(hourShares(pack, recentMs)),
      ticks: [0, 6, 12, 18].map((hour) => ({
        at: hour / (REPLAY_HOURS - 1),
        label: String(hour).padStart(2, '0'),
      })),
      params: (value) => ({ replayHour: Number(value) }),
    };
  }

  /** The day menu: Live, then each recorded day. */
  function replayMenu() {
    return {
      id: 'replay-day',
      label: t('Replay a recorded day'),
      ariaLabel: t('Live data or a recorded day'),
      options: [
        {
          id: 'replay-live',
          label: t('Live', { context: 'GNSS replay source' }),
          title: t('Live data from the public feed'),
          active: _replay === null,
          onClick: () => trackReplay(clearReplay()),
        },
        ...(_replay && isRecentDay(_replay.day)
          ? [
              {
                id: `replay-${_replay.day}`,
                label: recentDateText(_replay.day),
                title: t('Replay of an earlier day, Israel time'),
                active: true,
                onClick: () => {},
              },
            ]
          : []),
        ...replayDays.map((entry) => ({
          id: `replay-${entry.day}`,
          label: featuredDateText(entry.day),
          title:
            (entry.reason ? `${t(entry.reason)}. ` : '') +
            (entry.kind === 'report'
              ? t(
                  'Recorded day with a dated crew report (FIR-level, not a measurement of one spot)',
                )
              : t('Recorded comparison day, no documented event in our set')),
          active: _replay?.day === entry.day,
          busy: _replayLoading === entry.day,
          onClick: () => trackReplay(setReplay({ day: entry.day })),
        })),
      ],
    };
  }

  /** Sentences about the labels, clusters and the "unusual" switch for the key card. */
  function indicatorInfo() {
    const lines = [];
    if (_view) {
      const r = _view.region;
      const parts = [];
      if (!_replay && r.observed === 0)
        parts.push(t(LABEL_MESSAGES['not-enough-data']));
      else if (!_replay)
        parts.push(
          t(REGION_COUNT_MESSAGE, {
            count: formatNumber(
              recencyMode() ? flaggedObservedCount() : r.lowAccuracy,
            ),
            observed: formatNumber(r.observed),
          }),
        );
      if (_replay && _clustersOn && r.cluster)
        parts.push(
          t(REGION_CLUSTER_MESSAGE, {
            count: formatNumber(r.cluster.aircraft),
            hours: formatNumber(r.cluster.hours),
          }),
        );
      parts.push(t(LABEL_DISCLAIMER));
      lines.push(parts.join(' '));
    } else {
      lines.push(
        t(
          'No labels or position clusters for this recorded day. Not the same as clear.',
        ),
      );
    }
    if (!_replay)
      lines.push(
        t(
          'Position clusters cannot be checked on live data: the feed has no altitude. Not the same as clear.',
        ),
      );
    else if (_view && _clustersOn && _view.markers.length === 0)
      lines.push(
        t(
          'No cluster of 5 or more aircraft in the data we hold. Not a clearance.',
        ),
      );
    if (_unusualOn) {
      if (!_replay)
        lines.push(
          t(
            'Unusual for this area is judged on recorded days only: the live window is 2 hours.',
          ),
        );
      else if (_baselineState === 'loading')
        lines.push(t('Loading the baseline…'));
      else if (_baselineState === 'failed' || !_baseline)
        lines.push(
          t(
            'The baseline could not be loaded. No hex is judged unusual or usual.',
          ),
        );
      else if (_view) {
        const noBaseline = _view.cells.filter(
          (c) => c.state === 'no-baseline',
        ).length;
        lines.push(
          t(
            'Unusual for this area: {count} larger areas outlined, {baseline}. Day level, so it does not change with the hour. The baseline is itself an interfered period, so this can hide a chronic problem.',
            {
              count: formatNumber(_view.unusualCells.size),
              baseline: t(BASELINE_MESSAGE),
            },
          ),
        );
        if (noBaseline > 0)
          lines.push(
            t('{count} larger areas have no baseline and are not judged.', {
              count: formatNumber(noBaseline),
            }),
          );
      }
    }
    return lines.join(' · ');
  }

  /** Legend rows: the tone of each label (colour and pattern), the cluster markers, the outline. */
  function indicatorLegend() {
    // Live has no day labels or clusters to list: its label is in the info line.
    if (!_replay) return [];
    const rows = [];
    if (_clustersOn && _view)
      for (const m of [..._view.markers]
        .sort((a, b) => b.aircraft - a.aircraft)
        .slice(0, 5))
        rows.push({
          label: t(MARKER_MESSAGE, { n: formatNumber(m.aircraft) }),
          color: TONE_COLORS[m.tone],
          pattern: m.tone === 'mixed' ? 'hatch' : 'cross',
          blurb: t(
            CONFIDENCE_MESSAGES[m.confidence] ?? CONFIDENCE_MESSAGES.medium,
          ),
        });
    if (_unusualOn && _replay && _baseline && _view)
      rows.push({
        label: t('Unusual for this area (outline)'),
        color: UNUSUAL_ACCENT,
        pattern: 'none',
        count: _view.unusualCells.size,
        unit: hexUnit,
      });
    return rows;
  }

  // ---- Click on a purple hex: a card that explains it (ticket 11) ----
  // The hexes stay unpickable (zones under them must stay clickable), so the
  // hex is found from where the click met the ground, and only a hex drawn
  // purple answers. The listener is not a pick claim: the zone layer still
  // gets the same click and briefs the spot.
  const canExplain = () => Boolean(overlayHost && inputFor && picking);

  function showHexCard(card) {
    if (!card && !_hexCardShown) return;
    _hexCardShown = Boolean(card);
    overlayHost.setEntries(
      GNSS_HEX_CARD_SOURCE_ID,
      card ? [card] : [],
      HEX_CARD_HOST_OPTIONS,
    );
  }

  /** For the card titles: the hours held while the window fills, or null. */
  const titleHours = () =>
    stillFilling()
      ? formatNumber(heldHours(provenance.window.minutes * 60_000))
      : null;

  /** The card for the purple hex at a point, or null. */
  function hexCardAt(lat, lon) {
    if (smallMode()) return smallCardAt(lat, lon);
    const id = gnssCellKey(lat, lon);
    const kind = _drawnKinds.get(id);
    const age = recencyMode() ? _ages.get(id) : null;
    const since = Math.max(0, now() - _agesAt);
    const words = explainGnssHex(
      {
        kind,
        flaggedAgoMs:
          age && Number.isFinite(age.flaggedAgoMs)
            ? age.flaggedAgoMs + since
            : null,
        recentMs,
        heldHours: titleHours(),
      },
      t,
    );
    if (!words) return null;
    return cardFor(id, lat, lon, words, kind === 'earlier-cleared');
  }

  /** The card for a shaded small hex, or null. */
  function smallCardAt(lat, lon) {
    const id = gnssCellKey(lat, lon, GNSS_SMALL_H3_RESOLUTION);
    const kind = _drawnKinds.get(id);
    if (!kind || kind === 'share-normal') return null;
    const cell = _cells.find((c) => c.id === id);
    if (_replay) return replayCardAt(id, lat, lon, cell, kind);
    // The same recency words as the brief (explain.js, recencyKind).
    const age = _ages.get(id);
    const since = Math.max(0, now() - _agesAt);
    const recency = recencyKind(
      undefined,
      cell,
      {
        flaggedAgoMs: age.flaggedAgoMs + since,
        observedAgoMs: age.observedAgoMs + since,
      },
      recentMs,
    );
    const words = explainGnssHex(
      {
        kind: recency,
        flaggedAgoMs: age.flaggedAgoMs + since,
        recentMs,
        heldHours: titleHours(),
      },
      t,
    );
    const percent = formatNumber(Math.round(cell.percentDegraded));
    const share = stillFilling()
      ? t('Low-accuracy share {percent}% within 20 km in {hours} h', {
          percent,
          hours: formatNumber(heldHours(provenance.window.minutes * 60_000)),
        })
      : t(SHARE_CARD, { percent });
    return cardFor(
      id,
      lat,
      lon,
      { ...words, note: `${share}. ${words.note}` },
      recency !== 'recent',
    );
  }

  /** A recorded hex: the recorded hour in place of "last seen". */
  function replayCardAt(id, lat, lon, cell, kind) {
    const recent = SHARE_RECENT_KINDS.has(kind);
    const words = explainGnssHex(
      {
        kind: recent ? 'recent' : 'recorded-earlier',
        recorded: isRecentDay(_replay.day)
          ? recentDateText(_replay.day)
          : replayWhen(_replay),
        recentMs,
      },
      t,
    );
    const share = t(REPLAY_CARD, {
      percent: formatNumber(Math.round(cell.percentDegraded)),
    });
    return cardFor(
      id,
      lat,
      lon,
      { ...words, note: `${share}. ${words.note}` },
      !recent,
    );
  }

  function cardFor(id, lat, lon, words, faint = false) {
    return {
      id: `gnss-hex-card:${id}`,
      selected: true,
      interactive: false,
      title: words.title,
      details: [words.lastSeen, words.note].filter(Boolean),
      accent: faint ? GNSS_VIOLET.faint : GNSS_VIOLET.high,
      priority: Number.MAX_SAFE_INTEGER,
      gapPx: 15,
      verticalOnly: true,
      // Closed by the visitor: a language change must not bring it back.
      onDismiss: () => {
        _hexCardShown = false;
      },
      // Below the spot: a zone card for the same click sits above it.
      placement: 'below',
      // The user clicked this hex: readable anywhere on screen, not faded
      // towards the edges (the same choice as the zone card, ticket 6).
      edgeFade: 'none',
      position: fromDegrees(lon, lat),
    };
  }

  function onMapClick(event) {
    if (!_enabled) return;
    // A card or label painted on top takes the click (as for the zones).
    if (picking.clickCard?.(event)) return;
    const ground = event.ground?.();
    const at = ground ? toLonLatH(ground) : null;
    _hexCardAt = at;
    showHexCard(at ? hexCardAt(at.lat, at.lon) : null);
  }

  function listenForClicks() {
    if (!canExplain() || _clickSubscription || !_viewer) return;
    _clickSubscription = inputFor(_viewer).onClick(onMapClick);
  }

  function stopListening() {
    _clickSubscription?.();
    _clickSubscription = null;
    if (canExplain()) showHexCard(null);
  }

  const layer = {
    id: 'gnss-integrity',
    name: 'GNSS Integrity',
    icon: '📡',
    source: 'adsb.lol',
    /** Where each part of the method comes from; see records.js. */
    provenance,
    updateInterval: 60000,

    attachDataManager(manager) {
      _manager = manager;
    },

    init(viewer) {
      if (_viewer)
        throw new Error('GNSS integrity layer is already initialized');
      // The cells never take part in picks: ground geometry under them
      // (another layer's polygons) stays pickable.
      _fills = drawOf(viewer).shapes({
        id: `${GNSS_SET_PREFIX}:${++instances}`,
        clampTo: 'both',
        pickable: false,
        show: false,
      });
      // Own sets, beside the fills and never replacing them: cluster markers
      // (rings) and the "unusual for this area" outline.
      const prefix = `${GNSS_SET_PREFIX}:${instances}`;
      _markers = drawOf(viewer).icons({
        id: `${prefix}:clusters`,
        horizonCull: true,
        show: false,
      });
      _unusual = drawOf(viewer).shapes({
        id: `${prefix}:unusual`,
        clampTo: 'both',
        pickable: false,
        show: false,
      });
      _viewer = viewer;
      // The card holds translated words: word it again in a new language.
      _offLocale = onLocaleChange(() => {
        if (_hexCardShown && _hexCardAt)
          showHexCard(hexCardAt(_hexCardAt.lat, _hexCardAt.lon));
      });
      if (_enabled) listenForClicks();
      const camera = findCamera(viewer);
      _removeCameraEnd = camera?.on('moveEnd', scheduleCameraRefresh) ?? null;
      _removeCameraChanged =
        camera?.on('changed', scheduleCameraRefresh) ?? null;
      // A small threshold: the default one skips most of a slow zoom.
      _removeFade = camera
        ? [
            camera.on('changed', refreshFade, { threshold: 0.05 }),
            camera.on('moveEnd', refreshFade),
          ]
        : [];
    },

    enable() {
      _enabled = true;
      listenForClicks();
      // Cells left from before a long disable must not reappear past the window.
      if (_fills) {
        expire();
        _fills.show = true;
        if (_markers) _markers.show = true;
        if (_unusual) _unusual.show = true;
      }
    },

    disable() {
      // Turning the layer off ends a replay; on again it is live.
      endReplay({ restoreLive: false });
      clearTimeout(_cameraTimer);
      _cameraTimer = null;
      clearTimeout(_retryTimer);
      _retryTimer = null;
      _backgroundRefresh?.abort();
      _backgroundRefresh = null;
      _request?.abort();
      _request = null;
      _enabled = false;
      stopListening();
      if (_fills) _fills.show = false;
      if (_markers) _markers.show = false;
      if (_unusual) _unusual.show = false;
      reportLive();
    },

    async update(_viewerArg, { signal } = {}) {
      if (!_enabled || !_fills || signal?.aborted) return false;
      // Replay pauses the live feed: it is not asked, and nothing from it is
      // mixed into recorded cells.
      if (_replay) return true;
      if (now() < _retryAt) {
        expire();
        scheduleRetry();
        return true;
      }
      _retryAt = 0;
      clearTimeout(_retryTimer);
      _retryTimer = null;
      const anchor = viewAnchor(_viewer);
      // No anchor yet (camera still settling) is not a failure: returning
      // false would make the manager reject the enable. The next interval
      // retries; cells already drawn still age out of the window.
      if (!anchor) {
        expire();
        return true;
      }
      _request?.abort();
      const request = new AbortController();
      _request = request;
      const onAbort = () => request.abort(signal.reason);
      signal?.addEventListener('abort', onAbort, { once: true });
      _lastQueryKey = queryKey(anchor);
      _lastRequestAt = monotonicNow();
      _coverage = {
        kind: 'regional',
        latitude: Math.round(anchor.latitude),
        longitude: Math.round(anchor.longitude),
        radiusNm: 250,
      };
      let received = false;
      try {
        const snapshot = await source.getSnapshot(anchor, {
          signal: request.signal,
          small: true,
        });
        if (request.signal.aborted || _request !== request || !_enabled)
          return false;
        received = true;
        // Date the rows by when the proxy observed them: a cached or stale
        // replay keeps its original age instead of restarting the window.
        // The proxy reports that age, so client and server clocks never mix.
        const at = now();
        _smallCells = null;
        _israel = snapshot.israel;
        if (snapshot.window) {
          // The server already holds the rolling window for every view: use
          // its tallies as they are rather than rebuilding a shorter one here.
          // Small hexes are drawn straight from their counts: thousands of
          // aircraft-hours are too many to rebuild one by one.
          if (snapshot.window.resolution === GNSS_SMALL_H3_RESOLUTION) {
            _observations.clear();
            // Too thin to call anything: not drawn, counted as empty.
            _smallCells = cellsFromTallies(
              snapshot.window.cells.filter(
                (c) => c.aircraft >= COVERAGE_MIN_AIRCRAFT,
              ),
            );
          } else
            replaceWithCellTallies(_observations, snapshot.window.cells, at);
          _ages = new Map(
            snapshot.window.cells.map(({ id, flaggedAgoMs, observedAgoMs }) => [
              id,
              {
                flaggedAgoMs: Number.isFinite(flaggedAgoMs)
                  ? flaggedAgoMs
                  : null,
                observedAgoMs: Number.isFinite(observedAgoMs)
                  ? observedAgoMs
                  : 0,
              },
            ]),
          );
          _agesAt = at;
          _windowState = {
            filling: snapshot.window.filling,
            filledMs: snapshot.window.filledMs,
            windowMs: snapshot.window.windowMs ?? windowMs,
          };
        } else {
          _windowState = null;
          _ages = null;
          accumulateGnssObservations(_observations, snapshot.rows, at, {
            windowMs,
            observedAt: at - snapshot.ageMs,
          });
        }
        _cells = _smallCells ?? binGnssCells(_observations);
        render();
        void events.refresh();
        _stale = snapshot.stale === true;
        _lastUpdate = at - snapshot.ageMs;
        _lastError = null;
        _retryAt = 0;
        _failureCount = 0;
        return true;
      } catch (e) {
        if (request.signal.aborted || _request !== request || !_enabled)
          return false;
        // A renderer/programming failure remains a real lifecycle failure.
        // Only acquisition failures are kept enabled for recovery.
        if (received) throw e;
        console.warn('[Data:GNSS] Fetch error:', e);
        _lastError = e?.message || msg('GNSS integrity source unavailable');
        // Keep the last cells only while their evidence is inside the window.
        expire();
        if (e?.retryable === false) return false;
        _failureCount = Math.min(3, _failureCount + 1);
        const delay =
          Number.isFinite(e?.retryAfterMs) && e.retryAfterMs > 0
            ? e.retryAfterMs
            : Math.min(120000, 30000 * 2 ** (_failureCount - 1));
        _retryAt = Math.max(
          _retryAt,
          Math.min(Number.MAX_VALUE, now() + delay),
        );
        // Enabling the display succeeded. Stats still report an unavailable
        // or degraded feed; the manager keeps its normal refresh failure lane.
        return true;
      } finally {
        signal?.removeEventListener('abort', onAbort);
        if (_request === request) _request = null;
        scheduleCameraRefresh();
        scheduleRetry();
        // A failed feed hides the note: an old 'none seen' must not linger.
        reportLive();
      }
    },

    destroy() {
      _offLocale?.();
      layer.disable();
      _removeCameraEnd?.();
      _removeCameraChanged?.();
      _removeCameraEnd = null;
      _removeCameraChanged = null;
      for (const off of _removeFade) off();
      _removeFade = [];
      _observations.clear();
      _windowState = null;
      _ages = null;
      _cells = [];
      _smallCells = null;
      _signature = null;
      _fills?.dispose();
      _fills = null;
      _markers?.dispose();
      _markers = null;
      _unusual?.dispose();
      _unusual = null;
      _view = null;
      _viewer = null;
      _lastUpdate = null;
      _lastError = null;
      _stale = false;
      _coverage = null;
      _retryAt = 0;
      _failureCount = 0;
      _lastQueryKey = null;
      _manager = null;
    },

    getRowControls() {
      function shareLegend() {
        const counts = new Map();
        for (const cell of _cells) {
          const kind = smallKind(cell);
          counts.set(kind, (counts.get(kind) ?? 0) + 1);
        }
        const blurb = _replay ? REPLAY_BLURB : SMALL_BLURB;
        // "In 24 h" rows name the hours really held while the window fills.
        const filling = stillFilling() ? FILLING_LEGEND_LABELS : {};
        const held = formatNumber(
          heldHours(provenance.window.minutes * 60_000),
        );
        return SHARE_LEGEND.map(([kind, label], index) => ({
          label: filling[kind]
            ? t(filling[kind], { hours: held })
            : t((_replay && REPLAY_LEGEND_LABELS[kind]) || label, {
                hours: formatNumber(heldHours(recentMs)),
              }),
          // Swatch strength follows the map; the normal row is an outline.
          color: SHARE_SWATCH[kind],
          pattern:
            kind === 'share-normal'
              ? 'none'
              : kind === 'share-earlier'
                ? 'hatch'
                : 'solid',
          // No answer is not "0 hexes": the key then shows no counts.
          ...(waiting() ? {} : { count: counts.get(kind) ?? 0, unit: hexUnit }),
          ...(index === 0 ? { blurb: t(blurb) } : {}),
        }));
      }
      /** The whole-area score, 3 h and 24 h, above the hex rows. Live only. */
      function israelLegend() {
        return israelScores(_israel).map(
          ({ text, level, aircraft }, index) => ({
            label: text,
            color: level ? LEVEL_SWATCH[level] : LEVEL_SWATCH.low,
            pattern: level ? 'solid' : 'none',
            count: aircraft,
            unit: readingUnit,
            ...(index === 0 ? { blurb: israelScoreNote() } : {}),
          }),
        );
      }
      function coverageLine() {
        _smallTotal ??= coverageBbox
          ? regionCells(coverageBbox, GNSS_SMALL_H3_RESOLUTION).length
          : null;
        return _smallTotal
          ? [
              t(
                'GNSS coverage in the map region: {observed} of {total} hexes have enough aircraft',
                {
                  observed: formatNumber(_cells.length),
                  total: formatNumber(_smallTotal),
                },
              ),
            ]
          : [];
      }
      /** What went wrong with the feed, and when it is asked again. */
      const retryLines = () =>
        _lastError && _retryAt
          ? [
              translateFeedError(_lastError),
              _retryAt <= 8640000000000000
                ? t('Retrying automatically at {time} UTC', {
                    time: new Date(_retryAt).toISOString().slice(11, 19),
                  })
                : t('Retrying automatically after provider cooldown'),
            ]
          : [];
      const loading = () =>
        _replayLoading
          ? [t('Loading the recorded day…')]
          : _replayError
            ? [t('The recorded day could not be loaded. Live data is shown.')]
            : [];
      function smallControls() {
        return {
          // Clusters and "unusual" work on recorded days only: no switches live.
          chips: [],
          ...(replay ? { segmented: replayMenu() } : {}),
          info: [
            t(SMALL_EMPTY),
            ...(waiting() ? [] : coverageLine()),
            t(LABEL_DISCLAIMER),
            t(
              'Position clusters cannot be checked on live data: the feed has no altitude. Not the same as clear.',
            ),
            t('Regional sample · 250 nm radius · last {hours} h', {
              hours: formatNumber(
                heldHours(provenance.window.minutes * 60_000),
                HOURS_FORMAT,
              ),
            }),
            ...(_windowState?.filling
              ? [
                  t('Window still filling: {have} of {total} h', {
                    have: formatNumber(
                      _windowState.filledMs / HOUR_MS,
                      HOURS_FORMAT,
                    ),
                    total: formatNumber(
                      _windowState.windowMs / HOUR_MS,
                      HOURS_FORMAT,
                    ),
                  }),
                ]
              : []),
            ...retryLines(),
            ...loading(),
          ].join(' · '),
          infoTitle: t(SMALL_BLURB),
          legend: [...israelLegend(), ...shareLegend()],
          list: eventList(),
        };
      }
      function replayControls() {
        return {
          chips: dayChips(),
          segmented: replayMenu(),
          slider: replaySlider(),
          list: eventList(),
          info: [
            t(SMALL_EMPTY),
            ...coverageLine(),
            replayInfo(),
            t(REPLAY_NOT_CLEARANCE),
            indicatorInfo(),
            ...loading(),
          ].join(' · '),
          infoTitle: t(
            'Recorded data from adsb.lol (ODbL), counted per hour. The strip under the slider shows, for each hour, the share of hexes with indicators in the hours just before; grey hours had fewer than {minimum} hexes with enough aircraft. These are interference indicators, not proof of jamming or spoofing.',
            { minimum: formatNumber(REPLAY_STRIP_MIN_OBSERVED) },
          ),
          legend: [
            ...shareLegend(),
            // Cluster and unusual rows fold behind "More detail".
            ...indicatorLegend().map((row) => ({ ...row, more: true })),
          ],
        };
      }
      /** The cluster and "unusual" switches: recorded days only (issue 62). */
      function dayChips() {
        return [
          {
            id: 'gnss-clusters',
            label: t('Position clusters'),
            title: t(
              'Show or hide reported-position clusters: places where 5 or more aircraft reported the same position',
            ),
            active: _clustersOn,
            onClick: () => setClusters(!_clustersOn),
          },
          {
            id: 'gnss-unusual',
            label: t('Unusual for this area'),
            title: t(
              'Outline hexes that read much worse than usual for that hex, {baseline}. Shown beside the absolute level, never instead of it.',
              { baseline: t(BASELINE_MESSAGE) },
            ),
            active: _unusualOn,
            onClick: () => setUnusual(!_unusualOn),
          },
        ];
      }
      function recencyLegend(view, byId) {
        const kinds = view
          ? view.map((entry) => kindOf(entry, byId.get(entry.id)))
          : _cells.map((cell) => kindOf(undefined, cell));
        return RECENCY_LEGEND.map((row, index) => ({
          label:
            stillFilling() && FILLING_RECENCY_LABELS[row.kind]
              ? t(FILLING_RECENCY_LABELS[row.kind], {
                  hours: formatNumber(
                    heldHours(provenance.window.minutes * 60_000),
                  ),
                })
              : t(row.label, { hours: formatNumber(heldHours(recentMs)) }),
          color: row.color,
          pattern: row.pattern,
          count: kinds.filter((kind) => kind === row.kind).length,
          unit: hexUnit,
          ...(index === 0
            ? {
                blurb: t(
                  'Low-accuracy score = 100 × max(0, bad − 1) / total: one aircraft is discounted, so this is not the raw share. Navigation-integrity anomalies are not a detection of jamming or spoofing.',
                ),
              }
            : {}),
        }));
      }
      if (_replay) return replayControls();
      // The key of the live hexes from the start, so a slow or failed feed
      // never shows the coarse hexes' other scale (scan 2026-12-23).
      if (smallMode() || waiting()) return smallControls();
      const view = coverageView();
      const byId = new Map(_cells.map((cell) => [cell.id, cell]));
      const greyCellIds = new Set(
        (view ?? [])
          .filter((entry) => isSparseLow(entry, byId.get(entry.id)))
          .map((entry) => entry.id),
      );
      const coverage = view
        ? coverageSummary(view, { bbox: coverageBbox })
        : null;
      const coverageLegend = view && [
        {
          label: t('Fewer than 5 aircraft: too thin to call clear'),
          color: GNSS_VIOLET.sparse,
          pattern: 'none',
          count: greyCellIds.size,
          unit: hexUnit,
        },
        {
          label: t('No aircraft seen: not the same as clear'),
          color: GNSS_VIOLET.noData,
          pattern: 'none',
          count: view.filter((entry) => entry.state === 'no-data').length,
          unit: hexUnit,
        },
      ];
      const coverageText = view
        ? t(
            'GNSS coverage in the map region: {observed} of {total} hexes have enough aircraft',
            {
              observed: formatNumber(coverage.observed),
              total: formatNumber(coverage.total),
            },
          ) + ' · '
        : '';
      return {
        // Clusters and "unusual" work on recorded days only: no switches live.
        chips: [],
        ...(replay ? { segmented: replayMenu() } : {}),
        info:
          coverageText +
          indicatorInfo() +
          ' · ' +
          t('Regional sample · 250 nm radius · last {hours} h', {
            hours: formatNumber(
              heldHours(provenance.window.minutes * 60_000),
              HOURS_FORMAT,
            ),
          }) +
          // A window that is not full yet must not read as a full one.
          (_windowState?.filling
            ? ` · ${t('Window still filling: {have} of {total} h', {
                have: formatNumber(
                  _windowState.filledMs / HOUR_MS,
                  HOURS_FORMAT,
                ),
                total: formatNumber(
                  _windowState.windowMs / HOUR_MS,
                  HOURS_FORMAT,
                ),
              })}`
            : '') +
          retryLines()
            .map((line) => ` · ${line}`)
            .join('') +
          (_replayLoading
            ? ` · ${t('Loading the recorded day…')}`
            : _replayError
              ? ` · ${t('The recorded day could not be loaded. Live data is shown.')}`
              : ''),
        infoTitle: t(
          'Updates automatically after pan or zoom and once a minute. The public feed covers a 250-nautical-mile circle around the view centre; zooming out does not make it a worldwide snapshot. Blank areas had no aircraft reporting navigation accuracy in the window.',
        ),
        legend: [
          ...(recencyMode() ? recencyLegend(view, byId) : []),
          ...(recencyMode() ? [] : ['high', 'medium', 'low']).map(
            (level, index) => ({
              label: t(LEVEL_LABELS[level]),
              // Violet for the interference indicators; patterns tell medium
              // (dots) and normal (no fill, outline only) apart from high.
              color: LEVEL_SWATCH[level],
              pattern: LEVEL_PATTERN[level],
              count: _cells.filter(
                (cell) => cell.level === level && !greyCellIds.has(cell.id),
              ).length,
              unit: hexUnit,
              ...(index === 0
                ? {
                    blurb: t(
                      'Low-accuracy score = 100 × max(0, bad − 1) / total: one aircraft is discounted, so this is not the raw share. Navigation-integrity anomalies are not a detection of jamming or spoofing.',
                    ),
                  }
                : {}),
            }),
          ),
          ...(coverageLegend ?? []),
        ],
      };
    },

    setRowControlsListener(listener) {
      _rowControlsListener = typeof listener === 'function' ? listener : null;
    },

    /** The recorded day and hour being shown, or null when live. */
    getReplayState: replayState,
    /**
     * Counts replay choices (a day, Live, the layer switched off), finished or
     * not, so a slow restore can tell it was overtaken from having failed.
     */
    replayChoice: () => _replayToken,
    setReplay,
    clearReplay,
    /** Resolves when every replay change asked for so far has settled. */
    whenReplayIdle: () => _replayPending,
    /** Hear about a replay starting, moving or ending; returns an unsubscribe. */
    onReplayChange(listener) {
      if (typeof listener !== 'function') return () => {};
      _replayListeners.add(listener);
      return () => _replayListeners.delete(listener);
    },

    /**
     * Replay parameters: `{replayDay: 'YYYY-MM-DD' | null, replayHour?: 0..23}`
     * or `{replayHour}` alone to move within the day. Not saved in share links.
     */
    setParams(params = {}) {
      // A clicked event (issue 50): fly there; on a replayed day, show its
      // busiest hour.
      if ('gnssEvent' in params) {
        const event = eventList()?.events.find(
          (e) => e.id === params.gnssEvent,
        );
        const camera = event && _viewer ? findCamera(_viewer) : null;
        if (!camera) return false;
        events.select(event.id);
        camera.flyTo(
          { lon: event.lon, lat: event.lat, height: EVENT_FLY_HEIGHT_M },
          { durationS: 1.4 },
        );
        if (_replay) {
          _replay.hour = event.peakHour;
          showReplayHour();
          notifyReplay();
        }
        return true;
      }
      if (!replay) return false;
      const hasDay = 'replayDay' in params;
      const hasHour = 'replayHour' in params;
      if (!hasDay && !hasHour) return false;
      if (hasHour && !isHourValue(params.replayHour)) return false;
      if (hasDay) {
        if (params.replayDay === null || params.replayDay === 'live') {
          trackReplay(clearReplay());
          return true;
        }
        if (!knownDay(params.replayDay)) return false;
        trackReplay(
          setReplay({
            day: params.replayDay,
            hour: hasHour ? params.replayHour : undefined,
          }),
        );
        return true;
      }
      if (!_replay) return false;
      _replay.hour = params.replayHour;
      showReplayHour();
      notifyReplay();
      return true;
    },

    getStats() {
      return {
        replay: replayState(),
        count: _cells.length,
        levels: Object.fromEntries(
          ['low', 'medium', 'high'].map((level) => [
            level,
            _cells.filter((cell) => cell.level === level).length,
          ]),
        ),
        lastUpdate: _lastUpdate,
        error: _lastError,
        retryInSec: _retryAt
          ? Math.max(0, Math.ceil((_retryAt - now()) / 1000))
          : null,
        stale: _stale,
        provenance,
        coverage: _coverage,
        fallback: false,
      };
    },
  };
  return layer;
}
