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

export { getLocale, isolate, msg, translateKnown };

const UNIT_AFTER_VALUE = /(⁨[^⁨⁩]*)⁩((?: (?:kt|ft|km|mi|m)\b)|%)/g;

/** Keep units with the isolated value before them (right-to-left output only). */
export const keepUnits = (text) =>
  text.includes('⁩') ? text.replace(UNIT_AFTER_VALUE, '$1$2⁩') : text;

export const t = (text, values) => keepUnits(translate(text, values));

export const tn = (count, one, other, values) =>
  keepUnits(translatePlural(count, one, other, values));
