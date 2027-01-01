import { readResponseJsonCapped } from '../../sources/httpBody.js';

// A portable export (package.json): no i18n here. Failures stay English data;
// the Layers panel shows them translated.
const msg = (text) => text;

function retryDelay(raw, nowMs) {
  if (!raw) return null;
  const seconds = Number(raw);
  const ms = seconds * 1000;
  if (Number.isFinite(ms) && seconds > 0)
    return Math.min(3600000, Math.max(5000, ms));
  const at = Date.parse(raw);
  return Number.isFinite(at) && at > nowMs
    ? Math.min(3600000, Math.max(5000, at - nowMs))
    : null;
}

function validWindow(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.cells)) return null;
  const cells = raw.cells.filter(
    (c) =>
      typeof c?.id === 'string' &&
      Number.isInteger(c.aircraft) &&
      c.aircraft > 0 &&
      Number.isInteger(c.degraded) &&
      c.degraded >= 0 &&
      c.degraded <= c.aircraft,
  );
  return {
    windowMs: Number.isFinite(raw.windowMs) ? raw.windowMs : null,
    filledMs: Number.isFinite(raw.filledMs) ? raw.filledMs : 0,
    filling: raw.filling === true,
    cells,
    ...(raw.resolution === 5 ? { resolution: 5 } : {}),
  };
}

/** Request integrity facts around a view anchor through the same-origin adsb.lol proxy. */
export function createAdsbGnssSource({
  fetchImpl = (...args) => globalThis.fetch(...args),
  now = () => Date.now(),
} = {}) {
  return {
    async getSnapshot({ latitude, longitude } = {}, { signal, small } = {}) {
      signal?.throwIfAborted();
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude))
        throw new Error(msg('GNSS snapshot needs a view anchor'));
      const params = new URLSearchParams({
        lat: String(Math.round(latitude)),
        lon: String(Math.round(longitude)),
      });
      if (small) params.set('res', '5');
      const response = await fetchImpl(`/api/gnss-integrity?${params}`, {
        signal,
      });
      if (!response.ok) {
        const limited = response.status === 429;
        const retryAfterMs = retryDelay(
          response.headers.get('retry-after'),
          now(),
        );
        throw Object.assign(
          new Error(
            // HTTP errors are matched by FEED_ERROR_PATTERNS in ui/statusText.js.
            limited
              ? msg('GNSS feed rate limited (HTTP 429)')
              : `GNSS feed unavailable (HTTP ${response.status})`,
          ),
          {
            status: response.status,
            retryable: limited || response.status >= 500,
            retryAfterMs: retryAfterMs ?? (limited ? 60000 : null),
          },
        );
      }
      const payload = await readResponseJsonCapped(
        response,
        4 * 1024 * 1024,
        signal,
      );
      signal?.throwIfAborted();
      // The proxy sends cell tallies (`window`) and no per-aircraft rows. An
      // older proxy sends rows only; either is a valid snapshot.
      const tallies = validWindow(payload?.window);
      if (!Array.isArray(payload?.rows) && !tallies)
        throw new Error(msg('Malformed GNSS integrity snapshot'));
      // The snapshot's age (measured on the proxy's clock) dates every row in
      // the rolling window; an undated snapshot could only be treated as new,
      // so it is refused.
      if (!Number.isFinite(payload.ageMs) || payload.ageMs < 0)
        throw new Error(msg('GNSS integrity snapshot has no observation time'));
      return {
        rows: Array.isArray(payload.rows) ? payload.rows : [],
        ageMs: payload.ageMs,
        fetchedAt: Number.isFinite(payload.fetchedAt)
          ? payload.fetchedAt
          : null,
        stale: payload.stale === true,
        // Server-held rolling window (cell tallies, no aircraft ids); null
        // from an older proxy, and the layer then builds its own window.
        window: tallies,
        // Whole-area counts for the score; null from an older proxy.
        israel: payload.israel ?? null,
        classifier:
          typeof payload.classifier === 'string' ? payload.classifier : null,
      };
    },
  };
}
