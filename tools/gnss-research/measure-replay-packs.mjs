// Measure the replay packs with the layer's own rule (aircraft counts, one
// degraded aircraft discounted, cells with 5+ aircraft, region cells only).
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
  const busiest = hours
    .filter((h) => h.observed >= 5)
    .reduce((best, h) => (!best || (h.shareHigh ?? 0) > (best.shareHigh ?? 0) ? h : best), null);
  const mostHigh = hours.reduce((best, h) => (!best || h.high > best.high ? h : best), null);
  return {
    day: entry.day,
    kind: entry.kind,
    observedCellHours: day.observed,
    high: day.high,
    medium: day.medium,
    normal: day.normal,
    sharePercent: day.shareHigh === null ? null : Math.round(day.shareHigh * 1000) / 10,
    mostHighCellsHour: mostHigh ? { hour: mostHigh.hour, high: mostHigh.high, observed: mostHigh.observed } : null,
    highestShareHour: busiest
      ? { hour: busiest.hour, sharePercent: Math.round(busiest.shareHigh * 1000) / 10, observed: busiest.observed }
      : null,
  };
});

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  console.log('day | kind | observed cell-hours | high | medium | normal | share high % | most high cells in one hour | highest share in an hour (5+ observed)');
  for (const r of rows) {
    console.log(
      [
        r.day,
        r.kind,
        r.observedCellHours,
        r.high,
        r.medium,
        r.normal,
        r.sharePercent,
        r.mostHighCellsHour && `${String(r.mostHighCellsHour.hour).padStart(2, '0')}:00 ${r.mostHighCellsHour.high} of ${r.mostHighCellsHour.observed}`,
        r.highestShareHour && `${String(r.highestShareHour.hour).padStart(2, '0')}:00 ${r.highestShareHour.sharePercent}% of ${r.highestShareHour.observed}`,
      ].join(' | '),
    );
  }
}
