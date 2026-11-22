// The Go/No-Go rules engine. Pure: no network, no clock, no DOM. A briefing is
// the worst of a few transparent checks, each with its evidence, so a reader
// can see exactly why. It is awareness, not advice: see AWARENESS_NOTICE.

/** Required wording wherever a briefing or forecast appears. */
export const AWARENESS_NOTICE = 'Awareness only, not for flight decisions.';

/**
 * The thresholds, published so the page can list them. These are this
 * project's own illustrative limits for a small drone, not regulatory limits.
 */
export const BRIEFING_RULES = Object.freeze({
  gnss: Object.freeze({
    // gpsjam.org's bands over the share of aircraft with low accuracy
    // (one aircraft discounted): under 2% low, 2 to 10% medium, over 10% high.
    mediumPercent: 2,
    highPercent: 10,
    minAircraft: 5,
  }),
  wind: Object.freeze({
    cautionKt: 12,
    noGoKt: 20,
    cautionGustKt: 15,
    noGoGustKt: 22,
  }),
  visibility: Object.freeze({ cautionSm: 5, noGoSm: 3 }),
  ceiling: Object.freeze({ cautionMarginFt: 1000, noGoMarginFt: 500 }),
  weather: Object.freeze({
    maxStationKm: 60,
    maxAgeMs: 2 * 3_600_000,
  }),
});

const SM = 1609.344;
const FT_PER_M = 3.280839895;
const RANK = { ok: 0, 'no-data': 1, caution: 2, 'no-go': 3 };

const minutes = (ms) => Math.max(0, Math.round(ms / 60_000));
/** Feed age for evidence text; an unknown age is said to be unknown, never zero. */
const feedAge = (ms) =>
  Number.isFinite(ms) ? `feed ${minutes(ms)} min old` : 'feed age unknown';
const kt = (v) => `${Math.round(v)} kt`;

function gnssReasons(gnss) {
  const R = BRIEFING_RULES.gnss;
  if (!gnss || gnss.coverage === 'no-data' || !(gnss.aircraft > 0)) {
    return [
      {
        id: 'gnss-no-data',
        component: 'gnss',
        severity: 'no-data',
        text: gnss
          ? 'No aircraft reported navigation accuracy around this location. No data is not the same as clear.'
          : 'The GNSS feed is unavailable, so interference cannot be assessed. No data is not the same as clear.',
        evidence: gnss
          ? `0 aircraft seen, ${feedAge(gnss.ageMs)}`
          : 'GNSS feed unavailable',
      },
    ];
  }
  const evidence = `${gnss.aircraft} aircraft, ${gnss.degraded} with low accuracy, score ${gnss.percent.toFixed(1)}%, ${feedAge(gnss.ageMs)}`;
  if (gnss.level === 'high')
    return [
      {
        id: 'gnss-high',
        component: 'gnss',
        severity: 'no-go',
        text: 'Interference indicators are high around this location: many aircraft report low navigation accuracy. This does not show the cause.',
        evidence,
      },
    ];
  if (gnss.level === 'medium')
    return [
      {
        id: 'gnss-medium',
        component: 'gnss',
        severity: 'caution',
        text: 'Interference indicators are raised around this location: some aircraft report low navigation accuracy.',
        evidence,
      },
    ];
  if (gnss.coverage === 'sparse' || gnss.aircraft < R.minAircraft)
    return [
      {
        id: 'gnss-sparse',
        component: 'gnss',
        severity: 'caution',
        text: `Fewer than ${R.minAircraft} aircraft reported here, too few to call the area clear.`,
        evidence,
      },
    ];
  return [
    {
      id: 'gnss-low',
      component: 'gnss',
      severity: 'ok',
      text: 'Interference indicators are low around this location. This is not a guarantee: aircraft fly higher than a drone.',
      evidence,
    },
  ];
}

function weatherReasons(weather, now, altitudeM) {
  const W = BRIEFING_RULES.weather;
  if (!weather || !(weather.distanceKm <= W.maxStationKm)) {
    return [
      {
        id: 'weather-no-data',
        component: 'weather',
        severity: 'no-data',
        text: `No weather report from a station within ${W.maxStationKm} km. No report is not clear weather.`,
        evidence: weather
          ? `nearest station ${weather.icao} is ${Math.round(weather.distanceKm)} km away`
          : 'no station reported',
      },
    ];
  }
  const age = now - weather.observedAt;
  const where = `${weather.icao}, ${Math.round(weather.distanceKm)} km away`;
  if (age > W.maxAgeMs) {
    return [
      {
        id: 'weather-stale',
        component: 'weather',
        severity: 'caution',
        text: 'The latest weather report is more than two hours old, so it may not describe now.',
        evidence: `${where}, ${minutes(age)} min old`,
      },
    ];
  }
  const R = BRIEFING_RULES;
  const out = [];
  const reasonAt = (id, severity, text, evidence) =>
    out.push({ id, component: 'weather', severity, text, evidence });

  // A missing sustained wind is unknown, never calm. A reported 0 kt is real.
  const windKnown = Number.isFinite(weather.windKt);
  const gustKnown = Number.isFinite(weather.gustKt);
  const wind = windKnown ? weather.windKt : 0;
  const gust = gustKnown ? weather.gustKt : 0;
  const windText = `wind ${windKnown ? kt(wind) : 'not reported'}${gust ? `, gusts ${kt(gust)}` : ''} at ${where}`;
  if (!windKnown && !gustKnown)
    reasonAt(
      'wind-no-data',
      'no-data',
      'The report has no wind value. No wind value is not calm air.',
      windText,
    );
  else if (gust >= R.wind.noGoGustKt || wind >= R.wind.noGoKt)
    reasonAt(
      'wind-no-go',
      'no-go',
      'Wind or gusts are too strong for a small drone.',
      windText,
    );
  else if (gust >= R.wind.cautionGustKt || wind >= R.wind.cautionKt)
    reasonAt(
      'wind-caution',
      'caution',
      'Wind or gusts are strong for a small drone.',
      windText,
    );
  else
    reasonAt('wind-ok', 'ok', 'Wind is within the limits used here.', windText);

  if (Number.isFinite(weather.visibilityM)) {
    const sm = weather.visibilityM / SM;
    const vis = `visibility ${weather.visibilityAtLeast ? 'at least ' : ''}${sm.toFixed(1)} mi at ${where}`;
    if (sm < R.visibility.noGoSm)
      reasonAt(
        'visibility-no-go',
        'no-go',
        'Visibility is too low to keep the drone in sight.',
        vis,
      );
    else if (sm < R.visibility.cautionSm)
      reasonAt('visibility-caution', 'caution', 'Visibility is reduced.', vis);
    else reasonAt('visibility-ok', 'ok', 'Visibility is good.', vis);
  }

  const altFt = altitudeM * FT_PER_M;
  if (Number.isFinite(weather.ceilingFt)) {
    const margin = weather.ceilingFt - altFt;
    const ceil = `ceiling ${Math.round(weather.ceilingFt)} ft, plan ${Math.round(altFt)} ft, at ${where}`;
    if (margin < R.ceiling.noGoMarginFt)
      reasonAt(
        'ceiling-no-go',
        'no-go',
        'The cloud ceiling is too close to the planned altitude.',
        ceil,
      );
    else if (margin < R.ceiling.cautionMarginFt)
      reasonAt(
        'ceiling-caution',
        'caution',
        'The cloud ceiling is close to the planned altitude.',
        ceil,
      );
    else
      reasonAt(
        'ceiling-ok',
        'ok',
        'The cloud ceiling leaves room above the planned altitude.',
        ceil,
      );
  } else {
    reasonAt(
      'ceiling-ok',
      'ok',
      'No broken or overcast layer is reported.',
      `no ceiling at ${where}`,
    );
  }

  if (weather.flightCategory === 'IFR' || weather.flightCategory === 'LIFR')
    reasonAt(
      'category-no-go',
      'no-go',
      `Reported flight category is ${weather.flightCategory}.`,
      `${weather.flightCategory} at ${where}`,
    );
  else if (weather.flightCategory === 'MVFR')
    reasonAt(
      'category-caution',
      'caution',
      'Reported flight category is MVFR.',
      `MVFR at ${where}`,
    );
  return out;
}

/**
 * Assess one location.
 *
 * @param {{now: number, altitudeM: number,
 *   gnss: null | {coverage: 'observed'|'sparse'|'no-data', aircraft: number,
 *     degraded: number, percent: number, level: 'low'|'medium'|'high'|null,
 *     ageMs: number},
 *   weather: null | {icao: string, distanceKm: number, observedAt: number,
 *     windKt: number|null, gustKt: number|null, visibilityM: number|null,
 *     visibilityAtLeast?: boolean, ceilingFt: number|null,
 *     flightCategory: string|null}}} input
 * @returns {{verdict: 'GO'|'CAUTION'|'NO-GO'|'NO DATA', asOf: number,
 *   altitudeM: number, reasons: object[], notices: string[]}}
 */
export function assessBriefing({ now, altitudeM, gnss, weather }) {
  if (!Number.isFinite(altitudeM) || altitudeM < 0)
    throw new RangeError('altitudeM must be a non-negative number');
  const reasons = [
    ...gnssReasons(gnss),
    ...weatherReasons(weather, now, altitudeM),
  ].sort((a, b) => RANK[b.severity] - RANK[a.severity]);

  const gnssMissing = reasons.some((r) => r.id === 'gnss-no-data');
  const weatherMissing = reasons.some((r) => r.id === 'weather-no-data');
  const worst = reasons.reduce((m, r) => Math.max(m, RANK[r.severity]), 0);
  let verdict;
  if (gnssMissing && weatherMissing) verdict = 'NO DATA';
  else if (worst >= RANK['no-go']) verdict = 'NO-GO';
  else if (worst >= RANK['no-data']) verdict = 'CAUTION';
  else verdict = 'GO';

  return {
    verdict,
    asOf: now,
    altitudeM,
    reasons,
    notices: [
      AWARENESS_NOTICE,
      'These are observations, not forecasts. No forecast is included.',
      'GNSS findings are interference indicators taken from aircraft-reported accuracy. They do not show the cause.',
      'Thresholds are this project’s own illustrative limits for a small drone, not regulatory limits.',
    ],
  };
}
