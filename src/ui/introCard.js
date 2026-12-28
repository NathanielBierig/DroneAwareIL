import { getLocale, onLocaleChange, t } from '../i18n/index.js';
import {
  GNSS_RECENT_MS,
  GNSS_VIOLET,
  SHARE_ALPHA,
} from '../layers/gnss/look.js';
import { GNSS_LIVE_WINDOW_MS } from '../layers/gnss/records.js';
import { droneAirspaceAccent } from '../layers/droneAirspace/cards.js';
import { BRIEF_AT_EVENT } from '../regionSidebar/briefAt.js';
import { COLLAPSED_CLASS } from '../regionSidebar/collapse.js';
import { DRAGGING_CLASS } from '../regionSidebar/phoneSheet.js';
import { MOBILE_SHELL_CLASS } from './mobileSheets.js';
import { isEmbedded } from '../app/embed.js';
import { VERDICTS } from './helpPanel.js';

/**
 * The first-time intro card (issue 65): what the site is, the colours of the
 * map and the three verdicts, once per visitor. Layout: owner's mockup of
 * 2026-12-22. Styles: src/ui/styles/intro-card.css.
 *
 * How it shares the screen with the other first-visit pieces:
 * - It waits for the loading screen, so it rises over the map, not under it.
 * - The "Click anywhere on the map" hint and the GNSS note hide while the
 *   card is open (body.intro-open) and show after it, as the next step.
 * - The guided walks (omnibarGuide.js) only start when a visitor asks for
 *   one, so nothing else opens by itself.
 * - It is not modal: the map and the phone bar keep working. Briefing a spot,
 *   or opening Layers, Help, History or the conditions sheet, closes it, so it
 *   never covers what the visitor just asked for.
 *
 * It is remembered when it closes, not when it shows: a visitor who reloads
 * before reading it sees it again.
 */
export const INTRO_SEEN_KEY = 'droneaware:intro-seen:v1';
export const INTRO_OPEN_CLASS = 'intro-open';

const SVG_NS = 'http://www.w3.org/2000/svg';
const HEX_POINTS = '12,1.5 21.5,7 21.5,17 12,22.5 2.5,17 2.5,7';
/** The map's fills are thin so the map reads through; on the card there is
 * nothing under them, so the same steps are drawn half as strong again. */
const FILL_BOOST = 1.5;

/** Controls that open something the card would cover. */
const OPENERS = [
  '#side-help-button',
  '#side-replay-button',
  '#mobile-tab-bar .mobile-tab',
  '.gev-panel-rail--left [data-rail-item]',
].join(', ');

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl(doc, tag, attributes, ...children) {
  const node = doc.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes))
    node.setAttribute(name, String(value));
  node.append(...children);
  return node;
}

function zoneSwatch(doc, color) {
  return svgEl(
    doc,
    'svg',
    { width: 22, height: 16, 'aria-hidden': 'true' },
    svgEl(doc, 'rect', {
      x: 1.5,
      y: 1.5,
      width: 19,
      height: 13,
      rx: 3,
      fill: color,
      'fill-opacity': 0.14,
      stroke: color,
      'stroke-width': 1.8,
    }),
  );
}

function hexSwatch(doc, look, ...defs) {
  return svgEl(
    doc,
    'svg',
    { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true' },
    ...defs,
    svgEl(doc, 'polygon', {
      points: HEX_POINTS,
      fill: 'none',
      'stroke-width': 1.2,
      ...look,
    }),
  );
}

/** Thin stripes over a light tint, as on the map. */
function stripePattern(doc) {
  const color = GNSS_VIOLET.medium;
  return svgEl(
    doc,
    'pattern',
    {
      id: 'intro-stripes',
      width: 4,
      height: 4,
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(45)',
    },
    svgEl(doc, 'rect', {
      width: 4,
      height: 4,
      fill: color,
      'fill-opacity': 0.14,
    }),
    svgEl(doc, 'line', {
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 4,
      stroke: color,
      'stroke-opacity': 0.85,
      'stroke-width': 1.2,
    }),
  );
}

function row(doc, swatch, name, detail) {
  const item = el(doc, 'li', 'intro-row');
  const words = el(doc, 'span');
  words.append(el(doc, 'b', null, name));
  if (detail) words.append(' ', el(doc, 'small', null, detail));
  item.append(swatch, words);
  return item;
}

function group(doc, title, ...children) {
  const box = el(doc, 'section', 'intro-group');
  box.append(el(doc, 'h3', null, title), ...children);
  return box;
}

function list(doc, className, ...rows) {
  const node = el(doc, 'ul', className);
  // Safari drops list semantics from a list without markers.
  node.setAttribute('role', 'list');
  node.append(...rows);
  return node;
}

function hexRows(doc) {
  const hours = new Intl.NumberFormat(getLocale?.() || 'en').format(
    GNSS_RECENT_MS / 3_600_000,
  );
  const shaded = (kind) => ({
    fill: GNSS_VIOLET.high,
    'fill-opacity': SHARE_ALPHA[kind] * FILL_BOOST,
    stroke: GNSS_VIOLET.medium,
    'stroke-opacity': 0.6,
  });
  return [
    row(
      doc,
      hexSwatch(doc, {
        ...shaded('share-high'),
        stroke: GNSS_VIOLET.high,
        'stroke-opacity': 1,
        'stroke-width': 1.5,
      }),
      t('Heavy', { context: 'GNSS key' }),
      t('strong, last {hours} h', { hours }),
    ),
    row(
      doc,
      hexSwatch(doc, shaded('share-mid')),
      t('Medium', { context: 'GNSS key' }),
      t('last {hours} h', { hours }),
    ),
    row(
      doc,
      hexSwatch(doc, shaded('share-low')),
      t('Light', { context: 'GNSS key' }),
      t('last {hours} h', { hours }),
    ),
    row(
      doc,
      hexSwatch(
        doc,
        {
          fill: 'url(#intro-stripes)',
          stroke: GNSS_VIOLET.faint,
          'stroke-opacity': 0.8,
        },
        stripePattern(doc),
      ),
      t('Stripes', { context: 'GNSS key' }),
      // Not "no planes since": the live hexes are striped either way. Not
      // "today": the window is a day long, so it can reach into yesterday.
      t('earlier in the last {window} h', {
        window: new Intl.NumberFormat(getLocale?.() || 'en').format(
          GNSS_LIVE_WINDOW_MS / 3_600_000,
        ),
      }),
    ),
    row(
      doc,
      hexSwatch(doc, { stroke: GNSS_VIOLET.normal, 'stroke-opacity': 0.7 }),
      t('Outline', { context: 'GNSS key' }),
      t('planes seen, all normal'),
    ),
    row(
      doc,
      hexSwatch(doc, {
        stroke: GNSS_VIOLET.normal,
        'stroke-opacity': 0.35,
        'stroke-dasharray': '2.5 2.5',
      }),
      t('Nothing', { context: 'GNSS key' }),
      t('too few planes. Not "clear"'),
    ),
  ];
}

function verdictPills(doc) {
  const pills = VERDICTS.filter(({ word }) => word !== 'NO DATA').map(
    ({ word, color }) => {
      // The words the conditions sidebar shows, in the page's language.
      const pill = el(doc, 'li', 'intro-pill', t(word));
      pill.style.setProperty('--intro-verdict', color);
      return pill;
    },
  );
  return list(doc, 'intro-verdicts', ...pills);
}

function step(doc, lead, rest) {
  const item = el(doc, 'li');
  item.append(el(doc, 'b', null, lead), ' ', rest);
  return item;
}

function howTo(doc, open) {
  const details = el(doc, 'details', 'intro-how');
  details.open = open;
  const steps = el(doc, 'ol');
  steps.append(
    step(
      doc,
      t('Tap the map'),
      t('or search a place for its verdict and reasons.'),
    ),
    step(doc, t('Layers'), t('turns zones, GNSS and wind on or off.')),
    step(doc, t('History'), t('replays a recorded day.')),
  );
  details.append(el(doc, 'summary', null, t('How to use it')), steps);
  // On a short screen the steps open below the fold of the scrolling middle.
  details.addEventListener('toggle', () => {
    if (details.open) details.scrollIntoView?.({ block: 'nearest' });
  });
  return details;
}

/**
 * The card, built fresh in the page's language.
 * @param {Document} doc
 * @param {{howOpen?: boolean}} [options] `howOpen` keeps the fold open when the
 *   language changes while the card shows.
 * @returns {HTMLElement}
 */
export function renderIntroCard(doc, { howOpen = false } = {}) {
  const card = el(doc, 'div', 'intro-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-labelledby', 'intro-title');
  card.setAttribute('aria-describedby', 'intro-tagline intro-awareness');

  const title = el(doc, 'h2', null, 'DroneAware');
  title.id = 'intro-title';
  title.dir = 'ltr';
  title.append(el(doc, 'span', null, 'IL'));
  const close = el(doc, 'button', 'intro-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', t('Close'));
  const brand = el(doc, 'div', 'intro-brand');
  brand.append(title, close);

  const tagline = el(
    doc,
    'p',
    'intro-tagline',
    t(
      'Drone conditions for any location in Israel: zones, GNSS and wind in one verdict.',
    ),
  );
  tagline.id = 'intro-tagline';
  const awareness = el(
    doc,
    'p',
    'intro-awareness',
    // The site's one disclaimer; the pill shows it without the full stop.
    t('Awareness only, not for flight decisions.').replace(/\.$/, ''),
  );
  awareness.id = 'intro-awareness';

  const body = el(doc, 'div', 'intro-body');
  body.append(
    tagline,
    awareness,
    group(
      doc,
      t('No-fly zones'),
      list(
        doc,
        'intro-rows intro-rows--two',
        row(doc, zoneSwatch(doc, droneAirspaceAccent('C')), t('Official')),
        row(doc, zoneSwatch(doc, droneAirspaceAccent('U')), t('Unofficial')),
      ),
    ),
    group(
      doc,
      t('GNSS interference signs'),
      list(doc, 'intro-rows', ...hexRows(doc)),
    ),
    group(doc, t('Verdict for a location'), verdictPills(doc)),
    howTo(doc, howOpen),
  );

  const key = el(doc, 'button', 'intro-key');
  key.type = 'button';
  const mark = el(doc, 'span', 'intro-qmark', '?');
  mark.setAttribute('aria-hidden', 'true');
  key.append(mark, el(doc, 'span', null, t('Full key any time')));
  const got = el(doc, 'button', 'intro-got', t('Got it'));
  got.type = 'button';
  const actions = el(doc, 'div', 'intro-actions');
  actions.append(key, got);

  card.append(brand, body, actions);
  return card;
}

function wasSeen(storage) {
  try {
    return storage?.getItem(INTRO_SEEN_KEY) != null;
  } catch {
    return false;
  }
}

function markSeen(storage) {
  try {
    storage?.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Storage is blocked: the card shows again next visit.
  }
}

/** The page's storage, or null where even reading the property throws. */
function pageStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Run `show` once the loading screen has gone (at once when there is none). */
function whenMapShows(doc, show) {
  const loader = doc.getElementById('loading-screen');
  const gone = () => !loader || loader.classList.contains('hidden');
  if (gone()) {
    show();
    return () => {};
  }
  const observer = new MutationObserver(() => {
    if (!gone()) return;
    observer.disconnect();
    show();
  });
  observer.observe(loader, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/**
 * Run `raised` when the phone's conditions sheet leaves its resting place
 * under the card. A tap, a drag and other code can all raise it, so this
 * follows its state on <body> (regionSidebar/phoneSheet.js), not the gestures.
 */
function whenSheetRises(body, raised) {
  const isUp = () =>
    body.classList.contains(MOBILE_SHELL_CLASS) &&
    (!body.classList.contains(COLLAPSED_CLASS) ||
      body.classList.contains(DRAGGING_CLASS));
  let was = isUp();
  const observer = new MutationObserver(() => {
    const now = isUp();
    if (now && !was) raised();
    was = now;
  });
  observer.observe(body, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/**
 * Show the intro card to a visitor who has not closed it before.
 * @param {{document?: Document, storage?: Storage|null, embedded?: boolean}} [options]
 * @returns {() => void} Takes it off the page without marking it as seen.
 */
export function bindIntroCard({
  document: doc = globalThis.document,
  storage = pageStorage(),
  embedded = isEmbedded(),
} = {}) {
  // Inside someone else's page the app shows only the globe.
  if (!doc?.body || embedded || wasSeen(storage)) return () => {};
  const win = doc.defaultView ?? globalThis;

  const layer = el(doc, 'div', 'intro-layer');
  layer.id = 'intro-layer';
  layer.setAttribute('translate', 'no');
  let offLocale = null;
  let offSheet = null;

  function fill(options) {
    const card = renderIntroCard(doc, options);
    card.querySelector('.intro-close').addEventListener('click', dismiss);
    card.querySelector('.intro-got').addEventListener('click', dismiss);
    card.querySelector('.intro-key').addEventListener('click', openKey);
    layer.replaceChildren(card);
    return card;
  }

  function show() {
    const card = fill();
    doc.body.append(layer);
    doc.body.classList.add(INTRO_OPEN_CLASS);
    doc.addEventListener('keydown', onKey);
    doc.addEventListener('click', onOpener, true);
    offLocale = onLocaleChange?.(relabel);
    offSheet = whenSheetRises(doc.body, dismiss);
    card.querySelector('.intro-got').focus({ preventScroll: true });
  }

  /** The language changed while it shows: same card, no second entrance. */
  function relabel() {
    const focused = layer.contains(doc.activeElement)
      ? doc.activeElement.className
      : null;
    const howOpen = layer.querySelector('.intro-how').open;
    const card = fill({ howOpen });
    card.classList.add('is-settled');
    if (focused)
      card
        .querySelector(`.${focused.split(' ')[0]}`)
        ?.focus({ preventScroll: true });
  }

  function remove() {
    stopWaiting();
    offLocale?.();
    offSheet?.();
    doc.removeEventListener('keydown', onKey);
    doc.removeEventListener('click', onOpener, true);
    win.removeEventListener(BRIEF_AT_EVENT, onBrief);
    doc.body.classList.remove(INTRO_OPEN_CLASS);
    layer.remove();
  }

  function dismiss() {
    markSeen(storage);
    remove();
  }

  // A spot from a shared link moves the card out of the way, unread, whether
  // it arrives before the card has opened or after.
  function onBrief(event) {
    if (event.detail?.fromLink) remove();
    else if (layer.isConnected) dismiss();
  }

  function openKey() {
    dismiss();
    const help = doc.getElementById('side-help-button');
    if (!help) return;
    // The button toggles, and the help may already be open.
    if (help.getAttribute('aria-expanded') !== 'true') help.click();
    help.focus({ preventScroll: true });
  }

  function onKey(event) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // An open dialog closes first.
    if (doc.querySelector('dialog[open]')) return;
    // Taken: the map's popups stay for the next press (issue 91).
    event.preventDefault();
    dismiss();
  }

  function onOpener(event) {
    if (event.target?.closest?.(OPENERS)) dismiss();
  }

  let stopWaiting = () => {};
  // From the start: a live link can send its spot before the card opens.
  win.addEventListener(BRIEF_AT_EVENT, onBrief);
  stopWaiting = whenMapShows(doc, show);
  return remove;
}
