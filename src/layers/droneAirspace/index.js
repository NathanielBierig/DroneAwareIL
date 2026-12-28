import { fromDegrees, toLonLatH } from '../../geo/ellipsoid.js';
import { canvasOf, drawOf, findCamera } from '../../render/rendererOf.js';
import { mergeByTier } from './merge.js';
import { cssColor } from '../../render/color.js';
import { inputFor as defaultInputFor } from '../../input/dispatcher.js';
import { formatNumber, msg, onLocaleChange, t, tn } from '../../i18n/index.js';
import {
  DRONE_AIRSPACE_OVERLAY_SOURCE_ID,
  droneAirspaceAnchorDegrees,
  buildDroneAirspaceCard,
  droneAirspaceAccent,
} from './cards.js';
import { zoneIdFromPickId, ZONE_CATEGORIES } from './records.js';
import { cameraForSpotAt, spotOnScreen, visibleSpotY } from './spotView.js';
import { createRetry } from './retry.js';
import { ZONE_COVERAGE } from '../../data/zones/zoneCoverage.js';
import {
  NO_DATA_COLOR,
  NO_DATA_FILL_ALPHA,
  NO_DATA_EXTENT,
  noDataRings,
  noDataKeyLabel,
} from './noData.js';
import {
  CATEGORY_LABELS,
  ZONE_FILL_ALPHA,
  ZONE_LINE_ALPHA,
  ZONE_LINE_WIDTH_PX,
  ZONE_PICK_FILL_ALPHA,
  airportsVisibleAt,
  categoryCounts,
  rowsToDraw,
} from './categories.js';
export { normalizeDroneAirspaceSnapshot } from './records.js';
export { createDroneAirspaceSource } from './source.js';
export * from './cards.js';

/**
 * Accent for a zone row, by TYPE_CODE only: red for an official area (AIP
 * Israel), orange for everything else. Since 2026-11-29 the owner no longer
 * counts OpenAIP as official, so an OpenAIP restricted area is orange.
 */
export function zoneAccent(row) {
  return droneAirspaceAccent(row.typeCode);
}

/** Fill/line colour for a zone by TYPE_CODE, as a renderer colour `[r, g, b, a]`. */
export function droneAirspaceColor(typeCode) {
  return cssColor(droneAirspaceAccent(typeCode));
}

const withAlpha = ([r, g, b], alpha) => [r, g, b, alpha];
/** The grey wash as a renderer colour: NO_DATA_COLOR counts to 255, the renderer to 1. */
export const noDataFill = () =>
  withAlpha(
    NO_DATA_COLOR.map((channel) => channel / 255),
    NO_DATA_FILL_ALPHA,
  );
const ringDegrees = (ring) => ring.map(([lon, lat]) => ({ lon, lat }));

/** Camera height (m) a searched place is shown from: towns, roads and the zones around them read well. */
export const SPOT_FLY_HEIGHT_M = 40_000;
/** Screen size (px) of the click reticle, the same at every zoom. */
export const CLICK_RETICLE_PX = 56;
/** The click reticle (calm theme, owner 2026-12-10): a dark casing under a white ring, a blue centre dot. */
export const CLICK_RETICLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56">' +
  '<circle cx="28" cy="28" r="13" fill="none" stroke="#000000" stroke-opacity="0.55" stroke-width="6"/>' +
  '<circle cx="28" cy="28" r="13" fill="none" stroke="#f5f5f5" stroke-width="2.4"/>' +
  '<circle cx="28" cy="28" r="4.2" fill="#000000" fill-opacity="0.6"/>' +
  '<circle cx="28" cy="28" r="2.6" fill="#4f8cff"/>' +
  '</svg>';

/**
 * The draw sets the zones are drawn in start with this; each layer has its
 * own (`drone-airspace:1:fills`, …), so several can share a renderer. Picks
 * name them as `Hit.set`.
 */
export const DRONE_AIRSPACE_SET_PREFIX = 'drone-airspace';
let instances = 0;

/**
 * FNV-1a over a zone's rings: a short, deterministic fingerprint so a
 * boundary change with unchanged attributes still alters the refresh signature.
 */
function geometryHash(polygons) {
  const text = JSON.stringify(polygons);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** A zone request with no answer for this long counts as failed. */
export const ZONE_LOAD_TIMEOUT_MS = 30_000;

const PICK_PREFIX = 'drone-airspace:';
const CARD_HOST_OPTIONS = Object.freeze({
  cohortLimit: 1,
  collisionCapacity: 1,
  moving: false,
});

/**
 * Own one drone-restriction display, its refresh lifecycle, and click selection.
 *
 * Each zone polygon is a ground-clamped fill in one renderer draw set and
 * its boundary a draped line in another (`drawOf(viewer)`), made at `init`.
 * Given a Cesium viewer with no renderer bound, the
 * caller loads the package's `./render/cesium/unbound` export first.
 */
export function createDroneAirspaceLayer({
  source,
  overlayHost = null,
  inputFor = defaultInputFor,
  picking = null,
  onGroundClick = null,
  // Told true while there are no zones to draw because loading them failed,
  // so the map can say so: an empty map must never read as "no zones".
  onLoadState = null,
} = {}) {
  if (typeof source?.getSnapshot !== 'function')
    throw new TypeError('Drone airspace requires a snapshot source');
  let _viewer = null;
  /** The map that takes clicks and camera moves; set even while never enabled. */
  let _mapViewer = null;
  let _dataManager = null;
  let _viewOff = null;
  const _viewListeners = new Set();
  const _retry = createRetry();
  let _request = null;
  let _snapshotSignature = null;
  let _fills = null;
  let _lines = null;
  let _merged = null;
  let _cameraOff = null;
  /** False while the camera is too high for the 5 km airport rings to read. */
  let _airportsShown = true;
  let _noData = null;
  let _clickMark = null;
  let _setIds = new Set();
  let _count = 0;
  let _lastUpdate = null;
  let _lastError = null;
  let _stale = false;
  let _enabled = false;
  let _clickSubscription = null;
  let _rows = [];
  /** Categories switched off in the legend (session only). */
  const _hidden = new Set();
  let _rowListener = null;
  let _selectedId = null;
  let _selectedCardId = null;
  /**
   * Where the selected zone was clicked, in degrees: the card sits there, so
   * a big zone whose centre is off screen still shows its card. Null means
   * the zone's own centre.
   */
  let _selectedAt = null;
  /** @type {Map<string, {stableId: string, anchor: {lon: number, lat: number}}>} */
  const _rowById = new Map();

  const canSelect = () => overlayHost && inputFor && picking;
  let _offLocale = null;

  function publishSelectedCard() {
    if (!canSelect()) return;
    const row = _selectedId ? _rowById.get(_selectedId) : null;
    if (!row) {
      _selectedId = null;
      _selectedCardId = null;
      _selectedAt = null;
      overlayHost.setEntries(
        DRONE_AIRSPACE_OVERLAY_SOURCE_ID,
        [],
        CARD_HOST_OPTIONS,
      );
      return;
    }
    const anchor = _selectedAt ?? row.anchor;
    const card = {
      ...buildDroneAirspaceCard(row),
      position: fromDegrees(anchor.lon, anchor.lat),
      // Closed by the visitor: the zone is no longer selected.
      onDismiss: () => {
        _selectedId = null;
        _selectedCardId = null;
        _selectedAt = null;
      },
    };
    _selectedCardId = card.id;
    overlayHost.setEntries(
      DRONE_AIRSPACE_OVERLAY_SOURCE_ID,
      [card],
      CARD_HOST_OPTIONS,
    );
  }

  /**
   * The zone a click's draw hit (`Hit`, query.d.ts) belongs to: an item of
   * this layer's own sets, for a zone drawn now; else null.
   */
  function pickedZoneId(hit) {
    if (!hit || hit.surface || !_setIds.has(hit.set)) return null;
    const zoneId = zoneIdFromPickId(hit.id);
    return zoneId && _rowById.has(zoneId) ? zoneId : null; // hidden zones are not drawn, so never picked
  }

  /**
   * Where the user last clicked the ground: a ring, four ticks and a centre
   * dot (owner decision 2026-11-29, "Eotech style"). A screen-space icon, so it
   * keeps one size at every zoom. Cyan on a black casing reads on the light
   * land, the sea and the red and orange zones; red is taken by the zones.
   */
  function showClickMark({ lat, lon }) {
    _clickMark?.set([
      {
        id: 'drone-airspace-click-mark',
        pos: { lon, lat },
        height: 'clampGround',
        image: { svg: CLICK_RETICLE_SVG },
        size: [CLICK_RETICLE_PX, CLICK_RETICLE_PX],
        pickable: false,
        disableDepthTest: Number.POSITIVE_INFINITY,
      },
    ]);
  }

  /** Where a click landed on the ground, in degrees; null over the sky. */
  function groundOf(event) {
    const ground = event.ground?.();
    return ground ? toLonLatH(ground) : null;
  }

  /**
   * Tell the app where a click landed, in degrees, so the conditions sidebar
   * can brief that place. Only clicks that are not another layer's object get
   * here, and a click over the sky has no ground position.
   */
  function reportGround(event) {
    if (!onGroundClick) return;
    const at = groundOf(event);
    if (at) {
      showClickMark(at);
      onGroundClick({ lat: at.lat, lon: at.lon });
    }
  }

  function installClickHandler() {
    if (!canSelect() || _clickSubscription || !_mapViewer) return;
    // Deliberately NOT registered in the pick-ownership registry: sibling
    // layers yield to owned picks before their own overlay-card hit-tests,
    // so claiming these large ground polygons would make FIRMS/vessel/CCTV
    // cards inert anywhere over a zone. Unowned, our picks read as
    // "empty space" to siblings — the same contract as fire perimeters.
    _clickSubscription = inputFor(_mapViewer).onClick((event) => {
      // The card or label painted on top takes the click, read once per
      // click so every layer agrees: this area's shapes are background to
      // another layer's card or label painted over them, and a click on our
      // own card leaves the selection as it is.
      if (picking.clickCard?.(event)) return;
      const picked = event.topHit;
      const zoneId = _enabled && picked ? pickedZoneId(event.drawHit) : null;
      if (zoneId) {
        _selectedId = zoneId;
        const at = groundOf(event);
        _selectedAt = at ? { lon: at.lon, lat: at.lat } : null;
        publishSelectedCard();
        reportGround(event);
        return;
      }
      if (picked) {
        const pickId = picking.resolvePickId(picked);
        if (pickId && picking.isOwnedByOtherLayer(layer.id, pickId)) return;
      }
      reportGround(event);
      if (_selectedId) {
        _selectedId = null;
        publishSelectedCard();
      }
    });
  }

  function removeClickHandler() {
    _clickSubscription?.();
    _clickSubscription = null;
  }

  /**
   * The click mark and, with an `onGroundClick`, the map click itself. They
   * belong to the map, not to the zones: a tap gives a briefing whether the
   * zones are on, off or failed.
   */
  function bindMap(viewer) {
    if (_mapViewer || !viewer) return;
    const draw = drawOf(viewer);
    _clickMark = draw.icons({
      id: `${DRONE_AIRSPACE_SET_PREFIX}:${++instances}:click-mark`,
      pickable: false,
      show: Boolean(onGroundClick),
    });
    _clickMark.set([]);
    _mapViewer = viewer;
    _viewOff =
      findCamera(viewer)?.on('moveEnd', () => {
        for (const listener of _viewListeners) listener();
      }) ?? null;
    if (onGroundClick) installClickHandler();
  }

  /** Where a spot is on the canvas, or null while that cannot be told. */
  function spotOnCanvas(spot) {
    const camera = _mapViewer ? findCamera(_mapViewer) : null;
    const canvas = camera && canvasOf(_mapViewer);
    const canvasHeight = canvas?.clientHeight;
    if (!canvasHeight || camera.followed) return null;
    const pose = camera.pose();
    if (!pose.frameIsIdentity) return null;
    const view = { ...pose, canvasHeight };
    const { y, across } = spotOnScreen(spot, view);
    const x = canvas.clientWidth / 2 + across;
    return { camera, canvas, pose, view, x, y, across };
  }

  /** Fly, at the same height and angle, until `spot` is at `to` on screen. */
  function slideSpot(spot, { camera, canvas, pose, view }, to) {
    const at = cameraForSpotAt(spot, { ...view, ...to });
    // The zone card steps off where the spot will be, not where it was.
    overlayHost?.moveTap?.(canvas.clientWidth / 2 + to.across, to.y);
    camera.flyTo(
      { lon: at.lon, lat: at.lat, height: pose.height },
      {
        durationS: 0.6,
        maxHeight: pose.height,
        orientation: {
          heading: pose.heading,
          pitch: pose.pitch,
          roll: pose.roll,
        },
      },
    );
  }

  /** The middle of the open strip of map, from the middle of the canvas. */
  const stripAcross = (strip, canvas) =>
    strip ? (strip.from + strip.to - canvas.clientWidth) / 2 : 0;

  /** Whether the whole reticle shows: on the canvas and clear of the sheet. */
  function reticleShows({ x, y, canvas }, coveredTop, strip) {
    const margin = CLICK_RETICLE_PX / 2;
    const { from, to } = strip ?? { from: 0, to: canvas.clientWidth };
    const bottom =
      !strip && coveredTop != null ? coveredTop : canvas.clientHeight;
    return (
      x >= from + margin &&
      x <= to - margin &&
      y >= margin &&
      y <= bottom - margin
    );
  }

  function retryUpdate() {
    if (!_enabled) return;
    if (globalThis.document?.hidden) return _retry.schedule(retryUpdate);
    // Through the manager, so the layer row and the status chip follow.
    const run = _dataManager
      ? _dataManager.refreshLayer(layer.id)
      : layer.update();
    Promise.resolve(run).then(() => {
      // Refused (another refresh was running): try again later.
      if (_enabled && _lastError) _retry.schedule(retryUpdate);
    });
  }

  function clearSelection() {
    _selectedId = null;
    _selectedCardId = null;
    _selectedAt = null;
    if (overlayHost) {
      overlayHost.clearSource(DRONE_AIRSPACE_OVERLAY_SOURCE_ID);
      overlayHost.setVisible?.(DRONE_AIRSPACE_OVERLAY_SOURCE_ID, false);
    }
  }

  /** Draw the zones whose category is shown, small ones on top. */
  function redraw() {
    if (!_fills) return;
    const nextFills = [];
    const nextLines = [];
    _rowById.clear();
    for (const row of _rows) {
      const { polygons, ...facts } = row;
      _rowById.set(row.stableId, {
        ...facts,
        anchor: droneAirspaceAnchorDegrees(polygons),
      });
    }
    const drawn = rowsToDraw(_rows, _hidden).filter(
      (row) => _airportsShown || row.category !== 'airport',
    );
    for (const row of drawn) {
      const color = cssColor(zoneAccent(row));
      for (const [index, rings] of row.polygons.entries()) {
        // Each zone keeps its own almost invisible fill: the click lands on
        // it and the card names this zone. Each exterior keeps its holes.
        nextFills.push({
          id: `${PICK_PREFIX}${row.stableId}:${index}`,
          geometry: { kind: 'polygon', rings: rings.map(ringDegrees) },
          fill: withAlpha(color, ZONE_PICK_FILL_ALPHA),
          height: 'clampGround',
        });
      }
    }
    // What you see: one merged shape per tier (red, orange), never picked.
    const nextMerged = [];
    const merged = mergeByTier(drawn);
    // Red last, so it paints over orange on a shared edge.
    for (const tier of ['orange', 'red']) {
      const color = cssColor(droneAirspaceAccent(tier === 'red' ? 'C' : 'U'));
      for (const [index, rings] of merged[tier].entries()) {
        const id = `${PICK_PREFIX}merged:${tier}:${index}`;
        nextMerged.push({
          id,
          geometry: { kind: 'polygon', rings: rings.map(ringDegrees) },
          fill: withAlpha(color, ZONE_FILL_ALPHA),
          height: 'clampGround',
        });
        // The boundary: the exterior ring draped on the ground (lines
        // take ECEF, draw.d.ts `LineItem`).
        nextLines.push({
          id,
          positions: rings[0].map(([lon, lat]) => fromDegrees(lon, lat)),
          widthPx: ZONE_LINE_WIDTH_PX,
          mode: 'draped',
          style: { kind: 'solid', color: withAlpha(color, ZONE_LINE_ALPHA) },
        });
      }
    }
    _fills.set(nextFills);
    _merged.set(nextMerged);
    _lines.set(nextLines);
    // A selected zone that is no longer drawn (category off, airport ring
    // hidden by zoom) loses its card.
    const selected = _selectedId ? _rowById.get(_selectedId) : null;
    if (
      selected &&
      (_hidden.has(selected.category) ||
        (!_airportsShown && selected.category === 'airport'))
    )
      _selectedId = null;
    if (_selectedId || _selectedCardId) publishSelectedCard();
  }

  function toggleCategory(category) {
    if (_hidden.has(category)) _hidden.delete(category);
    else _hidden.add(category);
    redraw();
    _rowListener?.();
  }

  const layer = {
    id: 'drone-airspace',
    name: 'Drone Airspace Zones',
    icon: '🚫',
    // The Civil Aviation Authority of Israel allowed the AIP areas on condition
    // that the map says where the latest official source is (2026-11-29).
    // The Layers panel translates each " · " part on its own (issue 66); the
    // gov.il link and "consult NOTAM" stay in every language.
    source: [
      msg('AIP Israel ENR 5.1 (CAA, one edition)'),
      'OpenAIP',
      msg('OurAirports (indicative)'),
      msg('latest official AIP: gov.il/en/pages/electronic-aip'),
      msg('consult NOTAM'),
    ].join(' · '),
    updateInterval: 3600000,

    init(viewer) {
      if (_viewer)
        throw new Error('Drone airspace layer is already initialized');
      // The card holds translated words: publish it again in the new language.
      _offLocale = onLocaleChange(() => _selectedId && publishSelectedCard());
      const draw = drawOf(viewer);
      const prefix = `${DRONE_AIRSPACE_SET_PREFIX}:${++instances}`;
      _fills = draw.shapes({
        id: `${prefix}:fills`,
        clampTo: 'both',
        show: false,
      });
      // The merged outlines never take a pick either: a click on an edge
      // goes to the zone fill under it.
      _lines = draw.lines({
        id: `${prefix}:lines`,
        clampTo: 'both',
        pickable: false,
        show: false,
      });
      // The merged red and orange shapes: what is seen. They never take a
      // pick, so the click goes to the zone fill under them.
      _merged = draw.shapes({
        id: `${prefix}:merged`,
        clampTo: 'both',
        pickable: false,
        show: false,
      });
      // Airport rings are dots from far out: draw them only when zoomed in.
      // No camera means no information, so they stay drawn.
      const camera = findCamera(viewer);
      if (camera) {
        const heightNow = () => camera.pose()?.height;
        _airportsShown = airportsVisibleAt(heightNow());
        _cameraOff = camera.on('moveEnd', () => {
          const next = airportsVisibleAt(heightNow());
          if (next === _airportsShown) return;
          _airportsShown = next;
          redraw();
        });
      }
      // The grey "no zone data" area (everything in the region outside the
      // covered area): fill only, drawn with the layer, never picked. It
      // covers the sea and the border areas, so a pickable fill here would
      // swallow clicks on the zones drawn there (issue 6).
      _noData = draw.shapes({
        id: `${prefix}:nodata`,
        clampTo: 'both',
        pickable: false,
        show: false,
      });
      _noData.set([
        {
          id: `${PICK_PREFIX}nodata`,
          geometry: {
            kind: 'polygon',
            rings: noDataRings(NO_DATA_EXTENT, ZONE_COVERAGE.polygons).map(
              ringDegrees,
            ),
          },
          fill: noDataFill(),
          height: 'clampGround',
        },
      ]);
      _setIds = new Set([_fills.id]);
      _viewer = viewer;
      bindMap(viewer);
      _count = 0;
      _lastUpdate = null;
      _lastError = null;
      _stale = false;
      _enabled = false;
      console.log('[Data:DroneAirspace] Initialized');
    },

    enable() {
      _enabled = true;
      if (_fills) _fills.show = _lines.show = _merged.show = true;
      if (_noData) _noData.show = true;
      if (_clickMark) _clickMark.show = true;
      overlayHost?.setVisible?.(DRONE_AIRSPACE_OVERLAY_SOURCE_ID, true);
      installClickHandler();
    },

    disable() {
      _request?.abort();
      _request = null;
      _enabled = false;
      _retry.reset();
      _lastError = null;
      onLoadState?.(false);
      if (_fills) _fills.show = _lines.show = _merged.show = false;
      if (_noData) _noData.show = false;
      if (!onGroundClick) {
        if (_clickMark) _clickMark.show = false;
        removeClickHandler();
      }
      clearSelection();
    },

    async update() {
      if (!_enabled || !_fills) return false;
      _request?.abort();
      const request = new AbortController();
      _request = request;
      // Its own signal: a timeout is a failed load, not a cancelled one.
      const fetching = new AbortController();
      const stop = () => fetching.abort();
      request.signal.addEventListener('abort', stop);
      const timeout = setTimeout(stop, ZONE_LOAD_TIMEOUT_MS);
      try {
        // The source contract is getSnapshot; a source that can also say how
        // fresh its rows are (the FAA proxy) offers getSnapshotDetail.
        const snapshot =
          typeof source.getSnapshotDetail === 'function'
            ? await source.getSnapshotDetail({ signal: fetching.signal })
            : { rows: await source.getSnapshot({ signal: fetching.signal }) };
        if (request.signal.aborted || _request !== request || !_enabled)
          return false;
        const { rows } = snapshot;
        _stale = snapshot.stale === true;
        // A stale snapshot is as old as its fetch, not this poll.
        const updatedAt =
          _stale && Number.isFinite(snapshot.fetchedAt)
            ? snapshot.fetchedAt
            : Date.now();

        // FAA amends boundaries in its 8-week cycle without any attribute
        // changing, so the geometry is part of the signature.
        const signature = JSON.stringify(
          rows
            .map(({ polygons, ...facts }) => ({
              ...facts,
              geometry: geometryHash(polygons),
            }))
            .sort((a, b) => a.stableId.localeCompare(b.stableId)),
        );
        if (signature === _snapshotSignature) {
          if (_selectedId) publishSelectedCard();
          _lastUpdate = updatedAt;
          _lastError = null;
          _retry.reset();
          onLoadState?.(false);
          return true;
        }
        _rows = rows;
        redraw();
        _snapshotSignature = signature;
        _count = rows.length;
        _lastUpdate = updatedAt;
        _lastError = null;
        _retry.reset();
        onLoadState?.(false);
        console.log(`[Data:DroneAirspace] Updated: ${_count} zones`);
        return true;
      } catch (e) {
        if (request.signal.aborted || _request !== request || !_enabled)
          return false;
        console.warn('[Data:DroneAirspace] Fetch error:', e);
        _lastError =
          e?.message || msg('Restricted airspace source unavailable');
        // A failure now outranks the stale snapshot still drawn.
        _stale = false;
        _retry.schedule(retryUpdate);
        // Zones loaded before stay drawn; with none, the map has to say so.
        if (_lastUpdate === null) onLoadState?.(true);
        // Not `false`: that would switch the layer off, against the
        // person's choice. The stats carry the failure.
        return true;
      } finally {
        clearTimeout(timeout);
        if (_request === request) _request = null;
      }
    },

    destroy() {
      _request?.abort();
      _request = null;
      _retry.reset();
      onLoadState?.(false);
      removeClickHandler();
      _offLocale?.();
      clearSelection();
      _viewOff?.();
      _viewOff = null;
      _viewListeners.clear();
      _mapViewer = null;
      _dataManager = null;
      _rowById.clear();
      _rows = [];
      _hidden.clear();
      _rowListener = null;
      _snapshotSignature = null;
      _viewer = null;
      _enabled = false;
      _cameraOff?.();
      _cameraOff = null;
      _airportsShown = true;
      _fills?.dispose();
      _lines?.dispose();
      _merged?.dispose();
      _noData?.dispose();
      _clickMark?.dispose();
      _fills = _lines = _merged = _noData = _clickMark = null;
      _setIds = new Set();
      _count = 0;
      _lastUpdate = null;
      _lastError = null;
      _stale = false;
    },

    getAnalystRecords(maxCount = 2000) {
      if (!_fills || !_fills.show) return [];
      const limit = Number.isFinite(maxCount)
        ? Math.max(1, Math.floor(maxCount))
        : 2000;
      const result = [];
      for (const row of _rowById.values()) {
        if (result.length >= limit) break;
        const { anchor, stableId, ...facts } = row;
        result.push({
          id: stableId,
          ...facts,
          lat: anchor.lat,
          lon: anchor.lon,
        });
      }
      return result;
    },

    setRowControlsListener(listener) {
      _rowListener = listener;
    },

    getRowControls() {
      const counts = categoryCounts(_rows);
      const chips = ZONE_CATEGORIES.map((category) => ({
        id: category,
        label: t(CATEGORY_LABELS[category]),
        title: t('Show or hide {category}', {
          category: t(CATEGORY_LABELS[category]),
        }),
        active: !_hidden.has(category),
        onClick: () => toggleCategory(category),
      }));
      const bands = [
        {
          label: t('Official restriction (AIP Israel, CAA)'),
          color: droneAirspaceAccent('C'),
        },
        { label: t('Unofficial zone'), color: droneAirspaceAccent('U') },
      ];
      const [r, g, b] = NO_DATA_COLOR;
      // Nothing loaded yet: "0 zones" would read as "no zones here".
      if (_lastUpdate === null) return { chips, legend: [], info: '' };
      return {
        chips,
        legend: bands
          .map((band, index) => ({
            ...band,
            count: _rows.filter((row) => zoneAccent(row) === band.color).length,
            unit: (n) =>
              tn(n, '{count} zone', '{count} zones', {
                count: formatNumber(n),
              }),
            ...(index === 0
              ? {
                  blurb: t(
                    'Red is an official published restriction, shown with its source and date. Orange is an unofficial or indicative zone, such as a buffer around a civil airport. An area with nothing drawn has no zone data, which is not the same as clear. Informational only, not for flight decisions.',
                  ),
                }
              : {}),
          }))
          .concat([
            {
              label: noDataKeyLabel(_rows),
              color: `rgb(${r}, ${g}, ${b})`,
            },
          ]),
        info: ZONE_CATEGORIES.map(
          (category) => `${t(CATEGORY_LABELS[category])} ${counts[category]}`,
        ).join(' · '),
      };
    },

    /** Take the reticle off: the card is for no spot. */
    clearSpot() {
      _clickMark?.set([]);
    },

    /** Draw the click reticle at a spot, as if it had been clicked (the sidebar's place search). */
    markSpot(spot) {
      if (!_clickMark) return false;
      if (!Number.isFinite(spot?.lat) || !Number.isFinite(spot?.lon))
        return false;
      showClickMark(spot);
      return true;
    },

    /**
     * Fly the camera over a spot, looking straight down (the default
     * orientation). The region camera lock still holds, so a spot outside the
     * region cannot pull the view out of it. `coveredTop` is the canvas y
     * from which the map is hidden (the phone sheet): the spot is then put
     * above it, not in the middle.
     */
    flyToSpot(
      spot,
      heightM = SPOT_FLY_HEIGHT_M,
      { coveredTop = null, strip = null } = {},
    ) {
      const camera = _mapViewer ? findCamera(_mapViewer) : null;
      if (!camera || !Number.isFinite(spot?.lat) || !Number.isFinite(spot?.lon))
        return false;
      const canvas = canvasOf(_mapViewer);
      const canvasHeight = canvas?.clientHeight;
      // Never zoom out from a closer view of the spot (issue 114): one clearly
      // on screen stays put, one only hidden by the sheet slides at that zoom.
      const pose = camera.pose();
      if (canvasHeight && pose.height <= heightM && !camera.followed) {
        const { y, across } = spotOnScreen(spot, { ...pose, canvasHeight });
        const x = canvas.clientWidth / 2 + across;
        const inside = (v, end) =>
          v >= CLICK_RETICLE_PX / 2 && v <= end - CLICK_RETICLE_PX / 2;
        if (inside(x, canvas.clientWidth) && inside(y, canvasHeight)) {
          const top = strip ? 0 : (coveredTop ?? canvasHeight);
          this.keepSpotAbove(spot, top, strip);
          return true;
        }
      }
      // A sheet at the side leaves the whole height: the spot goes to the
      // middle of the open strip of map beside it.
      const at =
        (strip || coveredTop != null) && canvasHeight
          ? cameraForSpotAt(spot, {
              height: heightM,
              fovy: camera.pose().fovy,
              canvasHeight,
              y: strip ? canvasHeight / 2 : visibleSpotY(coveredTop),
              across: stripAcross(strip, canvas),
            })
          : spot;
      camera.flyTo(
        { lon: at.lon, lat: at.lat, height: heightM },
        { durationS: 1.4 },
      );
      return true;
    },

    /**
     * Slide the map so a spot hidden at or below `coveredTop` (canvas px) sits
     * above it, at the same height and angle. A spot already clear stays put.
     * With `strip` ({from, to}, canvas px) the sheet stands at the side instead:
     * only a spot outside that open strip moves, sideways to its middle.
     */
    keepSpotAbove(spot, coveredTop, strip = null) {
      const on = coveredTop == null ? null : spotOnCanvas(spot);
      if (!on || !(on.y > coveredTop - CLICK_RETICLE_PX / 2)) return false;
      const margin = CLICK_RETICLE_PX / 2;
      // An uncovered edge of the canvas hides nothing: a spot there stays put.
      const start = strip?.from > 0 ? strip.from + margin : -Infinity;
      if (strip && on.x >= start && on.x <= strip.to - margin) return false;
      slideSpot(spot, on, {
        y: strip ? on.y : visibleSpotY(coveredTop),
        across: strip ? stripAcross(strip, on.canvas) : on.across,
      });
      return true;
    },

    /** Whether a spot shows on the map now; false while that cannot be told. */
    spotInView(spot, coveredTop = null, strip = null) {
      const on = spotOnCanvas(spot);
      return Boolean(on) && reticleShows(on, coveredTop, strip);
    },

    /**
     * Bring a spot that no longer shows back into the open part of the map
     * (the phone was turned): under the sheet or past any edge. A spot that
     * shows stays put.
     */
    keepSpotVisible(spot, coveredTop = null, strip = null) {
      const on = spotOnCanvas(spot);
      if (!on || reticleShows(on, coveredTop, strip)) return false;
      const { clientHeight } = on.canvas;
      slideSpot(spot, on, {
        y:
          !strip && coveredTop != null
            ? visibleSpotY(coveredTop)
            : clientHeight / 2,
        across: stripAcross(strip, on.canvas),
      });
      return true;
    },

    /** Call `listener` each time the camera comes to rest. */
    onViewSettled(listener) {
      _viewListeners.add(listener);
      return () => _viewListeners.delete(listener);
    },

    attachDataManager(manager) {
      _dataManager = manager;
      bindMap(manager?.viewer);
    },

    getStats() {
      return {
        count: _count,
        lastUpdate: _lastUpdate,
        error: _lastError,
        stale: _stale,
      };
    },
  };
  return layer;
}
