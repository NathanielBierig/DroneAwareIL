// Render a briefing as HTML. Pure: returns a string, touches no DOM. Every
// caller-supplied string is escaped. The verdict and each severity appear as
// text, so nothing relies on colour alone.
import { AWARENESS_NOTICE, BRIEFING_RULES } from './engine.js';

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
      `medium from ${gnss.mediumPercent}%, high above ${gnss.highPercent}% of aircraft with low accuracy (one aircraft discounted); fewer than ${gnss.minAircraft} aircraft is too thin to call clear`,
      'high: NO-GO, medium or thin: CAUTION, none seen: no data',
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

/**
 * @param {ReturnType<import('./engine.js').assessBriefing>} brief
 * @param {{place?: string, lat: number, lon: number}} where
 */
export function renderBriefing(brief, { place, lat, lon }) {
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
<p class="meta">Planned altitude ${escapeHtml(Math.round(brief.altitudeM))} m. Made ${escapeHtml(utc(brief.asOf))}.</p>
</section>
<section aria-labelledby="why"><h2 id="why">Why</h2><ul class="reasons">${reasons}</ul></section>
<section aria-labelledby="limits"><h2 id="limits">What this does not tell you</h2><ul class="notices">${notices}</ul></section>
<details class="how"><summary>How this is decided</summary><p>The verdict is the worst of the checks below. No data is never read as good.</p>${rulesTable()}</details>
</article>`;
}
