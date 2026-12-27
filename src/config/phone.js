// What counts as a phone, in one place (issue 89). A phone is a narrow window,
// or a short touch screen no wider than a phone held sideways. The width limit
// keeps a tablet with its keyboard open on the desktop layout.
//
// The stylesheets repeat these as media query lists; src/config/phone.test.mjs
// checks that every phone and desktop query in them agrees with this file.

export const LANDSCAPE_PHONE_QUERY =
  '(max-width: 960px) and (max-height: 500px) and (pointer: coarse)';

/** The media query list for "at most `maxPx` wide, or a phone held sideways". */
export const phoneQuery = (maxPx) =>
  `(max-width: ${maxPx}px), ${LANDSCAPE_PHONE_QUERY}`;

/** The same, asked of a window. */
export const isPhoneWindow = (widthPx, maxPx, win = globalThis) =>
  widthPx <= maxPx || win.matchMedia?.(LANDSCAPE_PHONE_QUERY)?.matches === true;
