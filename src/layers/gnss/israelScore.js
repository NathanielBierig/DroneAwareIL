/**
 * @module layers/gnss/israelScore
 * @description One number for all of Israel (with Gaza and the West Bank): the
 * share of aircraft readings with low GPS accuracy, for the last 3 hours and
 * the last 24. Graded on the same scale as the hexes (`gnssShare`), so "high"
 * means the same thing everywhere. Higher is worse.
 *
 * It describes the whole area, never one spot: it fills no empty hex and never
 * changes a verdict. Map panel and report both take their words from here.
 */
import { formatNumber, msg, t } from '../../i18n/index.js';
import { GNSS_RECENT_MS } from './look.js';
import { GNSS_LIVE_WINDOW_MS, gnssShare } from './records.js';

/** Fewer readings than this give no score: one bad aircraft would swing it. */
export const ISRAEL_SCORE_MIN_READINGS = 20;
const HOUR_MS = 3_600_000;

const ROWS = Object.freeze({
  low: msg('All Israel, last {hours} h: {percent}, low'),
  medium: msg('All Israel, last {hours} h: {percent}, medium'),
  high: msg('All Israel, last {hours} h: {percent}, high'),
  none: msg('All Israel, last {hours} h: not enough aircraft, no score'),
});
export const ISRAEL_SCORE_TITLE = msg('Interference indicator score');
const NOTE = msg(
  'The share of aircraft readings over Israel, Gaza and the West Bank with low GPS accuracy. Each aircraft counts once an hour. Same scale as the hexes: low up to 10%, medium 10 to 20%, high over 20%. It describes the whole area, not any one spot, and does not change the verdict.',
);
export const israelScoreNote = () => t(NOTE);

const isCount = (n) => Number.isInteger(n) && n >= 0;
const isTally = (x) =>
  isCount(x?.aircraft) && isCount(x?.degraded) && x.degraded <= x.aircraft;

/**
 * @param {{recent: object, day: object, filledMs: number}|null|undefined} raw
 *   the server's `israel` tallies
 * @returns {{text: string, level: string|null, aircraft: number}[]} the 3 h
 *   score, then the 24 h one; empty when the server sent nothing usable. While
 *   the server holds under 24 hours each row names the hours really held.
 */
export function israelScores(raw) {
  if (!isTally(raw?.recent) || !isTally(raw?.day) || !(raw.filledMs >= 0))
    return [];
  const held = (spanMs) =>
    raw.filledMs >= spanMs
      ? spanMs / HOUR_MS
      : Math.max(0.1, Math.floor(raw.filledMs / (HOUR_MS / 10)) / 10);
  const rows = [[raw.recent, GNSS_RECENT_MS]];
  // Until 3 hours are held the two would be the same number twice.
  if (raw.filledMs > GNSS_RECENT_MS) rows.push([raw.day, GNSS_LIVE_WINDOW_MS]);
  return rows.map(([{ aircraft, degraded }, spanMs]) => {
    const enough = aircraft >= ISRAEL_SCORE_MIN_READINGS;
    const { percent, level } = gnssShare(aircraft, degraded);
    return {
      text: t(ROWS[enough ? level : 'none'], {
        hours: formatNumber(held(spanMs)),
        percent: `${formatNumber(percent)}%`,
      }),
      level: enough ? level : null,
      aircraft,
    };
  });
}
