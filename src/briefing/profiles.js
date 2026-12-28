// Aircraft classes for the Go/No-Go briefing. Civil aircraft only.
//
// The limits are this project's own illustrative numbers. They are derived
// from published manufacturer wind ratings (docs/sources.md, read 2026-11-22)
// at roughly 60% of the rating for CAUTION and 85 to 100% for NO-GO. They are
// not manufacturer or regulatory limits, and the page says so. A class is a
// rule set, not a model: it knows nothing about the individual aircraft.
//
// `altitudesM` are the planned altitudes (metres above ground) offered for the
// class, spread to match what the class really flies. They are my estimates of
// typical operating heights, not legal limits. The wind data reaches about
// 3,140 m, so none goes past 3,000 m.
//
// `gnssHigh` is how bad high GNSS interference is for the class: an aircraft
// that can fly manually without GNSS (consumer FPV) is only a CAUTION; ones
// that rely on GNSS for position hold, return-to-home or an autopilot are NO-GO.
//
// `rain` is how bad rain now is for the class. Of the makers in
// docs/AIRCRAFT-LIMITS-RESEARCH.md only two publish any rain resistance (the
// Matrice and eBee lines). CAUTION for the large classes is the owner's choice (2026-12-28).

import { msg } from './i18nText.js';

const profile = (fields) => Object.freeze(fields);

export const AIRCRAFT_PROFILES = Object.freeze([
  profile({
    id: 'fpv',
    altitudesM: Object.freeze([30, 60, 120]),
    defaultAltitudeM: 60,
    name: msg('FPV'),
    windCautionKt: 12,
    windNoGoKt: 18,
    gustCautionKt: 15,
    gustNoGoKt: 20,
    rain: 'no-go',
    gnssHigh: 'caution',
    gnssNote: msg(
      'Can fly manually without GNSS, so high interference is a caution, not a stop.',
    ),
  }),
  profile({
    id: 'small-quad',
    altitudesM: Object.freeze([60, 120, 180]),
    defaultAltitudeM: 120,
    name: msg('Small quad'),
    windCautionKt: 14,
    windNoGoKt: 20,
    gustCautionKt: 17,
    gustNoGoKt: 23,
    rain: 'no-go',
    gnssHigh: 'no-go',
    gnssNote: msg(
      'Position hold and return-to-home depend on GNSS, so high interference is NO-GO.',
    ),
  }),
  profile({
    id: 'large-multirotor',
    altitudesM: Object.freeze([120, 250, 500]),
    defaultAltitudeM: 120,
    name: msg('Large multirotor'),
    windCautionKt: 14,
    windNoGoKt: 22,
    gustCautionKt: 17,
    gustNoGoKt: 23,
    rain: 'caution',
    gnssHigh: 'no-go',
    gnssNote: msg('Navigation depends on GNSS, so high interference is NO-GO.'),
  }),
  profile({
    id: 'small-fixed-wing',
    altitudesM: Object.freeze([120, 300, 600, 1000]),
    defaultAltitudeM: 300,
    name: msg('Small fixed-wing'),
    windCautionKt: 15,
    windNoGoKt: 22,
    gustCautionKt: 18,
    gustNoGoKt: 24,
    rain: 'no-go',
    gnssHigh: 'no-go',
    gnssNote: msg(
      'The autopilot depends on GNSS, so high interference is NO-GO.',
    ),
  }),
  profile({
    id: 'large-uav',
    altitudesM: Object.freeze([300, 1000, 2000, 3000]),
    defaultAltitudeM: 1000,
    name: msg('Large UAV'),
    windCautionKt: 14,
    windNoGoKt: 21,
    gustCautionKt: 17,
    gustNoGoKt: 24,
    rain: 'caution',
    gnssHigh: 'no-go',
    gnssNote: msg(
      'The autopilot depends on GNSS, so high interference is NO-GO. Launch and landing limits are lower than these cruise limits.',
    ),
  }),
]);

export const DEFAULT_AIRCRAFT_ID = 'small-quad';

const BY_ID = new Map(AIRCRAFT_PROFILES.map((p) => [p.id, p]));

/** The profile for an id, or null for an unknown or missing id. */
export function profileById(id) {
  return typeof id === 'string' ? (BY_ID.get(id) ?? null) : null;
}
