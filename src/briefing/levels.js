// Condition tiles for the briefing: one BIG word per condition, the number
// small underneath. Words are relative to the chosen aircraft class (a wind that
// is LOW for a large UAV is HIGH for an FPV drone). A missing reading is
// NO DATA, never LOW or GOOD. Pure: no DOM.
import { BRIEFING_RULES, gnssPeriod, gnssUnseenText } from './engine.js';
import { GNSS_RECENT_MS } from '../layers/gnss/look.js';
import { agoText } from '../layers/gnss/explain.js';
import { isolate, msg, t } from './i18nText.js';
import { chanceText } from './rain.js';

// Tile labels, translated when a tile is made. A forecast tile's label ends in
// " · forecast" (render.js shows a FORECAST mark instead).
const forecastLabel = (label) => `${label} · ${t('forecast')}`;
const estimateLabel = (label) => `${label} · ${t('model estimate')}`;
const L = {
  get windAloft() {
    return forecastLabel(t('Wind at plan altitude'));
  },
  get gust() {
    return t('Gusts');
  },
  get rain() {
    return t('Rain');
  },
  get visibility() {
    return t('Visibility');
  },
  get ceiling() {
    return t('Cloud ceiling');
  },
  get gnss() {
    return t('GNSS interference');
  },
};

/** The big tile words. */
const W = {
  NO_DATA: msg('NO DATA'),
  LOW: msg('LOW'),
  MEDIUM: msg('MEDIUM'),
  HIGH: msg('HIGH'),
  GOOD: msg('GOOD'),
  REDUCED: msg('REDUCED'),
  POOR: msg('POOR'),
  // Not "CLEAR": it read as "airspace clear" (UX review 2026-12-13).
  NO_LOW_CLOUD: msg('NO LOW CLOUD'),
  WELL_ABOVE: msg('WELL ABOVE'),
  CLOSE: msg('CLOSE'),
  TOO_LOW: msg('TOO LOW'),
  STORM: msg('THUNDERSTORM'),
  ICE: msg('SNOW OR HAIL'),
  RAIN: msg('RAIN'),
  SHOWERS_NEAR: msg('SHOWERS NEAR'),
  // Not "DRY": a station can miss a local shower.
  NONE_REPORTED: msg('NONE REPORTED'),
  NONE_EXPECTED: msg('NONE EXPECTED'),
  FLAGGED: msg('FLAGGED'),
  NO_DATA_SINCE: msg('NO DATA SINCE'),
  EARLIER: msg('EARLIER'),
  THIN_DATA: msg('THIN DATA'),
};

const FT_PER_M = 3.280839895;
const noData = () => ({ word: t(W.NO_DATA), severity: 'no-data' });
const num = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Same time wording as the map's hex card and the reason: "20m ago", "5h ago". */
const ago = (ms) => agoText(ms, t);

// The live map's recency look (issue 17). Severity is the GNSS reason's, so the
// tile and the verdict can never disagree. A recent flag shows a level instead
// (issue 40): the level of the 24 h share on the map's tiers, the same level
// the map shades that hex by (issue 56).
const RECENCY_WORD = {
  recent: W.FLAGGED,
  'earlier-unseen': W.NO_DATA_SINCE,
  'earlier-cleared': W.EARLIER,
  sparse: W.THIN_DATA,
  normal: W.LOW,
};

/** A level word and its colour. Only for readings that are a level. */
const levelled = (level) => ({
  word: t({ low: W.LOW, medium: W.MEDIUM, high: W.HIGH }[level]),
  level,
});

const notDiagnosis = () => t('Interference indicators, not a diagnosis.');

/** While the window holds under 3 hours, "Last 3 h" would not be true (issue 118). */
function earlyRecencyLine(g) {
  const period = gnssPeriod(g);
  // Flagged earlier too: there is no "earlier" span to name yet, and the
  // tile's "flagged ... ago" already says when.
  if (['normal', 'earlier-unseen', 'earlier-cleared'].includes(g.look))
    return t('Last {period}: not flagged', { period });
  if (g.look !== 'recent') return null;
  if (g.level === 'high')
    return t('Last {period}: high indicators', { period });
  if (g.level === 'medium')
    return t('Last {period}: medium indicators', { period });
  if (g.level === 'low') return t('Last {period}: low indicators', { period });
  return null;
}

/** The last 3 hours against the rest of the 24. Says only what the server sent. */
function recencyLine(g) {
  // Until a tenth of an hour past the recent span, "earlier" would name no
  // earlier time at all (issue 129).
  if (g.filling && !(g.filledMs >= GNSS_RECENT_MS + 360_000)) {
    const early = earlyRecencyLine(g);
    if (early) return early;
  }
  switch (g.look) {
    case 'recent':
      if (g.level === 'high') return t('Last 3 h: high indicators');
      if (g.level === 'medium') return t('Last 3 h: medium indicators');
      if (g.level === 'low') return t('Last 3 h: low indicators');
      return t('Last 3 h: flagged');
    case 'earlier-unseen':
      return g.filling
        ? t(
            'Last 3 h: not flagged. Earlier in {period}: flagged, no aircraft since',
            { period: gnssPeriod(g) },
          )
        : t(
            'Last 3 h: not flagged. Earlier in 24 h: flagged, no aircraft since',
          );
    case 'earlier-cleared':
      return g.filling
        ? t(
            'Last 3 h: not flagged. Earlier in {period}: flagged, normal reports since',
            { period: gnssPeriod(g) },
          )
        : t(
            'Last 3 h: not flagged. Earlier in 24 h: flagged, normal reports since',
          );
    case 'normal':
      return g.filling
        ? t('Last 3 h: not flagged. Earlier in {period}: not flagged', {
            period: gnssPeriod(g),
          })
        : t('Last 3 h: not flagged. Earlier in 24 h: not flagged');
    case 'sparse':
      return t(
        'Fewer than {min} aircraft reported here, too few to call the area clear.',
        { min: BRIEFING_RULES.gnss.minAircraft },
      );
    default:
      return null;
  }
}

/** The numbers behind the word, one line each (issue 40). */
const gnssLines = (g) => {
  const period = gnssPeriod(g);
  const counts = { aircraft: g.aircraft, degraded: g.degraded, period };
  const share = { percent: num(g.percent), period };
  return [
    period
      ? t(
          '{aircraft} aircraft in {period}, {degraded} with low accuracy',
          counts,
        )
      : t('{aircraft} aircraft in 24 h, {degraded} with low accuracy', counts),
    period
      ? t('Share over {period}: {percent}% (one aircraft discounted)', share)
      : t('24 h share {percent}% (one aircraft discounted)', share),
    recencyLine(g),
    gnssUnseenText(g),
    notDiagnosis(),
  ].filter(Boolean);
};

function recencyTile(g, brief) {
  const reason = brief.reasons.find((r) => r.component === 'gnss');
  const detail = Number.isFinite(g.flaggedAgoMs)
    ? t('flagged {ago}', { ago: ago(g.flaggedAgoMs) })
    : g.filling
      ? t('none flagged in {period}', { period: gnssPeriod(g) })
      : t('none flagged in 24 h');
  const recent =
    g.look === 'recent' && ['high', 'medium', 'low'].includes(g.level)
      ? g.level
      : null;
  const level = recent ?? (g.look === 'normal' ? 'low' : null);
  return {
    id: 'gnss',
    label: L.gnss,
    ...(level
      ? levelled(level)
      : { word: t(RECENCY_WORD[g.look] ?? W.THIN_DATA) }),
    severity: reason?.severity ?? 'caution',
    detail,
    lines: gnssLines(g),
  };
}

/** The GNSS tile: the flagship condition, so it leads the list (issue 40). */
function gnssTile(brief) {
  const g = brief.conditions.gnss;
  // Old data is not "no aircraft": the tile says what the reason says.
  const stale = brief.reasons.find((r) => r.component === 'gnss' && r.stale);
  if (stale)
    return {
      id: 'gnss',
      label: L.gnss,
      ...noData(),
      detail: stale.evidence,
      lines: [stale.text, notDiagnosis()],
    };
  if (g === null)
    return {
      id: 'gnss',
      label: L.gnss,
      ...noData(),
      detail: t('no aircraft data'),
      lines: [
        t('No aircraft data here. Not the same as clear.'),
        notDiagnosis(),
      ],
    };
  if (g.look) return recencyTile(g, brief);
  const base = {
    id: 'gnss',
    label: L.gnss,
    detail: t('{percent}% of {aircraft} aircraft low accuracy', {
      percent: num(g.percent),
      aircraft: g.aircraft,
    }),
    lines: gnssLines(g),
  };
  if (g.level === 'high')
    return {
      ...base,
      ...levelled('high'),
      severity:
        brief.reasons.find((r) => r.id === 'gnss-high')?.severity ?? 'no-go',
    };
  if (g.level === 'medium')
    return { ...base, ...levelled('medium'), severity: 'caution' };
  if (g.thin) return { ...base, word: t(W.THIN_DATA), severity: 'caution' };
  return { ...base, ...levelled('low'), severity: 'ok' };
}

const RAIN_WORD = {
  storm: W.STORM,
  ice: W.ICE,
  rain: W.RAIN,
  nearby: W.SHOWERS_NEAR,
};

/** Rain now, with the forecast as a line under it. */
function rainTile(brief) {
  const rain = brief.conditions.rain;
  const ahead = brief.reasons.find((r) => r.id === 'forecast-rain-caution');
  const tile = {
    id: 'rain',
    label: L.rain,
    ...(ahead && { lines: [ahead.text] }),
  };
  if (!rain?.known) return { ...tile, ...noData(), detail: t('no data') };
  const reason = brief.reasons.find((r) => /^(?:storm|ice|rain)-/.test(r.id));
  return {
    ...tile,
    word: t(RAIN_WORD[rain.kind] ?? W.NONE_REPORTED),
    severity: reason.severity,
    detail:
      !rain.kind && rain.recent
        ? t('ended within the last hour')
        : reason.evidence,
  };
}

/** The model's rain at the spot in the next hours: marked as a forecast. */
function rainAheadTile(brief) {
  const ahead = brief.conditions.forecastRain;
  const tile = {
    id: 'rainAhead',
    label: forecastLabel(
      t('Rain here, next {hours} h', {
        hours: BRIEFING_RULES.forecast.horizonHours,
      }),
    ),
  };
  // With hours missing, "none" would be a guess.
  if (!ahead || (!ahead.kind && !ahead.complete))
    return { ...tile, ...noData(), detail: t('no forecast') };
  const reason = brief.reasons.find(
    (r) => r.id === 'forecast-spot-rain-caution',
  );
  return {
    ...tile,
    ...(reason && { lines: [reason.text] }),
    word: t(RAIN_WORD[ahead.kind] ?? W.NONE_EXPECTED),
    severity: ahead.kind ? 'caution' : 'ok',
    detail: chanceText(ahead.chance),
    forecast: true,
  };
}

const speedLimit = (caution, noGo) =>
  t('caution {caution} kt, no-go {noGo} kt', { caution, noGo });

function speedTile(id, label, kt, caution, noGo) {
  if (!Number.isFinite(kt))
    return {
      id,
      label,
      ...noData(),
      detail: t('no data'),
      limit: speedLimit(caution, noGo),
    };
  const limit = speedLimit(caution, noGo);
  const detail = isolate(`${num(kt)} kt`);
  if (kt >= noGo)
    return {
      id,
      label,
      word: t(W.HIGH),
      level: 'high',
      severity: 'no-go',
      detail,
      limit,
    };
  if (kt >= caution)
    return {
      id,
      label,
      word: t(W.HIGH),
      level: 'high',
      severity: 'caution',
      detail,
      limit,
    };
  if (kt >= caution * 0.5)
    return {
      id,
      label,
      word: t(W.MEDIUM),
      level: 'medium',
      severity: 'ok',
      detail,
      limit,
    };
  return {
    id,
    label,
    word: t(W.LOW),
    level: 'low',
    severity: 'ok',
    detail,
    limit,
  };
}

/** A model estimate is never an observation: it says so and never goes past CAUTION. */
function estimateTile(tile) {
  return {
    ...tile,
    severity: tile.severity === 'no-go' ? 'caution' : tile.severity,
    detail: t('{detail}, model estimate', { detail: tile.detail }),
  };
}

/**
 * @param {ReturnType<import('./engine.js').assessBriefing>} brief
 * @returns {{id: string, label: string, word: string, detail: string,
 *   limit?: string, lines?: string[], level?: 'low'|'medium'|'high', severity: 'ok'|'caution'|'no-go'|'no-data'}[]}
 */
export function conditionTiles(brief) {
  const c = brief.conditions;
  const g = brief.gauge;
  const R = BRIEFING_RULES;

  const windLabel = brief.altitudeM > 180 ? t('Wind at ground') : t('Wind');
  const mw = c.modelWind;
  const wind =
    c.windKt === null && mw && Number.isFinite(mw.windKt)
      ? estimateTile(
          speedTile(
            'wind',
            estimateLabel(windLabel),
            mw.windKt,
            g.wind.cautionKt,
            g.wind.noGoKt,
          ),
        )
      : speedTile('wind', windLabel, c.windKt, g.wind.cautionKt, g.wind.noGoKt);

  // Forecast wind at the planned altitude, from the nearest model level. The
  // word uses the same class limits as the ground wind.
  const fw = c.forecastWind;
  const windAloft =
    fw && Number.isFinite(fw.maxKt) && Number.isFinite(fw.bandM)
      ? {
          ...speedTile(
            'windAloft',
            forecastLabel(t('Wind at {height} m', { height: fw.bandM })),
            fw.maxKt,
            g.wind.cautionKt,
            g.wind.noGoKt,
          ),
          detail: isolate(`${num(fw.maxKt)} kt`),
          // A model value: render.js marks it, so it never reads as observed.
          forecast: true,
        }
      : {
          id: 'windAloft',
          label: L.windAloft,
          ...noData(),
          detail: t('no forecast at this altitude'),
        };

  const gustLimit = speedLimit(g.gust.cautionKt, g.gust.noGoKt);
  let gust;
  if (
    c.gustKt === null &&
    c.windKt === null &&
    mw &&
    Number.isFinite(mw.gustKt)
  ) {
    gust = estimateTile(
      speedTile(
        'gust',
        estimateLabel(L.gust),
        mw.gustKt,
        g.gust.cautionKt,
        g.gust.noGoKt,
      ),
    );
  } else if (c.gustKt === null) {
    // No gust in a fresh report is real information ("none reported"); with no
    // report at all it is no data.
    gust =
      c.windKt === null
        ? {
            id: 'gust',
            label: L.gust,
            ...noData(),
            detail: t('no data'),
            limit: gustLimit,
          }
        : {
            id: 'gust',
            label: L.gust,
            word: t(W.LOW),
            level: 'low',
            severity: 'ok',
            detail: t('none reported'),
            limit: gustLimit,
          };
  } else {
    gust = speedTile('gust', L.gust, c.gustKt, g.gust.cautionKt, g.gust.noGoKt);
  }

  let visibility;
  if (c.visibilitySm === null) {
    visibility = {
      id: 'visibility',
      label: L.visibility,
      ...noData(),
      detail: t('no data'),
    };
  } else {
    const detail = c.visibilityAtLeast
      ? t('at least {miles} mi', { miles: num(c.visibilitySm) })
      : isolate(`${num(c.visibilitySm)} mi`);
    const word =
      c.visibilitySm < R.visibility.noGoSm
        ? W.POOR
        : c.visibilitySm < R.visibility.cautionSm
          ? W.REDUCED
          : W.GOOD;
    visibility = {
      id: 'visibility',
      label: L.visibility,
      word: t(word),
      severity:
        word === W.POOR ? 'no-go' : word === W.REDUCED ? 'caution' : 'ok',
      detail,
      limit: t('caution under {caution} mi, no-go under {noGo} mi', {
        caution: R.visibility.cautionSm,
        noGo: R.visibility.noGoSm,
      }),
    };
  }

  let ceiling;
  if (!c.ceilingKnown) {
    ceiling = {
      id: 'ceiling',
      label: L.ceiling,
      ...noData(),
      detail: t('no data'),
    };
  } else if (c.ceilingFt === null) {
    ceiling = {
      id: 'ceiling',
      label: L.ceiling,
      word: t(W.NO_LOW_CLOUD),
      severity: 'ok',
      detail: t('no ceiling reported'),
    };
  } else {
    const margin = c.ceilingFt - brief.altitudeM * FT_PER_M;
    const word =
      margin < R.ceiling.noGoMarginFt
        ? W.TOO_LOW
        : margin < R.ceiling.cautionMarginFt
          ? W.CLOSE
          : W.WELL_ABOVE;
    ceiling = {
      id: 'ceiling',
      label: L.ceiling,
      word: t(word),
      severity:
        word === W.TOO_LOW ? 'no-go' : word === W.CLOSE ? 'caution' : 'ok',
      detail: isolate(`${Math.round(c.ceilingFt)} ft`),
      limit: t('plan {plan} ft', {
        plan: Math.round(brief.altitudeM * FT_PER_M),
      }),
    };
  }

  return [
    gnssTile(brief),
    wind,
    windAloft,
    gust,
    rainTile(brief),
    rainAheadTile(brief),
    visibility,
    ceiling,
  ];
}
