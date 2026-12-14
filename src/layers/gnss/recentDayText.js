import { formatDate } from '../../i18n/index.js';
import { dayKeyUtcMs } from './recentDays.js';

/** "13 Dec" for a day key, in the page language. */
export function recentDateText(day) {
  return formatDate(dayKeyUtcMs(day), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}
