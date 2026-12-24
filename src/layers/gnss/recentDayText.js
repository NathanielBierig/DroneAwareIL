import { formatDate, getLocale } from '../../i18n/index.js';
import { dayKeyUtcMs } from './recentDays.js';

/** "13 Dec" for a day key, in the page language. */
export function recentDateText(day) {
  return formatDate(dayKeyUtcMs(day), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

const WITH_YEAR = Object.freeze({
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
// Written out: en-GB says "Sept", the replay index says "Sep".
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/**
 * "20 Nov 2026" for a featured recorded day, in the page language, so the
 * featured days and the recent days read alike (issue 66). English keeps the
 * day-month-year order of the replay index.
 */
export function featuredDateText(day) {
  const ms = dayKeyUtcMs(day);
  if (!Number.isFinite(ms)) return String(day);
  if (getLocale() !== 'en') return formatDate(ms, WITH_YEAR);
  const [year, month, date] = String(day).split('-').map(Number);
  return `${date} ${MONTHS[month - 1]} ${year}`;
}
