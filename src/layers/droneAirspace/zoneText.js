/**
 * The zone names and source lines that our own tools wrote (OpenAIP and
 * OurAirports zones), in the page language (issue 66). Published names
 * (BEN GURION CTR, LLP19) and the official AIP source line stay as written:
 * the AIP wording is a condition of the CAA's permission.
 */
import { isolate, msg, t } from '../../i18n/index.js';
import { editionDateFrom } from '../../data/zones/aipEdition.js';

const DATE = String.raw`(\d{4}-\d{2}-\d{2})`;

/** Names written by tools/zones (openaipZones.mjs, airportZones.mjs). */
const NAMES = new Map([
  ['Unnamed airspace', msg('Unnamed airspace')],
  ['Restricted area (OpenAIP)', msg('Restricted area (OpenAIP)')],
]);

const AIRPORT_BUFFER = /^(.+) airport buffer$/;

/** An official area as tools/zones/aipAreas.mjs names it: the type, the ID and "(AIP Israel)". */
const AIP_AREA = /^(Prohibited|Restricted) area (LL[PR]\d+) \(AIP Israel\)$/;

/**
 * A zone name for display: our own generic names translated, published ones as
 * they are. An official area gets a translated type label with its ID; its
 * published English name then stands in the source line (zoneSourceText).
 */
export function zoneNameText(name) {
  if (typeof name !== 'string') return name;
  const key = NAMES.get(name);
  if (key) return t(key);
  const [, type, id] = AIP_AREA.exec(name) ?? [];
  if (type === 'Prohibited')
    return t('Prohibited area {id} (AIP Israel)', { id });
  if (type === 'Restricted')
    return t('Restricted area {id} (AIP Israel)', { id });
  const airport = AIRPORT_BUFFER.exec(name);
  if (airport) return t('{airport} airport buffer', { airport: airport[1] });
  return name;
}

/** Source lines written by tools/zones (after "Source: "), each with the values it carries. */
const SOURCES = [
  {
    pattern: new RegExp(
      String.raw`^OpenAIP \(CC BY-NC 4\.0\), community data, not an official restriction\. As of ${DATE}\.$`,
    ),
    text: (date) =>
      t(
        'OpenAIP (CC BY-NC 4.0), community data, not an official restriction. As of {date}.',
        { date },
      ),
  },
  {
    pattern: new RegExp(
      String.raw`^OpenAIP \(CC BY-NC 4\.0\), community data, not an official restriction\. This area is not in the current AIP Israel ENR 5\.1 \(edition effective ${DATE}\); the official AIP at (\S+) and NOTAM decide\. As of ${DATE}\.$`,
    ),
    text: (edition, url, date) =>
      t(
        'OpenAIP (CC BY-NC 4.0), community data, not an official restriction. This area is not in the current AIP Israel ENR 5.1 (edition effective {edition}); the official AIP at {url} and NOTAM decide. As of {date}.',
        { edition, url, date },
      ),
  },
  {
    pattern: new RegExp(
      String.raw`^OurAirports \(public domain\)\. Indicative 5 km airport buffer, not an official restriction\. As of ${DATE}\.$`,
    ),
    text: (date) =>
      t(
        'OurAirports (public domain). Indicative 5 km airport buffer, not an official restriction. As of {date}.',
        { date },
      ),
  },
];

/**
 * The short AIP line of an official zone's popup: the edition, that it is a
 * snapshot, and "Consult NOTAM" (conditions of the CAA's permission). The
 * edition is read from the zone's own source line, so it always names the data
 * on the map. Null for every other zone.
 */
export function aipSnapshotLine(row) {
  if (row.typeCode !== 'C') return null;
  const amendment = /\bAMDT\s*\d[\d/]*/i.exec(row.agency ?? '')?.[0];
  if (amendment)
    return t('AIP snapshot, {amendment}. Consult NOTAM.', { amendment });
  // The tools allow an edition without an amendment number.
  const date = editionDateFrom(row.agency);
  return date
    ? t('AIP snapshot, effective {date}. Consult NOTAM.', { date })
    : t('AIP snapshot. Consult NOTAM.');
}

/**
 * A zone source line for display; anything not written by our tools stays as
 * published. Given the zone's name too, an official line starts with the
 * published English name wherever the title shows a translated one.
 */
export function zoneSourceText(source, name) {
  if (typeof source !== 'string') return source;
  const body = source.replace(/^Source: /, '');
  for (const { pattern, text } of SOURCES) {
    const match = pattern.exec(body);
    if (!match) continue;
    const translated = text(...match.slice(1));
    return body === source
      ? translated
      : t('Source: {value}', { value: translated });
  }
  if (AIP_AREA.test(name ?? '') && zoneNameText(name) !== name)
    return isolate(`${name} · ${source}`);
  return source;
}
