// Brief a clicked spot: the map announces where a click landed, and this puts
// those coordinates into the sidebar's form and runs it. The briefing code
// itself decides what has no data (for example far from any weather station).

export const BRIEF_AT_EVENT = 'region:brief-at';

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

export const BRIEF_RENDERED_EVENT = 'briefing:rendered';

/**
 * After a click on the map, scroll the sidebar to the new result once it has
 * been drawn, so the person sees the answer for the spot they clicked. Other
 * briefings (the Brief button, the first one on load) do not scroll.
 * @param {EventTarget} win window-like event target
 * @param {() => {scrollIntoView?: Function}|null} resultEl
 */
export function scrollResultAfterMapClick(win, resultEl) {
  let pending = false;
  win.addEventListener(BRIEF_AT_EVENT, () => {
    pending = true;
  });
  win.addEventListener(BRIEF_RENDERED_EVENT, () => {
    if (!pending) return;
    pending = false;
    resultEl()?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  });
}
