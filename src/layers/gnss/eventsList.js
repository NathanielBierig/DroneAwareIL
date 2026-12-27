// The events list in the GNSS part of Data layers (issue 50): words for
// events.js, over the server's last 24 hours (live) or a replayed day.
// Interference indicators, not a diagnosis; no events is not a clearance.
import { formatNumber, getLocale, t, tn } from '../../i18n/index.js';
import { findEvents } from './events.js';
import { REPLAY_STRIP_MIN_OBSERVED, hourShares } from './replay.js';
import { GNSS_RECENT_MS } from './look.js';

/** The last 24 hours change slowly: ask the server this often at most. */
const LAST24_EVERY_MS = 5 * 60_000;
/** A place further than this is not called "near". */
const NEAR_KM = 40;
const HOUR_MS = 60 * 60_000;

const placeText = ({ place, placeKm }) => {
  if (!place) return '';
  const name = (getLocale() === 'he' && place.nameHe) || place.name;
  return placeKm <= NEAR_KM
    ? t('near {place}', { place: name })
    : t('{km} km from {place}', {
        km: formatNumber(Math.round(placeKm / 10) * 10),
        place: name,
      });
};

const clock = (hour) => `${String(hour % 24).padStart(2, '0')}:00`;

/**
 * "17:00 to 19:00": from the start of the first hour to the end of the last.
 * A live pack's hours are 0 to 23 back from now, with their Israel clock
 * hours in `clockHours`; a recorded day's hours are its own clock (UTC).
 */
const eventLead = (event, pack, utc) => {
  const at = (i) => (Array.isArray(pack.clockHours) ? pack.clockHours[i] : i);
  const range = t('{from} to {to}', {
    from: clock(at(event.startHour)),
    to: clock(at(event.endHour) + 1),
  });
  return utc ? t('{range} UTC', { range }) : range;
};

const eventText = (event) =>
  [
    placeText(event),
    tn(event.hexes, '{count} area', '{count} areas', {
      count: formatNumber(event.hexes),
    }),
    event.peakShare === null
      ? ''
      : t('peak {percent}% of areas flagged', {
          percent: formatNumber(Math.round(event.peakShare * 100)),
        }),
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * The line for a day with no event. It claims only the hours that had enough
 * aircraft to be checked: no data is never "no event".
 */
function noEventText(pack, replayed) {
  const hours = hourShares(pack);
  const checked = hours.filter(
    (hour) => hour.observed >= REPLAY_STRIP_MIN_OBSERVED,
  ).length;
  if (!checked)
    return t(
      'Not enough aircraft to say anything here. Not the same as clear.',
    );
  if (checked < hours.length) {
    const params = { count: formatNumber(checked) };
    return replayed
      ? t(
          'No widespread event found in the hours checked ({count} of 24). The map may still show flagged hexes. This is not the same as clear.',
          params,
        )
      : t(
          'No widespread event found in the hours checked ({count} of 24). The map may still show flagged hexes. Not a clearance.',
          params,
        );
  }
  return replayed
    ? t(
        'No widespread event found on this day. The map may still show flagged hexes. This is not the same as clear.',
      )
    : t(
        'No widespread event in the last 24 h. The map may still show flagged hexes. Not a clearance.',
      );
}

/** When a live event's last hour ended, or null on a recorded day. */
const endedAt = (event, pack) =>
  Array.isArray(pack.hourStarts) &&
  Number.isFinite(pack.hourStarts[event.endHour])
    ? pack.hourStarts[event.endHour] + HOUR_MS
    : null;

/**
 * @param {{places?: object[], loadLast24?: () => Promise<object>,
 *   now?: () => number, onChange?: () => void}} options
 */
export function createEventsList({
  places = [],
  loadLast24,
  now = Date.now,
  onChange,
}) {
  let last24 = null;
  let askedAt = -Infinity;
  let picked = null;
  const found = new WeakMap();
  const eventsOf = (pack) => {
    if (!found.has(pack)) found.set(pack, findEvents(pack, { places }));
    return found.get(pack);
  };
  return {
    async refresh() {
      if (!loadLast24 || now() - askedAt < LAST24_EVERY_MS) return;
      askedAt = now();
      try {
        const pack = await loadLast24();
        last24 = pack?.hours ? pack : null;
      } catch {
        // No answer is not "no events": show no list.
        last24 = null;
      }
      onChange?.();
    },

    /** Remember the clicked event, so its row can say how it looks on the map. */
    select(id) {
      picked = id;
      onChange?.();
    },

    /**
     * The row list, or null when there is nothing to say yet.
     * @param {{pack: object, local: boolean}|null} replayed The recorded day on
     *   screen (`local`: its hours are Israel time), or null for live.
     */
    list(replayed) {
      const pack = replayed ? replayed.pack : last24;
      if (!pack) return null;
      const utc = replayed ? !replayed.local : false;
      const events = eventsOf(pack);
      const heading = replayed
        ? t('Events on this day (interference indicators, not a diagnosis)')
        : t('Last 24 h (interference indicators, not a diagnosis)');
      const items = [];
      for (const event of events) {
        items.push({
          id: `gnss-event-${event.id}`,
          lead: eventLead(event, pack, utc),
          text: eventText(event),
          params: { gnssEvent: event.id },
          active: picked === event.id,
        });
        const ended = replayed ? null : endedAt(event, pack);
        if (
          picked === event.id &&
          ended !== null &&
          now() - ended > GNSS_RECENT_MS
        )
          items.push({
            id: `gnss-event-${event.id}-older`,
            text: t(
              'Over 3 h ago, so the map shows it striped ("Indicators earlier in 24 h"), not solid.',
            ),
            disabled: true,
          });
      }
      if (!events.length)
        items.push({
          id: 'gnss-events-none',
          text: noEventText(pack, Boolean(replayed)),
          disabled: true,
        });
      return {
        ariaLabel: heading,
        heading,
        // Above the legend and the long info line, at normal size.
        placement: 'top',
        events,
        items,
      };
    },
  };
}
