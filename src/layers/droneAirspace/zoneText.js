/**
 * The zone names and source lines that our own tools wrote (OpenAIP and
 * OurAirports zones), in the page language (issue 66). Published names
 * (BEN GURION CTR, LLP19) and the official AIP source line stay as written:
 * the AIP wording is a condition of the CAA's permission.
 */
import { isolate, msg, t } from '../../i18n/index.js';

const DATE = String.raw`(\d{4}-\d{2}-\d{2})`;

/** Names written by tools/zones (openaipZones.mjs, airportZones.mjs). */
const NAMES = new Map([
  [
    'Airspace (community data, unofficial)',
    msg('Airspace (community data, unofficial)'),
  ],
  ['Restricted area (OpenAIP)', msg('Restricted area (OpenAIP)')],
]);

const AIRPORT_BUFFER = /^(.+) airport buffer$/;

/** A zone name for display: our own generic names translated, published ones as they are. */
export function zoneNameText(name) {
  if (typeof name !== 'string') return name;
  const key = NAMES.get(name);
  if (key) return t(key);
  const airport = AIRPORT_BUFFER.exec(name);
  if (airport)
    return t('{airport} airport buffer', { airport: isolate(airport[1]) });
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
        { date: isolate(date) },
      ),
  },
  {
    pattern: new RegExp(
      String.raw`^OpenAIP \(CC BY-NC 4\.0\), community data, not an official restriction\. This area is not in the current AIP Israel ENR 5\.1 \(edition effective ${DATE}\); the official AIP at (\S+) and NOTAM decide\. As of ${DATE}\.$`,
    ),
    text: (edition, url, date) =>
      t(
        'OpenAIP (CC BY-NC 4.0), community data, not an official restriction. This area is not in the current AIP Israel ENR 5.1 (edition effective {edition}); the official AIP at {url} and NOTAM decide. As of {date}.',
        { edition: isolate(edition), url: isolate(url), date: isolate(date) },
      ),
  },
  {
    pattern: new RegExp(
      String.raw`^OurAirports \(public domain\)\. Indicative 5 km airport buffer, not an official restriction\. As of ${DATE}\.$`,
    ),
    text: (date) =>
      t(
        'OurAirports (public domain). Indicative 5 km airport buffer, not an official restriction. As of {date}.',
        { date: isolate(date) },
      ),
  },
];

/** A zone source line for display; anything not written by our tools stays as published. */
export function zoneSourceText(source) {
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
  return source;
}
