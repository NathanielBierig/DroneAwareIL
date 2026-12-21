// Labels for GNSS interference INDICATORS. A label applies to an area and a
// time window, never to one aircraft, and never states a cause as fact.
// Design: docs/superpowers/specs/2026-11-25-gnss-classification-design.md

/** Position-cluster size that counts as an indicator (frozen before validation). */
export const CLUSTER_MIN_AIRCRAFT = 5;
const HIGH_AIRCRAFT = 10;
const HIGH_HOURS = 2;

export const LABEL_TEXT = Object.freeze({
  'spoofing-like':
    'Spoofing-like indicators: aircraft reported the same position. This shows where false positions point, not where a transmitter is.',
  'jamming-like':
    'Jamming-like indicators: many aircraft reported low position accuracy. Old transponders and avionics faults look the same, so this is the weakest label.',
  mixed:
    'Mixed indicators: low accuracy and shared reported positions both appear. One can look like the other, so this is not a diagnosis.',
  'none-in-held-data':
    'No indicators in the data we hold. This is not a clearance: the feed barely sees low altitudes.',
  'not-enough-data':
    'Not enough aircraft to say anything here. Not the same as clear.',
});

const TONE = Object.freeze({
  'spoofing-like': 'spoofing',
  'jamming-like': 'jamming',
  mixed: 'mixed',
  'none-in-held-data': 'none',
  'not-enough-data': 'thin',
});

const DISCLAIMER =
  'Interference indicators, not a diagnosis. Awareness only, not for flight decisions.';

/**
 * Confidence of a position cluster. Medium at 5 to 9 aircraft; high at 10 or
 * more seen on two or more separate hours; null below 5.
 * @param {{maxAircraft: number, hours?: number}} cluster
 */
export function clusterConfidence(cluster) {
  const n = cluster?.maxAircraft ?? 0;
  if (n < CLUSTER_MIN_AIRCRAFT) return null;
  return n >= HIGH_AIRCRAFT && (cluster.hours ?? 1) >= HIGH_HOURS
    ? 'high'
    : 'medium';
}

/**
 * @param {{enoughAircraft: boolean, accuracyFlag: boolean,
 *   cluster: {maxAircraft: number, hours?: number}}} input
 */
export function classifyArea({ enoughAircraft, accuracyFlag, cluster }) {
  const confidence = clusterConfidence(cluster);
  const spoof = confidence !== null;
  const jam = enoughAircraft && accuracyFlag;
  let label;
  if (spoof && jam) label = 'mixed';
  else if (spoof) label = 'spoofing-like';
  else if (jam) label = 'jamming-like';
  else label = enoughAircraft ? 'none-in-held-data' : 'not-enough-data';
  return {
    label,
    confidence: spoof ? confidence : null,
    tone: TONE[label],
    text: LABEL_TEXT[label],
    disclaimer: DISCLAIMER,
  };
}
