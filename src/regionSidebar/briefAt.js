// Brief a clicked spot: the map announces where a click landed, and this puts
// those coordinates into the sidebar's form and runs it. The briefing code
// itself decides what has no data (for example far from any weather station).

export const BRIEF_AT_EVENT = 'region:brief-at';
/**
 * A place picked in the search box: the map draws the click reticle there and
 * flies over it. The briefing itself is asked for with BRIEF_AT_EVENT, as for a
 * click on the map.
 */
export const GO_TO_EVENT = 'region:go-to';
/**
 * The spot the conditions card is now for, or null when the form names none.
 * The map marker and the Share button follow it; the map itself does not move.
 */
export const BRIEF_SPOT_EVENT = 'region:brief-spot';

/**
 * The briefing form was sent. Only a person pressing Brief (or Enter) gives the
 * submit a `submitter`; code (first load, a language switch, a map click) does
 * not, and must not move the map.
 * @param {EventTarget|undefined} win
 * @param {object|null|undefined} submitter
 * @param {{lat: number, lon: number}} spot
 */
export function goToAskedSpot(win, submitter, { lat, lon }) {
  if (!submitter) return;
  win?.dispatchEvent(new CustomEvent(GO_TO_EVENT, { detail: { lat, lon } }));
}

/**
 * Say which spot the form names, for a brief that is starting. Nothing is said
 * while it is still the place the page opened with and nothing else was asked:
 * a first visit has no spot of its own to share. Pressing Brief is asking.
 * @param {() => ({lat: number, lon: number}|null)} readSpot
 * @param {() => boolean} isOpeningPlace
 */
export function briefSpotAnnouncer(readSpot, isOpeningPlace) {
  let asked = false;
  return (win, byPerson = false) => {
    asked ||= byPerson || !isOpeningPlace();
    if (!asked) return;
    win?.dispatchEvent(
      new CustomEvent(BRIEF_SPOT_EVENT, { detail: readSpot() }),
    );
  };
}

/**
 * @param {{place: HTMLSelectElement, lat: HTMLInputElement, lon: HTMLInputElement,
 *   form: HTMLFormElement}} els The sidebar's controls.
 * @param {{lat: number, lon: number}|null} spot
 */
export function applyBriefAt(els, spot) {
  if (!spot || !Number.isFinite(spot.lat) || !Number.isFinite(spot.lon)) return;
  els.place.value = 'custom';
  // The briefing form shows its coordinate fields when the list says custom.
  els.place.dispatchEvent(new Event('change'));
  els.lat.value = spot.lat.toFixed(4);
  els.lon.value = spot.lon.toFixed(4);
  els.form.requestSubmit();
}

/**
 * Show the "click anywhere" hint until the first map click or its close
 * button. Hidden through the `hidden` attribute, so a stylesheet cannot
 * accidentally keep it on screen.
 * @param {EventTarget} win window-like event target
 * @param {{hidden: boolean, querySelector?: Function}|null} hint
 * @param {{addEventListener: Function}|null} [closeButton]
 */
export function hideHintOnFirstClick(win, hint, closeButton = null) {
  if (!hint) return;
  const hide = () => {
    hint.hidden = true;
    win.removeEventListener(BRIEF_AT_EVENT, hide);
  };
  win.addEventListener(BRIEF_AT_EVENT, hide);
  closeButton?.addEventListener('click', hide);
}

export const BRIEF_RENDERED_EVENT = 'briefing:rendered';

/**
 * After a click on the map, a place search or the Brief button, scroll the
 * sidebar to the new result once it has been drawn, so the person sees the
 * answer for the spot they asked about. Other briefings (the first one on load,
 * a language switch) do not scroll.
 * @param {EventTarget} win window-like event target
 * @param {() => {scrollIntoView?: Function}|null} resultEl
 */
export function scrollResultAfterMapClick(win, resultEl) {
  let pending = false;
  const arm = () => {
    pending = true;
  };
  win.addEventListener(BRIEF_AT_EVENT, arm);
  win.addEventListener(GO_TO_EVENT, arm);
  win.addEventListener(BRIEF_RENDERED_EVENT, () => {
    if (!pending) return;
    pending = false;
    resultEl()?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  });
}
