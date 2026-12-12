// Condition tiles for the briefing: one BIG word per condition, the number
// small underneath. Words are relative to the chosen aircraft class (a wind that
// is LOW for a large UAV is HIGH for an FPV drone). A missing reading is
// NO DATA, never LOW or GOOD. Pure: no DOM.
import { BRIEFING_RULES } from './engine.js';

// i18n-ignore: the briefing is a standalone English-only page (no i18n runtime).
// prettier-ignore
const L = { windAloft: 'Wind at plan altitude · forecast', gust: 'Gusts', visibility: 'Visibility', ceiling: 'Cloud ceiling', gnss: 'GNSS interference' };

const FT_PER_M = 3.280839895;
const NO_DATA = { word: 'NO DATA', severity: 'no-data' };
const num = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** "20 min ago" under an hour, else "5 h ago" (as in the reason text). */
const ago = (ms) =>
  ms < 3_600_000
    ? `${Math.max(0, Math.round(ms / 60_000))} min ago`
    : `${Math.round(ms / 3_600_000)} h ago`;

// The live map's recency look (issue 17). Severity is the GNSS reason's, so the
// tile and the verdict can never disagree.
const RECENCY_WORD = {
  recent: 'FLAGGED',
  'earlier-unseen': 'NO DATA SINCE',
  'earlier-cleared': 'EARLIER',
  sparse: 'THIN DATA',
  normal: 'LOW',
};

function recencyTile(g, brief) {
  const reason = brief.reasons.find((r) => r.component === 'gnss');
  const when = Number.isFinite(g.flaggedAgoMs)
    ? `flagged ${ago(g.flaggedAgoMs)}`
    : 'none flagged in 24 h';
  const since =
    g.look === 'earlier-unseen'
      ? ', no aircraft since'
      : g.look === 'earlier-cleared'
        ? ', normal since'
        : '';
  return {
    id: 'gnss',
    label: L.gnss,
    word: RECENCY_WORD[g.look] ?? 'LOW',
    severity: reason?.severity ?? 'caution',
    detail: `${when}${since}, ${g.aircraft} aircraft in 24 h`,
  };
}

function speedTile(id, label, kt, caution, noGo) {
  if (!Number.isFinite(kt))
    return {
      id,
      label,
      ...NO_DATA,
      detail: 'no data',
      limit: `caution ${caution} kt, no-go ${noGo} kt`,
    };
  const limit = `caution ${caution} kt, no-go ${noGo} kt`;
  const detail = `${num(kt)} kt`;
  if (kt >= noGo)
    return { id, label, word: 'HIGH', severity: 'no-go', detail, limit };
  if (kt >= caution)
    return { id, label, word: 'HIGH', severity: 'caution', detail, limit };
  if (kt >= caution * 0.5)
    return { id, label, word: 'MEDIUM', severity: 'ok', detail, limit };
  return { id, label, word: 'LOW', severity: 'ok', detail, limit };
}

/** A model estimate is never an observation: it says so and never goes past CAUTION. */
function estimateTile(tile) {
  return {
    ...tile,
    severity: tile.severity === 'no-go' ? 'caution' : tile.severity,
    detail: `${tile.detail}, model estimate`,
  };
}

/**
 * @param {ReturnType<import('./engine.js').assessBriefing>} brief
 * @returns {{id: string, label: string, word: string, detail: string,
 *   limit?: string, severity: 'ok'|'caution'|'no-go'|'no-data'}[]}
 */
export function conditionTiles(brief) {
  const c = brief.conditions;
  const g = brief.gauge;
  const R = BRIEFING_RULES;

  const windLabel = brief.altitudeM > 180 ? 'Wind at ground' : 'Wind';
  const mw = c.modelWind;
  const wind =
    c.windKt === null && mw && Number.isFinite(mw.windKt)
      ? estimateTile(
          speedTile('wind', `${windLabel} · model estimate`, mw.windKt, g.wind.cautionKt, g.wind.noGoKt),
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
            `Wind at ${fw.bandM} m · forecast`,
            fw.maxKt,
            g.wind.cautionKt,
            g.wind.noGoKt,
          ),
          detail: `${num(fw.maxKt)} kt`,
        }
      : {
          id: 'windAloft',
          label: L.windAloft,
          ...NO_DATA,
          detail: 'no forecast at this altitude',
        };

  const gustLimit = `caution ${g.gust.cautionKt} kt, no-go ${g.gust.noGoKt} kt`;
  let gust;
  if (c.gustKt === null && c.windKt === null && mw && Number.isFinite(mw.gustKt)) {
    gust = estimateTile(
      speedTile('gust', `${L.gust} · model estimate`, mw.gustKt, g.gust.cautionKt, g.gust.noGoKt),
    );
  } else if (c.gustKt === null) {
    // No gust in a fresh report is real information ("none reported"); with no
    // report at all it is no data.
    gust =
      c.windKt === null
        ? {
            id: 'gust',
            label: L.gust,
            ...NO_DATA,
            detail: 'no data',
            limit: gustLimit,
          }
        : {
            id: 'gust',
            label: L.gust,
            word: 'LOW',
            severity: 'ok',
            detail: 'none reported',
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
      ...NO_DATA,
      detail: 'no data',
    };
  } else {
    const detail = `${c.visibilityAtLeast ? 'at least ' : ''}${num(c.visibilitySm)} mi`;
    const word =
      c.visibilitySm < R.visibility.noGoSm
        ? 'POOR'
        : c.visibilitySm < R.visibility.cautionSm
          ? 'REDUCED'
          : 'GOOD';
    visibility = {
      id: 'visibility',
      label: L.visibility,
      word,
      severity:
        word === 'POOR' ? 'no-go' : word === 'REDUCED' ? 'caution' : 'ok',
      detail,
      limit: `caution under ${R.visibility.cautionSm} mi, no-go under ${R.visibility.noGoSm} mi`,
    };
  }

  let ceiling;
  if (!c.ceilingKnown) {
    ceiling = {
      id: 'ceiling',
      label: L.ceiling,
      ...NO_DATA,
      detail: 'no data',
    };
  } else if (c.ceilingFt === null) {
    ceiling = {
      id: 'ceiling',
      label: L.ceiling,
      word: 'CLEAR',
      severity: 'ok',
      detail: 'no ceiling reported',
    };
  } else {
    const margin = c.ceilingFt - brief.altitudeM * FT_PER_M;
    const word =
      margin < R.ceiling.noGoMarginFt
        ? 'TOO LOW'
        : margin < R.ceiling.cautionMarginFt
          ? 'CLOSE'
          : 'CLEAR';
    ceiling = {
      id: 'ceiling',
      label: L.ceiling,
      word,
      severity:
        word === 'TOO LOW' ? 'no-go' : word === 'CLOSE' ? 'caution' : 'ok',
      detail: `${Math.round(c.ceilingFt)} ft`,
      limit: `plan ${Math.round(brief.altitudeM * FT_PER_M)} ft`,
    };
  }

  let gnss;
  if (c.gnss === null) {
    gnss = {
      id: 'gnss',
      label: L.gnss,
      ...NO_DATA,
      detail: 'no aircraft data',
    };
  } else if (c.gnss.look) {
    gnss = recencyTile(c.gnss, brief);
  } else {
    const detail = `${num(c.gnss.percent)}% of ${c.gnss.aircraft} aircraft low accuracy`;
    if (c.gnss.level === 'high')
      gnss = {
        id: 'gnss',
        label: L.gnss,
        word: 'HIGH',
        severity:
          brief.reasons.find((r) => r.id === 'gnss-high')?.severity ?? 'no-go',
        detail,
      };
    else if (c.gnss.level === 'medium')
      gnss = {
        id: 'gnss',
        label: L.gnss,
        word: 'MEDIUM',
        severity: 'caution',
        detail,
      };
    else if (c.gnss.thin)
      gnss = {
        id: 'gnss',
        label: L.gnss,
        word: 'THIN DATA',
        severity: 'caution',
        detail,
      };
    else
      gnss = {
        id: 'gnss',
        label: L.gnss,
        word: 'LOW',
        severity: 'ok',
        detail,
      };
  }

  return [wind, windAloft, gust, visibility, ceiling, gnss];
}
