// The app's t(), msg() and tn() for the briefing, with one addition for
// right-to-left pages (issue 21): a Latin unit right after an interpolated
// number joins that number's isolate, so "120 m" and "14 kt" stay one
// left-to-right unit instead of showing as "m 120". A no-op in English.
import {
  getLocale,
  isolate,
  msg,
  t as translate,
  tn as translatePlural,
  translateKnown,
} from '../i18n/index.js';
import { isRtlLocale } from '../i18n/locale.js';

export { getLocale, isolate, msg, translateKnown };

const UNIT_AFTER_VALUE = /(⁨[^⁨⁩]*)⁩((?: (?:kt|ft|km|mi|m)\b)|%)/g;

/** Keep units with the isolated value before them (right-to-left output only). */
export const keepUnits = (text) =>
  text.includes('⁩') ? text.replace(UNIT_AFTER_VALUE, '$1$2⁩') : text;

/**
 * Dates and coordinates that never wrap in the middle (right-to-left output
 * only). A line break inside "2026-12-25" there puts "2026-" and "12-25" at
 * opposite ends of the two lines, so it reads as two numbers; one inside
 * "34.78 E" leaves the letter alone.
 */
export const unbroken = (text) =>
  isRtlLocale(getLocale())
    ? text
        .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$1\u2011$2\u2011$3')
        .replace(/(\d) ([NSEW])\b/g, '$1\u00a0$2')
    : text;

export const t = (text, values) => unbroken(keepUnits(translate(text, values)));

export const tn = (count, one, other, values) =>
  unbroken(keepUnits(translatePlural(count, one, other, values)));
