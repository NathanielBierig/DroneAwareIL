// The "Today's events" list in the GNSS part of Data layers (issue 50): words
// for events.js, and the server's pack of today's hours. Interference
// indicators, not a diagnosis; no events found is not the same as clear.
import { formatNumber, getLocale, t, tn } from '../../i18n/index.js';
import { findEvents } from './events.js';

/** Today's hours change slowly: ask the server this often at most. */
const TODAY_EVERY_MS = 5 * 60_000;
/** A place further than this is not called "near". */
const NEAR_KM = 40;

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

/** "~21:00" (Israel time) or "~21:00 UTC" (a recorded day), the busiest hour. */
const eventLead = (event, local) => {
  const time = `${String(event.peakHour).padStart(2, '0')}:00`;
  return local ? t('Around {time}', { time }) : t('Around {time} UTC', { time });
};

const eventText = (event) =>
  [
    tn(event.hexes, '{count} hex', '{count} hexes', {
      count: formatNumber(event.hexes),
    }),
    placeText(event),
    t('about {hours} h', { hours: formatNumber(event.hours) }),
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * @param {{places?: object[], loadToday?: () => Promise<object>,
 *   now?: () => number, onChange?: () => void}} options
 */
export function createEventsList({ places = [], loadToday, now = Date.now, onChange }) {
  let today = null;
  let askedAt = -Infinity;
  const found = new WeakMap();
  const eventsOf = (pack) => {
    if (!found.has(pack)) found.set(pack, findEvents(pack, { places }));
    return found.get(pack);
  };
  return {
    async refresh() {
      if (!loadToday || now() - askedAt < TODAY_EVERY_MS) return;
      askedAt = now();
      try {
        const pack = await loadToday();
        today = pack?.hours ? pack : null;
      } catch {
        // No answer is not "no events": show no list.
        today = null;
      }
      onChange?.();
    },

    /**
     * The row list, or null when there is nothing to say yet.
     * @param {{pack: object, local: boolean}|null} replayed The recorded day on
     *   screen (`local`: its hours are Israel time), or null for today.
     */
    list(replayed) {
      const pack = replayed ? replayed.pack : today;
      if (!pack) return null;
      const local = replayed ? replayed.local : true;
      const events = eventsOf(pack);
      const heading = replayed
        ? t('Events on this day (interference indicators, not a diagnosis)')
        : t("Today's events (interference indicators, not a diagnosis)");
      return {
        ariaLabel: heading,
        heading,
        // Above the legend and the long info line, at normal size.
        placement: 'top',
        events,
        items: [
          ...events.map((event) => ({
            id: `gnss-event-${event.id}`,
            lead: eventLead(event, local),
            text: eventText(event),
            params: { gnssEvent: event.id },
          })),
          ...(events.length
            ? []
            : [
                {
                  id: 'gnss-events-none',
                  text: t('No events found. This is not the same as clear.'),
                  disabled: true,
                },
              ]),
        ],
      };
    },
  };
}
