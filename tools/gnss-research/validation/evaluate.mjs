// Score the detector against the ground-truth events.
//
// Unit of analysis: a cell-day, an H3 res-4 cell on one UTC day with at least
// `minAircraft` unique aircraft. It is "flagged" when the gpsjam percent is at
// least `thresholdPercent`. Cell-days of one cell on neighbouring days are not
// independent, so the intervals are optimistic; the write-up says so.
//
// Reports event-level recall, the false-positive rate on negative controls,
// and the same-place before / during / after contrast for a controlled test.
// It never claims hex-level validation: no hex-level ground truth exists.
import { newcombeDifference, wilsonInterval } from './stats.mjs';

const DEFAULTS = Object.freeze({ minAircraft: 10, thresholdPercent: 10 });

/**
 * Tested and flagged cell-days for a region over a list of days. Days in
 * `excludeDays` are left out on purpose and are not reported as missing.
 */
function tally(
  store,
  region,
  allDays,
  { minAircraft, thresholdPercent, excludeDays },
) {
  const skip = new Set(excludeDays);
  const days = allDays.filter((d) => !skip.has(d));
  const present = new Set(store.days());
  const missingDays = days.filter((d) => !present.has(d));
  let tested = 0;
  let flagged = 0;
  for (const day of days) {
    if (!present.has(day)) continue;
    for (const cell of store.cellDay(day, region)) {
      if (cell.total < minAircraft) continue;
      tested += 1;
      if (cell.percent >= thresholdPercent) flagged += 1;
    }
  }
  return { tested, flagged, rate: wilsonInterval(flagged, tested), missingDays };
}

const merge = (parts) => {
  const tested = parts.reduce((s, p) => s + p.tested, 0);
  const flagged = parts.reduce((s, p) => s + p.flagged, 0);
  return { tested, flagged, rate: wilsonInterval(flagged, tested) };
};

/**
 * @param {{store: ReturnType<import('../lib/store.mjs').openStore>,
 *   table: {events: object[]}, minAircraft?: number, thresholdPercent?: number}} input
 */
export function evaluate({ store, table, excludeDays = [], ...overrides }) {
  const params = { ...DEFAULTS, ...overrides, excludeDays };

  const positives = table.events
    .filter((e) => e.kind === 'positive')
    .map((e) => ({
      id: e.id,
      label: e.label,
      region: e.region,
      days: e.days,
      ...tally(store, e.region, e.days, params),
    }));

  const control = tally(store, 'control', store.days(), params);

  // A region on days outside its documented events. Not a negative control:
  // interference was reported there before the events, so no day is assumed clean.
  const otherDays = [...new Set(positives.map((p) => p.region))].map((region) => {
    const eventDays = new Set(
      positives.filter((p) => p.region === region).flatMap((p) => p.days),
    );
    const days = store.days().filter((d) => !eventDays.has(d));
    return { region, days, ...tally(store, region, days, params) };
  });

  const controlled = table.events
    .filter((e) => e.kind === 'controlled-test')
    .map((e) => {
      const test = tally(store, e.region, e.testDays, params);
      const baseline = tally(store, e.region, e.baselineDays, params);
      const post = tally(store, e.region, e.postDays, params);
      return {
        id: e.id,
        label: e.label,
        region: e.region,
        test,
        baseline,
        post,
        missingDays: [...test.missingDays, ...baseline.missingDays, ...post.missingDays],
        testVsBaseline: newcombeDifference(test.flagged, test.tested, baseline.flagged, baseline.tested),
        testVsPost: newcombeDifference(test.flagged, test.tested, post.flagged, post.tested),
      };
    });

  const recall = merge(positives);
  const flaggedAll = recall.flagged + control.flagged;
  return {
    params,
    excludeDays,
    positives,
    recall,
    control,
    otherDays,
    controlled,
    precisionInSample: {
      ...wilsonInterval(recall.flagged, flaggedAll),
      flagged: recall.flagged,
      caveat:
        'Depends on the prevalence of positive cell-days in this sample, which we chose by picking events and a control region. Not transferable to other conditions.',
    },
  };
}
