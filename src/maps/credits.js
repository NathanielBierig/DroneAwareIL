import { msg, onLocaleChange, t } from '../i18n/index.js';
import { creditFromMarkup } from '../render/creditMarkup.js';
import { findCredits } from '../render/rendererOf.js';

/**
 * Credit words that are ours to translate (issue 66). Provider names, the
 * link text ("© OpenStreetMap contributors") and licences stay as written.
 */
const CREDIT_WORDS = Object.freeze([msg('Made with Natural Earth')]);

/** A source's credit markup with its own words in the page language. */
export function localizeCreditMarkup(html) {
  if (typeof html !== 'string') return html;
  return CREDIT_WORDS.reduce(
    (out, words) => out.split(words).join(t(words)),
    html,
  );
}

/**
 * The on-map credit of the source actually on screen, including fallback,
 * through the renderer's credits port. A source's credit is markup with one
 * link, read as the port's plain data. It follows the page language.
 */
export function createMapCredits(viewer) {
  let off = null;
  let markup = null;
  const draw = () => {
    off?.();
    off = null;
    if (!markup) return;
    const credits = findCredits(viewer);
    if (!credits) return;
    off = credits.addStatic({
      ...creditFromMarkup(localizeCreditMarkup(markup)),
      inline: true,
    });
  };
  const stopLocale = onLocaleChange(draw);
  return {
    show(html) {
      if (html === markup) return;
      if (!findCredits(viewer)) return;
      markup = html;
      draw();
    },
    destroy() {
      this.show(null);
      stopLocale();
    },
  };
}
