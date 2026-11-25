import { t } from '../i18n/index.js';
import { replayLabel } from '../layers/gnss/replay.js';

/**
 * The map banner that says a recorded day is on screen, so replayed cells can
 * never be read as live. The element is static markup in index.html
 * (#replay-banner); this module only fills three spans and shows or hides it.
 */

/** The words of the banner for a replay state, or null when there is nothing to say. */
export function replayBannerParts(state) {
  const when = state ? replayLabel(state.day, state.hour) : null;
  if (!when) return null;
  return {
    tag: t('REPLAY'),
    when,
    note: t('Recorded data, not live. Source: adsb.lol history (ODbL).'),
  };
}

/**
 * Keep a banner element in step with a layer's replay state. Returns a
 * function that stops listening. Missing element or layer: does nothing.
 */
export function bindReplayBanner(layer, banner) {
  if (!banner || typeof layer?.onReplayChange !== 'function') return () => {};
  const tag = banner.querySelector('.replay-banner-tag');
  const when = banner.querySelector('.replay-banner-when');
  const note = banner.querySelector('.replay-banner-note');
  const apply = (state) => {
    const parts = replayBannerParts(state);
    if (tag) tag.textContent = parts?.tag ?? '';
    if (when) when.textContent = parts?.when ?? '';
    if (note) note.textContent = parts?.note ?? '';
    banner.hidden = !parts;
  };
  apply(null);
  return layer.onReplayChange(apply);
}
