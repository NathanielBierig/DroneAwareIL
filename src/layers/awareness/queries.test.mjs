import test from 'node:test';
import assert from 'node:assert/strict';
import * as Cesium from 'cesium';
import { createQueries } from './queries.js';
import { createSubject } from './subject.js';
import { summarizeAwarenessCohort } from '../../data/militaryAwarenessEngine.js';
import { AWARENESS_QUERY_LIMIT } from './policy.js';

test('aircraft window marks a capped layer as a lower bound', () => {
  const rows = Array.from({ length: AWARENESS_QUERY_LIMIT + 1 }, (_, index) => ({
    icao24: `f${index}`,
    distance: index,
  }));
  let requested = null;
  const services = {
    flights: {
      getNearby: (_position, _radius, limit) => {
        requested = limit;
        return rows.slice(0, limit);
      },
    },
    military: { getNearby: () => [] },
  };
  const parts = {
    navigation: {
      summarizeAwarenessCohortForNavigation: (items, source) =>
        summarizeAwarenessCohort(items, source),
    },
  };
  const queries = createQueries({ state: {}, services, parts });
  const window = queries.collectAircraftProximityWindow({ center: true });
  assert.equal(requested, AWARENESS_QUERY_LIMIT + 2);
  assert.equal(window.flights.length, AWARENESS_QUERY_LIMIT);
  assert.equal(window.aircraft, AWARENESS_QUERY_LIMIT);
  assert.deepEqual(window.completeByLayer, {
    flights: false,
    military: true,
  });
});

test('Contacts cohorts carry the provider and whether it answered as a fallback or stale', () => {
  const services = {
    flights: { getNearby: () => [] }, military: { getNearby: () => [] }, vessels: { getNearby: () => [] } };
  const parts = { navigation: { summarizeAwarenessCohortForNavigation: (items, source) =>
    summarizeAwarenessCohort(items, source) } };
  parts.queries = createQueries({ state: {}, services, parts });
  const subjectOwner = createSubject({ state: {}, services, parts });
  const states = {
    // The OpenSky proxy answers from adsb.lol when OpenSky fails.
    flights: { available: true, stats: { source: 'adsb.lol', coverage: '250nm regional fallback', count: 4, lastUpdate: 1 } },
    military: { available: true, stats: { source: 'adsb.lol', fallback: false, count: 2, lastUpdate: 1 } },
    'ais-live-vessels': { available: true, stats: { source: 'Datalastic', stale: true, count: 3, lastUpdate: 1 } },
  };
  const { cohorts } = subjectOwner.evaluateSubject({
    id: 'subject', layerId: 'flights', position: Cesium.Cartesian3.fromDegrees(0, 0, 10000),
  }, states);
  const byId = Object.fromEntries(cohorts.map((cohort) => [cohort.id, cohort]));
  assert.equal(byId.flights.source, 'adsb.lol');
  assert.equal(byId.flights.sourceStatus, 'fallback');
  assert.equal(byId.military.sourceStatus, null);
  assert.equal(byId['ais-live-vessels'].source, 'Datalastic');
  assert.equal(byId['ais-live-vessels'].sourceStatus, 'stale');
  assert.equal(Object.hasOwn(byId, 'military-installations'), false);
});
