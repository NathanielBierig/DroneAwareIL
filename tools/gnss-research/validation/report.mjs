// Render the one-page validation write-up from evaluate() results.
import { jumpLines } from './reportJumps.mjs';
import { newcombeDifference } from './stats.mjs';

const pct = (x) => (Number.isFinite(x) ? `${(100 * x).toFixed(1)}%` : 'no data');
const interval = (r) =>
  Number.isFinite(r.p)
    ? `${pct(r.p)} (95% CI ${pct(r.low)} to ${pct(r.high)})`
    : 'no data';
const count = (t) => (t.tested ? `${t.flagged} of ${t.tested}` : 'no data');
const signed = (x) =>
  Number.isFinite(x)
    ? `${x >= 0 ? '+' : '-'}${(100 * Math.abs(x)).toFixed(1)} points`
    : 'no data';
const diff = (d) =>
  Number.isFinite(d.diff)
    ? `${signed(d.diff)} (95% CI ${signed(d.low)} to ${signed(d.high)})`
    : 'no data';

const kpText = (x) => (Number.isFinite(x) ? x.toFixed(1) : 'no data');

/** One bullet per headline number, for the sensitivity run. */
function summaryLines(result) {
  const lines = [
    `- Pooled recall: ${count(result.recall)} cell-days, ${interval(result.recall.rate)}.`,
    `- Control false positives: ${count(result.control)} cell-days, ${interval(result.control.rate)}.`,
  ];
  for (const c of result.controlled) {
    lines.push(
      `- ${c.label}: test ${count(c.test)} (${pct(c.test.rate.p)}), baseline ${count(c.baseline)} (${pct(c.baseline.rate.p)}), post ${count(c.post)} (${pct(c.post.rate.p)}). Test minus baseline: ${diff(c.testVsBaseline)}.`,
    );
  }
  return lines;
}

function spaceWeatherLines({ days, maxByDay, disturbed, sensitivity }) {
  const lines = ['## Space weather', ''];
  lines.push(
    'Geomagnetic activity can degrade GNSS, so a flagged cell-day on a disturbed day is weaker evidence of interference. A day is disturbed when its highest 3-hour Kp is at least 5. Kp: GFZ German Research Centre for Geosciences (Matzka et al., 2021), CC BY 4.0.',
    '',
    '| Day | Max Kp | Disturbed |',
    '|---|---|---|',
  );
  for (const day of days) {
    const kp = maxByDay.get(day);
    lines.push(
      `| ${day} | ${kpText(kp)} | ${Number.isFinite(kp) ? (disturbed.includes(day) ? 'yes' : 'no') : 'no data'} |`,
    );
  }
  lines.push('');
  lines.push('### Sensitivity: disturbed days excluded', '');
  lines.push(
    `Excluded days: ${sensitivity.excludeDays.length ? sensitivity.excludeDays.join(', ') : 'none'}.`,
    '',
    ...summaryLines(sensitivity),
    '',
  );
  return lines;
}

/**
 * @param {ReturnType<import('./evaluate.mjs').evaluate>} result
 * @param {{note?: string}} table The events table (for its standing note).
 * @param {{generated: string, spaceWeather?: {days: string[],
 *   maxByDay: Map<string, number>, disturbed: string[],
 *   sensitivity: ReturnType<import('./evaluate.mjs').evaluate>}}} meta
 */
export function renderReport(
  result,
  table,
  { generated, spaceWeather, jumps },
) {
  const { params, positives, recall, control, controlled, precisionInSample } =
    result;
  const lines = [];
  lines.push('# Validation of the GNSS interference indicators', '');
  lines.push(
    `Generated ${generated} from \`tools/gnss-research/validation/\`. The unit is a cell-day: an H3 resolution-4 cell on one UTC day with at least ${params.minAircraft} aircraft reporting navigation accuracy. It is flagged when at least ${params.thresholdPercent}% of its aircraft, after discounting one, reported low accuracy (NIC below 7 or NACp below 8). These are interference indicators, not a diagnosis of jamming or spoofing.`,
    '',
  );
  lines.push('## What this does and does not show', '');
  lines.push(
    '- It checks the method at event and FIR level against documented events. It is not validation of any single hex: no hex-level ground truth exists.',
    `- ${table.note ?? 'Agreement with GPSJam or similar maps is not evidence.'}`,
    '- The claim it supports is: consistent with published FIR-level reports.',
    '',
  );
  lines.push('## Recall on documented events', '');
  lines.push('| Event | Flagged cell-days | Rate |', '|---|---|---|');
  for (const p of positives)
    lines.push(`| ${p.label} | ${count(p)} | ${interval(p.rate)} |`);
  lines.push(
    `| All events pooled | ${count(recall)} | ${interval(recall.rate)} |`,
    '',
  );
  lines.push('## False positives on negative controls', '');
  lines.push(
    `Control region (same days, central Europe): ${count(control)} cell-days flagged, rate ${interval(control.rate)}.`,
    '',
  );
  lines.push(
    `Precision in this sample: ${interval(precisionInSample)} (${precisionInSample.flagged} flagged positives against all flagged). ${precisionInSample.caveat}`,
    '',
  );
  for (const o of result.otherDays ?? []) {
    if (o.region !== 'israel') continue;
    lines.push(`## Israel on days outside the documented events`, '');
    lines.push(
      `${count(o)} cell-days flagged across ${o.days.length} days (${o.days.join(', ')}): ${interval(o.rate)}. Not a negative control: interference over this region was reported before October 2023, so no day is assumed clean. It shows how often the indicator fires there on days with no documented event.`,
      '',
    );
    const gap = newcombeDifference(
      recall.flagged,
      recall.tested,
      o.flagged,
      o.tested,
    );
    lines.push(
      `Documented event days minus other days: ${diff(gap)}. When the other-days rate is high, a flagged cell-day over this region is weak evidence of an event-specific cause: the indicator also fires there on ordinary days. The strongest contrast is this region against the control region.`,
      '',
    );
  }
  for (const c of controlled) {
    lines.push(`## ${c.label}: same place before, during and after`, '');
    lines.push('| Period | Flagged cell-days | Rate |', '|---|---|---|');
    lines.push(`| Test days | ${count(c.test)} | ${interval(c.test.rate)} |`);
    lines.push(
      `| Baseline days | ${count(c.baseline)} | ${interval(c.baseline.rate)} |`,
    );
    lines.push(`| Post days | ${count(c.post)} | ${interval(c.post.rate)} |`, '');
    lines.push(
      `Test minus baseline: ${diff(c.testVsBaseline)}. Test minus post: ${diff(c.testVsPost)}.`,
      '',
    );
    if (c.missingDays.length)
      lines.push(`Days missing from the store: ${c.missingDays.join(', ')}.`, '');
  }
  if (jumps) lines.push(...jumpLines(jumps));
  if (spaceWeather) lines.push(...spaceWeatherLines(spaceWeather));
  lines.push('## Limits', '');
  lines.push(
    '- Cell-days of one cell on neighbouring days are not independent, so the intervals are optimistic.',
    '- Labels are day-level and FIR-level. A flagged cell-day outside the exact affected area, or a documented day with brief interference, is counted as it falls.',
    '- Old transponders and avionics faults also report low accuracy. The control region measures that background in Europe, not over Israel.',
    '- Israel was saturated on the documented days, so spatial contrast within the region is small; the evidence is the contrast with the control and, for the controlled test, with the baseline.',
    '- Satellite geometry (HDOP) is not controlled for: no free historical almanac source was verified. Space weather is checked by exclusion, not modelled.',
    '- Only one archive tar per day is used; sample sizes may be understated.',
    '',
  );
  lines.push('Awareness only, not for flight decisions.', '');
  return lines.join('\n');
}
