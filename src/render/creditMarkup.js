/**
 * @module render/creditMarkup
 * @description A credit written as HTML markup, as engines and older layer
 * code carry it, read as the contract's plain credit data
 * (`src/render/contract/credits.d.ts`): its text, its links and the
 * first image.
 *
 * A plain reading, no DOM: it runs in Node and in workers. A link or logo
 * of a scheme that could run script is dropped.
 */

/** The schemes a credit may link to, and load its logo from. */
export const LINK_SCHEMES = Object.freeze(['https:', 'http:', 'mailto:']);
export const LOGO_SCHEMES = Object.freeze(['https:', 'http:', 'data:']);

/**
 * A URL of one of `schemes`, resolved against the page, or null.
 * @param {string} value
 * @param {readonly string[]} schemes
 * @returns {string|null}
 */
export function safeUrl(value, schemes) {
  try {
    const base = globalThis.location?.href ?? 'https://invalid.invalid/';
    const url = new URL(value, base);
    if (!schemes.includes(url.protocol)) return null;
    if (url.protocol === 'data:' && !/^data:image\//i.test(url.href))
      return null;
    return url.href;
  } catch {
    return null;
  }
}

/** A tag's inside, quoted attribute values allowed to hold `>`. */
const TAG_BODY = `(?:[^>"']|"[^"]*"|'[^']*')*`;
const ANCHOR = new RegExp(`<a\\b${TAG_BODY}>`, 'i');
const IMAGE = new RegExp(`<img\\b${TAG_BODY}>`, 'i');
const ANY_TAG = new RegExp(`<${TAG_BODY}>`, 'g');

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  middot: '·',
  ndash: '–',
  mdash: '—',
};

/** Character references decoded; unknown named ones are left as written. */
function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, ref) => {
    if (ref[0] !== '#') return ENTITIES[ref.toLowerCase()] ?? whole;
    const code =
      ref[1] === 'x' || ref[1] === 'X'
        ? parseInt(ref.slice(2), 16)
        : parseInt(ref.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** An attribute's value in one start tag, decoded. */
function attribute(tag, name) {
  const match = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`,
    'i',
  ).exec(tag);
  return match ? decode(match[1] ?? match[2] ?? match[3]) : undefined;
}

/** Markup's plain text: tags dropped, references decoded, spaces collapsed. */
const plain = (markup) =>
  decode(
    markup
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
      .replace(ANY_TAG, ''),
  )
    .replace(/\s+/g, ' ')
    .trim();

/** Every safe link with words of its own, in order: `{text, href}`. */
function linksOf(markup) {
  const whole = new RegExp(`(<a\\b${TAG_BODY}>)([\\s\\S]*?)</a\\s*>`, 'gi');
  return [...markup.matchAll(whole)]
    .map(([, tag, inside]) => ({
      text: plain(inside),
      href: attribute(tag, 'href'),
    }))
    .filter(({ text, href }) => text && href && safeUrl(href, LINK_SCHEMES));
}

/**
 * `credit`'s text cut at its links, in order: `{text}` for plain words and
 * `{text, href}` for linked ones. The whole text is linked when the credit
 * names no words, or words its text does not hold. The texts joined are
 * always the credit's text.
 * @param {{text: string, href?: string, linkText?: string,
 *   links?: ReadonlyArray<{text: string, href: string}>}} credit
 * @returns {Array<{text: string, href?: string}>}
 */
export function creditParts(credit) {
  const links =
    credit.links ??
    (credit.href
      ? [{ text: credit.linkText || credit.text, href: credit.href }]
      : []);
  const parts = [];
  let at = 0;
  for (const { text, href } of links) {
    const found = text ? credit.text.indexOf(text, at) : -1;
    if (found < 0) continue;
    if (found > at) parts.push({ text: credit.text.slice(at, found) });
    parts.push({ text, href });
    at = found + text.length;
  }
  if (at === 0 && credit.href)
    return [{ text: credit.text, href: credit.href }];
  if (at < credit.text.length) parts.push({ text: credit.text.slice(at) });
  return parts;
}

/**
 * @param {string} html
 * @returns {{text: string, href?: string, linkText?: string,
 *   links?: Array<{text: string, href: string}>, logoUrl?: string}}
 *   `links` only when there is more than one. A logo with no text around it
 *   is named by its title or alt text.
 */
export function creditFromMarkup(html) {
  const markup = String(html ?? '');
  const anchor = ANCHOR.exec(markup)?.[0];
  const image = IMAGE.exec(markup)?.[0];
  let text = plain(markup);
  if (!text && image)
    text = attribute(image, 'title') ?? attribute(image, 'alt') ?? '';
  const credit = { text };
  const href = anchor && attribute(anchor, 'href');
  if (href && safeUrl(href, LINK_SCHEMES)) {
    credit.href = href;
    const links = linksOf(markup);
    const words = links[0]?.text;
    if (words && words !== text && text.includes(words))
      credit.linkText = words;
    if (links.length > 1) credit.links = links;
  }
  const logoUrl = image && attribute(image, 'src');
  if (logoUrl && safeUrl(logoUrl, LOGO_SCHEMES)) credit.logoUrl = logoUrl;
  return credit;
}
