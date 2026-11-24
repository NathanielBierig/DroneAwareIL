// Download Israel and Palestine (Gaza, West Bank) airspaces from the OpenAIP Core API into C:/dev/data/openaip/.
// Usage (PowerShell): $env:OPENAIP_API_KEY = '...'; node tools/zones/fetch-openaip.mjs
// The key is read from the environment only. It is never written to the repo
// or logged. Raw data stays outside the repo; build-region-zones.mjs merges it.
// Rate limits are not published, so this pages slowly (one request per second)
// and is meant to be run by hand now and then, never per browser user.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const key = process.env.OPENAIP_API_KEY;
if (!key) {
  console.error(
    'Set OPENAIP_API_KEY first (free key: openaip.net > profile > API Clients).',
  );
  process.exit(1);
}
const outPath = process.argv[2] ?? 'C:/dev/data/openaip/il-airspaces.json';
const BASE = 'https://api.core.openaip.net/api/airspaces';
const LIMIT = 200;
const MAX_PAGES = 50;

const items = [];
for (const country of ['IL', 'PS']) {
for (let page = 1; page <= MAX_PAGES; page += 1) {
  const response = await fetch(
    `${BASE}?country=${country}&limit=${LIMIT}&page=${page}`,
    {
      headers: { 'x-openaip-api-key': key, Accept: 'application/json' },
    },
  );
  if (!response.ok) {
    console.error(
      `${country} page ${page}: HTTP ${response.status}. Stopping; nothing written.`,
    );
    process.exit(2);
  }
  const body = await response.json();
  const got = Array.isArray(body.items) ? body.items : [];
  const before = items.length;
  items.push(...got);
  console.log(
    `${country} page ${page}: ${got.length} items (total ${body.totalCount ?? '?'})`,
  );
  if (got.length < LIMIT || items.length - before >= (body.totalCount ?? Infinity))
    break;
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
}
mkdirSync(path.dirname(outPath), { recursive: true });
writeFileSync(
  outPath,
  JSON.stringify({ fetched_at: new Date().toISOString(), items }),
);
console.log(`Wrote ${items.length} airspaces to ${outPath}`);
