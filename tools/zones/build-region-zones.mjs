// Build src/data/zones/regional-zones.geojson from OurAirports.
// Usage: node tools/zones/build-region-zones.mjs [csvPath]
// The big CSV (about 13 MB) lives outside the repo, in C:/dev/data/ourairports/.
// It is downloaded once if missing. OurAirports is public domain.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGION_BBOX } from '../../src/config/region.js';
import { convertOpenAipAirspaces } from './openaipZones.mjs';
import { aipFeatures, parseEnr51 } from './aipAreas.mjs';
import { outerRings, overlapRatio } from './overlap.mjs';
import {
  buildZoneFeatures,
  parseCsv,
  selectAirports,
} from './airportZones.mjs';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const csvPath = process.argv[2] ?? 'C:/dev/data/ourairports/airports.csv';
const outPath = path.join(
  root,
  'src',
  'data',
  'zones',
  'regional-zones.geojson',
);
const URL_CSV =
  'https://davidmegginson.github.io/ourairports-data/airports.csv';

if (!existsSync(csvPath)) {
  mkdirSync(path.dirname(csvPath), { recursive: true });
  console.log(`Downloading ${URL_CSV} to ${csvPath}`);
  const response = await fetch(URL_CSV);
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  writeFileSync(csvPath, Buffer.from(await response.arrayBuffer()));
}

const airports = selectAirports(
  parseCsv(readFileSync(csvPath, 'utf8')),
  REGION_BBOX,
);
// The airport buffers are as old as the OurAirports file they come from, not
// as new as today's build, so the as_of date is the file's own date.
const asOf = statSync(csvPath).mtime.toISOString().slice(0, 10);
const collection = buildZoneFeatures(airports, { asOf });

// Optional: merge OpenAIP airspaces if fetch-openaip.mjs has been run. The
// multi-country file (IL, PS, LB, SY, EG) is preferred; older Israel-only files
// are the fallback. Only zones that touch the region box are kept.
const openaipPath = [
  'C:/dev/data/openaip/region-airspaces.json',
  'C:/dev/data/openaip/il-ps-airspaces.json',
  'C:/dev/data/openaip/il-airspaces.json',
].find((candidate) => existsSync(candidate));
if (openaipPath) {
  const raw = JSON.parse(readFileSync(openaipPath, 'utf8'));
  console.log(`Reading OpenAIP data from ${openaipPath}`);
  const oa = convertOpenAipAirspaces(raw.items, {
    asOf: String(raw.fetched_at).slice(0, 10),
    bbox: REGION_BBOX,
  });
  collection.features.push(...oa.features);
  collection.source = `${collection.source}; ${oa.source}`;
  collection.licence = `${collection.licence}; ${oa.licence}`;
  console.log(
    `Merged ${oa.features.length} OpenAIP airspaces (${oa.skipped} skipped, ${oa.outside} outside the region)`,
  );
}
// The official AIP Israel areas (ENR 5.1), if fetch-aip-areas.mjs has been run.
// They replace the OpenAIP red shapes they match (OpenAIP is a community copy
// of the same areas); OpenAIP shapes with no counterpart in the current AIP stay
// as they were, and neighbouring countries are untouched. Permission and the
// attribution condition: docs/DECISIONS.md (2026-11-29).
const aipDir = process.env.AIP_DIR ?? 'C:/dev/data/aip';
const aipMetaPath = path.join(aipDir, 'enr-5.1.meta.json');
if (existsSync(aipMetaPath)) {
  const meta = JSON.parse(readFileSync(aipMetaPath, 'utf8'));
  const parsed = parseEnr51(readFileSync(path.join(aipDir, meta.file), 'utf8'));
  for (const skipped of parsed.skipped) console.warn(`AIP ${skipped.id} skipped: ${skipped.why}`);
  const aipFeaturesList = aipFeatures(parsed.areas, meta);
  const aipRings = aipFeaturesList.map((f) => outerRings(f.geometry));
  const isOpenAipRed = (f) => f.properties.TYPE_CODE === 'C' && /OpenAIP/.test(f.properties.NAME ?? '');
  const before = collection.features.length;
  let replaced = 0;
  let kept = 0;
  collection.features = collection.features.filter((f) => {
    if (!isOpenAipRed(f)) return true;
    const rings = outerRings(f.geometry);
    if (aipRings.some((a) => overlapRatio(a, rings) >= 0.5)) {
      replaced += 1;
      return false;
    }
    kept += 1;
    return true;
  });
  // OpenAIP red shapes in Israel and Palestine that the current AIP does not
  // list are no longer "official": they turn orange (unconfirmed) and say why
  // (owner decision 2026-11-29). Neighbouring countries are not covered by the
  // Israeli AIP, so their shapes are left as they were.
  let demoted = 0;
  for (const f of collection.features) {
    if (!isOpenAipRed(f) || !['IL', 'PS'].includes(f.properties.STATE)) continue;
    f.properties.TYPE_CODE = 'U';
    f.properties.CONT_AGENT = `Source: OpenAIP (CC BY-NC 4.0), community data, not an official restriction. This area is not in the current AIP Israel ENR 5.1 (edition effective ${meta.effectiveDate}); the official AIP at https://www.gov.il/en/pages/electronic-aip and NOTAM decide. As of ${String(f.properties.CONT_AGENT).match(/As of (\d{4}-\d{2}-\d{2})/)?.[1] ?? 'an earlier date'}.`;
    demoted += 1;
  }
  collection.features.push(...aipFeaturesList);
  collection.source = `${collection.source}; AIP Israel ENR 5.1, Civil Aviation Authority of Israel, effective ${meta.effectiveDate}`;
  collection.licence = `${collection.licence}; AIP Israel areas used with the written permission of the Civil Aviation Authority of Israel (2026-11-29); latest official information: https://www.gov.il/en/pages/electronic-aip`;
  collection.aip = {
    effectiveDate: meta.effectiveDate,
    amendment: meta.amendment,
    areas: aipFeaturesList.length,
    replacedOpenAip: replaced,
    openAipKept: kept,
    openAipDemotedToUnconfirmed: demoted,
  };
  console.log(
    `Merged ${aipFeaturesList.length} AIP Israel areas (edition ${meta.effectiveDate}); replaced ${replaced} OpenAIP shapes, ${kept} OpenAIP red shapes had no AIP counterpart (${demoted} in Israel and Palestine turned orange); ${before} -> ${collection.features.length} zones`,
  );
}
mkdirSync(path.dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(collection)}\n`);
console.log(
  `Wrote ${collection.features.length} airport buffers to ${path.relative(root, outPath)} (as of ${asOf})`,
);
for (const a of airports)
  console.log(`  ${a.ident} ${a.iso_country} ${a.name}`);
