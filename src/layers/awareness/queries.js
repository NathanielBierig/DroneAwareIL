import { AWARENESS_RADIUS_M } from '../../data/militaryAwarenessEngine.js';
import { DEPENDENCIES, AWARENESS_QUERY_LIMIT } from './policy.js';

export function createQueries({ state: layerState, services, parts, source }) {
  const flightsLayer = services.flights;
  const militaryFlightsLayer = services.military;

  function sourceState(layerId) {
    const lifecycle =
      layerState.dataManager?.getLayerLifecycleState?.(layerId) || null;
    const enabled =
      lifecycle?.enabled === true ||
      layerState.dataManager?.isEnabled(layerId) === true;
    const enabling = lifecycle?.lifecycleState === 'enabling';
    const moduleStats =
      layerState.dataManager?.layers?.get(layerId)?.module?.getStats?.() || {};
    const stats = enabling
      ? { ...moduleStats, loading: true, status: 'loading' }
      : moduleStats;
    // A deferred source that has started but not settled is not evidence of an
    // empty cohort. Keep it explicitly unavailable so the panel cannot flash a
    // false all-clear, even if a lifecycle adapter briefly reports the requested
    // visibility intent as enabled.
    //
    // `enabling` and the never-answered predicate cover different windows:
    //
    //   - ais-live-vessels is what the predicate below is FOR. Its enable() and
    //     update() both resolve as soon as the first /api/vessels poll answers,
    //     so the lifecycle settles to `enabled` — but until the server-side socket
    //     delivers a position, firstConnectPhase is 'loading' and getStats()
    //     reports loading: true, lastUpdate: null, count 0, and an UNDEFINED
    //     status. That zero is an absence of evidence, not evidence of absence,
    //     and neither the lifecycle nor the status list can tell.
    //
    // Deliberately `loading === true` and not truthiness: layers that never report
    // a busy flag (flights, military) must keep answering for themselves, and a
    // source that HAS answered once (lastUpdate set) keeps its last real count
    // through every later poll rather than blanking to `?` on each refresh.
    const neverAnswered = stats.loading === true && !stats.lastUpdate;
    const unavailable =
      enabling ||
      !enabled ||
      neverAnswered ||
      ['unavailable', 'zoom-in'].includes(stats.status) ||
      Boolean(stats.error && stats.count === 0);
    return {
      available: !unavailable,
      enabled,
      stale: Boolean(stats.stale),
      stats,
    };
  }

  function collectSourceStates() {
    return Object.fromEntries(
      DEPENDENCIES.map((layerId) => [layerId, sourceState(layerId)]),
    );
  }

  function sourceRevision(sourceStates) {
    return DEPENDENCIES.map((layerId) => {
      const source = sourceStates[layerId];
      const stats = source?.stats || {};
      return [
        layerId,
        source?.available,
        source?.stale,
        stats.lastUpdate || null,
        stats.count ?? null,
        stats.status || null,
        stats.error || null,
        stats.source || null,
      ];
    })
      .map((parts) => parts.join(':'))
      .join('|');
  }

  function isSame(subject, item, prefix, key) {
    return (
      subject?.layerId === prefix && String(subject.id) === String(item?.[key])
    );
  }

  /**
   * THE aircraft-proximity engine. One computation, two consumers: the Contacts
   * panel window and the voice analyst's entity-centred "how many nearby".
   *
   * They used to be separate. The panel read live billboard positions through
   * `getNearby` with a 20 000 cap; the analyst re-derived its own answer from
   * last-fix coordinates over a 2 000-record slice. Same question, same centre,
   * two numbers — and in the owner's trial the spoken answer (15) and the panel
   * (111) disagreed badly enough that the model narrated the difference away.
   * Routing both through here makes them the same number BY CONSTRUCTION, so
   * they cannot drift again.
   *
   * The subject is excluded from its own window, which is why the panel reads
   * "contacts around X" rather than "including X".
   * @param {Cesium.Cartesian3} position Window centre.
   * @param {object} [options]
   * @param {number} [options.radiusM=AWARENESS_RADIUS_M] Window radius.
   * @param {object|null} [options.subject=null] Contact at the centre, excluded.
   * @returns {{flights: Array, military: Array, aircraft: number,
   *   completeByLayer: {flights: boolean, military: boolean}}|null} Cohorts,
   *   their lower-bound completeness, and the combined aircraft count, or
   *   null without a position.
   */

  function collectAircraftProximityWindow(
    position,
    { radiusM = AWARENESS_RADIUS_M, subject = null } = {},
  ) {
    if (!position) return null;
    // Ask for one usable row beyond the retained limit so a capped cohort is
    // reported as a lower bound instead of an exact count. The selected
    // subject can consume one slot before exclusion, hence the extra two.
    const sampleLimit = AWARENESS_QUERY_LIMIT + 2;
    const flightSample = flightsLayer
      .getNearby(position, radiusM, sampleLimit, {
        includeHidden: true,
      })
      .filter(
        (item) => !subject || !isSame(subject, item, 'flights', 'icao24'),
      );
    const militarySample = militaryFlightsLayer
      .getNearby(position, radiusM, sampleLimit, {
        includeHidden: true,
      })
      .filter(
        (item) => !subject || !isSame(subject, item, 'military', 'icao24'),
      );
    const flights = flightSample.slice(0, AWARENESS_QUERY_LIMIT);
    const military = militarySample.slice(0, AWARENESS_QUERY_LIMIT);
    return {
      flights,
      military,
      aircraft: flights.length + military.length,
      completeByLayer: {
        flights: flightSample.length <= AWARENESS_QUERY_LIMIT,
        military: militarySample.length <= AWARENESS_QUERY_LIMIT,
      },
    };
  }
  return {
    sourceState,
    collectSourceStates,
    sourceRevision,
    isSame,
    collectAircraftProximityWindow,
  };
}
