import {
  GNSS_CLASSIFIER,
  GNSS_SMALL_H3_RESOLUTION,
  GNSS_WINDOW_MS,
  gnssCellKey,
  normalizeGnssAircraft,
} from '../../src/layers/gnss/records.js';
import { GNSS_RECENT_MS } from '../../src/layers/gnss/look.js';
import { inZoneDataCoverage } from '../../src/data/zones/inCoverage.js';
import { adsbLolFallbackAnchor } from './aircraft/flights.js';
import { createGnssWindowStore } from './gnssWindowStore.js';
import { smallCellsNear } from './gnssSmallHexes.js';
import { coalesceProxyRequest, readResponseJsonCapped } from './common/http.js';
import { makeRateLimiter, clientKey } from './common/rate-limit.js';
import { acceptsGzip, gzipBody } from './common/compress.js';
import { isHostedMode } from './hostedMode.js';
import { ADSBLOL_KEY_ENV, adsbLolKeyFromEnv } from './aircraft/adsbLolKey.js';

export { ADSBLOL_KEY_ENV, adsbLolKeyFromEnv };

// adsb.lol regional snapshot (ODbL, key optional). Only the integrity fields the
// GNSS layer needs leave this proxy, so the browser never sees the full feed.
// This is a separate read from the flights fallback on purpose: that point
// cache keeps only the fields the flights layer renders (no nic / nac_p), is
// keyed on 0.25° anchors and lives for 12 s, while integrity cells need
// whole-degree anchors held for a minute.
const RADIUS_NM = 250;
const CACHE_MS = 60_000;
const CACHE_MAX = 64;
/** Default 429 cooldown when upstream sends no usable Retry-After. */
const COOLDOWN_MS = 60_000;
/** Bound sane upstream deadlines to one hour; never shorten a deadline within that range. */
const COOLDOWN_MIN_MS = 5_000;
const COOLDOWN_MAX_MS = 60 * 60_000;
const FAILURE_COOLDOWN_MS = 15_000;
const MAX_IN_FLIGHT = 8;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

/** Environment variable that switches the server's own GNSS poller. */
export const GNSS_POLLER_ENV = 'GEV_GNSS_POLLER';
/** Environment variable for the seconds between two poller reads. */
export const GNSS_POLL_SECONDS_ENV = 'GEV_GNSS_POLL_SECONDS';
/**
 * Where the poller reads: the home view (lat 31.4, lon 34.9) snapped to whole
 * degrees, so it shares the cache with a browser on the default view. The
 * 250 nm radius covers the whole coverage region from there.
 */
export const GNSS_POLL_ANCHOR = Object.freeze({ lat: 31, lon: 35 });
/**
 * Two minutes is 720 reads a day: inside adsb.lol's 1,000 with a free key, over
 * the 500 without one (docs/sources.md).
 */
export const GNSS_POLL_INTERVAL_MS = 120_000;
/** Bounds for the setting: below the cache life gains nothing; an hour is plenty. */
const POLL_SECONDS_MIN = 60;
const POLL_SECONDS_MAX = 3600;
const POLL_FIRST_DELAY_MS = 5_000;
/** Rate-limiter key for the poller; never a visitor's address. */
const POLL_PEER = 'gnss-poller';

/**
 * Whether the server polls for GNSS by itself (ticket 25), from the
 * environment. `GEV_GNSS_POLLER` on/1/true/yes or off/0/false/no wins; unset
 * means on in hosted mode (GEV_HOSTED or Railway, the same test as the site
 * password) and off on the owner's own computer. `GEV_GNSS_POLL_SECONDS` sets
 * the interval (60 to 3600); anything else leaves the default.
 *
 * @returns {{} | null} Poller options for gnssIntegrityProxy, or null for off.
 */
export function gnssPollerFromEnv(env = process.env) {
  const raw = String(env?.[GNSS_POLLER_ENV] ?? '')
    .trim()
    .toLowerCase();
  if (['0', 'false', 'no', 'off'].includes(raw)) return null;
  if (!['1', 'true', 'yes', 'on'].includes(raw) && !isHostedMode(env))
    return null;
  const seconds = Number(env?.[GNSS_POLL_SECONDS_ENV]);
  return seconds >= POLL_SECONDS_MIN && seconds <= POLL_SECONDS_MAX
    ? { intervalMs: seconds * 1000 }
    : {};
}

/** Snap a view anchor to a whole degree so nearby views share one upstream read. */
export function gnssIntegrityAnchor(url) {
  const anchor = adsbLolFallbackAnchor({ url });
  if (!anchor) return null;
  return {
    lat: Math.round(anchor.latitude),
    lon: Math.round(anchor.longitude),
  };
}

/** Cooldown (ms) an upstream 429 earns, honouring Retry-After when sane. */
export function gnssRetryCooldownMs(raw, nowMs) {
  if (raw) {
    const seconds = /^\d+(?:\.\d+)?$/.test(raw.trim()) ? Number(raw) : NaN;
    const ms = seconds * 1000;
    if (Number.isFinite(seconds) && seconds > 0)
      return Math.min(COOLDOWN_MAX_MS, Math.max(COOLDOWN_MIN_MS, ms));
    const at =
      Number.isNaN(seconds) && /[a-z]/i.test(raw) ? Date.parse(raw) : NaN;
    if (Number.isFinite(at) && at > nowMs)
      return Math.min(COOLDOWN_MAX_MS, Math.max(COOLDOWN_MIN_MS, at - nowMs));
  }
  return COOLDOWN_MS;
}

/** The one key all of Israel is stored under: any valid cell does. */
const ISRAEL_CELL = gnssCellKey(31.5, 35);

/** Fixed-origin, bounded adsb.lol integrity route for dev and preview. */
export function gnssIntegrityProxy({
  fetchImpl = (...args) => globalThis.fetch(...args),
  now = () => Date.now(),
  monotonicNow = () => performance.now(),
  warn = (...args) => console.warn(...args),
  // Absolute path to save the 24-hour history at (ticket 13); null keeps it
  // in memory only. local.js sets it from GEV_GNSS_HISTORY_FILE.
  historyFile = null,
  // adsb.lol API key (issue 30); null reads without one. local.js sets it from
  // adsbLolKeyFromEnv.
  apiKey = null,
  // The shared region read (aircraft/regionFeed.js):
  // every view then reads the same snapshot.
  regionFeed = null,
  // Server-side poller (ticket 25): null is off; an object turns it on, with
  // optional anchor, intervalMs and firstDelayMs. local.js sets it from
  // gnssPollerFromEnv. It starts with the server, never at construction.
  poller = null,
  log = (...args) => console.log(...args),
  setTimer = (callback, ms) => {
    const timer = setTimeout(callback, ms);
    // Never the reason the process stays up; the http server is.
    timer.unref?.();
    return timer;
  },
  clearTimer = (timer) => clearTimeout(timer),
} = {}) {
  const cache = new Map();
  const inFlight = new Map();
  // One shared rolling window for every view: each fresh upstream read is
  // folded in once, so the window fills from server time, not from a tab.
  const windowStore = createGnssWindowStore({ now, historyFile, warn });
  // The map's small hexes (issue 41), with the same past days for the replay
  // picks (issue 48), in their own file, saved less often because it holds
  // several times more tallies.
  const smallStore = createGnssWindowStore({
    now,
    warn,
    historyFile: historyFile && historyFile.replace(/(\.json)?$/, '.res5.json'),
    cellsFor: smallCellsNear,
    saveEveryMs: 10 * 60_000,
  });
  // All of Israel as one cell, for the whole-area score: an aircraft then counts
  // once an hour however many hexes it crosses.
  const israelStore = createGnssWindowStore({
    now,
    warn,
    historyFile:
      historyFile && historyFile.replace(/(\.json)?$/, '.israel.json'),
    cellsFor: ({ lat, lon }) =>
      inZoneDataCoverage(lat, lon) ? [ISRAEL_CELL] : [],
  });
  const allow = makeRateLimiter({ windowMs: 60_000, max: 30, globalMax: 600 });
  let cooldownUntil = 0;
  let cooldownStatus = 429;

  // A shared snapshot is as old as its read interval allows; that is not stale.
  const freshMs = regionFeed ? regionFeed.ttlMs + CACHE_MS : CACHE_MS;

  async function load({ lat, lon }) {
    if (monotonicNow() < cooldownUntil)
      throw Object.assign(new Error('cooling_down'), {
        status: cooldownStatus,
      });
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const upstream = async () => {
      const response = await fetchImpl(
        `https://api.adsb.lol/v2/lat/${lat}/lon/${lon}/dist/${RADIUS_NM}`,
        {
          signal,
          redirect: 'error',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'gods-eye-view-gnss-integrity/1.0',
            ...(apiKey ? { 'x-api-key': apiKey } : {}),
          },
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 429) {
          const at = monotonicNow();
          const raw = response.headers.get('retry-after');
          const delay = gnssRetryCooldownMs(raw, now());
          if (delay === COOLDOWN_MAX_MS)
            warn('[gnss-integrity] upstream cooldown capped at one hour');
          cooldownStatus = 429;
          cooldownUntil = Math.max(cooldownUntil, at + delay);
          throw Object.assign(new Error('upstream_rate_limited'), {
            status: 429,
          });
        }
        throw new Error('upstream_unavailable');
      }
      return readResponseJsonCapped(response, MAX_RESPONSE_BYTES, signal);
    };
    try {
      const payload = regionFeed
        ? (await regionFeed.read()).payload
        : await upstream();
      const rows = normalizeGnssAircraft(payload);
      if (!rows) throw new Error('invalid_snapshot');
      const sourceNow = payload.now;
      if (!Number.isFinite(sourceNow) || sourceNow <= 0)
        throw new Error('undated_snapshot');
      const fetchedAt = Math.min(
        now(),
        sourceNow > 10_000_000_000 ? sourceNow : sourceNow * 1000,
      );
      if (now() - fetchedAt > GNSS_WINDOW_MS)
        throw new Error('expired_snapshot');
      return {
        fetchedAt,
        anchor: { lat, lon },
        radiusNm: RADIUS_NM,
        // `degraded` on each row is this classifier's verdict, not gpsjam's.
        classifier: GNSS_CLASSIFIER.id,
        rows,
      };
    } catch (error) {
      if (error.status !== 429) {
        const until = monotonicNow() + FAILURE_COOLDOWN_MS;
        if (until > cooldownUntil) {
          cooldownUntil = until;
          cooldownStatus = 502;
        }
      }
      throw error;
    }
  }

  function age(entry) {
    if (!entry) return Infinity;
    const elapsed = monotonicNow() - entry.savedAt;
    // A backwards injected clock cannot rejuvenate a snapshot.
    return elapsed < 0 ? Infinity : entry.ageAtReceipt + elapsed;
  }

  async function acquire(anchor, peer) {
    const key = `${anchor.lat},${anchor.lon}`;
    const previous = cache.get(key);
    if (age(previous) < CACHE_MS)
      return { value: previous.value, ageMs: age(previous), stale: false };
    try {
      if (!inFlight.has(key) && inFlight.size >= MAX_IN_FLIGHT)
        throw Object.assign(new Error('busy'), { status: 429, local: true });
      const { promise } = coalesceProxyRequest(inFlight, key, async () => {
        if (monotonicNow() >= cooldownUntil && !allow(peer))
          throw Object.assign(new Error('rate_limited'), {
            status: 429,
            local: true,
          });
        const value = await load(anchor);
        windowStore.add(value.rows, value.fetchedAt);
        smallStore.add(value.rows, value.fetchedAt);
        israelStore.add(value.rows, value.fetchedAt);
        const entry = {
          value,
          savedAt: monotonicNow(),
          ageAtReceipt: Math.max(0, now() - value.fetchedAt),
        };
        cache.delete(key);
        cache.set(key, entry);
        while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
        return entry;
      });
      const entry = await promise;
      const ageMs = age(entry);
      return { value: entry.value, ageMs, stale: ageMs >= freshMs };
    } catch (error) {
      if (age(previous) <= GNSS_WINDOW_MS)
        return {
          value: previous.value,
          ageMs: age(previous),
          stale: true,
          error,
        };
      throw error;
    }
  }

  /** Three days of hourly rows run to hundreds of KB, so gzip them. */
  async function sendPacks(req, res, value) {
    const body = JSON.stringify(value);
    const packed = acceptsGzip(req) ? await gzipBody(body) : null;
    if (res.destroyed) return;
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...(packed
        ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }
        : {}),
    });
    res.end(packed ?? body);
  }

  async function handler(req, res) {
    const json = (
      status,
      value,
      stale = false,
      retryAfterS = 60,
      packed = null,
    ) => {
      if (res.destroyed) return;
      res.writeHead(status, {
        ...(packed
          ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }
          : {}),
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...(status === 405 ? { Allow: 'GET' } : {}),
        ...([429, 502].includes(status)
          ? { 'Retry-After': String(retryAfterS) }
          : {}),
        ...(stale ? { 'X-Data-Stale': 'true' } : {}),
      });
      res.end(packed ?? JSON.stringify(value));
    };
    if (req.method !== 'GET') return json(405, { error: 'method_not_allowed' });
    const path = (req.url || '/').split('?')[0];
    // Held hours of earlier Israel days, for the quick picks (issue 38).
    if (path === '/recent') return sendPacks(req, res, smallStore.recentDays());
    // The last 24 hours, for the live events list (issue 50).
    if (path === '/last24')
      return sendPacks(req, res, smallStore.last24Replay());
    if (path !== '/' && path !== '')
      return json(404, { error: 'unknown_route' });
    const asked = gnssIntegrityAnchor(req.url);
    if (!asked) return json(400, { error: 'invalid_anchor' });
    const anchor = regionFeed ? GNSS_POLL_ANCHOR : asked;
    try {
      const { value, stale, ageMs } = await acquire(anchor, clientKey(req));
      // ageMs is measured on this server's clock, so the browser can date
      // the rows without comparing its clock to ours.
      // Per-aircraft rows (with ICAO hex ids) stay on the server; the browser
      // gets cell tallies only.
      const { rows: _privateRows, ...publicValue } = value;
      // `res=5` (the map) gets the small hexes; the briefing gets res 4.
      const small =
        new URL(req.url, 'http://x').searchParams.get('res') ===
        String(GNSS_SMALL_H3_RESOLUTION);
      const body = {
        ...publicValue,
        ageMs,
        // Cell tallies of the last 24 hours with how long ago each was
        // last flagged and observed; no aircraft ids.
        window: small
          ? { ...smallStore.view(), resolution: GNSS_SMALL_H3_RESOLUTION }
          : windowStore.view(),
        // Counts only, for the whole-area score (layers/gnss/israelScore.js).
        israel: {
          recent: israelStore.total(GNSS_RECENT_MS),
          day: israelStore.total(israelStore.windowMs),
          filledMs: israelStore.view().filledMs,
        },
        ...(stale ? { stale: true } : {}),
      };
      // Well over a thousand small hexes a minute: compress them.
      const packed =
        small && acceptsGzip(req) ? await gzipBody(JSON.stringify(body)) : null;
      json(200, body, stale, 60, packed);
    } catch (error) {
      if (error.status === 429) {
        // Tell the browser how long the shared upstream cooldown has left.
        const retryAfterS = Math.max(
          1,
          error.local ? 60 : Math.ceil((cooldownUntil - monotonicNow()) / 1000),
        );
        return json(
          429,
          {
            error: error.local ? error.message : 'gnss_integrity_rate_limited',
          },
          false,
          retryAfterS,
        );
      }
      json(
        502,
        { error: 'gnss_integrity_unavailable' },
        false,
        Math.max(1, Math.ceil((cooldownUntil - monotonicNow()) / 1000)),
      );
    }
  }

  // The poller reads the feed by itself so the 24-hour store fills with no
  // browser open, and its outgoing traffic keeps a Railway service awake.
  // Same path as a browser read (cache, cooldown, rate limit, store), so it
  // keeps no aircraft ids either. A failure is logged once and retried on the
  // next tick; nothing it does can throw out of the timer.
  let pollTimer = null;
  let pollStarted = false;
  let pollStopped = false;
  let pollFailing = false;
  let pollOk = 0;

  async function pollOnce(anchor, intervalMs) {
    try {
      const result = await acquire(anchor, POLL_PEER);
      if (result.error) throw result.error;
      pollOk += 1;
      if (pollOk === 1 || pollFailing)
        log(
          `[gnss-poller] read ok (${result.value.rows.length} aircraft, ${windowStore.size()} hourly tallies)`,
        );
      pollFailing = false;
    } catch (error) {
      if (!pollFailing)
        warn(
          `[gnss-poller] read failed (${error?.message || error}); retrying every ${Math.round(intervalMs / 1000)} s`,
        );
      pollFailing = true;
    }
  }

  function stopPoller() {
    pollStopped = true;
    if (pollTimer !== null) clearTimer(pollTimer);
    pollTimer = null;
  }

  function startPoller(httpServer) {
    if (!poller || pollStarted) return;
    pollStarted = true;
    const anchor = poller.anchor ?? GNSS_POLL_ANCHOR;
    const intervalMs = poller.intervalMs ?? GNSS_POLL_INTERVAL_MS;
    const tick = async () => {
      pollTimer = null;
      if (pollStopped) return;
      await pollOnce(anchor, intervalMs);
      if (!pollStopped) pollTimer = setTimer(tick, intervalMs);
    };
    pollTimer = setTimer(tick, poller.firstDelayMs ?? POLL_FIRST_DELAY_MS);
    log(
      `[gnss-poller] on: reading lat ${anchor.lat} lon ${anchor.lon} every ${Math.round(intervalMs / 1000)} s (${GNSS_POLLER_ENV}=off to stop)`,
    );
    if (!apiKey)
      log(
        `[gnss-poller] running without an adsb.lol key: ${Math.floor(86_400_000 / intervalMs)} reads a day, the limit without a key is 500 (set ${ADSBLOL_KEY_ENV}, or ${GNSS_POLL_SECONDS_ENV} to 180 or more)`,
      );
    httpServer?.once('close', stopPoller);
  }

  function attach({ middlewares, httpServer }) {
    middlewares.use('/api/gnss-integrity', handler);
    // Save the last minute of history on a clean shutdown too.
    httpServer?.once('close', () => {
      windowStore.save();
      smallStore.save();
      israelStore.save();
    });
    startPoller(httpServer);
  }

  return {
    name: 'gnss-integrity',
    configureServer: attach,
    configurePreviewServer: attach,
    /** Stop the poller (tests; the http server's close does it in use). */
    stopPoller,
  };
}
