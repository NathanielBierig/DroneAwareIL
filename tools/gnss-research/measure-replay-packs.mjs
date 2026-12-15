// Measure the replay packs with the layer's own rule (small hexes, one
// degraded aircraft discounted, hexes with 5+ aircraft so far that day).
// Usage: node tools/gnss-research/measure-replay-packs.mjs [--json]
// Reads src/data/gnss-replay/*.json; writes nothing.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dayShare, hourShares } from '../../src/layers/gnss/replay.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = path.join(root, 'src', 'data', 'gnss-replay');
const index = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8'));

const rows = index.days.map((entry) => {
  const pack = JSON.parse(readFileSync(path.join(dir, entry.file), 'utf8'));
  const day = dayShare(pack);
  const hours = hourShares(pack);
  const mostRecent = hours.reduce((best, h) => (!best || h.recent > best.recent ? h : best), null);
  return {
    day: entry.day,
    kind: entry.kind,
    observedHexHours: day.observed,
    flagged: day.recent,
    sharePercent: day.shareRecent === null ? null : Math.round(day.shareRecent * 1000) / 10,
    mostFlaggedHour: mostRecent ? { hour: mostRecent.hour, recent: mostRecent.recent, observed: mostRecent.observed } : null,
  };
});

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  console.log('day | kind | observed hex-hours | flagged in last 3 h | share % | most flagged hexes in one hour');
  for (const r of rows) {
    const m = r.mostFlaggedHour;
    console.log(
      [r.day, r.kind, r.observedHexHours, r.flagged, r.sharePercent, m && `${String(m.hour).padStart(2, '0')}:00 ${m.recent} of ${m.observed}`].join(' | '),
    );
  }
}
