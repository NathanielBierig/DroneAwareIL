// The Go/No-Go rules engine. Pure: no network, no clock, no DOM. A briefing is
// the worst of a few transparent checks, each with its evidence, so a reader
// can see exactly why. It is awareness, not advice: see AWARENESS_NOTICE.

import { profileById } from './profiles.js';
import { agoText } from '../layers/gnss/explain.js';
import {
  GNSS_SHARE_HIGH_PERCENT,
  GNSS_SHARE_MEDIUM_PERCENT,
  GNSS_LIVE_WINDOW_MS,
} from '../layers/gnss/records.js';
import { GNSS_RECENT_MS } from '../layers/gnss/look.js';
import { isolate, msg, t } from './i18nText.js';
import {
  rainForecastReason,
  rainFromMetar,
  rainReason,
  spotRain,
  spotRainReason,
} from './rain.js';
import { zoneReasons } from './zoneInfo.js';

/** Required wording wherever a briefing or forecast appears. */
export const AWARENESS_NOTICE = msg(
  'Awareness only, not for flight decisions.',
);

/**
 * The thresholds, published so the page can list them. These are this
 * project's own illustrative limits for a small drone, not regulatory limits.
 */
export const BRIEFING_RULES = Object.freeze({
  gnss: Object.freeze({
    // The map's tiers of the 24 h share of aircraft with low accuracy (one
    // aircraft discounted), issue 56: up to 10% low, over 10 to 20% medium,
    // over 20% high. One definition for the map and the brief.
    mediumPercent: GNSS_SHARE_MEDIUM_PERCENT,
    highPercent: GNSS_SHARE_HIGH_PERCENT,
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
  // Forecasts look this far ahead. They are predictions, so they can raise a
  // verdict to CAUTION but never to NO-GO on their own.
  forecast: Object.freeze({ horizonHours: 6 }),
});

const SM = 1609.344;
/** A report dated further ahead than this is not a time (a slow device clock). */
const CLOCK_SLACK_MS = 30 * 60_000;

/** Whether an observation time can be read: present, and not in the future. */
export const readableTime = (observedAt, now) =>
  Number.isFinite(observedAt) && observedAt - now <= CLOCK_SLACK_MS;
const FT_PER_M = 3.280839895;
const RANK = { ok: 0, 'no-data': 1, caution: 2, 'no-go': 3 };

const minutes = (ms) => Math.max(0, Math.round(ms / 60_000));
/** Feed age for evidence text; an unknown age is said to be unknown, never zero. */
const feedAge = (ms) =>
  Number.isFinite(ms)
    ? t('feed {minutes} min old', { minutes: minutes(ms) })
    : t('feed age unknown');
const kt = (v) => isolate(`${Math.round(v)} kt`);
/** "this class (FPV)" or "a small drone", for the wind reasons. */
const whoFor = (profile) =>
  profile
    ? t('this class ({name})', { name: t(profile.name) })
    : t('a small drone');

/** Limits for a class, or the legacy small-drone limits when there is no class. */
function limitsFor(profile) {
  const W = BRIEFING_RULES.wind;
  return profile
    ? {
        windCautionKt: profile.windCautionKt,
        windNoGoKt: profile.windNoGoKt,
        gustCautionKt: profile.gustCautionKt,
        gustNoGoKt: profile.gustNoGoKt,
      }
    : {
        windCautionKt: W.cautionKt,
        windNoGoKt: W.noGoKt,
        gustCautionKt: W.cautionGustKt,
        gustNoGoKt: W.noGoGustKt,
      };
}

function gnssReasons(gnss, profile) {
  const R = BRIEFING_RULES.gnss;
  if (!gnss || gnss.coverage === 'no-data' || !(gnss.aircraft > 0)) {
    return [
      {
        id: 'gnss-no-data',
        component: 'gnss',
        severity: 'no-data',
        text: !gnss
          ? t(
              'The GNSS feed is unavailable, so interference cannot be assessed. No data is not the same as clear.',
            )
          : gnss.outsideCore
            ? t(
                'Outside Israel, Gaza and the West Bank we hold little GNSS data, and none for this spot. No data is not the same as clear.',
              )
            : t(
                'No aircraft reported navigation accuracy around this location. No data is not the same as clear.',
              ),
        evidence: gnss
          ? t('0 aircraft seen, {age}', { age: feedAge(gnss.ageMs) })
          : t('GNSS feed unavailable'),
      },
    ];
  }
  // With the map's recency look, it decides the severity (issue 17, option B).
  if (gnss.look) return recencyReasons(gnss, profile);
  // Without a look: the 24 h level decides, and the last-seen time (ticket 11)
  // is evidence only.
  const lastSeen = Number.isFinite(gnss.flaggedAgoMs)
    ? t('indicators last seen {ago}', { ago: agoText(gnss.flaggedAgoMs, t) })
    : t('recency unknown');
  const evidence = t(
    '{aircraft} aircraft, {degraded} with low accuracy, score {score}%, {lastSeen}, {age}',
    {
      aircraft: gnss.aircraft,
      degraded: gnss.degraded,
      score: gnss.percent.toFixed(1),
      lastSeen,
      age: feedAge(gnss.ageMs),
    },
  );
  if (gnss.level === 'high')
    return [
      {
        id: 'gnss-high',
        component: 'gnss',
        severity: profile?.gnssHigh ?? 'no-go',
        text:
          t(
            'Interference indicators are high around this location: many aircraft report low navigation accuracy. This does not show the cause.',
          ) +
          (profile?.gnssHigh === 'caution'
            ? ` ${t('{name} can fly without GNSS, so this is a caution, not a stop.', { name: t(profile.name) })}`
            : ''),
        evidence,
      },
    ];
  if (gnss.level === 'medium')
    return [
      {
        id: 'gnss-medium',
        component: 'gnss',
        severity: 'caution',
        text: t(
          'Interference indicators are raised around this location: some aircraft report low navigation accuracy.',
        ),
        evidence,
      },
    ];
  if (gnss.coverage === 'sparse' || gnss.aircraft < R.minAircraft)
    return [
      {
        id: 'gnss-sparse',
        component: 'gnss',
        severity: 'caution',
        text: t(
          'Fewer than {min} aircraft reported here, too few to call the area clear.',
          { min: R.minAircraft },
        ),
        evidence,
      },
    ];
  return [
    {
      id: 'gnss-low',
      component: 'gnss',
      severity: 'ok',
      text: t(
        'Interference indicators are low around this location. This is not a guarantee: aircraft fly higher than a drone.',
      ),
      evidence,
    },
  ];
}

// Same time wording as the map's hex card (ticket 11): "20m ago", "5h ago".
const ago = (ms) => agoText(ms, t);

/**
 * The time the GNSS window really covers while it is still filling (issue
 * 118), as "30 min" or "3.3 h" (the map's own hours, issue 129); null once it covers the whole window, and then
 * the texts name the 24 hours.
 */
export function gnssPeriod(gnss, atMostMs = Infinity) {
  if (!gnss?.filling) return null;
  const ms = Math.min(atMostMs, gnss.filledMs || 0);
  return ms < HOUR_MS
    ? t('{minutes} min', { minutes: Math.max(1, Math.floor(ms / 60_000)) })
    : t('{hours} h', { hours: Math.floor(ms / (HOUR_MS / 10)) / 10 });
}

/**
 * "No aircraft seen here in the last 6 h.", or null when one was seen in the
 * last GNSS_RECENT_MS (issue 137). A fresh feed can still hold only old
 * aircraft for a spot. It says "seen", never "no signal": a missing report says
 * nothing about the GNSS signal. It does not change the verdict.
 */
export function gnssUnseenText(gnss) {
  const ms = gnss?.observedAgoMs;
  if (!(gnss?.aircraft > 0) || !(ms >= GNSS_RECENT_MS)) return null;
  return t('No aircraft seen here in the last {hours} h.', {
    hours: Math.floor(ms / HOUR_MS),
  });
}

/**
 * A clean GNSS reading too old to say anything about now is missing data, not
 * an OK: "counts now" is judged on the last GNSS_RECENT_MS, so an answer older
 * than that (or of unknown age) never gives OK. Older flags still count.
 */
function currentGnssReasons(gnss, profile) {
  const reasons = gnssReasons(gnss, profile);
  const stale =
    reasons.every((r) => r.severity === 'ok') &&
    !(gnss.ageMs <= GNSS_RECENT_MS);
  if (!stale) return reasons;
  return [
    {
      id: 'gnss-no-data',
      component: 'gnss',
      severity: 'no-data',
      stale: true,
      text: t(
        'The latest GNSS data is more than {hours} hours old or undated, so it cannot say anything about now. No data is not the same as clear.',
        { hours: GNSS_RECENT_MS / HOUR_MS },
      ),
      evidence: feedAge(gnss.ageMs),
    },
  ];
}

/**
 * GNSS reasons from the live map's recency look (issue 17, option B), so the
 * briefing never contradicts the hex the map draws. One definition with the
 * map (issue 56): a hex flagged in the last 3 hours (drawn solid) takes the
 * level of its 24 h share, on the map's tiers. Only HIGH there follows the
 * profile's `gnssHigh` (NO-GO for a small quad); medium and low are CAUTION,
 * since the hex was flagged recently and a low share is not clear.
 * Design: docs/superpowers/specs/2026-12-12-briefing-gnss-recency.md
 */
function recencyReasons(gnss, profile) {
  const R = BRIEFING_RULES.gnss;
  const period = gnssPeriod(gnss);
  const flagged = Number.isFinite(gnss.flaggedAgoMs)
    ? t('indicators last seen {ago}', { ago: ago(gnss.flaggedAgoMs) })
    : period
      ? t('no flagged hour in {period} of data', { period })
      : t('no hour flagged in 24 hours');
  const values = {
    flagged,
    period,
    aircraft: gnss.aircraft,
    degraded: gnss.degraded,
    score: gnss.percent.toFixed(1),
    age: feedAge(gnss.ageMs),
  };
  const evidence = period
    ? t(
        '{flagged}; over {period} {aircraft} aircraft, {degraded} with low accuracy, score {score}%; {age}',
        values,
      )
    : t(
        '{flagged}; over 24 hours {aircraft} aircraft, {degraded} with low accuracy, score {score}%; {age}',
        values,
      );
  const reason = (id, severity, text) => [
    { id, component: 'gnss', severity, text, evidence },
  ];
  switch (gnss.look) {
    case 'recent': {
      const when = {
        ago: ago(gnss.flaggedAgoMs),
        medium: R.mediumPercent,
        high: R.highPercent,
        period,
      };
      if (gnss.level === 'high')
        return reason(
          'gnss-recent-high',
          profile?.gnssHigh ?? 'no-go',
          (period
            ? t(
                'High interference indicators here: over {high}% of aircraft reported low navigation accuracy in {period} of data, last flagged {ago}. This does not show the cause.',
                when,
              )
            : t(
                'High interference indicators here: over {high}% of aircraft reported low navigation accuracy in 24 hours, last flagged {ago}. This does not show the cause.',
                when,
              )) +
            (profile?.gnssHigh === 'caution'
              ? ` ${t('{name} can fly without GNSS, so this is a caution, not a stop.', { name: t(profile.name) })}`
              : ''),
        );
      if (gnss.level === 'medium')
        return reason(
          'gnss-recent-medium',
          'caution',
          period
            ? t(
                'Medium interference indicators here: {medium} to {high}% of aircraft reported low navigation accuracy in {period} of data, last flagged {ago}. This does not show the cause.',
                when,
              )
            : t(
                'Medium interference indicators here: {medium} to {high}% of aircraft reported low navigation accuracy in 24 hours, last flagged {ago}. This does not show the cause.',
                when,
              ),
        );
      return reason(
        'gnss-recent',
        'caution',
        period
          ? t(
              'Interference indicators were flagged here {ago}, but the share over {period} of data is low (up to {medium}% of aircraft). Not the same as clear. This does not show the cause.',
              when,
            )
          : t(
              'Interference indicators were flagged here {ago}, but the 24-hour share is low (up to {medium}% of aircraft). Not the same as clear. This does not show the cause.',
              when,
            ),
      );
    }
    case 'earlier-unseen':
      return reason(
        'gnss-earlier-unseen',
        'caution',
        t(
          'Interference indicators were flagged here {ago}, with no aircraft since to show whether it stopped. Not the same as clear.',
          { ago: ago(gnss.flaggedAgoMs) },
        ),
      );
    case 'earlier-cleared':
      return reason(
        'gnss-earlier-cleared',
        'ok',
        t(
          'Interference indicators were flagged here {ago}; aircraft since then reported normal accuracy. This is not a guarantee: aircraft fly higher than a drone.',
          { ago: ago(gnss.flaggedAgoMs) },
        ),
      );
    case 'sparse':
      return reason(
        'gnss-sparse',
        'caution',
        t(
          'Fewer than {min} aircraft reported here, too few to call the area clear.',
          { min: R.minAircraft },
        ),
      );
    default:
      return reason(
        'gnss-low',
        'ok',
        period
          ? t(
              'No interference indicators were flagged here in the {period} of data we hold. This is not a guarantee: aircraft fly higher than a drone.',
              { period },
            )
          : t(
              'No interference indicators were flagged here in the last 24 hours. This is not a guarantee: aircraft fly higher than a drone.',
            ),
      );
  }
}

function weatherReasons(weather, now, altitudeM, limits, profile) {
  const W = BRIEFING_RULES.weather;
  if (!weather || !(weather.distanceKm <= W.maxStationKm)) {
    return [
      {
        id: 'weather-no-data',
        component: 'weather',
        severity: 'no-data',
        text: t(
          'No weather report from a station within {km} km. No report is not clear weather.',
          { km: W.maxStationKm },
        ),
        evidence: weather
          ? t('nearest station {icao} is {km} km away', {
              icao: weather.icao,
              km: Math.round(weather.distanceKm),
            })
          : t('no station reported'),
      },
    ];
  }
  const age = now - weather.observedAt;
  const where = t('{icao}, {km} km away', {
    icao: weather.icao,
    km: Math.round(weather.distanceKm),
  });
  // Undated or future-dated: neither fresh nor known to be old.
  if (!readableTime(weather.observedAt, now))
    return [
      {
        id: 'weather-no-data',
        component: 'weather',
        severity: 'no-data',
        text: `${t('Weather station')}: ${t('no data')}.`,
        evidence: where,
      },
    ];
  if (age > W.maxAgeMs) {
    return [
      {
        id: 'weather-stale',
        component: 'weather',
        severity: 'caution',
        text: t(
          'The latest weather report is more than two hours old, so it may not describe now.',
        ),
        evidence: t('{where}, {minutes} min old', {
          where,
          minutes: minutes(age),
        }),
      },
    ];
  }
  const R = BRIEFING_RULES;
  const out = [];
  const reasonAt = (id, severity, text, evidence) =>
    out.push({ id, component: 'weather', severity, text, evidence });

  const who = whoFor(profile);
  // A missing sustained wind is unknown, never calm. A reported 0 kt is real.
  const windKnown = Number.isFinite(weather.windKt);
  const gustKnown = Number.isFinite(weather.gustKt);
  const wind = windKnown ? weather.windKt : 0;
  const gust = gustKnown ? weather.gustKt : 0;
  const windValue = windKnown ? kt(wind) : t('not reported');
  const windText = gust
    ? t('wind {wind}, gusts {gust} at {where}', {
        wind: windValue,
        gust: kt(gust),
        where,
      })
    : t('wind {wind} at {where}', { wind: windValue, where });
  if (!windKnown && !gustKnown)
    reasonAt(
      'wind-no-data',
      'no-data',
      t('The report has no wind value. No wind value is not calm air.'),
      windText,
    );
  else if (gust >= limits.gustNoGoKt || wind >= limits.windNoGoKt)
    reasonAt(
      'wind-no-go',
      'no-go',
      t('Wind or gusts are too strong for {who}.', { who }),
      windText,
    );
  else if (gust >= limits.gustCautionKt || wind >= limits.windCautionKt)
    reasonAt(
      'wind-caution',
      'caution',
      t('Wind or gusts are strong for {who}.', { who }),
      windText,
    );
  // A calm gust says nothing about a missing sustained wind.
  else if (!windKnown)
    reasonAt(
      'wind-no-data',
      'no-data',
      t('The report has no wind value. No wind value is not calm air.'),
      windText,
    );
  else
    reasonAt(
      'wind-ok',
      'ok',
      t('Wind is within the limits used here.'),
      windText,
    );

  out.push(rainReason(weather.raw, where, profile));

  if (Number.isFinite(weather.visibilityM)) {
    const sm = weather.visibilityM / SM;
    const vis = weather.visibilityAtLeast
      ? t('visibility at least {miles} mi at {where}', {
          miles: sm.toFixed(1),
          where,
        })
      : t('visibility {miles} mi at {where}', { miles: sm.toFixed(1), where });
    if (sm < R.visibility.noGoSm)
      reasonAt(
        'visibility-no-go',
        'no-go',
        t('Visibility is too low to keep the drone in sight.'),
        vis,
      );
    else if (sm < R.visibility.cautionSm)
      reasonAt(
        'visibility-caution',
        'caution',
        t('Visibility is reduced.'),
        vis,
      );
    else reasonAt('visibility-ok', 'ok', t('Visibility is good.'), vis);
  } else {
    reasonAt(
      'visibility-no-data',
      'no-data',
      `${t('Visibility')}: ${t('no data')}.`,
      where,
    );
  }

  const altFt = altitudeM * FT_PER_M;
  // A report with no sky information, or a cloud layer with no height, is not
  // "no ceiling". A known low ceiling is still judged.
  const skyKnown = weather.skyKnown !== false;
  const margin = Number.isFinite(weather.ceilingFt)
    ? weather.ceilingFt - altFt
    : null;
  const low = margin !== null && margin < R.ceiling.cautionMarginFt;
  if (!skyKnown && !low) {
    reasonAt(
      'ceiling-no-data',
      'no-data',
      `${t('Cloud ceiling')}: ${t('no data')}.`,
      where,
    );
  } else if (margin !== null) {
    const ceil = t('ceiling {ceiling} ft, plan {plan} ft, at {where}', {
      ceiling: Math.round(weather.ceilingFt),
      plan: Math.round(altFt),
      where,
    });
    if (margin < R.ceiling.noGoMarginFt)
      reasonAt(
        'ceiling-no-go',
        'no-go',
        t('The cloud ceiling is too close to the planned altitude.'),
        ceil,
      );
    else if (margin < R.ceiling.cautionMarginFt)
      reasonAt(
        'ceiling-caution',
        'caution',
        t('The cloud ceiling is close to the planned altitude.'),
        ceil,
      );
    else
      reasonAt(
        'ceiling-ok',
        'ok',
        t('The cloud ceiling leaves room above the planned altitude.'),
        ceil,
      );
  } else {
    reasonAt(
      'ceiling-ok',
      'ok',
      t('No broken or overcast layer is reported.'),
      t('no ceiling at {where}', { where }),
    );
  }

  if (weather.flightCategory === 'IFR' || weather.flightCategory === 'LIFR')
    reasonAt(
      'category-no-go',
      'no-go',
      t('Reported flight category is {category}.', {
        category: weather.flightCategory,
      }),
      t('{category} at {where}', { category: weather.flightCategory, where }),
    );
  else if (weather.flightCategory === 'MVFR')
    reasonAt(
      'category-caution',
      'caution',
      t('Reported flight category is {category}.', { category: 'MVFR' }),
      t('{category} at {where}', { category: 'MVFR', where }),
    );
  return out;
}

const CATEGORY_RANK = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 };
const HOUR_MS = 3_600_000;

/**
 * The wind height nearest the planned altitude; a tie takes the higher one.
 * A height too far from the plan is not used: nearest-at-any-distance would
 * judge 6,000 m on 3,000 m wind. "Too far" is more than 30% of the plan (at
 * least 60 m) away, or a plan more than 10% above the highest level. These
 * tolerances are my estimate.
 */
function nearestHeight(heights, altitudeM) {
  let best = null;
  const top = heights.reduce((m, h) => Math.max(m, h.heightM), -Infinity);
  if (altitudeM > top * 1.1) return null;
  const tolerance = Math.max(60, altitudeM * 0.3);
  for (const h of heights) {
    const gap = Math.abs(h.heightM - altitudeM);
    if (
      !best ||
      gap < best.gap ||
      (gap === best.gap && h.heightM > best.h.heightM)
    )
      best = { h, gap };
  }
  return best && best.gap <= tolerance ? best.h : null;
}

/** Whether every part of [from, to) has an hour with this value. */
function coversWindow(hours, from, to, value) {
  const instants = [to - 1];
  for (let at = from; at < to; at += HOUR_MS) instants.push(at);
  return instants.every((at) =>
    hours.some(
      (h) => h.time <= at && at < h.time + HOUR_MS && Number.isFinite(value(h)),
    ),
  );
}

/** "Forecast (next 6 hours): Gusts, no data." for a partly missing forecast. */
const forecastGap = (what, why = t('no data')) =>
  `${t('Forecast (next {hours} hours)', {
    hours: BRIEFING_RULES.forecast.horizonHours,
  })}: ${what}, ${why}.`;

/**
 * Forecast reasons for the next few hours. Everything here is a prediction and
 * is labelled so; severity never goes past CAUTION. A forecast that is too far
 * away, expired or empty is left out and reported in `missing`, never read as
 * calm or clear.
 */
function outlookReasons(outlook, now, altitudeM, limits, report) {
  const F = BRIEFING_RULES.forecast;
  const W = BRIEFING_RULES.weather;
  const R = BRIEFING_RULES;
  const end = now + F.horizonHours * HOUR_MS;
  const reasons = [];
  const missing = [];
  const add = (id, severity, text, evidence) =>
    reasons.push({ id, component: 'forecast', severity, text, evidence });

  // Wind from the model.
  const wind = outlook?.wind;
  let windUsed = false;
  let windMaxKt = null;
  let gustMaxKt = null;
  let band = null;
  if (wind && wind.distanceKm <= W.maxStationKm && Array.isArray(wind.hours)) {
    const inWindow = wind.hours.filter(
      (h) => h.time + HOUR_MS > now && h.time < end,
    );
    let maxSpeed = null;
    let maxGust = null;
    for (const hour of inWindow) {
      const h = nearestHeight(hour.heights ?? [], altitudeM);
      if (h && Number.isFinite(h.speedKt)) {
        band = h.heightM;
        maxSpeed = Math.max(maxSpeed ?? -Infinity, h.speedKt);
      }
      if (Number.isFinite(hour.gust10Kt))
        maxGust = Math.max(maxGust ?? -Infinity, hour.gust10Kt);
    }
    if (maxSpeed !== null || maxGust !== null) {
      windUsed = true;
      // A forecast with holes may still warn, but it never says "within limits".
      const speedComplete = coversWindow(
        inWindow,
        now,
        end,
        (h) => nearestHeight(h.heights ?? [], altitudeM)?.speedKt,
      );
      const gustComplete = coversWindow(inWindow, now, end, (h) => h.gust10Kt);
      if (maxSpeed === null)
        missing.push(
          forecastGap(
            t('Wind at plan altitude'),
            t('no forecast at this altitude'),
          ),
        );
      else if (!speedComplete)
        missing.push(forecastGap(t('Wind at plan altitude')));
      if (!gustComplete) missing.push(forecastGap(t('Gusts')));
      windMaxKt = maxSpeed;
      gustMaxKt = maxGust;
      const speedText =
        maxSpeed !== null
          ? t('up to {speed} at {height} m', {
              speed: kt(maxSpeed),
              height: band,
            })
          : t('speed not forecast');
      const gustText =
        maxGust !== null
          ? t(', gusts up to {speed} at 10 m', { speed: kt(maxGust) })
          : '';
      const evidence = t(
        '{speed}{gust} in the next {hours} h, model forecast for {icao}, {km} km away',
        {
          speed: speedText,
          gust: gustText,
          hours: F.horizonHours,
          icao: pointName(wind.icao),
          km: Math.round(wind.distanceKm),
        },
      );
      if (
        (maxSpeed ?? 0) >= limits.windCautionKt ||
        (maxGust ?? 0) >= limits.gustCautionKt
      )
        add(
          'forecast-wind-caution',
          'caution',
          t(
            'Forecast: stronger wind or gusts are expected within {hours} hours.',
            { hours: F.horizonHours },
          ),
          evidence,
        );
      else if (speedComplete && gustComplete)
        add(
          'forecast-wind-ok',
          'ok',
          t(
            'Forecast: wind stays within the limits used here for the next {hours} hours.',
            { hours: F.horizonHours },
          ),
          evidence,
        );
    }
  }
  if (!windUsed)
    missing.push(
      t(
        'No wind forecast is used for this location (none within {km} km, or no usable values).',
        { km: W.maxStationKm },
      ),
    );

  // Conditions from the TAF.
  const taf = outlook?.taf;
  let tafUsed = false;
  let tafIssued = null;
  if (
    taf &&
    taf.distanceKm <= W.maxStationKm &&
    Number.isFinite(taf.validTo) &&
    taf.validTo > now &&
    Array.isArray(taf.periods)
  ) {
    const periods = taf.periods.filter((x) => x.to > now && x.from < end);
    if (periods.length) {
      tafUsed = true;
      // Change groups often leave visibility out; a prevailing period may not.
      const prevailing = periods.filter((x) => !x.change || x.change === 'FM');
      const complete =
        !(taf.validFrom > now) &&
        taf.validTo >= end &&
        periods.some((x) => x.flightCategory in CATEGORY_RANK) &&
        prevailing.every((x) => x.flightCategory in CATEGORY_RANK);
      if (!complete) missing.push(forecastGap('TAF'));
      const issued = t('TAF {icao}, {km} km away', {
        icao: taf.icao,
        km: Math.round(taf.distanceKm),
      });
      tafIssued = issued;
      const worst = periods
        .filter((x) => x.flightCategory in CATEGORY_RANK)
        .reduce(
          (m, x) =>
            !m || CATEGORY_RANK[x.flightCategory] > CATEGORY_RANK[m]
              ? x.flightCategory
              : m,
          null,
        );
      if (worst === 'IFR' || worst === 'LIFR')
        add(
          'forecast-category-caution',
          'caution',
          t(
            'Forecast: {category} conditions are expected within {hours} hours.',
            { category: worst, hours: F.horizonHours },
          ),
          t('{category} in the next {hours} h, {issued}', {
            category: worst,
            hours: F.horizonHours,
            issued,
          }),
        );
      const altFt = altitudeM * FT_PER_M;
      const ceilings = periods
        .map((x) => x.ceilingFt)
        .filter((c) => Number.isFinite(c));
      if (ceilings.length) {
        const low = Math.min(...ceilings);
        if (low - altFt < R.ceiling.cautionMarginFt)
          add(
            'forecast-ceiling-caution',
            'caution',
            t(
              'Forecast: the cloud ceiling is expected to come close to the planned altitude.',
            ),
            t(
              'lowest forecast ceiling {ceiling} ft, plan {plan} ft, {issued}',
              { ceiling: Math.round(low), plan: Math.round(altFt), issued },
            ),
          );
      }
      if (complete && !reasons.some((r) => r.id.startsWith('forecast-c')))
        add(
          'forecast-conditions-ok',
          'ok',
          t(
            'Forecast: no instrument conditions or low ceiling expected within {hours} hours.',
            { hours: F.horizonHours },
          ),
          issued,
        );
    }
  }
  if (!tafUsed)
    missing.push(
      t('No TAF is used for this location (none current within {km} km).', {
        km: W.maxStationKm,
      }),
    );
  // Rain, from the TAF and from the trend in a report fresh enough to use.
  const rain = rainForecastReason({
    periods: tafUsed ? taf.periods : [],
    issued: tafIssued,
    trend: report ? rainFromMetar(report.raw).trend : null,
    where: report
      ? t('{icao}, {km} km away', {
          icao: report.icao,
          km: Math.round(report.distanceKm),
        })
      : '',
    now,
    hours: F.horizonHours,
  });
  if (rain) reasons.push(rain);
  // Rain at the spot itself, from the model: it sees between the airports.
  const spot = spotRain(outlook?.rain, now, F.horizonHours);
  const spotReason = spotRainReason(spot, now, F.horizonHours);
  if (spotReason) reasons.push(spotReason);
  if (!spot?.complete) missing.push(forecastGap(t('Rain at this spot')));
  return {
    reasons,
    missing,
    windMaxKt,
    gustMaxKt,
    windBandM: band,
    spotRain: spot,
  };
}

/**
 * The model's wind for the current hour at 10 m, used only where no fresh METAR
 * is near. It is an estimate, not an observation: it never reaches NO-GO and is
 * labelled as a model estimate wherever it is shown. A missing value stays null,
 * never calm.
 */
function modelWindNow(outlook, now) {
  const wind = outlook?.wind;
  if (
    !wind ||
    !(wind.distanceKm <= BRIEFING_RULES.weather.maxStationKm) ||
    !Array.isArray(wind.hours)
  )
    return null;
  const hour = wind.hours.find((h) => h.time <= now && now < h.time + HOUR_MS);
  if (!hour) return null;
  const surface = (hour.heights ?? []).find((h) => h.heightM === 10);
  const windKt = Number.isFinite(surface?.speedKt) ? surface.speedKt : null;
  const gustKt = Number.isFinite(hour.gust10Kt) ? hour.gust10Kt : null;
  if (windKt === null && gustKt === null) return null;
  return { windKt, gustKt, icao: wind.icao, distanceKm: wind.distanceKm };
}

/** A model point as shown: an airport code, or our own "GRID 32.5N 34.4E". */
function pointName(name) {
  const grid = /^GRID (.+)$/.exec(name ?? '');
  return grid ? t('GRID {coordinates}', { coordinates: grid[1] }) : name;
}

function modelWindReasons(model, limits, profile) {
  if (!model) return [];
  const who = whoFor(profile);
  const modelWindValue =
    model.windKt === null ? t('not forecast') : kt(model.windKt);
  const evidence =
    model.gustKt === null
      ? t(
          'model wind {wind} at 10 m, current hour, model point {icao}, {km} km away',
          {
            wind: modelWindValue,
            icao: pointName(model.icao),
            km: Math.round(model.distanceKm),
          },
        )
      : t(
          'model wind {wind}, gusts {gust} at 10 m, current hour, model point {icao}, {km} km away',
          {
            wind: modelWindValue,
            gust: kt(model.gustKt),
            icao: pointName(model.icao),
            km: Math.round(model.distanceKm),
          },
        );
  const strong =
    (model.windKt ?? 0) >= limits.windCautionKt ||
    (model.gustKt ?? 0) >= limits.gustCautionKt;
  return [
    strong
      ? {
          id: 'wind-model-caution',
          component: 'weather',
          severity: 'caution',
          text: t(
            'Model estimate, not an observation: wind or gusts look strong for {who}.',
            { who },
          ),
          evidence,
        }
      : {
          id: 'wind-model-ok',
          component: 'weather',
          severity: 'ok',
          text: t(
            'Model estimate, not an observation: wind looks within the limits used here.',
          ),
          evidence,
        },
  ];
}

/** Zone data that failed to load, or does not cover the spot, is not "no zone". */
function zoneDataReasons(zoneStatus) {
  if (zoneStatus !== 'unavailable' && zoneStatus !== 'no-data') return [];
  const unavailable = zoneStatus === 'unavailable';
  return [
    {
      id: 'zone-no-data',
      component: 'zone',
      severity: 'no-data',
      text: unavailable
        ? t(
            'Zone data is unavailable, so this spot cannot be checked against zones. No data is not the same as clear.',
          )
        : t(
            'This spot is outside the area our zone data covers, so it cannot be checked against all zones. No data is not the same as clear.',
          ),
      evidence: unavailable
        ? t('Zone data unavailable right now')
        : t('No zone data for this area'),
    },
  ];
}

/** The verdict for a set of reasons: the worst of them. */
function verdictOf(reasons) {
  const worst = reasons.reduce((m, r) => Math.max(m, RANK[r.severity]), 0);
  // Both main feeds missing is NO DATA only when nothing else (a model
  // estimate, a forecast) raised a caution: a title of "No data" above
  // CAUTION reasons read as nothing to worry about (UX review 2026-12-13).
  const bothMissing =
    reasons.some((r) => r.id === 'gnss-no-data') &&
    reasons.some((r) => r.id === 'weather-no-data');
  if (bothMissing && worst < RANK.caution) return 'NO DATA';
  if (worst >= RANK['no-go']) return 'NO-GO';
  return worst >= RANK['no-data'] ? 'CAUTION' : 'GO';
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
 *     flightCategory: string|null},
 *   zones?: null | object[], zoneStatus?: null | string}} input `zones` and
 *   `zoneStatus` as from zoneInfoAround
 * @returns {{verdict: 'GO'|'CAUTION'|'NO-GO'|'NO DATA', asOf: number,
 *   altitudeM: number, reasons: object[], notices: string[],
 *   conditionsOnly: null|'GO'|'CAUTION'|'NO-GO'|'NO DATA'}} `conditionsOnly`
 *   is the verdict not counting the zone, given only under a zone NO-GO
 */
export function assessBriefing({
  now,
  altitudeM,
  gnss,
  weather,
  outlook = null,
  aircraft = null,
  zones = null,
  zoneStatus = null,
}) {
  if (!Number.isFinite(altitudeM) || altitudeM < 0)
    throw new RangeError('altitudeM must be a non-negative number');
  const profile = profileById(aircraft);
  const limits = limitsFor(profile);
  const usable =
    Boolean(weather) &&
    weather.distanceKm <= BRIEFING_RULES.weather.maxStationKm &&
    readableTime(weather.observedAt, now) &&
    now - weather.observedAt <= BRIEFING_RULES.weather.maxAgeMs;
  // With no outlook at all, both forecasts are reported as not checked.
  const forecast = outlookReasons(
    outlook,
    now,
    altitudeM,
    limits,
    usable ? weather : null,
  );
  // An observation always wins. Without a usable one, the model's current hour.
  const modelWind = usable ? null : modelWindNow(outlook, now);
  // Zones first: the sort is stable, so a zone NO-GO leads the other reasons.
  const reasons = [
    ...zoneReasons(zones, altitudeM),
    ...zoneDataReasons(zoneStatus),
    ...currentGnssReasons(gnss, profile),
    ...weatherReasons(weather, now, altitudeM, limits, profile),
    ...modelWindReasons(modelWind, limits, profile),
    ...forecast.reasons,
  ].sort((a, b) => RANK[b.severity] - RANK[a.severity]);

  const gnssMissing = reasons.some((r) => r.id === 'gnss-no-data');
  const verdict = verdictOf(reasons);
  const bothMissing =
    gnssMissing && reasons.some((r) => r.id === 'weather-no-data');
  const conditionsOnly = reasons.some((r) => r.id === 'zone-no-go')
    ? verdictOf(reasons.filter((r) => r.component !== 'zone'))
    : null;

  // What was needed and could not be checked: while any of it stands, the page
  // never says "No problems found". It does not change the verdict.
  const unchecked = [...forecast.missing];
  const unseen = gnssMissing ? null : gnssUnseenText(gnss);
  if (unseen) unchecked.unshift(unseen);
  if (gnss?.filling)
    unchecked.push(
      `${t('Window still filling: {have} of {total} h', {
        have: Math.floor(((gnss.filledMs || 0) / HOUR_MS) * 10) / 10,
        total: GNSS_LIVE_WINDOW_MS / HOUR_MS,
      })}.`,
    );

  return {
    verdict,
    unchecked,
    conditionsOnly,
    // A verdict made without GNSS and without a weather station nearby.
    partialData: bothMissing && verdict !== 'NO DATA',
    asOf: now,
    altitudeM,
    aircraft: profile
      ? {
          id: profile.id,
          name: profile.name,
          limits: {
            wind: {
              cautionKt: limits.windCautionKt,
              noGoKt: limits.windNoGoKt,
            },
            gust: {
              cautionKt: limits.gustCautionKt,
              noGoKt: limits.gustNoGoKt,
            },
          },
          gnssHigh: profile.gnssHigh,
          gnssNote: profile.gnssNote,
        }
      : null,
    // Raw readings for the condition tiles (levels.js). Weather values are only
    // given when the report is fresh and near; otherwise they are null, never
    // old numbers presented as current.
    conditions: {
      modelWind,
      windKt: usable && Number.isFinite(weather.windKt) ? weather.windKt : null,
      gustKt: usable && Number.isFinite(weather.gustKt) ? weather.gustKt : null,
      visibilitySm:
        usable && Number.isFinite(weather.visibilityM)
          ? weather.visibilityM / SM
          : null,
      rain: usable ? rainFromMetar(weather.raw) : null,
      visibilityAtLeast: Boolean(usable && weather.visibilityAtLeast),
      forecastRain: forecast.spotRain,
      forecastWind: {
        maxKt: forecast.windMaxKt,
        bandM: forecast.windBandM,
      },
      ceilingKnown: usable && !reasons.some((r) => r.id === 'ceiling-no-data'),
      ceilingFt:
        usable && Number.isFinite(weather.ceilingFt) ? weather.ceilingFt : null,
      gnss:
        gnss && !gnssMissing
          ? {
              level: gnss.level,
              percent: gnss.percent,
              aircraft: gnss.aircraft,
              degraded: gnss.degraded,
              thin: reasons.some((r) => r.id === 'gnss-sparse'),
              look: gnss.look ?? null,
              flaggedAgoMs: gnss.flaggedAgoMs,
              observedAgoMs: gnss.observedAgoMs,
              filling: gnss.filling === true,
              filledMs: gnss.filledMs,
            }
          : null,
    },
    gauge: {
      wind: {
        nowKt:
          usable && Number.isFinite(weather.windKt) ? weather.windKt : null,
        forecastMaxKt: forecast.windMaxKt,
        cautionKt: limits.windCautionKt,
        noGoKt: limits.windNoGoKt,
      },
      gust: {
        nowKt:
          usable && Number.isFinite(weather.gustKt) ? weather.gustKt : null,
        forecastMaxKt: forecast.gustMaxKt,
        cautionKt: limits.gustCautionKt,
        noGoKt: limits.gustNoGoKt,
      },
    },
    reasons,
    notices: [
      AWARENESS_NOTICE,
      ...(outlook || forecast.reasons.length
        ? [
            t(
              'Observations are not forecasts. Reasons marked Forecast are predictions and can be wrong; they can raise a verdict to CAUTION but never to NO-GO.',
            ),
            ...forecast.missing,
          ]
        : [
            t(
              'These are observations, not forecasts. No forecast is included.',
            ),
          ]),
      ...(altitudeM > 180
        ? [
            t(
              'The current wind report is a surface (10 m) report. Wind at {altitude} m can be much stronger and is not observed here.',
              { altitude: Math.round(altitudeM) },
            ),
          ]
        : []),
      t(
        'GNSS findings are interference indicators taken from aircraft-reported accuracy. They do not show the cause.',
      ),
      profile
        ? t(
            "Limits for {name} are this project's illustrative numbers, derived from published manufacturer ratings. They are not manufacturer or regulatory advice, and they do not know your individual aircraft.",
            { name: t(profile.name) },
          )
        : t(
            'Thresholds are this project’s own illustrative limits for a small drone, not regulatory limits.',
          ),
    ],
  };
}
