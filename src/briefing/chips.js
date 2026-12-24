// Aircraft selector helpers. The radio chips themselves are static markup in
// briefing.html (the UI-kit scan forbids hand-built controls in script);
// chips.test.mjs keeps that markup in step with the profile data.
import { t } from '../i18n/index.js';
import { DEFAULT_AIRCRAFT_ID, profileById } from './profiles.js';
import { escapeHtml } from './render.js';

/** A known class id, or the default for anything else. */
export function normalizeAircraftId(value) {
  return profileById(value) ? value : DEFAULT_AIRCRAFT_ID;
}

/**
 * The `<option>` markup for the planned-altitude list of an aircraft class,
 * with the class default selected. Unknown classes get the default class.
 */
export function altitudeOptionsHtml(aircraftId) {
  const profile = profileById(aircraftId) ?? profileById(DEFAULT_AIRCRAFT_ID);
  return profile.altitudesM
    .map(
      (m) =>
        `<option value="${m}"${m === profile.defaultAltitudeM ? ' selected' : ''}>${escapeHtml(t('{height} m', { height: m }))}</option>`,
    )
    .join('');
}
