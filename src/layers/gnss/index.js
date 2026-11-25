import { rayEllipsoid, toLonLatH } from '../../geo/ellipsoid.js';
import { rectangleCenter } from '../../geo/rectangle.js';
import { toDegrees, toRadians } from '../../geo/vector.js';
import { drawOf, findCamera } from '../../render/rendererOf.js';
import { formatNumber, msg, t } from '../../i18n/index.js';
import { translateFeedError } from '../../ui/statusText.js';
import {
  GNSS_WINDOW_MS,
  accumulateGnssObservations,
  binGnssCells,
  gnssCellRing,
  gnssProvenance,
  pruneGnssObservations,
} from './records.js';
export * from './records.js';
export { createAdsbGnssSource } from './source.js';
import {
  coverageCellShape,
  coverageCells,
  coverageSummary,
} from './coverage.js';
import { GNSS_VIOLET, createGnssLook, lookKind } from './look.js';
import {
  REPLAY_HOURS,
  REPLAY_STRIP_MIN_OBSERVED,
  dayShare,
  hourShares,
  replayCells,
  replayLabel,
  startHour,
  stripTrack,
} from './replay.js';

/**
 * The draw set the cells are drawn in starts with this; each layer has its
 * own (`gnss-integrity:1`, …), so several can share a renderer.
 */
export const GNSS_SET_PREFIX = 'gnss-integrity';
let instances = 0;

/** Legend swatch colour and pattern of each level (see look.js). */
const LEVEL_SWATCH = Object.freeze({
  low: GNSS_VIOLET.normal,
  medium: GNSS_VIOLET.medium,
  high: GNSS_VIOLET.high,
});
const LEVEL_PATTERN = Object.freeze({ low: 'none', medium: 'dots', high: 'solid' });
const LEVEL_LABELS = Object.freeze({
  low: msg('Low-accuracy score < 2%'),
  medium: msg('Low-accuracy score 2–10%'),
  high: msg('Low-accuracy score > 10%'),
});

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
} = {}) {
  if (typeof source?.getSnapshot !== 'function')
    throw new TypeError('GNSS integrity layer requires a snapshot source');
  // A source may set its own evidence window; anything but a positive finite
  // duration keeps the default.
  const windowMs =
    Number.isFinite(requestedWindowMs) && requestedWindowMs > 0
      ? requestedWindowMs
      : GNSS_WINDOW_MS;
  let _viewer = null;
  let _fills = null;
  let _request = null;
  let _enabled = false;
  let _cells = [];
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
  let _coverage = null;
  let _retryTimer = null;
  let _retryAt = 0;
  let _failureCount = 0;
  const _observations = new Map();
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
  const look = createGnssLook(createCanvas ? { createCanvas } : {});
  const provenance = gnssProvenance({ windowMs });

  const queryKey = (anchor) =>
    anchor
      ? `${Math.round(anchor.latitude)},${Math.round(anchor.longitude)}`
      : null;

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
    _cells = binGnssCells(_observations);
    render();
  }

  /** Region cells with their coverage state, or null without a coverage bbox. */
  function coverageView() {
    return coverageBbox ? coverageCells(_cells, { bbox: coverageBbox }) : null;
  }

  /** Cells drawn grey for thin evidence: sparse and reading low. */
  const isSparseLow = (entry, cell) =>
    entry.state === 'sparse' && cell?.level === 'low';

  function render() {
    const view = coverageView();
    const byId = new Map(_cells.map((cell) => [cell.id, cell]));
    // Only the id, band and coverage state change what is drawn; counts alone do not.
    const signature = JSON.stringify(
      view
        ? view.map(({ id, state }) => [id, state, byId.get(id)?.level])
        : _cells.map(({ id, level }) => [id, level]),
    );
    if (signature === _signature) return;
    _signature = signature;
    if (view) {
      _fills.set(
        view.map((entry) => {
          const cell = byId.get(entry.id);
          const ring = gnssCellRing(cell ?? coverageCellShape(entry.id));
          const positions = [];
          for (let i = 0; i < ring.length; i += 2)
            positions.push({ lon: ring[i], lat: ring[i + 1] });
          return {
            id: `${layer.id}:${entry.id}`,
            geometry: { kind: 'polygon', rings: [positions] },
            // Violet, with patterns for the blanks (look.js).
            ...look.style(lookKind(entry, cell)),
            height: 'clampGround',
          };
        }),
      );
      return;
    }
    _fills.set(
      _cells.map((cell) => {
        const ring = gnssCellRing(cell);
        const positions = [];
        for (let i = 0; i < ring.length; i += 2)
          positions.push({ lon: ring[i], lat: ring[i + 1] });
        return {
          id: `${layer.id}:${cell.id}`,
          // H3 edges are great-circle arcs, as a polygon's edges are drawn.
          geometry: { kind: 'polygon', rings: [positions] },
          ...look.style(lookKind(undefined, cell)),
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
  const replayState = () =>
    _replay ? { day: _replay.day, hour: _replay.hour } : null;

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
    if (!replay || !knownDay(day)) return false;
    if (hour !== undefined && !isHourValue(hour)) return false;
    const token = ++_replayToken;
    _replayError = false;
    let pack = _packs.get(day);
    if (!pack) {
      _replayLoading = day;
      notifyRowControls();
      try {
        pack = await replay.loadPack(day);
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
    _replay = { day, hour: hour ?? startHour(pack) };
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

  /** The words and numbers about the recorded day shown in the key row. */
  function replayInfo() {
    const entry = knownDay(_replay.day);
    const pack = _packs.get(_replay.day);
    const when = replayLabel(_replay.day, _replay.hour);
    const day = dayShare(pack);
    const hour = hourShares(pack)[_replay.hour];
    const others = replayDays
      .filter((other) => other.day !== _replay.day && _packs.has(other.day))
      .map((other) => {
        const { shareHigh } = dayShare(_packs.get(other.day));
        return shareHigh === null
          ? `${other.label} –`
          : `${other.label} ${formatNumber(Math.round(shareHigh * 100))}%`;
      });
    return [
      t('Replay of {when}. Recorded data, not live.', { when }),
      entry?.kind === 'report'
        ? t(
            'A dated crew report exists for this day (source: {source}). It is a FIR-level report, not a measurement of any one spot.',
            { source: entry.source?.name ?? '' },
          )
        : t('No documented event for this day in our set; shown for comparison.'),
      day.shareHigh === null
        ? t(
            'No hex had enough aircraft to read on this recorded day. Not the same as clear.',
          )
        : t(
            '{percent}% of observed hexes read high across this recorded day (aircraft counts, one degraded aircraft discounted). An estimate, not proof of interference.',
            { percent: formatNumber(Math.round(day.shareHigh * 100)) },
          ),
      hour.observed > 0
        ? t('This hour: {high} of {observed} observed hexes read high.', {
            high: formatNumber(hour.high),
            observed: formatNumber(hour.observed),
          })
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

  /** The hour slider under the day menu; its track is the per-hour strip. */
  function replaySlider() {
    const pack = _packs.get(_replay.day);
    return {
      id: 'replay-hour',
      label: t('Hour of the recorded day (UTC)'),
      ariaLabel: t('Hour of the recorded day, UTC'),
      valueText: t('{time} UTC', {
        time: `${String(_replay.hour).padStart(2, '0')}:00`,
      }),
      min: 0,
      max: REPLAY_HOURS - 1,
      step: 1,
      value: _replay.hour,
      track: stripTrack(hourShares(pack)),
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
        ...replayDays.map((entry) => ({
          id: `replay-${entry.day}`,
          label: entry.label,
          title:
            entry.kind === 'report'
              ? t(
                  'Recorded day with a dated crew report (FIR-level, not a measurement of one spot)',
                )
              : t('Recorded comparison day, no documented event in our set'),
          active: _replay?.day === entry.day,
          busy: _replayLoading === entry.day,
          onClick: () => trackReplay(setReplay({ day: entry.day })),
        })),
      ],
    };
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
      _viewer = viewer;
      const camera = findCamera(viewer);
      _removeCameraEnd = camera?.on('moveEnd', scheduleCameraRefresh) ?? null;
      _removeCameraChanged =
        camera?.on('changed', scheduleCameraRefresh) ?? null;
    },

    enable() {
      _enabled = true;
      // Cells left from before a long disable must not reappear past the window.
      if (_fills) {
        expire();
        _fills.show = true;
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
      if (_fills) _fills.show = false;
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
        });
        if (request.signal.aborted || _request !== request || !_enabled)
          return false;
        received = true;
        // Date the rows by when the proxy observed them: a cached or stale
        // replay keeps its original age instead of restarting the window.
        // The proxy reports that age, so client and server clocks never mix.
        const at = now();
        accumulateGnssObservations(_observations, snapshot.rows, at, {
          windowMs,
          observedAt: at - snapshot.ageMs,
        });
        _cells = binGnssCells(_observations);
        render();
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
      }
    },

    destroy() {
      layer.disable();
      _removeCameraEnd?.();
      _removeCameraChanged?.();
      _removeCameraEnd = null;
      _removeCameraChanged = null;
      _observations.clear();
      _cells = [];
      _signature = null;
      _fills?.dispose();
      _fills = null;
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
        },
        {
          label: t('No aircraft seen: not the same as clear'),
          color: GNSS_VIOLET.noData,
          pattern: 'none',
          count: view.filter((entry) => entry.state === 'no-data').length,
        },
      ];
      const coverageLine = view
        ? t('GNSS coverage: {observed} of {total} hexes have enough aircraft', {
            observed: formatNumber(coverage.observed),
            total: formatNumber(coverage.total),
          }) + ' · '
        : '';
      return {
        chips: [],
        ...(replay
          ? {
              segmented: replayMenu(),
              ...(_replay ? { slider: replaySlider() } : {}),
            }
          : {}),
        info: _replay
          ? coverageLine + replayInfo()
          : coverageLine +
            t(
              'Regional sample · 250 nm radius · cells from visited views over {minutes} min',
              { minutes: formatNumber(provenance.window.minutes) },
            ) +
            (_lastError && _retryAt
              ? ` · ${translateFeedError(_lastError)} · ${
                  _retryAt <= 8640000000000000
                    ? t('Retrying automatically at {time} UTC', {
                        time: new Date(_retryAt).toISOString().slice(11, 19),
                      })
                    : t('Retrying automatically after provider cooldown')
                }`
              : '') +
            (_replayLoading
              ? ` · ${t('Loading the recorded day…')}`
              : _replayError
                ? ` · ${t('The recorded day could not be loaded. Live data is shown.')}`
                : ''),
        infoTitle: _replay
          ? t(
              'Recorded data from the adsb.lol history (ODbL), counted per hour. The strip under the slider shows, for each hour, the share of observed hexes that read high; grey hours had fewer than {minimum} observed hexes. Hexes with fewer than 5 aircraft are not read as clear. These are interference indicators, not proof of jamming or spoofing.',
              { minimum: formatNumber(REPLAY_STRIP_MIN_OBSERVED) },
            )
          : t(
              'Updates automatically after pan or zoom and once a minute. The public feed covers a 250-nautical-mile circle around the view centre; zooming out does not make it a worldwide snapshot. Blank areas had no aircraft reporting navigation accuracy in the window.',
            ),
        legend: [
          ...['high', 'medium', 'low'].map((level, index) => ({
            label: t(LEVEL_LABELS[level]),
            // Violet for the interference indicators; patterns tell medium
            // (dots) and normal (no fill, outline only) apart from high.
            color: LEVEL_SWATCH[level],
            pattern: LEVEL_PATTERN[level],
            count: _cells.filter(
              (cell) => cell.level === level && !greyCellIds.has(cell.id),
            ).length,
            ...(index === 0
              ? {
                  blurb: t(
                    'Low-accuracy score = 100 × max(0, bad − 1) / total: one aircraft is discounted, so this is not the raw share. Navigation-integrity anomalies are not a detection of jamming or spoofing.',
                  ),
                }
              : {}),
          })),
          ...(coverageLegend ?? []),
        ],
      };
    },

    setRowControlsListener(listener) {
      _rowControlsListener = typeof listener === 'function' ? listener : null;
    },

    /** The recorded day and hour being shown, or null when live. */
    getReplayState: replayState,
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
        // Load-bearing: without an explicit boolean, layerFeedState reads the
        // adsb.lol source name as a flights fallback (src/data/feedState.js).
        fallback: false,
      };
    },
  };
  return layer;
}
