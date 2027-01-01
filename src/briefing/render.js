// Render a briefing as HTML. Pure: returns a string, touches no DOM. Every
// caller-supplied string is escaped. The verdict and each severity appear as
// text, so nothing relies on colour alone.
import { AWARENESS_NOTICE, BRIEFING_RULES } from './engine.js';
import { AIRCRAFT_PROFILES } from './profiles.js';
import { conditionTiles } from './levels.js';
import { GNSS_RECENT_MS } from '../layers/gnss/look.js';
import {
  T,
  checksFine,
  pinnedText,
  verdictLabel,
  verdictWord,
} from './sidebarText.js';
import { msg, t, unbroken } from './i18nText.js';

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
  ok: msg('OK'),
  'no-data': msg('NO DATA'),
  caution: msg('CAUTION'),
  'no-go': msg('NO-GO'),
};

const utc = (ms) =>
  `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const coord = (lat, lon) =>
  `${Math.abs(lat).toFixed(2)} ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)} ${lon >= 0 ? 'E' : 'W'}`;

// The wind limits are the ones this verdict used (the chosen class), issue 112.
function rulesTable({ wind, gust }) {
  const { gnss, visibility, ceiling, weather } = BRIEFING_RULES;
  const hours = BRIEFING_RULES.forecast.horizonHours;
  const rows = [
    [
      t('Drone zones'),
      t(
        'inside any other official or unofficial zone; also when zone data is unavailable or does not cover the spot',
      ),
      t(
        'inside an official prohibited or restricted area: NO-GO, with the verdict on conditions alone shown under it. A zone is left out only when the planned altitude is clearly below a floor given above ground level',
      ),
    ],
    [
      t('GNSS indicators'),
      t(
        'read as the live map draws the hex: the share of aircraft with low accuracy over 24 hours (one aircraft discounted), low up to {medium}%, medium up to {high}%, high above {high}%; it counts now when, in an hour in the last 3 hours, at least 2% of aircraft (one discounted) reported low accuracy; fewer than {min} aircraft is too thin to call clear',
        {
          min: gnss.minAircraft,
          medium: gnss.mediumPercent,
          high: gnss.highPercent,
        },
      ),
      t(
        'high and flagged in the last {hours} hours: NO-GO (CAUTION for classes that fly without GNSS); medium or low and flagged in the last {hours} hours: CAUTION; flagged earlier with no aircraft since: CAUTION; thin: CAUTION; none seen: no data. Without recency data: high: NO-GO, medium: CAUTION',
        { hours: GNSS_RECENT_MS / 3_600_000 },
      ),
    ],
    [
      t('Wind'),
      t('sustained {wind} kt or gusts {gust} kt', {
        wind: wind.cautionKt,
        gust: gust.cautionKt,
      }),
      t('sustained {wind} kt or gusts {gust} kt: NO-GO', {
        wind: wind.noGoKt,
        gust: gust.noGoKt,
      }),
    ],
    [
      t('Rain'),
      t(
        'rain now for the large classes; showers near the station; rain or storms forecast; a report that cannot tell',
      ),
      t(
        'rain now for the other classes: NO-GO; thunderstorm, snow, hail or freezing rain now: NO-GO for every class',
      ),
    ],
    [
      t('Visibility'),
      t('under {miles} statute miles', { miles: visibility.cautionSm }),
      t('under {miles} statute miles: NO-GO', { miles: visibility.noGoSm }),
    ],
    [
      t('Cloud ceiling'),
      t('within {feet} ft of the planned altitude', {
        feet: ceiling.cautionMarginFt,
      }),
      t('within {feet} ft: NO-GO', { feet: ceiling.noGoMarginFt }),
    ],
    [
      t('Forecast (next {hours} hours)', { hours }),
      t(
        'model wind or TAF conditions that would reach the wind, visibility or ceiling limits above',
      ),
      t('a forecast can raise CAUTION but is never NO-GO; labelled FORECAST'),
    ],
    [
      t('Weather station'),
      t('within {km} km, report under 2 hours old', {
        km: weather.maxStationKm,
      }),
      t('otherwise no data (CAUTION), or CAUTION if old'),
    ],
  ];
  return `<table class="rules"><thead><tr><th>${escapeHtml(t('Check'))}</th><th>${escapeHtml(t('CAUTION'))}</th><th>${escapeHtml(t('Stronger'))}</th></tr></thead><tbody>${rows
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
const offScale = (kt) => (kt > GAUGE_MAX_KT ? ` ${t('(off the scale)')}` : '');

/**
 * One wind or gust gauge: zones from the class limits, a marker for the
 * observation and one for the forecast. Markers are decoration: every number is
 * also printed in the text underneath, and nothing is drawn for a missing value.
 */
function gaugeBlock(title, g, missingNow) {
  const now =
    g.nowKt === null
      ? t('Now: {missing}.', { missing: missingNow })
      : `${t('Now {speed} kt', { speed: fmt(g.nowKt) })}${offScale(g.nowKt)}.`;
  const forecast =
    g.forecastMaxKt === null
      ? ''
      : ` ${t('Forecast, next {hours} h: up to {speed} kt', {
          hours: BRIEFING_RULES.forecast.horizonHours,
          speed: fmt(g.forecastMaxKt),
        })}${offScale(g.forecastMaxKt)}.`;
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
  return `<div class="gauge" role="group" aria-label="${escapeHtml(t('{name} against the limits for this class', { name: title }))}">
<p class="gauge-title">${escapeHtml(t('{name} limits: caution {caution} kt, no-go {noGo} kt', { name: title, caution: g.cautionKt, noGo: g.noGoKt }))}</p>
<div class="scale" aria-hidden="true"><span class="zone caution" style="left:${at(g.cautionKt)};width:${(((g.noGoKt - g.cautionKt) / GAUGE_MAX_KT) * 100).toFixed(1)}%"></span><span class="zone nogo" style="left:${at(g.noGoKt)};width:${(100 - pct(g.noGoKt)).toFixed(1)}%"></span>${ticks}${nowMark}${forecastMark}</div>
<p class="gauge-read">${escapeHtml(now + forecast)}</p>
</div>`;
}

/**
 * A tile's label as HTML. A forecast value carries the same FORECAST word as
 * the Why section, in place of the label's " · forecast" suffix. A forecast
 * tile with no value has no suffix to repeat and gets no mark.
 */
function labelHtml(tile) {
  const suffix = ` · ${t('forecast')}`;
  const label = tile.label.endsWith(suffix)
    ? tile.label.slice(0, -suffix.length)
    : tile.label;
  const mark = tile.forecast
    ? ` <span class="forecast-mark">${escapeHtml(t('FORECAST'))}</span>`
    : '';
  return escapeHtml(label) + mark;
}

// Wind, gust and GNSS words are coloured by their strength, not by the limit reached.
const levelClass = (tile) =>
  tile.level ? ` level-${escapeHtml(tile.level)}` : '';

const linesHtml = (tile) =>
  tile.lines
    ? `<ul class="tile-lines">${tile.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
    : '';

/** One tile per condition: a big word, the number small, the limit smaller. */
function tilesSection(brief) {
  const tiles = conditionTiles(brief)
    .map(
      (t) =>
        `<div class="tile sev-${escapeHtml(t.severity)}${levelClass(t)}"><span class="tile-label">${labelHtml(t)}</span><span class="tile-word">${escapeHtml(t.word)}</span><span class="tile-detail">${escapeHtml(t.detail)}</span>${t.limit ? `<span class="tile-limit">${escapeHtml(t.limit)}</span>` : ''}${linesHtml(t)}</div>`,
    )
    .join('');
  return `<section class="tiles" aria-label="${escapeHtml(t('Conditions now'))}">${tiles}</section>`;
}

/**
 * The conditions as one compact row (issue 18): each condition's word, with the
 * severity as text. Tapping the row opens the full tiles, the GNSS line and the
 * aircraft limits.
 */
function conditionsFold(brief, gnssLineHtml) {
  const chips = conditionTiles(brief)
    .map(
      (t) =>
        `<span class="mini sev-${escapeHtml(t.severity)}${levelClass(t)}" data-condition="${escapeHtml(t.id)}"><span class="mini-label">${labelHtml(t)}</span> <span class="mini-word">${escapeHtml(t.word)}</span></span>`,
    )
    .join('');
  return `<details class="conditions fold"><summary title="${escapeHtml(T.conditionsDetail)}"><span class="mini-row">${chips}</span></summary><div class="fold-body">${tilesSection(brief)}${gnssLineHtml}${aircraftSection(brief)}</div></details>`;
}

const SEVERITY_ORDER = { 'no-go': 0, caution: 1, 'no-data': 2, ok: 3 };

function reasonItem(r) {
  return `<li class="reason sev-${escapeHtml(r.severity)}"><span class="badge">${escapeHtml(t(SEVERITY_LABEL[r.severity]))}</span><div>${r.component === 'forecast' ? `<span class="tag">${escapeHtml(t('FORECAST'))}</span>` : ''}<p>${escapeHtml(r.text)}</p><p class="evidence">${escapeHtml(r.evidence)}</p></div></li>`;
}

/** Why: problems first, worst first; checks that passed fold into one line. */
function whySection(reasons, unchecked = []) {
  const problems = reasons
    .filter((r) => r.severity !== 'ok')
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const fine = reasons.filter((r) => r.severity === 'ok');
  const list = problems.length
    ? `<ul class="reasons">${problems.map(reasonItem).join('')}</ul>`
    : unchecked.length
      ? unchecked.map((text) => `<p>${escapeHtml(text)}</p>`).join('')
      : `<p>${escapeHtml(T.allFine)}</p>`;
  const folded = fine.length
    ? `<details class="fine fold"><summary><span class="fold-title">${escapeHtml(checksFine(fine.length))}</span></summary><ul class="reasons">${fine.map(reasonItem).join('')}</ul></details>`
    : '';
  return `<section aria-labelledby="why"><h2 id="why">${escapeHtml(T.why)}</h2>${list}${folded}</section>`;
}

function aircraftSection(brief) {
  const a = brief.aircraft;
  if (!a) return '';
  const gustMissing =
    brief.gauge.wind.nowKt === null ? t('no data') : t('none reported');
  return `<section class="aircraft" aria-labelledby="aircraft-h"><h2 id="aircraft-h">${escapeHtml(t('Limits for {name}', { name: t(a.name) }))}</h2><p class="gnss-rule">${escapeHtml(t(a.gnssNote))}</p><p class="legend">${escapeHtml(t('Solid marker: observed now. Dashed marker: forecast.'))}</p>${gaugeBlock(t('Wind'), brief.gauge.wind, t('no data'))}${gaugeBlock(t('Gust'), brief.gauge.gust, gustMissing)}</section>`;
}

function classMatrix(selectedId) {
  const rows = AIRCRAFT_PROFILES.map(
    (c) =>
      `<tr${c.id === selectedId ? ' aria-current="true"' : ''}><th scope="row">${escapeHtml(t(c.name))}${c.id === selectedId ? `<span class="selected-mark"> ${escapeHtml(t('(selected)'))}</span>` : ''}</th><td dir="ltr">${c.windCautionKt} / ${c.windNoGoKt} kt</td><td dir="ltr">${c.gustCautionKt} / ${c.gustNoGoKt} kt</td><td>${escapeHtml(verdictLabel(c.gnssHigh === 'no-go' ? 'NO-GO' : 'CAUTION'))}</td><td>${escapeHtml(verdictLabel(c.rain === 'no-go' ? 'NO-GO' : 'CAUTION'))}</td></tr>`,
  ).join('');
  return `<div class="classes-box"><table class="classes"><caption>${escapeHtml(t('Limits by aircraft class (caution / no-go)'))}</caption><thead><tr><th>${escapeHtml(t('Class'))}</th><th>${escapeHtml(t('Wind'))}</th><th>${escapeHtml(t('Gusts'))}</th><th>${escapeHtml(t('High GNSS interference'))}</th><th>${escapeHtml(t('Rain now'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/**
 * Order (issue 37): awareness line once, verdict, the zones toggle, the
 * conditions row (observed and forecast weather), Why, the latest advisory,
 * what this does not tell you, how the verdict is decided, then the advisories
 * toggle. A slim bar with the verdict and place is pinned at the top while the
 * verdict is scrolled away (pinnedVerdict.js shows it).
 * @param {ReturnType<import('./engine.js').assessBriefing>} brief
 * @param {{place?: string, lat: number, lon: number, zoneHtml?: string,
 *   zoneHeadlineHtml?: string, advisoryHtml?: string, latestAdvisoryHtml?: string, gnssLineHtml?: string,
 *   israelScoreHtml?: string, *   freshness?: string}} where
 */
export function renderBriefing(
  brief,
  {
    place,
    lat,
    lon,
    zoneHtml = '',
    zoneHeadlineHtml = '',
    advisoryHtml = '',
    latestAdvisoryHtml = '',
    gnssLineHtml = '',
    israelScoreHtml = '',
    freshness = '',
  },
) {
  const placeName = place ?? t('Selected location');
  const notices = brief.notices
    .filter((n) => n !== AWARENESS_NOTICE)
    .map((n) => `<li>${escapeHtml(n)}</li>`)
    .join('');
  return `<article class="brief" data-verdict="${escapeHtml(brief.verdict)}">
<div class="pin-slot"><button type="button" class="pin" hidden aria-label="${escapeHtml(`${T.backToTop}: ${verdictWord(brief.verdict)}, ${placeName}`)}"><span class="pin-dot" aria-hidden="true"></span>${escapeHtml(pinnedText(brief.verdict, placeName))}</button></div>
<p class="notice" role="note">${escapeHtml(t(AWARENESS_NOTICE))}</p>
<section class="verdict" aria-label="${escapeHtml(t('Verdict'))}">
<p class="verdict-word"><span class="pill">${escapeHtml(verdictLabel(brief.verdict))}</span></p>
${zoneHeadlineHtml}
${brief.conditionsOnly ? `<p class="conditions-only">${escapeHtml(t('Conditions alone, not counting the zone: {verdict}. This is not permission to fly here.', { verdict: verdictLabel(brief.conditionsOnly) }))}</p>` : ''}
${brief.partialData ? `<p class="partial">${escapeHtml(t('Partial data: no GNSS reading and no weather station nearby.'))}</p>` : ''}
<p class="where">${escapeHtml(placeName)} <span class="coords" dir="ltr">${escapeHtml(unbroken(coord(lat, lon)))}</span></p>
<p class="meta">${escapeHtml(t('Planned altitude {altitude} m.', { altitude: Math.round(brief.altitudeM) }))} ${brief.aircraft ? `${escapeHtml(t('Aircraft: {name}.', { name: t(brief.aircraft.name) }))} ` : ''}${escapeHtml(t('Made {time}.', { time: utc(brief.asOf) }))}</p>
${freshness ? `<p class="meta freshness">${escapeHtml(freshness)}</p>` : ''}
</section>
${zoneHtml}
${conditionsFold(brief, gnssLineHtml)}
${israelScoreHtml}
${whySection(brief.reasons, brief.unchecked)}
${latestAdvisoryHtml}
<details class="limits fold"><summary><span class="fold-title">${escapeHtml(T.limits)}</span></summary><ul class="notices">${notices}</ul></details>
<details class="how fold"><summary><span class="fold-title">${escapeHtml(T.howDecided)}</span></summary><p>${escapeHtml(t('The verdict is the worst of the checks below. No data is never read as good.'))}</p>${rulesTable(brief.gauge)}${brief.aircraft ? classMatrix(brief.aircraft.id) : ''}</details>
${advisoryHtml}
</article>`;
}
