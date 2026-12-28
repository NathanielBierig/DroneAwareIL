import { isolate, onLocaleChange, t } from '../i18n/index.js';
import { recentDayPicks, recordedRanges } from '../layers/gnss/recentDays.js';
import {
  featuredDateText,
  recentDateText,
} from '../layers/gnss/recentDayText.js';

/**
 * "Replay a recorded day" in the side menu (ticket 19): a button in the side
 * dock's edge strip, under the layers button, opens the same choice as the
 * GNSS layer's key row (Live, then each recorded day). It drives the layer
 * through its public replay calls, so the key row, the banner and this menu
 * always agree. The quick picks for earlier days (issue 38) are offered here only;
 * the key row shows one while it is replayed. Picking a day while the GNSS
 * layer is off turns it on first.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A small clock-with-arrow icon, drawn inline (no icon font needed). */
function historyIcon(doc) {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG_NS, 'path');
  path.setAttribute(
    'd',
    'M13 3a9 9 0 0 0-9 9H1l3.9 3.9L8.8 12H6a7 7 0 1 1 2.05 4.95l-1.41 1.41A9 9 0 1 0 13 3zm-1 5v5l4.25 2.52.77-1.28-3.52-2.09V8z',
  );
  path.setAttribute('fill', 'currentColor');
  svg.appendChild(path);
  return svg;
}

/** The choices of the menu for a replay state: Live first, then each day. */
export function replayMenuOptions(days, state) {
  return [
    {
      id: 'live',
      day: null,
      label: t('Live', { context: 'GNSS replay source' }),
      title: t('Live data from the public feed'),
      active: !state,
    },
    ...(Array.isArray(days) ? days : []).map((entry) => ({
      id: entry.day,
      day: entry.day,
      // The date and why the day is here ("16 Oct 2023 · spoofing reported").
      label: entry.reason
        ? `${featuredDateText(entry.day)} · ${t(entry.reason)}`
        : featuredDateText(entry.day),
      title:
        entry.kind === 'report'
          ? t(
              'Recorded day with a dated crew report (FIR-level, not a measurement of one spot)',
            )
          : t('Recorded comparison day, no documented event in our set'),
      active: state?.day === entry.day,
    })),
  ];
}

/**
 * The quick picks (issue 38), in this menu only. `recent` is the server's answer, or null while
 * it has not been read: then a pick says nothing about its record. Once read, a day the server
 * holds nothing for is no pick: `recentGapText` names it in one line instead.
 */
export function recentMenuOptions(nowMs, recent, state) {
  const names = [t('Yesterday'), t('2 days ago'), t('3 days ago')];
  const picks = recentDayPicks(nowMs, recent).filter(
    ({ hours }) => !recent || hours.length > 0,
  );
  return picks.map(({ back, day, hours, total }) => {
    const date = recentDateText(day);
    const held = !recent
      ? ''
      : hours.length < total
        ? `${t('{count} of {total} hours', { count: hours.length, total })} (${isolate(recordedRanges(hours))})`
        : t('full day');
    return {
      id: `recent-${back}`,
      day,
      recent: true,
      date,
      label: [names[back - 1], date, held].filter(Boolean).join(' · '),
      title: t('A whole day in Israel time, as far as this site recorded it'),
      active: state?.day === day,
    };
  });
}

/**
 * One line for the recent days the server holds nothing for, never worded as clear; '' when
 * there are none, or while the server has not been read.
 */
export function recentGapText(nowMs, recent) {
  if (!recent) return '';
  const days = recentDayPicks(nowMs, recent)
    .filter(({ hours }) => hours.length === 0)
    .map(({ day }) => recentDateText(day));
  return days.length
    ? t('No record for {days}. No record does not mean it was clear.', {
        days: days.join(', '),
      })
    : '';
}

/**
 * Put the replay menu on the page and keep it in step with the layer.
 * Returns a function that removes it. Missing document or layer: does nothing.
 * @param {{
 *   layer: {setReplay: Function, clearReplay: Function, onReplayChange: Function, getReplayState?: Function},
 *   days: Array<{day: string, label: string, kind?: string}>,
 *   ensureLayerOn?: () => Promise<unknown> | unknown,
 *   loadRecent?: (() => Promise<{days: object}>) | null,
 *   now?: () => number,
 *   document?: Document,
 * }} options
 */
export function bindReplayMenu({
  layer,
  days,
  ensureLayerOn = () => {},
  loadRecent = null,
  now = () => Date.now(),
  document: doc = globalThis.document,
}) {
  if (!doc?.body || typeof layer?.onReplayChange !== 'function')
    return () => {};
  if (!Array.isArray(days) || days.length === 0) return () => {};

  let state = layer.getReplayState?.() ?? null;
  let busyDay = null;
  let failed = false;
  // The server's held hours, and what to say when a pick has none.
  let recent = null;
  let note = '';

  const button = doc.createElement('button');
  button.type = 'button';
  button.id = 'side-replay-button';
  button.className = 'side-replay-button';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'side-replay-menu');
  button.appendChild(historyIcon(doc));
  // Shown only in the phone bar, under the icon (issue 64).
  const barLabel = doc.createElement('span');
  barLabel.className = 'side-bar-label';
  barLabel.setAttribute('aria-hidden', 'true');
  button.appendChild(barLabel);

  const menu = doc.createElement('div');
  menu.id = 'side-replay-menu';
  menu.className = 'side-replay-menu';
  menu.setAttribute('role', 'group');
  menu.hidden = true;

  const heading = doc.createElement('p');
  heading.className = 'side-replay-heading';
  const list = doc.createElement('div');
  list.className = 'side-replay-options';
  const gap = doc.createElement('p');
  gap.className = 'side-replay-gap';
  const status = doc.createElement('p');
  status.className = 'side-replay-status';
  status.setAttribute('role', 'status');
  menu.append(heading, list, gap, status);

  // The phone's one-tap language toggle switches in place: relabel.
  function label() {
    button.setAttribute('aria-label', t('Replay a recorded day'));
    button.title = t('Replay a recorded day');
    barLabel.textContent = t('History');
    menu.setAttribute('aria-label', t('Live data or a recorded day'));
    heading.textContent = t('Replay a recorded day');
  }

  function render() {
    button.classList.toggle('is-replaying', Boolean(state));
    // The bottom time bar shows only while a recorded day is on screen.
    doc.body.classList.toggle('gnss-replaying', Boolean(state));
    const [live, ...recorded] = replayMenuOptions(days, state);
    const picks = loadRecent ? recentMenuOptions(now(), recent, state) : [];
    list.replaceChildren(
      ...[live, ...picks, ...recorded].map((option) => {
        const item = doc.createElement('button');
        item.type = 'button';
        item.className = 'side-replay-option';
        item.dataset.day = option.id;
        item.textContent = option.label;
        item.title = option.title;
        item.setAttribute('aria-pressed', String(option.active));
        if (busyDay && busyDay === option.day)
          item.setAttribute('aria-busy', 'true');
        item.addEventListener('click', () =>
          option.recent ? pickRecent(option) : pick(option.day),
        );
        return item;
      }),
    );
    gap.textContent = loadRecent ? recentGapText(now(), recent) : '';
    gap.hidden = !gap.textContent;
    status.textContent = busyDay
      ? t('Loading the recorded day…')
      : failed
        ? t('The recorded day could not be loaded. Live data is shown.')
        : note;
    status.hidden = !status.textContent;
  }

  function setOpen(open) {
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.classList.toggle('is-open', open);
    if (!open) return;
    note = '';
    render();
    if (loadRecent) void readRecent().then(render);
  }

  async function readRecent() {
    try {
      recent = await loadRecent();
    } catch {
      recent = null;
    }
    return recent;
  }

  async function pickRecent(option) {
    failed = false;
    note = '';
    busyDay = option.day;
    render();
    const read = await readRecent();
    if (busyDay !== option.day) return;
    // Never call a day empty when the server could not be asked.
    const held = read
      ? recentDayPicks(now(), read).find((p) => p.day === option.day)
      : null;
    if (!held?.hours.length) {
      busyDay = null;
      note = read
        ? t(
            'No record for {date}. This site has no history for that day. No record does not mean it was clear.',
            { date: option.date },
          )
        : t('The recorded days could not be read. Try again.');
      render();
      return;
    }
    await pick(option.day);
  }

  async function pick(day) {
    failed = false;
    note = '';
    if (day === null) {
      busyDay = null;
      render();
      await layer.clearReplay();
      return;
    }
    busyDay = day;
    render();
    try {
      await ensureLayerOn();
      const ok = await layer.setReplay({ day });
      if (busyDay === day) {
        busyDay = null;
        failed = ok === false;
      }
    } catch {
      busyDay = null;
      failed = true;
    }
    render();
    if (!failed) setOpen(false);
  }

  const onButton = () => setOpen(menu.hidden);
  const onKey = (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && !menu.hidden) {
      // An open dialog closes first.
      if (doc.querySelector('dialog[open]')) return;
      // Taken: the map's popups stay for the next press (issue 91).
      event.preventDefault();
      setOpen(false);
      button.focus();
    }
  };
  const onOutside = (event) => {
    if (menu.hidden) return;
    if (menu.contains(event.target) || button.contains(event.target)) return;
    setOpen(false);
  };
  button.addEventListener('click', onButton);
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('pointerdown', onOutside, true);

  const stop = layer.onReplayChange((next) => {
    state = next ?? null;
    render();
  });
  label();
  render();
  const offLocale = onLocaleChange?.(() => {
    label();
    render();
  });
  doc.body.append(button, menu);

  return () => {
    stop?.();
    offLocale?.();
    doc.removeEventListener('keydown', onKey);
    doc.removeEventListener('pointerdown', onOutside, true);
    button.remove();
    menu.remove();
  };
}
