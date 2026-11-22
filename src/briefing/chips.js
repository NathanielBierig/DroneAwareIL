// The Aircraft selector: a radio group styled as chips. Pure: returns a string.
// Radios sharing one name give arrow-key movement and a screen-reader group for free.
import { escapeHtml } from './render.js';
import {
  AIRCRAFT_PROFILES,
  DEFAULT_AIRCRAFT_ID,
  profileById,
} from './profiles.js';

/** A known class id, or the default for anything else. */
export function normalizeAircraftId(value) {
  return profileById(value) ? value : DEFAULT_AIRCRAFT_ID;
}

/** Chips markup with `selectedId` checked (the default if it is unknown). */
export function aircraftChipsHtml(selectedId) {
  const selected = normalizeAircraftId(selectedId);
  const chips = AIRCRAFT_PROFILES.map(
    (p) =>
      `<label class="chip"><input type="radio" name="aircraft" value="${escapeHtml(p.id)}"${p.id === selected ? ' checked' : ''} /><span>${escapeHtml(p.name)}</span></label>`,
  ).join('');
  return `<legend>Aircraft</legend><div class="chip-row" role="radiogroup" aria-label="Aircraft class">${chips}</div>`;
}
