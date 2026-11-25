// Download OpenAIP airspaces into C:/dev/data/openaip/region-airspaces.json.
// Default countries: IL and PS (the core area: Israel, Gaza, West Bank) plus the
// neighbour sides LB, SY and EG (owner, 2026-11-25).
// Usage (PowerShell): $env:OPENAIP_API_KEY = '...'; node tools/zones/fetch-openaip.mjs [outPath] [IL,PS,LB,SY,EG]
// The key is read from the environment only. It is never written to the repo,
// logged or put in an error message. Raw data stays outside the repo;
// build-region-zones.mjs merges it and keeps only zones touching the region box.
// Rate limits are not published, so this pages slowly (one request per second)
// and is meant to be run by hand now and then, never per browser user.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fetchOpenAipCountries } from './openaipFetch.mjs';

const outPath = process.argv[2] ?? 'C:/dev/data/openaip/region-airspaces.json';
const countries = (process.argv[3] ?? 'IL,PS,LB,SY,EG').split(',').map((c) => c.trim());

try {
  const { items, perCountry } = await fetchOpenAipCountries(countries, {
    key: process.env.OPENAIP_API_KEY ?? '',
    log: (line) => console.log(line),
  });
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(
    outPath,
    JSON.stringify({ fetched_at: new Date().toISOString(), countries, items }),
  );
  console.log(`Wrote ${items.length} airspaces to ${outPath}`, perCountry);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
