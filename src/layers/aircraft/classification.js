/**
 * Instance-owned military identities, from the application's own source. The
 * flights layer reads it to leave military aircraft off the map.
 */
export function createMilitaryRegistry({ source, now = Date.now } = {}) {
  const MIL_POLL_INTERVAL_MS = 60000;

  /** @type {Set<string>} Lowercase ICAO24 hexes known to be military. */
  const _milIcaos = new Set();
  /** @type {number} Epoch ms of the last registry refresh (any source). */
  let _lastRefreshMs = 0;
  /** @type {boolean} A self-poll fetch is in flight. */
  let _polling = false;
  let currentSource = null;
  let lifetime = null;
  let releaseSource = null;

  /** Replace the classification source and cancel its outstanding work. */
  function configureSource(nextSource, { signal } = {}) {
    if (typeof nextSource?.getSnapshot !== 'function')
      throw new TypeError('A snapshot source is required');
    releaseSource?.();
    const controller = new AbortController();
    lifetime = controller;
    currentSource = nextSource;
    _milIcaos.clear();
    _lastRefreshMs = 0;
    _polling = false;
    const release = () => {
      controller.abort();
      signal?.removeEventListener('abort', release);
      if (lifetime !== controller) return;
      currentSource = null;
      lifetime = null;
      releaseSource = null;
      _milIcaos.clear();
      _lastRefreshMs = 0;
      _polling = false;
    };
    releaseSource = release;
    if (signal?.aborted) release();
    else signal?.addEventListener('abort', release, { once: true });
    return release;
  }

  /**
   * Replaces/extends the known-military set from a fresh poll.
   * Adds only — transient dropouts from one poll must not declassify an
   * aircraft mid-session (the set stays small: a few hundred hexes).
   * @param {Iterable<string>} icaos - ICAO24 hexes from a /v2/mil response.
   * @returns {void}
   */
  function registerMilitaryIcaos(icaos) {
    for (const icao of icaos || []) {
      const hex = String(icao || '')
        .trim()
        .toLowerCase();
      if (hex) _milIcaos.add(hex);
    }
    _lastRefreshMs = now();
  }

  /**
   * Whether an aircraft is known military.
   * @param {string} icao24 - ICAO24 hex (any case).
   * @returns {boolean}
   */
  function isMilitaryIcao(icao24) {
    return _milIcaos.has(String(icao24 || '').toLowerCase());
  }

  /**
   * Whether a poll has ever succeeded. Until then an empty set means
   * "not known yet", not "no military aircraft": callers that must hide
   * military aircraft fail closed on false.
   */
  function isLoaded() {
    return _lastRefreshMs > 0;
  }

  /** Milliseconds since the last successful refresh; Infinity if there was none. */
  function ageMs() {
    return _lastRefreshMs > 0 ? Math.max(0, now() - _lastRefreshMs) : Infinity;
  }

  /** Refresh known identities when they are due.
   * A failed or cancelled request retains the current set and never swaps sources.
   * Resolves true only for the call whose request loaded a fresh answer. */
  async function refreshMilitaryRegistryIfStale() {
    if (!currentSource || !lifetime || lifetime.signal.aborted) return false;
    if (_polling || now() - _lastRefreshMs < MIL_POLL_INTERVAL_MS) return false;
    const owner = lifetime;
    const requestSource = currentSource;
    const signal = AbortSignal.any([owner.signal, AbortSignal.timeout(10000)]);
    _polling = true;
    try {
      const ids =
        typeof requestSource.getIdentities === 'function'
          ? await requestSource.getIdentities({}, { signal })
          : (await requestSource.getSnapshot({}, { signal })).records.map(
              (record) => record.id,
            );
      signal.throwIfAborted();
      if (lifetime !== owner) return false;
      if (!Array.isArray(ids))
        throw new TypeError('Expected aircraft identities');
      registerMilitaryIcaos(ids);
      return true;
    } catch {
      // Keep the existing classification through source outages.
      return false;
    } finally {
      if (lifetime === owner) _polling = false;
    }
  }
  function dispose() {
    releaseSource?.();
    _milIcaos.clear();
    _lastRefreshMs = 0;
  }
  if (source) configureSource(source);
  return {
    configureSource,
    dispose,
    registerMilitaryIcaos,
    isMilitaryIcao,
    isLoaded,
    ageMs,
    refreshMilitaryRegistryIfStale,
  };
}
