import { t } from '../i18n/index.js';
import { replayLabel } from '../layers/gnss/replay.js';
import { recordedRanges } from '../layers/gnss/recentDays.js';
import {
  featuredDateText,
  recentDateText,
} from '../layers/gnss/recentDayText.js';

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
