// The sidebar's place search: type a town or pick one from the list, and the
// map goes there like a click would (reticle, fly-over, briefing).
import {
  findSearchPlace,
  nearestTown,
  suggestPlaces,
} from '../briefing/searchPlaces.js';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from './briefAt.js';
import { placeName } from '../briefing/places.js';
import { onLocaleChange, t } from '../i18n/index.js';

/** Characters of the typed text shown back in the note. */
const NOTE_NAME_MAX = 60;

/** The note under the box for a text that is no place, in the current language. */
function missNote(text) {
  const typed = String(text ?? '').trim();
  if (!typed) return t('Type a town or city, or click the map.');
  if (suggestPlaces(typed, 2).length > 1)
    return t('Several places match. Pick one from the list.');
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
  showPlace(win, place);
  return { place };
}

function showPlace(win, place) {
  const detail = { lat: place.lat, lon: place.lon, name: place.name };
  win.dispatchEvent(new CustomEvent(GO_TO_EVENT, { detail }));
  win.dispatchEvent(
    new CustomEvent(BRIEF_AT_EVENT, {
      detail: { lat: place.lat, lon: place.lon },
    }),
  );
}

/**
 * The rows under the box: the place's name, and the nearest town when another
 * row has the same name.
 */
function fillSuggestions(list, doc, places, pick) {
  const names = places.map(placeName);
  list.replaceChildren(
    ...places.map((place, i) => {
      const row = doc.createElement('li');
      row.id = `place-option-${i}`;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', 'false');
      const twin = names.some((name, n) => n !== i && name === names[i]);
      row.textContent = twin
        ? t('{name}, near {town}', {
            name: names[i],
            town: placeName(nearestTown(place)),
          })
        : names[i];
      // Keep the focus in the box, so leaving it does not search half a word.
      row.addEventListener('mousedown', (event) => event.preventDefault());
      row.addEventListener('click', () => pick(place));
      return row;
    }),
  );
}

/**
 * Wire the search box. Suggestions open under it while typing; picking one,
 * pressing Enter, or leaving the box after typing a name all go there. A text
 * that is not one place says so under the box and goes nowhere.
 * @param {{win: EventTarget, doc: Document, input: HTMLInputElement,
 *   list: HTMLElement, note: HTMLElement}} els
 */
export function bindPlaceSearch({ win, doc, input, list, note }) {
  // The place just gone to, until the person edits or re-enters the box. Enter
  // is followed by a `change` when the box loses focus; without this the same
  // search would brief twice (two calls to the rate-limited weather sources).
  let last = null;
  // What the note and the box show now, so a language switch can word it again.
  let missed = null;
  let shown = null;
  let offered = [];
  let active = -1;

  const mark = (next) => {
    list.children[active]?.setAttribute('aria-selected', 'false');
    active = next;
    list.children[active]?.setAttribute('aria-selected', 'true');
    list.children[active]?.scrollIntoView?.({ block: 'nearest' });
    if (active < 0) input.removeAttribute('aria-activedescendant');
    else input.setAttribute('aria-activedescendant', `place-option-${active}`);
  };
  const offer = (places) => {
    offered = places;
    fillSuggestions(list, doc, places, pick);
    list.hidden = places.length === 0;
    input.setAttribute('aria-expanded', String(!list.hidden));
    mark(-1);
  };
  const arrive = (place) => {
    last = place.id;
    note.hidden = true;
    note.textContent = '';
    input.value = placeName(place);
    shown = { place, text: input.value };
    offer([]);
  };
  function pick(place) {
    showPlace(win, place);
    arrive(place);
  }
  onLocaleChange(() => {
    if (shown && input.value === shown.text) {
      shown.text = placeName(shown.place);
      input.value = shown.text;
    }
    if (offered.length) offer(offered);
    if (!note.hidden) note.textContent = missNote(missed);
  });
  const run = () => {
    // The box still shows the place gone to: a shared name must not ask again.
    if (last && shown && input.value === shown.text) return;
    const known =
      shown && input.value === shown.text
        ? shown.place
        : findSearchPlace(input.value);
    if (known) {
      if (known.id === last) offer([]);
      else pick(known);
      return;
    }
    last = null;
    missed = input.value;
    note.textContent = missNote(missed);
    note.hidden = false;
  };
  input.addEventListener('focus', () => {
    last = null;
  });
  input.addEventListener('blur', () => offer([]));
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault(); // Enter must not submit the briefing form with stale coordinates
      if (offered[active]) pick(offered[active]);
      else run();
    } else if (event.key === 'Escape' && offered.length) {
      event.preventDefault();
      event.stopPropagation(); // the list closes first, not a card on the map
      offer([]);
    } else if (
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      offered.length
    ) {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const n = offered.length;
      mark(active < 0 ? (step > 0 ? 0 : n - 1) : (active + step + n) % n);
    }
  });
  input.addEventListener('change', () => {
    if (input.value.trim()) run();
  });
  input.addEventListener('input', () => {
    last = null;
    shown = null;
    note.hidden = true;
    offer(suggestPlaces(input.value));
  });
}
