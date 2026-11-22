// Aircraft selector helpers. The radio chips themselves are static markup in
// briefing.html (the UI-kit scan forbids hand-built controls in script);
// chips.test.mjs keeps that markup in step with the profile data.
import { DEFAULT_AIRCRAFT_ID, profileById } from './profiles.js';

/** A known class id, or the default for anything else. */
export function normalizeAircraftId(value) {
  return profileById(value) ? value : DEFAULT_AIRCRAFT_ID;
}
