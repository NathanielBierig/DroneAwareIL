// Condition tiles for the briefing: one BIG word per condition, the number
// small underneath. Words are relative to the chosen aircraft class (a wind that
// is LOW for a large UAV is HIGH for an FPV drone). A missing reading is
// NO DATA, never LOW or GOOD. Pure: no DOM.
import { BRIEFING_RULES } from './engine.js';
import { agoText } from '../layers/gnss/explain.js';
import { isolate, msg, t } from './i18nText.js';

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
// tile and the verdict can never disagree.
const RECENCY_WORD = {
  recent: W.FLAGGED,
  'earlier-unseen': W.NO_DATA_SINCE,
  'earlier-cleared': W.EARLIER,
  sparse: W.THIN_DATA,
  normal: W.LOW,
};

function recencyTile(g, brief) {
  const reason = brief.reasons.find((r) => r.component === 'gnss');
  const when = Number.isFinite(g.flaggedAgoMs)
    ? t('flagged {ago}', { ago: ago(g.flaggedAgoMs) })
    : t('none flagged in 24 h');
  const since =
    g.look === 'earlier-unseen'
      ? t(', no aircraft since')
      : g.look === 'earlier-cleared'
        ? t(', normal since')
        : '';
  return {
    id: 'gnss',
    label: L.gnss,
    word: t(RECENCY_WORD[g.look] ?? W.LOW),
    severity: reason?.severity ?? 'caution',
    detail: t('{when}{since}, {aircraft} aircraft in 24 h', { when, since, aircraft: g.aircraft }),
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
    return { id, label, word: t(W.HIGH), level: 'high', severity: 'no-go', detail, limit };
  if (kt >= caution)
    return { id, label, word: t(W.HIGH), level: 'high', severity: 'caution', detail, limit };
  if (kt >= caution * 0.5)
    return { id, label, word: t(W.MEDIUM), level: 'medium', severity: 'ok', detail, limit };
  return { id, label, word: t(W.LOW), level: 'low', severity: 'ok', detail, limit };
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
 *   limit?: string, level?: 'low'|'medium'|'high', severity: 'ok'|'caution'|'no-go'|'no-data'}[]}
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
          speedTile('wind', estimateLabel(windLabel), mw.windKt, g.wind.cautionKt, g.wind.noGoKt),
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
  if (c.gustKt === null && c.windKt === null && mw && Number.isFinite(mw.gustKt)) {
    gust = estimateTile(
      speedTile('gust', estimateLabel(L.gust), mw.gustKt, g.gust.cautionKt, g.gust.noGoKt),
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
    gust = speedTile(
      'gust',
      L.gust,
      c.gustKt,
      g.gust.cautionKt,
      g.gust.noGoKt,
    );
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
      limit: t('plan {plan} ft', { plan: Math.round(brief.altitudeM * FT_PER_M) }),
    };
  }

  let gnss;
  if (c.gnss === null) {
    gnss = {
      id: 'gnss',
      label: L.gnss,
      ...noData(),
      detail: t('no aircraft data'),
    };
  } else if (c.gnss.look) {
    gnss = recencyTile(c.gnss, brief);
  } else {
    const detail = t('{percent}% of {aircraft} aircraft low accuracy', { percent: num(c.gnss.percent), aircraft: c.gnss.aircraft });
    if (c.gnss.level === 'high')
      gnss = {
        id: 'gnss',
        label: L.gnss,
        word: t(W.HIGH),
        severity:
          brief.reasons.find((r) => r.id === 'gnss-high')?.severity ?? 'no-go',
        detail,
      };
    else if (c.gnss.level === 'medium')
      gnss = {
        id: 'gnss',
        label: L.gnss,
        word: t(W.MEDIUM),
        severity: 'caution',
        detail,
      };
    else if (c.gnss.thin)
      gnss = {
        id: 'gnss',
        label: L.gnss,
        word: t(W.THIN_DATA),
        severity: 'caution',
        detail,
      };
    else
      gnss = {
        id: 'gnss',
        label: L.gnss,
        word: t(W.LOW),
        severity: 'ok',
        detail,
      };
  }

  return [wind, windAloft, gust, visibility, ceiling, gnss];
}
