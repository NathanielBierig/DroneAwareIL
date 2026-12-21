/**
 * Quick picks for earlier days (issue 38): which Israel days those are and
 * which of their hours the server holds. Days and hours are Israel clock
 * time, never the browser's zone or the UTC date. Pure: no clock, no network.
 */
export const ISRAEL_TIME_ZONE = 'Asia/Jerusalem';
/**
 * The days offered. The server keeps the same number of whole past days
 * (gnssWindowStore.js), so change both together, with the menu's names.
 */
export const RECENT_DAYS_BACK = Object.freeze([1, 2, 3]);

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

const format = new Intl.DateTimeFormat('en-GB', {
  timeZone: ISRAEL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

function israelParts(ms) {
  const parts = {};
  for (const { type, value } of format.formatToParts(ms)) parts[type] = value;
  return parts;
}

/** The Israel date of a moment, as 'YYYY-MM-DD'. */
export function israelDayKey(ms) {
  const { year, month, day } = israelParts(ms);
  return `${year}-${month}-${day}`;
}

/** The Israel clock hour (0 to 23) of a moment. */
export function israelHour(ms) {
  return Number(israelParts(ms).hour);
}

/** Midnight UTC of a day key, for calendar arithmetic only. */
export const dayKeyUtcMs = (day) => Date.parse(`${day}T00:00:00Z`);

/** The calendar day `back` days before a day key. */
export function dayKeyBefore(day, back) {
  return new Date(dayKeyUtcMs(day) - back * DAY_MS).toISOString().slice(0, 10);
}

/** The moment an Israel day begins: 21:00 or 22:00 UTC the day before. */
export function israelDayStartMs(day) {
  let ms = dayKeyUtcMs(day) - 4 * HOUR_MS;
  while (israelDayKey(ms) < day) ms += HOUR_MS;
  return ms;
}

/** The clock hours that exist on an Israel day (the spring change skips one). */
export function israelClockHours(day) {
  const hours = new Set();
  // Israel is 2 or 3 hours ahead of UTC, so this span covers the whole day.
  const from = dayKeyUtcMs(day) - 4 * HOUR_MS;
  for (let ms = from; ms < from + DAY_MS + 6 * HOUR_MS; ms += HOUR_MS)
    if (israelDayKey(ms) === day) hours.add(israelHour(ms));
  return [...hours].sort((a, b) => a - b);
}

/** The clock hours a recorded day has any record for, in order. */
export function recordedHours(pack) {
  return Object.entries(pack?.hours ?? {})
    .filter(([, rows]) => Array.isArray(rows) && rows.length > 0)
    .map(([hour]) => Number(hour))
    .sort((a, b) => a - b);
}

/**
 * The picks for a moment, newest first. `recent` is the server's answer
 * (`{days: {day: pack}}`) or null when not asked yet.
 */
export function recentDayPicks(
  nowMs,
  recent = null,
  daysBack = RECENT_DAYS_BACK,
) {
  const today = israelDayKey(nowMs);
  return daysBack.map((back) => {
    const day = dayKeyBefore(today, back);
    return {
      back,
      day,
      hours: recordedHours(recent?.days?.[day]),
      total: israelClockHours(day).length,
    };
  });
}

/** "09:00–12:00, 14:00–15:00" for a sorted list of clock hours. */
export function recordedRanges(hours) {
  const ranges = [];
  for (const hour of hours) {
    const last = ranges.at(-1);
    if (last && last[1] === hour) last[1] = hour + 1;
    else ranges.push([hour, hour + 1]);
  }
  const clock = (h) => `${String(h).padStart(2, '0')}:00`;
  return ranges.map(([from, to]) => `${clock(from)}–${clock(to)}`).join(', ');
}
