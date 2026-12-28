// The sidebar's place search: type a town or pick one from the list, and the
// map goes there like a click would (reticle, fly-over, briefing).
import { SEARCH_PLACES, findSearchPlace } from '../briefing/searchPlaces.js';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from './briefAt.js';
import { placeName } from '../briefing/places.js';
import { onLocaleChange, t } from '../i18n/index.js';

/** Fill a <datalist> with the searchable places. */
export function fillPlaceList(datalist, doc) {
  datalist.replaceChildren(
    ...SEARCH_PLACES.map((place) => {
      const option = doc.createElement('option');
      option.value = placeName(place);
      return option;
    }),
  );
}

/** Characters of the typed text shown back in the note. */
const NOTE_NAME_MAX = 60;

/** The note under the box for a text that is no place, in the current language. */
function missNote(text) {
  const typed = String(text ?? '').trim();
  if (!typed) return t('Type a town or city, or click the map.');
  // By character, not code unit, so a cut never splits an emoji.
  const chars = Array.from(typed);
  const name =
    chars.length > NOTE_NAME_MAX
      ? `${chars.slice(0, NOTE_NAME_MAX).join('')}…`
      : typed;
  return t(
    'No place called "{name}" in the list. Pick one from the list, or click the map.',
    { name },
  );
}

/**
 * Go to the place a text means. The map is told first (reticle and fly-over),
 * then the briefing, the same as a click on the map.
 * @param {EventTarget} win window-like event target
 * @param {string} text
 * @returns {{place: object}|{error: string}}
 */
export function goToPlace(win, text) {
  const place = findSearchPlace(text);
  if (!place) return { error: missNote(text) };
  const detail = { lat: place.lat, lon: place.lon, name: place.name };
  win.dispatchEvent(new CustomEvent(GO_TO_EVENT, { detail }));
  win.dispatchEvent(
    new CustomEvent(BRIEF_AT_EVENT, {
      detail: { lat: place.lat, lon: place.lon },
    }),
  );
  return { place };
}

/**
 * Wire the search box. Picking from the list, pressing Enter, or leaving the
 * box after typing a name all go there; a text that is not a place says so
 * under the box and goes nowhere.
 * @param {{win: EventTarget, doc: Document, input: HTMLInputElement,
 *   list: HTMLDataListElement, note: HTMLElement}} els
 */
export function bindPlaceSearch({ win, doc, input, list, note }) {
  fillPlaceList(list, doc);
  // The place just gone to, until the person edits or re-enters the box. Enter
  // is followed by a `change` when the box loses focus; without this the same
  // search would brief twice (two calls to the rate-limited weather sources).
  let last = null;
  // What the note and the box show now, so a language switch can word it again.
  let missed = null;
  let shown = null;
  onLocaleChange(() => {
    fillPlaceList(list, doc);
    if (shown && input.value === shown.text) {
      shown.text = placeName(shown.place);
      input.value = shown.text;
    }
    if (!note.hidden) note.textContent = missNote(missed);
  });
  const run = () => {
    const known = findSearchPlace(input.value);
    if (known && known.id === last) return;
    const result = goToPlace(win, input.value);
    last = result.place?.id ?? null;
    note.hidden = !result.error;
    note.textContent = result.error ?? '';
    if (result.error) missed = input.value;
    if (result.place) {
      input.value = placeName(result.place);
      shown = { place: result.place, text: input.value };
    }
  };
  input.addEventListener('focus', () => {
    last = null;
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault(); // Enter must not submit the briefing form with stale coordinates
    run();
  });
  input.addEventListener('change', () => {
    if (input.value.trim()) run();
  });
  // Choosing an entry from the list fires `input` with no typing behind it.
  input.addEventListener('input', (event) => {
    const typing =
      event.inputType && event.inputType !== 'insertReplacementText';
    if (typing) last = null;
    if (!typing && findSearchPlace(input.value)) run();
    else if (note.hidden === false) note.hidden = true;
  });
}
