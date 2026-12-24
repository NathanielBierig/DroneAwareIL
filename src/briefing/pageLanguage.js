// The language of the pages beside the map (briefing.html, results.html):
// `?lang=`, then the choice stored by the map, exactly as the map reads them
// (issue 67). Loaded before a page's own script, so that one renders in the
// right language the first time.
import { startPageLocale } from '../i18n/page.js';

/**
 * Start the page in the map's language, and carry a `?lang=` in the address
 * on to the "Open the map" link, so the map opens in it too.
 * @param {Document} doc
 * @param {Parameters<typeof startPageLocale>[1]} [inputs] For tests.
 * @returns {string} The active locale.
 */
export function startPageLanguage(doc, inputs) {
  const locale = startPageLocale(doc, inputs);
  const search = (inputs?.location ?? globalThis.location)?.search;
  if (new URLSearchParams(search).has('lang'))
    for (const link of doc.querySelectorAll('a.back')) {
      const href = link.getAttribute('href');
      link.setAttribute('href', href.replace(/^\/(?=#)/, `/?lang=${locale}`));
    }
  return locale;
}

if (globalThis.document?.querySelector('[data-page-language]'))
  startPageLanguage(document);
