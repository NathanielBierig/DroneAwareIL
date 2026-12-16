// Put one AIP Israel edition into the zone collection. Pure: no files, no network.
//
// Used two ways:
//   - by build-region-zones.mjs, on a fresh build (airports + OpenAIP + AIP);
//   - by aip-auto.mjs, on the zone file the repo already ships, when a newer
//     edition comes out (issue 54). A GitHub runner has no OpenAIP data (it
//     needs a key), so it cannot rebuild from scratch: it swaps the AIP part
//     only and leaves the rest as it is.
//
// OpenAIP red shapes that match an AIP area (overlap 0.5 or more) are dropped:
// the AIP area replaces them. OpenAIP shapes in Israel and Palestine that the
// AIP does not list turn orange and say why (owner decision 2026-11-29). An
// OpenAIP shape replaced by an earlier edition is no longer in the file, so a
// splice cannot bring it back if a later edition drops that area; a full local
// rebuild (build-region-zones.mjs with OpenAIP data) can.
import { outerRings, overlapRatio } from './overlap.mjs';

export const AIP_URL = 'https://www.gov.il/en/pages/electronic-aip';
const AIP_SOURCE = /; AIP Israel ENR 5\.1, Civil Aviation Authority of Israel, effective \d{4}-\d{2}-\d{2}/g;
export const AIP_LICENCE = `AIP Israel areas used with the written permission of the Civil Aviation Authority of Israel (2026-11-29); latest official information: ${AIP_URL}`;
const NOT_IN_AIP = /not in the current AIP Israel ENR 5\.1/;

const isOpenAip = (f) => /OpenAIP/.test(f.properties?.NAME ?? '');
/** An OpenAIP shape the AIP may replace: still red, or turned orange by an earlier edition. */
const isAipCandidate = (f) =>
  isOpenAip(f) &&
  (f.properties.TYPE_CODE === 'C' ||
    (f.properties.TYPE_CODE === 'U' && NOT_IN_AIP.test(f.properties.CONT_AGENT ?? '')));

const demotedText = (asOf, effectiveDate) =>
  `Source: OpenAIP (CC BY-NC 4.0), community data, not an official restriction. This area is not in the current AIP Israel ENR 5.1 (edition effective ${effectiveDate}); the official AIP at ${AIP_URL} and NOTAM decide. As of ${asOf ?? 'an earlier date'}.`;

/**
 * Replace the AIP part of `collection` with `aipFeaturesList`. Mutates and
 * returns `collection`.
 * @param {{features: object[], source?: string, licence?: string, aip?: object}} collection
 * @param {object[]} aipFeaturesList From aipFeatures() in aipAreas.mjs.
 * @param {{effectiveDate: string, amendment: string|null}} meta
 */
export function applyAipEdition(collection, aipFeaturesList, meta) {
  const previous = collection.aip;
  collection.features = collection.features.filter((f) => !f.properties?.AIP_ID);
  const before = collection.features.length;
  const aipRings = aipFeaturesList.map((f) => outerRings(f.geometry));
  let replaced = 0;
  let kept = 0;
  collection.features = collection.features.filter((f) => {
    if (!isAipCandidate(f)) return true;
    if (aipRings.some((a) => overlapRatio(a, outerRings(f.geometry)) >= 0.5)) {
      replaced += 1;
      return false;
    }
    kept += 1;
    return true;
  });
  let demoted = 0;
  for (const f of collection.features) {
    if (!isAipCandidate(f) || !['IL', 'PS'].includes(f.properties.STATE)) continue;
    const asOf = /As of (\d{4}-\d{2}-\d{2})/.exec(String(f.properties.CONT_AGENT))?.[1];
    f.properties.TYPE_CODE = 'U';
    f.properties.CONT_AGENT = demotedText(asOf, meta.effectiveDate);
    demoted += 1;
  }
  collection.features.push(...aipFeaturesList);
  const strip = (text) => String(text ?? '').replace(AIP_SOURCE, '').split(`; ${AIP_LICENCE}`).join('');
  collection.source = `${strip(collection.source)}; AIP Israel ENR 5.1, Civil Aviation Authority of Israel, effective ${meta.effectiveDate}`;
  collection.licence = `${strip(collection.licence)}; ${AIP_LICENCE}`;
  collection.aip = {
    effectiveDate: meta.effectiveDate,
    amendment: meta.amendment,
    areas: aipFeaturesList.length,
    // Over all editions so far: a splice adds to what the first build replaced.
    replacedOpenAip: (previous?.replacedOpenAip ?? 0) + replaced,
    openAipKept: kept,
    openAipDemotedToUnconfirmed: demoted,
  };
  return { collection, replaced, kept, demoted, before };
}

/** What an area's entry in the zone file says, for comparing two editions. */
const fingerprint = (f) => {
  const { CONT_AGENT, ...rest } = f.properties;
  return JSON.stringify([rest, f.geometry]);
};

/**
 * The AIP areas added, removed and changed between two zone files: ids only,
 * never the AIP's own text.
 * @returns {{added: string[], removed: string[], changed: string[]}}
 */
export function aipChanges(oldFeatures, newFeatures) {
  const byId = (list) => new Map(list.filter((f) => f.properties?.AIP_ID).map((f) => [f.properties.AIP_ID, f]));
  const before = byId(oldFeatures);
  const after = byId(newFeatures);
  const sort = (ids) => [...ids].sort();
  return {
    added: sort([...after.keys()].filter((id) => !before.has(id))),
    removed: sort([...before.keys()].filter((id) => !after.has(id))),
    changed: sort(
      [...after.keys()].filter((id) => before.has(id) && fingerprint(before.get(id)) !== fingerprint(after.get(id))),
    ),
  };
}
