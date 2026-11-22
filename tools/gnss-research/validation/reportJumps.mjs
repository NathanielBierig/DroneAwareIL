// The jamming-like vs spoofing-like section of the validation write-up.
import { haversineMeters } from '../lib/jumps.mjs';

/**
 * A few public airport reference points, used only to say where a cluster is.
 * Coordinates are the airport reference points (public AIP data).
 */
const KNOWN_PLACES = [
  { name: 'Ben Gurion Airport (LLBG)', lat: 32.0114, lon: 34.8867 },
  { name: 'Beirut-Rafic Hariri Airport (OLBA)', lat: 33.8209, lon: 35.4884 },
  { name: 'Haifa Airport (LLHA)', lat: 32.8094, lon: 35.0431 },
  { name: 'Ramon Airport (LLER)', lat: 29.7237, lon: 35.0114 },
  { name: 'Larnaca Airport (LCLK)', lat: 34.8751, lon: 33.6249 },
];

/** Within this distance an attractor is described as near a known place. */
const NEAR_KM = 5;

/** The known place within 5 km of a point, or null. Distance only; no cause. */
export function nearestKnownPlace(lat, lon) {
  let best = null;
  for (const place of KNOWN_PLACES) {
    const km = haversineMeters(lat, lon, place.lat, place.lon) / 1000;
    if (km <= NEAR_KM && (!best || km < best.km)) best = { name: place.name, km };
  }
  return best;
}

// Three decimals, but never a misleading 0.000% for a small non-zero rate.
const pct = (x) => {
  if (!Number.isFinite(x)) return 'no data';
  const v = 100 * x;
  return v > 0 && v < 0.001 ? `${v.toPrecision(2)}%` : `${v.toFixed(3)}%`;
};
const rateText = (r) =>
  Number.isFinite(r.p)
    ? `${pct(r.p)} (95% CI ${pct(r.low)} to ${pct(r.high)})`
    : 'no data';
const row = (label, g) =>
  g.pairs
    ? `| ${label} | ${g.pairs} | ${g.jumps} | ${g.jumpAircraft} | ${rateText(g.rate)} |`
    : `| ${label} | no data | no data | no data | no data |`;

/** Markdown lines for the position-jump section. */
export function jumpLines(analysis) {
  const { positives, control, israelOtherDays, persistentAttractors, crossTab } =
    analysis;
  const lines = ['## Position jumps (a spoofing-like indicator)', ''];
  lines.push(
    'A jump is a pair of consecutive ADS-B positions of one aircraft that imply more than 700 m/s over more than 10 km within 5 minutes: no aircraft can fly that. It means the reported position changed implausibly. A spoofing source, a receiver fault and a bad decode all look the same, so a jump is an indicator, not a diagnosis.',
    '',
    '| Group | Position pairs | Jumps | Aircraft with a jump | Jump rate |',
    '|---|---|---|---|---|',
  );
  for (const p of positives) lines.push(row(p.label, p));
  lines.push(row('Control region (all days)', control));
  lines.push(row('Israel, other days (not a negative control)', israelOtherDays), '');
  lines.push(`${israelOtherDays.note}`, '');
  lines.push('### Where the jumps end', '');
  if (persistentAttractors.length === 0) {
    lines.push('No place recurred as a jump endpoint on two or more documented days.', '');
  } else {
    lines.push(
      'Places where jump endpoints pile up on two or more documented days. This says where, not why: a place, not a cause.',
      '',
      '| Place | Days | Endpoint events | Aircraft | Near |',
      '|---|---|---|---|---|',
    );
    for (const a of persistentAttractors) {
      const near = nearestKnownPlace(a.lat, a.lon);
      lines.push(
        `| ${a.lat.toFixed(1)} N, ${a.lon.toFixed(1)} E | ${a.days.join(', ')} | ${a.events} | ${a.aircraft} | ${near ? `${near.name}, ${near.km.toFixed(1)} km` : 'no known place within 5 km'} |`,
      );
    }
    lines.push('');
  }
  lines.push('### Jamming-like and spoofing-like indicators together', '');
  lines.push(
    `Tested cell-days on the documented days (at least ${analysis.params.minAircraft} aircraft). The accuracy indicator and the jump indicator can disagree: an aircraft whose receiver believes a false position can report good accuracy while jumping.`,
    '',
    '| Combination | Cell-days |',
    '|---|---|',
    `| Low accuracy and a position jump | ${crossTab.degradedAndJump} |`,
    `| Low accuracy only | ${crossTab.degradedOnly} |`,
    `| Position jump only | ${crossTab.jumpOnly} |`,
    `| Neither | ${crossTab.neither} |`,
    '',
  );
  return lines;
}
