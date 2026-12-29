import { createGnssIntegrityLayer } from '../../layers/gnss/index.js';
import { createReceiverMarkers } from '../../layers/gnss/receivers.js';
import * as picking from '../../data/pickRegistry.js';
import { sideCards } from '../../ui/sideCards.js';
import { worldTimeFor } from '../../time/worldClock.js';
import { bindReplayBanner, bindReplayCardNote } from '../../ui/replayBanner.js';
import { bindReplayMenu } from '../../ui/replayMenu.js';
import { getBaseline } from '../../layers/gnss/baseline.js';
import { GNSS_LIVE_WINDOW_MS } from '../../layers/gnss/records.js';
import { importJson } from '../../layers/gnss/jsonModule.js';
import replayIndex from '../../data/gnss-replay/index.json' with { type: 'json' };
import outlineBasemap from '../../data/basemap/outlineBasemap.json' with { type: 'json' };
import { replayDayList } from './gnssReplayDays.js';

/**
 * Recorded days the key row can replay (src/data/gnss-replay, built by
 * tools/gnss-research/make-replay-pack.mjs). Each pack is its own lazy chunk,
 * fetched only when a visitor picks that day. A day listed in the index with
 * no loader here fails to load and the layer stays live.
 */
const PACKS = {
  '2025-06-13': () =>
    importJson(
      () =>
        import('../../data/gnss-replay/2025-06-13.json', {
          with: { type: 'json' },
        }),
      () => import('../../data/gnss-replay/2025-06-13.json'),
    ),
  '2023-10-16': () =>
    importJson(
      () =>
        import('../../data/gnss-replay/2023-10-16.json', {
          with: { type: 'json' },
        }),
      () => import('../../data/gnss-replay/2023-10-16.json'),
    ),
  '2023-09-18': () =>
    importJson(
      () =>
        import('../../data/gnss-replay/2023-09-18.json', {
          with: { type: 'json' },
        }),
      () => import('../../data/gnss-replay/2023-09-18.json'),
    ),
  '2026-11-20': () =>
    importJson(
      () =>
        import('../../data/gnss-replay/2026-11-20.json', {
          with: { type: 'json' },
        }),
      () => import('../../data/gnss-replay/2026-11-20.json'),
    ),
};

export const GNSS_REPLAY = Object.freeze({
  days: replayDayList(replayIndex),
  // The hours of earlier days the server still holds (issue 38).
  async loadRecent() {
    const response = await fetch('/api/gnss-integrity/recent', {
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`recent days: HTTP ${response.status}`);
    return response.json();
  },
  // The last 24 hours, for the live events list (issue 50).
  async loadLast24() {
    const response = await fetch('/api/gnss-integrity/last24', {
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`last 24 h: HTTP ${response.status}`);
    return response.json();
  },
  async loadPack(day) {
    const load = Object.hasOwn(PACKS, day) ? PACKS[day] : null;
    if (!load) throw new Error(`no replay pack for ${day}`);
    return (await load()).default;
  },
});

/**
 * Per-day cell percents and position clusters of the recorded days
 * (src/data/gnss-replay/day-aggregates.json): its own lazy chunk, fetched when
 * a recorded day is first chosen. No aircraft identifiers.
 */
const loadAggregates = async () =>
  (
    await importJson(
      () =>
        import('../../data/gnss-replay/day-aggregates.json', {
          with: { type: 'json' },
        }),
      () => import('../../data/gnss-replay/day-aggregates.json'),
    )
  ).default;

/** Fixed ground receivers: yesterday's file live, a small pack for replays. */
const RECEIVER_FEEDS = Object.freeze({
  async loadLive() {
    const response = await fetch('/api/ground-receivers', {
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`receivers: HTTP ${response.status}`);
    return response.json();
  },
  loadRecorded: async () =>
    (
      await importJson(
        () =>
          import('../../data/gnss-receivers/recorded.json', {
            with: { type: 'json' },
          }),
        () => import('../../data/gnss-receivers/recorded.json'),
      )
    ).default,
});

/** Wire the adsb.lol GNSS navigation-integrity layer into the application catalog. */
export function createApplicationGnssIntegrity(options) {
  const layer = createGnssIntegrityLayer({
    worldNow: worldTimeFor('gnss-integrity'),
    replay: GNSS_REPLAY,
    loadAggregates,
    // Place names for the events list (issue 50).
    places: outlineBasemap.places.filter((place) => place.kind === 'city'),
    // The September 2023 baseline, fetched only when "Unusual for this area" is switched on.
    loadBaseline: getBaseline,
    // A click on a purple hex shows a card explaining it (ticket 11), in
    // the side dock beside the layers panel (ticket 19).
    overlayHost: sideCards(),
    receivers: createReceiverMarkers({
      ...RECEIVER_FEEDS,
      overlayHost: sideCards(),
    }),
    picking,
    ...options,
    // The live view is the server's 24 hour window (ticket 9, 2026-12-10).
    // Set after `options`: the catalog passes `windowMs: undefined`, which
    // would otherwise silently put the 30 minute default back.
    windowMs:
      Number.isFinite(options?.windowMs) && options.windowMs > 0
        ? options.windowMs
        : GNSS_LIVE_WINDOW_MS,
  });
  // The REPLAY banner on the map page (absent in tests and other pages).
  if (typeof document !== 'undefined') {
    bindReplayBanner(layer, document.getElementById('replay-banner'));
    bindReplayCardNote(layer, document.getElementById('replay-card-note'));
    // "Replay a recorded day" in the side menu too, not only in the layer's
    // key row (ticket 19). A day picked while the layer is off turns it on.
    let manager = null;
    const attach = layer.attachDataManager;
    layer.attachDataManager = (next) => {
      manager = next;
      return attach.call(layer, next);
    };
    bindReplayMenu({
      layer,
      days: GNSS_REPLAY.days,
      loadRecent: GNSS_REPLAY.loadRecent,
      ensureLayerOn: async () => {
        if (manager && !manager.isEffectivelyEnabled?.(layer.id))
          await manager.toggle(layer.id, { origin: 'user' });
      },
    });
  }
  return layer;
}
