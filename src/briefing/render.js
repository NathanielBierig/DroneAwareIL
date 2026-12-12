// Render a briefing as HTML. Pure: returns a string, touches no DOM. Every
// caller-supplied string is escaped. The verdict and each severity appear as
// text, so nothing relies on colour alone.
import { AWARENESS_NOTICE, BRIEFING_RULES } from './engine.js';
import { AIRCRAFT_PROFILES } from './profiles.js';
import { conditionTiles } from './levels.js';
import { GNSS_RECENT_MS } from '../layers/gnss/look.js';

const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escape text for use in HTML content or a quoted attribute. */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const SEVERITY_LABEL = {
  ok: 'OK',
  'no-data': 'NO DATA',
  caution: 'CAUTION',
  'no-go': 'NO-GO',
};

const utc = (ms) =>
  `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const coord = (lat, lon) =>
  `${Math.abs(lat).toFixed(2)} ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)} ${lon >= 0 ? 'E' : 'W'}`;

function rulesTable() {
  const { gnss, wind, visibility, ceiling, weather } = BRIEFING_RULES;
  const rows = [
    [
      'GNSS indicators',
      `read as the live map draws the hex: flagged when an hour had medium or high low-accuracy reports; fewer than ${gnss.minAircraft} aircraft is too thin to call clear. Without recency data: medium from ${gnss.mediumPercent}%, high above ${gnss.highPercent}% of aircraft over 24 hours (one aircraft discounted)`,
      `flagged in the last ${GNSS_RECENT_MS / 3_600_000} hours: CAUTION; flagged earlier with no aircraft since: CAUTION; thin: CAUTION; none seen: no data. Without recency data: high: NO-GO, medium: CAUTION`,
    ],
    [
      'Wind',
      `sustained ${wind.cautionKt} kt or gusts ${wind.cautionGustKt} kt`,
      `sustained ${wind.noGoKt} kt or gusts ${wind.noGoGustKt} kt: NO-GO`,
    ],
    [
      'Visibility',
      `under ${visibility.cautionSm} statute miles`,
      `under ${visibility.noGoSm} statute miles: NO-GO`,
    ],
    [
      'Cloud ceiling',
      `within ${ceiling.cautionMarginFt} ft of the planned altitude`,
      `within ${ceiling.noGoMarginFt} ft: NO-GO`,
    ],
    [
      `Forecast (next ${BRIEFING_RULES.forecast.horizonHours} hours)`,
      'model wind or TAF conditions that would reach the wind, visibility or ceiling limits above',
      'a forecast can raise CAUTION but is never NO-GO; labelled FORECAST',
    ],
    [
      'Weather station',
      `within ${weather.maxStationKm} km, report under 2 hours old`,
      'otherwise no data (CAUTION), or CAUTION if old',
    ],
  ];
  return `<table class="rules"><thead><tr><th>Check</th><th>CAUTION</th><th>Stronger</th></tr></thead><tbody>${rows
    .map(
      ([a, b, c]) =>
        `<tr><th scope="row">${escapeHtml(a)}</th><td>${escapeHtml(b)}</td><td>${escapeHtml(c)}</td></tr>`,
    )
    .join('')}</tbody></table>`;
}

// The gauge runs from 0 to this many knots. A reading above it is clamped to
// the end of the scale and its real value is printed as text.
const GAUGE_MAX_KT = 30;
const pct = (kt) => Math.min(100, Math.max(0, (kt / GAUGE_MAX_KT) * 100));
const at = (kt) => `${pct(kt).toFixed(1)}%`;
const fmt = (kt) => (Number.isInteger(kt) ? String(kt) : kt.toFixed(1));
const offScale = (kt) => (kt > GAUGE_MAX_KT ? ' (off the scale)' : '');

/**
 * One wind or gust gauge: zones from the class limits, a marker for the
 * observation and one for the forecast. Markers are decoration: every number is
 * also printed in the text underneath, and nothing is drawn for a missing value.
 */
function gaugeBlock(title, g, missingNow) {
  const now =
    g.nowKt === null
      ? `Now: ${missingNow}.`
      : `Now ${fmt(g.nowKt)} kt${offScale(g.nowKt)}.`;
  const forecast =
    g.forecastMaxKt === null
      ? ''
      : ` Forecast, next ${BRIEFING_RULES.forecast.horizonHours} h: up to ${fmt(g.forecastMaxKt)} kt${offScale(g.forecastMaxKt)}.`;
  const ticks = [0, 10, 20, 30]
    .map(
      (kt) => `<span class="tick" style="left:${at(kt)}"><i>${kt}</i></span>`,
    )
    .join('');
  const nowMark =
    g.nowKt === null
      ? ''
      : `<span class="mark now" style="left:${at(g.nowKt)}"></span>`;
  const forecastMark =
    g.forecastMaxKt === null
      ? ''
      : `<span class="mark forecast" style="left:${at(g.forecastMaxKt)}"></span>`;
  return `<div class="gauge" role="group" aria-label="${escapeHtml(title)} against the limits for this class">
<p class="gauge-title">${escapeHtml(title)} limits: caution ${g.cautionKt} kt, no-go ${g.noGoKt} kt</p>
<div class="scale" aria-hidden="true"><span class="zone caution" style="left:${at(g.cautionKt)};width:${(((g.noGoKt - g.cautionKt) / GAUGE_MAX_KT) * 100).toFixed(1)}%"></span><span class="zone nogo" style="left:${at(g.noGoKt)};width:${(100 - pct(g.noGoKt)).toFixed(1)}%"></span>${ticks}${nowMark}${forecastMark}</div>
<p class="gauge-read">${escapeHtml(now + forecast)}</p>
</div>`;
}

/** One tile per condition: a big word, the number small, the limit smaller. */
function tilesSection(brief) {
  const tiles = conditionTiles(brief)
    .map(
      (t) =>
        `<div class="tile sev-${escapeHtml(t.severity)}"><span class="tile-label">${escapeHtml(t.label)}</span><span class="tile-word">${escapeHtml(t.word)}</span><span class="tile-detail">${escapeHtml(t.detail)}</span>${t.limit ? `<span class="tile-limit">${escapeHtml(t.limit)}</span>` : ''}</div>`,
    )
    .join('');
  return `<section class="tiles" aria-label="Conditions now">${tiles}</section>`;
}

function aircraftSection(brief) {
  const a = brief.aircraft;
  if (!a) return '';
  const gustMissing =
    brief.gauge.wind.nowKt === null ? 'no data' : 'none reported';
  return `<section class="aircraft" aria-labelledby="aircraft-h"><h2 id="aircraft-h">Limits for ${escapeHtml(a.name)}</h2><p class="gnss-rule">${escapeHtml(a.gnssNote)}</p><p class="legend">Solid marker: observed now. Dashed marker: forecast.</p>${gaugeBlock('Wind', brief.gauge.wind, 'no data')}${gaugeBlock('Gust', brief.gauge.gust, gustMissing)}</section>`;
}

function classMatrix(selectedId) {
  const rows = AIRCRAFT_PROFILES.map(
    (c) =>
      `<tr${c.id === selectedId ? ' aria-current="true"' : ''}><th scope="row">${escapeHtml(c.name)}</th><td>${c.windCautionKt} / ${c.windNoGoKt} kt</td><td>${c.gustCautionKt} / ${c.gustNoGoKt} kt</td><td>${c.gnssHigh === 'no-go' ? 'NO-GO' : 'CAUTION'}</td></tr>`,
  ).join('');
  return `<table class="classes"><caption>Limits by aircraft class (caution / no-go)</caption><thead><tr><th>Class</th><th>Wind</th><th>Gusts</th><th>High GNSS interference</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/**
 * @param {ReturnType<import('./engine.js').assessBriefing>} brief
 * @param {{place?: string, lat: number, lon: number, zoneHtml?: string, advisoryHtml?: string, gnssLineHtml?: string}} where
 */
export function renderBriefing(brief, { place, lat, lon, zoneHtml = '', advisoryHtml = '', gnssLineHtml = '' }) {
  const reasons = brief.reasons
    .map(
      (r) =>
        `<li class="reason sev-${escapeHtml(r.severity)}"><span class="badge">${escapeHtml(SEVERITY_LABEL[r.severity])}</span><div>${r.component === 'forecast' ? '<span class="tag">FORECAST</span>' : ''}<p>${escapeHtml(r.text)}</p><p class="evidence">${escapeHtml(r.evidence)}</p></div></li>`,
    )
    .join('');
  const notices = brief.notices
    .filter((n) => n !== AWARENESS_NOTICE)
    .map((n) => `<li>${escapeHtml(n)}</li>`)
    .join('');
  return `<article class="brief" data-verdict="${escapeHtml(brief.verdict)}">
<p class="notice" role="note">${escapeHtml(AWARENESS_NOTICE)}</p>
<section class="verdict" aria-label="Verdict">
<p class="verdict-word"><span class="pill">${escapeHtml(brief.verdict)}</span></p>
<p class="where">${escapeHtml(place ?? 'Selected location')} <span class="coords">${escapeHtml(coord(lat, lon))}</span></p>
<p class="meta">Planned altitude ${escapeHtml(Math.round(brief.altitudeM))} m. ${brief.aircraft ? `Aircraft: ${escapeHtml(brief.aircraft.name)}. ` : ''}Made ${escapeHtml(utc(brief.asOf))}.</p>
</section>
${tilesSection(brief)}
${gnssLineHtml}
${aircraftSection(brief)}
${zoneHtml}
${advisoryHtml}
<section aria-labelledby="why"><h2 id="why">Why</h2><ul class="reasons">${reasons}</ul></section>
<section aria-labelledby="limits"><h2 id="limits">What this does not tell you</h2><ul class="notices">${notices}</ul></section>
<details class="how"><summary>How this is decided</summary><p>The verdict is the worst of the checks below. No data is never read as good.</p>${rulesTable()}${brief.aircraft ? classMatrix(brief.aircraft.id) : ''}</details>
</article>`;
}
