import { getLocale, msg, onLocaleChange, t } from '../i18n/index.js';
import { GNSS_RECENT_MS, GNSS_VIOLET } from '../layers/gnss/look.js';
import {
  GNSS_SHARE_HIGH_PERCENT,
  GNSS_SHARE_MEDIUM_PERCENT,
} from '../layers/gnss/records.js';
import { droneAirspaceAccent } from '../layers/droneAirspace/cards.js';
import { AIP_URL, editionLine } from '../data/zones/aipEdition.js';
import { layersBorrowed, setLayersBorrowed } from './helpLayers.js';

/**
 * The "?" help panel (ticket 20): how to use the map and the briefing, the
 * full map key and the disclaimer, docked to the left edge like the data
 * layers panel (src/ui/styles/side-dock.css). The button sits in the edge
 * strip under the replay button; on a phone it is a small tile at the top
 * left and the panel is a full-width sheet.
 *
 * The key lines reuse the map's own key strings and colours, so the help
 * never says something the map does not. The verdict words stay in English
 * in every language, because the conditions sidebar shows them in English.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Grey of the "no zone data" area: same triple as src/layers/droneAirspace/noData.js. */
const NO_ZONE_DATA_GREY = 'rgb(140, 146, 156)';

/** The briefing's verdict colours (src/briefing/briefing.css, dark theme);
 * the intro card (introCard.js) uses them too. */
export const VERDICTS = Object.freeze([
  {
    word: 'GO',
    color: '#3fb950',
    text: msg(
      'No check reached its caution limit for the chosen aircraft and altitude.',
    ),
  },
  {
    word: 'CAUTION',
    color: '#e3b341',
    text: msg(
      'At least one check reached its caution limit, or a reading is missing or old. A forecast can raise the verdict to CAUTION, never to NO-GO.',
    ),
  },
  {
    word: 'NO-GO',
    color: '#f85149',
    text: msg(
      'At least one observed reading reached its no-go limit, or the spot is inside an official prohibited or restricted area.',
    ),
  },
  {
    word: 'NO DATA',
    color: '#8b98a9',
    text: msg(
      'Neither GNSS nor weather data could be read for this spot, and nothing else raised a caution. No data is not the same as clear. When a model estimate or a forecast does raise one, the verdict is CAUTION, marked partial data.',
    ),
  },
]);

/** The zone key, in the words of the zone layer's own key. */
const ZONES = Object.freeze([
  {
    swatch: 'outline',
    color: droneAirspaceAccent('C'),
    label: msg('Official restriction (AIP Israel, CAA)'),
  },
  {
    swatch: 'outline',
    color: droneAirspaceAccent('U'),
    label: msg('Unofficial zone'),
  },
  {
    swatch: 'fill',
    color: NO_ZONE_DATA_GREY,
    label: msg('Grey area: we hold no zone data there'),
  },
]);

/**
 * The hex looks of the live map and of a replayed day (look.js `shareKind`),
 * in the words and colours of the GNSS layer's own key. A hex with too few
 * aircraft is not drawn at all, so its swatch is a dashed "nothing".
 */
const HEX_LOOKS = Object.freeze([
  {
    swatch: 'shade',
    color: GNSS_VIOLET.high,
    label: msg('Last {hours} h: high, low-accuracy share over 20%'),
  },
  {
    swatch: 'shade',
    color: `${GNSS_VIOLET.high}aa`,
    label: msg('Last {hours} h: medium, low-accuracy share 10–20%'),
  },
  {
    swatch: 'shade',
    color: `${GNSS_VIOLET.high}66`,
    label: msg('Last {hours} h: low, low-accuracy share up to 10%'),
  },
  {
    swatch: 'stripes',
    color: GNSS_VIOLET.medium,
    label: msg('Indicators earlier in 24 h'),
    replay: msg('Indicators earlier on this recorded day'),
  },
  {
    swatch: 'outline',
    color: GNSS_VIOLET.normal,
    label: msg('Aircraft seen, no indicators in 24 h'),
    replay: msg('Aircraft seen, no indicators so far that day'),
  },
  {
    swatch: 'empty',
    color: GNSS_VIOLET.noData,
    label: msg('Empty: not enough aircraft. Not the same as clear.'),
  },
]);

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function section(doc, title, ...children) {
  const box = el(doc, 'section', 'help-section');
  box.append(el(doc, 'h3', 'help-heading', title), ...children);
  return box;
}

function swatch(doc, kind, color) {
  const node = el(doc, 'span', `help-swatch help-swatch--${kind}`);
  node.style.setProperty('--help-swatch', color);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

function keyList(doc, rows, values) {
  const list = el(doc, 'ul', 'help-key');
  for (const row of rows) {
    const item = el(doc, 'li', 'help-key-row');
    item.append(
      swatch(doc, row.swatch, row.color),
      el(
        doc,
        'span',
        'help-key-label',
        t((values?.replaying && row.replay) || row.label, values),
      ),
    );
    list.append(item);
  }
  return list;
}

/** A recorded day is on the map: its REPLAY banner is showing. */
function replayOnScreen(doc) {
  const banner = doc.getElementById?.('replay-banner');
  return Boolean(banner) && !banner.hidden;
}

/** The text of the panel, built fresh each time it opens (so a language change shows). */
export function renderHelpContent(doc) {
  const hours = new Intl.NumberFormat(getLocale?.() || 'en').format(
    GNSS_RECENT_MS / 3_600_000,
  );
  const body = el(doc, 'div', 'help-body');
  // A phone is tapped, and has no side bar (issue 94).
  const phone = doc.body?.classList.contains('mobile-shell');

  const disclaimer = el(doc, 'div', 'help-disclaimer');
  disclaimer.setAttribute('role', 'note');
  disclaimer.append(
    el(
      doc,
      'p',
      'help-disclaimer-lead',
      t('Awareness only, not for flight decisions.'),
    ),
    el(doc, 'p', null, t('An empty sky is not a clear sky.')),
    el(doc, 'p', null, t('Military aircraft are not shown.')),
  );

  const verdicts = el(doc, 'dl', 'help-verdicts');
  for (const verdict of VERDICTS) {
    // The words the conditions sidebar and the intro card show, in the
    // page's language (issue 66).
    const word = el(doc, 'dt', 'help-verdict-word', t(verdict.word));
    word.style.setProperty('--help-verdict', verdict.color);
    verdicts.append(word, el(doc, 'dd', null, t(verdict.text)));
  }

  const link = el(doc, 'a', 'help-link', t('How we tested the GNSS warning'));
  // The page opens in the map's language, also when only this address set it.
  link.href = `/results.html?lang=${getLocale?.() || 'en'}`;
  link.target = '_blank';
  link.rel = 'noopener';

  body.append(
    disclaimer,
    section(
      doc,
      t('Brief a place'),
      el(
        doc,
        'p',
        null,
        phone
          ? t(
              'Tap anywhere on the map, or search a place in the Conditions panel at the bottom of the screen. The panel then shows a verdict for that spot, with its reasons.',
            )
          : t(
              'Click anywhere on the map, or search a place in the Conditions sidebar. The sidebar then shows a verdict for that spot, with its reasons.',
            ),
      ),
    ),
    section(
      doc,
      t('What the verdict means'),
      verdicts,
      el(
        doc,
        'p',
        'help-note',
        phone
          ? t(
              'The limits depend on the aircraft you pick in the Conditions panel.',
            )
          : t('The limits depend on the aircraft you pick in the sidebar.'),
      ),
    ),
    section(
      doc,
      t('Zone colours'),
      keyList(doc, ZONES),
      el(
        doc,
        'p',
        'help-note',
        t(
          'Red is an official published restriction, shown with its source and date. Orange is an unofficial or indicative zone, such as a buffer around a civil airport. An area with nothing drawn has no zone data, which is not the same as clear. Informational only, not for flight decisions.',
        ),
      ),
    ),
    section(
      doc,
      t('GNSS hexes'),
      keyList(doc, HEX_LOOKS, { hours, replaying: replayOnScreen(doc) }),
      el(
        doc,
        'p',
        'help-note',
        t(
          'A replayed day looks the same, with the same {medium} and {high} steps. A shaded hex had indicators in the {hours} h up to the chosen hour, a striped one earlier that day. The share is counted from the start of that day.',
          {
            hours,
            // The sign goes inside the value, or Hebrew shows it as "%10".
            medium: `${GNSS_SHARE_MEDIUM_PERCENT}%`,
            high: `${GNSS_SHARE_HIGH_PERCENT}%`,
          },
        ),
      ),
    ),
    section(
      doc,
      t('What "no data" means'),
      el(
        doc,
        'p',
        null,
        t(
          'We hold nothing for that place or time: no zone data, too few aircraft for the GNSS check, or a feed that did not answer. No data is not the same as clear.',
        ),
      ),
    ),
    section(
      doc,
      t('Replay a recorded day'),
      el(
        doc,
        'p',
        null,
        phone
          ? t(
              'Tap History in the bottom bar and pick a day. A banner shows while a recorded day is on screen. Pick Live to go back.',
            )
          : t(
              'Press the clock button in the side strip (on a phone, History in the bottom bar) and pick a day. A banner shows while a recorded day is on screen. Pick Live to go back.',
            ),
      ),
    ),
    el(doc, 'p', 'help-link-row'),
  );
  body.lastChild.append(link);

  // The AIP edition behind the official zones, at all times (owner,
  // 2026-12-16); the zone cards add a "newer edition" notice once it ages.
  const aipLink = el(doc, 'a', 'help-link', AIP_URL);
  aipLink.href = AIP_URL;
  aipLink.target = '_blank';
  aipLink.rel = 'noopener';
  aipLink.setAttribute('dir', 'ltr');
  const edition = el(
    doc,
    'p',
    'help-note help-aip-edition',
    `${editionLine()} `,
  );
  edition.append(
    aipLink,
    ` ${t('The zones are a snapshot of that one edition. Consult NOTAM.')}`,
  );
  body.append(edition);
  return body;
}

/** A small question-mark icon, drawn inline (no icon font needed). */
function helpIcon(doc) {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(SVG_NS, 'path');
  path.setAttribute(
    'd',
    'M11 18h2v-2h-2v2zm1-16a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm0-14a4 4 0 0 0-4 4h2a2 2 0 1 1 4 0c0 2-3 1.75-3 5h2c0-2.25 3-2.5 3-5a4 4 0 0 0-4-4z',
  );
  path.setAttribute('fill', 'currentColor');
  svg.appendChild(path);
  return svg;
}

/** The layers panel is open in the dock (desktop). */
const LAYERS_OPEN = '#data-panel.active:not(.collapsed)';
const LAYERS_BUTTON = '.gev-panel-rail--left [data-rail-item="data-panel"]';

export const PULSE_CLASS = 'is-pulsing';
/** The loading screen fades out over 0.8 s (controls.css); pulse after it. */
const PULSE_DELAY_MS = 900;
/** Longer than the animation, in case animationend never comes. */
const PULSE_MAX_MS = 2000;

/**
 * Pulse the help button once when the map first shows, so a first-time
 * visitor notices it (issue 64): after the loading screen is hidden, or at
 * once when there is none. The class is removed when the animation ends, so
 * it never replays. CSS decides where it animates (phone only, and not under
 * prefers-reduced-motion).
 * @param {{doc: Document, button: Element, setTimer?: typeof setTimeout,
 *   clearTimer?: typeof clearTimeout,
 *   MutationObserverImpl?: typeof MutationObserver}} input
 * @returns {() => void} Cancels a pulse that has not finished.
 */
export function pulseOnceWhenShown({
  doc,
  button,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout,
  MutationObserverImpl = globalThis.MutationObserver,
}) {
  const loader = doc.getElementById?.('loading-screen');
  const timers = [];
  let observer = null;
  let done = false;
  const stop = () => {
    if (done) return;
    done = true;
    observer?.disconnect();
    for (const timer of timers) clearTimer(timer);
    button.classList.remove(PULSE_CLASS);
    button.removeEventListener('animationend', stop);
  };
  const pulse = () => {
    observer?.disconnect();
    timers.push(
      setTimer(() => {
        if (done) return;
        button.addEventListener('animationend', stop);
        button.classList.add(PULSE_CLASS);
        timers.push(setTimer(stop, PULSE_MAX_MS));
      }, PULSE_DELAY_MS),
    );
  };
  const shown = () => !loader || loader.classList.contains('hidden');
  if (shown()) pulse();
  else if (typeof MutationObserverImpl === 'function') {
    observer = new MutationObserverImpl(() => {
      if (shown()) pulse();
    });
    observer.observe(loader, { attributes: true, attributeFilter: ['class'] });
  }
  return stop;
}

/**
 * Put the help button and panel on the page. Returns a function that removes
 * them. The panel and the layers panel share the dock column, so opening one
 * closes the other.
 * @param {{document?: Document}} [options]
 */
export function bindHelpPanel({ document: doc = globalThis.document } = {}) {
  if (!doc?.body) return () => {};

  const button = el(doc, 'button', 'side-help-button');
  button.type = 'button';
  button.id = 'side-help-button';
  button.setAttribute('aria-controls', 'side-help-panel');
  button.setAttribute('aria-expanded', 'false');
  button.appendChild(helpIcon(doc));
  // Shown only in the phone bar, under the icon (issue 64).
  const barLabel = el(doc, 'span', 'side-bar-label');
  barLabel.setAttribute('aria-hidden', 'true');
  button.appendChild(barLabel);

  const panel = el(doc, 'aside', 'side-help-panel');
  panel.id = 'side-help-panel';
  panel.hidden = true;
  const head = el(doc, 'div', 'help-head');
  const title = el(doc, 'h2', 'help-title');
  title.id = 'side-help-title';
  panel.setAttribute('aria-labelledby', title.id);
  const close = el(doc, 'button', 'help-close', '×');
  close.type = 'button';
  head.append(title, close);
  const scroller = el(doc, 'div', 'help-scroll');
  panel.append(head, scroller);

  function label() {
    const text = t('Help and map key');
    button.setAttribute('aria-label', text);
    button.title = text;
    barLabel.textContent = t('Help');
    title.textContent = text;
    close.setAttribute('aria-label', t('Close help'));
  }

  function setOpen(open) {
    if (open) {
      label();
      const locale = getLocale?.() || 'en';
      panel.lang = locale;
      panel.dir = locale === 'he' || locale === 'ar' ? 'rtl' : 'ltr';
      scroller.replaceChildren(renderHelpContent(doc));
      scroller.scrollTop = 0;
      // One panel at a time in the dock column (desktop; a phone has sheets).
      if (
        !doc.body.classList.contains('mobile-shell') &&
        doc.querySelector(LAYERS_OPEN)
      )
        borrowLayers();
    }
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.classList.toggle('is-open', open);
    doc.body.classList.toggle('help-open', open);
    if (!open) returnLayers();
  }

  let layersWatch = null;

  function borrowLayers() {
    const layers = doc.querySelector(LAYERS_BUTTON);
    if (!layers) return;
    setLayersBorrowed(true);
    layers.click();
    // Opened again by any other way (the F key): that is the visitor's choice.
    const Observer = globalThis.MutationObserver;
    const panelEl = doc.getElementById('data-panel');
    if (!Observer || !panelEl) return;
    layersWatch = new Observer(() => {
      if (doc.querySelector(LAYERS_OPEN)) keepLayers();
    });
    layersWatch.observe(panelEl, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  /** The layers panel is the visitor's again, as it is now. */
  function keepLayers() {
    setLayersBorrowed(false);
    layersWatch?.disconnect();
    layersWatch = null;
  }

  function returnLayers() {
    if (!layersBorrowed()) return;
    keepLayers();
    if (!doc.querySelector(LAYERS_OPEN))
      doc.querySelector(LAYERS_BUTTON)?.click();
  }

  const onButton = () => setOpen(panel.hidden);
  const onClose = (event) => {
    setOpen(false);
    // Focus goes back to the button either way; its ring shows only for the
    // keyboard. A tap or a mouse click has a click count, a key press has 0.
    button.focus({ focusVisible: !(event?.detail > 0) });
  };
  const onKey = (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || panel.hidden)
      return;
    // An open dialog closes first.
    if (doc.querySelector('dialog[open]')) return;
    event.preventDefault();
    onClose(event);
  };
  // Opening another panel from the strip closes the help.
  const onRail = (event) => {
    if (panel.hidden) return;
    const item = event.target?.closest?.(
      '.gev-panel-rail--left [data-rail-item]',
    );
    if (!item) return;
    // Their own click on Layers opens it: nothing for the help to give back.
    if (item.getAttribute?.('data-rail-item') === 'data-panel') keepLayers();
    setOpen(false);
  };
  button.addEventListener('click', onButton);
  close.addEventListener('click', onClose);
  doc.addEventListener('keydown', onKey);
  doc.addEventListener('click', onRail, true);

  label();
  // The language can load or change after the page starts: relabel, and
  // rebuild an open panel.
  const offLocale = onLocaleChange?.(() =>
    panel.hidden ? label() : setOpen(true),
  );
  doc.body.append(button, panel);
  // A replay that starts or ends under an open panel changes two key rows.
  const banner = doc.getElementById?.('replay-banner');
  const Observer = globalThis.MutationObserver;
  let replayWatch = null;
  if (banner && Observer) {
    replayWatch = new Observer(() => {
      if (!panel.hidden) scroller.replaceChildren(renderHelpContent(doc));
    });
    replayWatch.observe(banner, { attributeFilter: ['hidden'] });
  }
  const stopPulse = pulseOnceWhenShown({ doc, button });

  return () => {
    stopPulse();
    keepLayers();
    offLocale?.();
    replayWatch?.disconnect();
    doc.removeEventListener('keydown', onKey);
    doc.removeEventListener('click', onRail, true);
    doc.body.classList.remove('help-open');
    button.remove();
    panel.remove();
  };
}
