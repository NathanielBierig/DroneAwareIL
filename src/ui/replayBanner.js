import { onLocaleChange, t } from '../i18n/index.js';
import { replayLabel } from '../layers/gnss/replay.js';
import { recordedRanges } from '../layers/gnss/recentDays.js';
import {
  featuredDateText,
  recentDateText,
} from '../layers/gnss/recentDayText.js';
import { BANNER_SPACE_EVENT } from './sideCards.js';

/**
 * The map banner that says a recorded day is on screen, so replayed cells can
 * never be read as live. The element is static markup in index.html
 * (#replay-banner); this module only fills three spans and shows or hides it.
 */

/** The words of the banner for a replay state, or null when there is nothing to say. */
export function replayBannerParts(state) {
  if (state?.local) return recentBannerParts(state);
  const when = state ? replayLabel(state.day, state.hour) : null;
  if (!when) return null;
  return {
    tag: t('REPLAY'),
    when: t('{date}, {time} UTC', {
      date: featuredDateText(state.day),
      time: `${String(state.hour).padStart(2, '0')}:00`,
    }),
    note: t('Recorded data, not live. Source: adsb.lol history (ODbL).'),
  };
}

/** An earlier day in Israel time: says which hours are missing. */
function recentBannerParts({ day, hour, recorded, total }) {
  const note = [t('Recorded by this site from adsb.lol (ODbL), not live.')];
  if (!recorded.includes(hour))
    note.push(t('No record for this hour. Not the same as clear.'));
  else if (recorded.length < total)
    note.push(
      t('Only {ranges} is recorded; the other hours have no data.', {
        ranges: recordedRanges(recorded),
      }),
    );
  return {
    tag: t('REPLAY'),
    when: t('{date}, {time} Israel time', {
      date: recentDateText(day),
      time: `${String(hour).padStart(2, '0')}:00`,
    }),
    note: note.join(' '),
  };
}

/**
 * Publish where the banner ends as `--replay-banner-space` on the page, so the
 * popups can start under it (side-dock.css). The banner wraps to a different
 * height by width and by language, so it is measured. Returns a stop function.
 */
function reserveBannerSpace(banner) {
  const doc = banner.ownerDocument;
  const view = doc?.defaultView;
  if (!view?.ResizeObserver) return () => {};
  const style = doc.documentElement.style;
  const measure = () => {
    const bottom = banner.hidden ? 0 : banner.getBoundingClientRect().bottom;
    if (bottom > 0)
      style.setProperty('--replay-banner-space', `${Math.ceil(bottom) + 8}px`);
    else style.removeProperty('--replay-banner-space');
    // The popups moved with it, so they check the clicked point again.
    doc.dispatchEvent?.(new view.Event(BANNER_SPACE_EVENT));
  };
  // Size changes: showing, hiding, new words, a narrower window.
  const observer = new view.ResizeObserver(measure);
  observer.observe(banner);
  // The phone and desktop layouts place it differently.
  view.addEventListener('resize', measure);
  return () => {
    observer.disconnect();
    view.removeEventListener('resize', measure);
    style.removeProperty('--replay-banner-space');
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
  const release = reserveBannerSpace(banner);
  let shown = null;
  const stop = layer.onReplayChange((state) => {
    shown = state;
    apply(state);
  });
  // The words are set here, so a language change has to set them again.
  const offLocale = onLocaleChange(() => apply(shown));
  return () => {
    release();
    stop();
    offLocale();
  };
}

/**
 * Show the conditions card's one-line note (#replay-card-note in index.html)
 * while a recorded day is on the map: the card itself always reads live data.
 * Returns a function that stops listening. Missing element or layer: does
 * nothing.
 */
export function bindReplayCardNote(layer, note) {
  if (!note || typeof layer?.onReplayChange !== 'function') return () => {};
  const apply = (state) => {
    note.hidden = !state;
  };
  apply(layer.getReplayState?.() ?? null);
  return layer.onReplayChange(apply);
}
