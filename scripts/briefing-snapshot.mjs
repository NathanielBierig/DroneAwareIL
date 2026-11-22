// Render one real briefing into a standalone, clearly dated HTML file, so the
// feature can be shown without a running server. It is a snapshot, not live.
// Usage: node scripts/briefing-snapshot.mjs <baseUrl> <placeId> <outFile> [aircraftId]
// Needs a running dev server (npm run dev) for the feeds.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [baseUrl, placeId, outFile, aircraftId] = process.argv.slice(2);
if (!baseUrl || !placeId || !outFile) {
  console.error('Usage: node scripts/briefing-snapshot.mjs <baseUrl> <placeId> <outFile> [aircraftId]');
  process.exit(2);
}

// The page code fetches relative URLs; point them at the dev server.
const realFetch = globalThis.fetch;
globalThis.fetch = (url, init) =>
  realFetch(String(url).startsWith('/') ? baseUrl + url : url, init);

const { briefPlace } = await import(pathToFileURL(path.join(root, 'src/briefing/page.js')));
const { PLACES } = await import(pathToFileURL(path.join(root, 'src/briefing/places.js')));
const { escapeHtml } = await import(pathToFileURL(path.join(root, 'src/briefing/render.js')));

const place = PLACES.find((p) => p.id === placeId);
if (!place) {
  console.error(`Unknown place "${placeId}". Choose one of: ${PLACES.map((p) => p.id).join(', ')}`);
  process.exit(2);
}
const html = await briefPlace({ lat: place.lat, lon: place.lon, altitudeM: 100, place: place.name, aircraft: aircraftId });
const css = readFileSync(path.join(root, 'src/briefing/briefing.css'), 'utf8');
const taken = new Date().toISOString().slice(0, 16).replace('T', ' ');

writeFileSync(
  outFile,
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Go/No-Go briefing, static snapshot</title>
<style>${css}</style>
</head>
<body>
<main>
<p class="notice" role="note"><strong>Static snapshot taken ${escapeHtml(taken)} UTC, not live.</strong> Weather and aircraft data have changed since. Do not use it for anything but a demonstration.</p>
${html}
</main>
</body>
</html>
`,
);
console.log(`Wrote ${outFile} for ${place.name} at ${taken} UTC`);
