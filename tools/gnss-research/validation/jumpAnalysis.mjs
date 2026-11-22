// Jamming-like and spoofing-like indicators, side by side.
//
//  - Accuracy indicator: a cell-day flagged by low NIC/NACp (jamming-like or
//    any cause that makes the aircraft distrust its own position).
//  - Position-jump indicator: an aircraft whose reported position changed
//    faster than any aircraft can fly (spoofing-like, or a decode fault).
//
// A receiver that is spoofed usually believes its false position, so it can
// report good accuracy while jumping. The two indicators can therefore
// disagree, which is why both are reported. Neither names a cause.
import { latLngToCell } from 'h3-js';
import { GNSS_H3_RESOLUTION } from '../../../src/layers/gnss/records.js';
import { wilsonInterval } from './stats.mjs';

const OTHER_DAYS_NOTE =
  'Israel on days outside the documented events. Not a negative control: interference over this region was reported before October 2023, so no day is assumed clean.';

/** Sum jump rates over days for one region. */
function pooled(store, region, days) {
  let pairs = 0;
  let aircraftDays = 0;
  let jumps = 0;
  let jumpAircraft = 0;
  for (const day of days) {
    const r = store.jumpRate(day, region);
    pairs += r.pairs;
    aircraftDays += r.aircraft;
    jumps += r.jumps;
    jumpAircraft += r.jumpAircraft;
  }
  return {
    days,
    pairs,
    aircraftDays,
    jumps,
    jumpAircraft,
    rate: wilsonInterval(jumps, pairs),
  };
}

/**
 * @param {{store: object, table: {events: object[]},
 *   minAircraft?: number, thresholdPercent?: number,
 *   attractorMinEvents?: number, attractorMinAircraft?: number,
 *   excludeDays?: string[]}} input
 */
export function analyzeJumps({
  store,
  table,
  minAircraft = 10,
  thresholdPercent = 10,
  attractorMinEvents = 3,
  attractorMinAircraft = 2,
  excludeDays = [],
}) {
  const skip = new Set(excludeDays);
  const usable = (days) => days.filter((d) => !skip.has(d));
  const positiveEvents = table.events.filter((e) => e.kind === 'positive');
  const eventDays = new Set(positiveEvents.flatMap((e) => e.days));
  const storeDays = usable(store.days());

  const positives = positiveEvents.map((e) => ({
    id: e.id,
    label: e.label,
    ...pooled(store, e.region, usable(e.days)),
  }));

  const control = pooled(store, 'control', storeDays);

  const israelOtherDays = {
    ...pooled(
      store,
      'israel',
      storeDays.filter((d) => !eventDays.has(d)),
    ),
    note: OTHER_DAYS_NOTE,
  };

  // Attractors that recur on two or more event days.
  const byPlace = new Map();
  for (const e of positiveEvents) {
    for (const day of usable(e.days)) {
      for (const a of store.attractors(day, e.region, {
        minEvents: attractorMinEvents,
        minAircraft: attractorMinAircraft,
      })) {
        const key = `${a.lat},${a.lon}`;
        const entry = byPlace.get(key) ?? {
          lat: a.lat,
          lon: a.lon,
          days: [],
          events: 0,
          aircraft: 0,
        };
        entry.days.push(day);
        entry.events += a.events;
        entry.aircraft += a.aircraft;
        byPlace.set(key, entry);
      }
    }
  }
  const persistentAttractors = [...byPlace.values()]
    .filter((a) => new Set(a.days).size >= 2)
    .map((a) => ({ ...a, days: [...new Set(a.days)].sort() }))
    .sort((a, b) => b.events - a.events);

  // Cross-tab of the two indicators over tested cell-days on event days.
  const crossTab = {
    tested: 0,
    degradedAndJump: 0,
    degradedOnly: 0,
    jumpOnly: 0,
    neither: 0,
  };
  for (const e of positiveEvents) {
    for (const day of usable(e.days)) {
      const jumpCells = new Set();
      for (const r of store.jumpEndpoints(day, e.region)) {
        jumpCells.add(latLngToCell(r.fromLat, r.fromLon, GNSS_H3_RESOLUTION));
        jumpCells.add(latLngToCell(r.toLat, r.toLon, GNSS_H3_RESOLUTION));
      }
      for (const cell of store.cellDay(day, e.region)) {
        if (cell.total < minAircraft) continue;
        crossTab.tested += 1;
        const degraded = cell.percent >= thresholdPercent;
        const jumped = jumpCells.has(cell.cell);
        if (degraded && jumped) crossTab.degradedAndJump += 1;
        else if (degraded) crossTab.degradedOnly += 1;
        else if (jumped) crossTab.jumpOnly += 1;
        else crossTab.neither += 1;
      }
    }
  }

  return {
    positives,
    control,
    israelOtherDays,
    persistentAttractors,
    crossTab,
    params: {
      minAircraft,
      thresholdPercent,
      attractorMinEvents,
      attractorMinAircraft,
    },
  };
}
