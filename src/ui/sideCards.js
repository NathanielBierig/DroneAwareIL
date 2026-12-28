import { t } from '../i18n/index.js';

/**
 * Cards attached to the side dock (ticket 19): the zone card and the GNSS hex
 * card show in a column just right of the data layers panel, never floating
 * over the middle of the map. The reticle on the map still marks the spot.
 *
 * It takes the place of the map's world-overlay host for these layers: the
 * same calls (setEntries, clearSource, setVisible, hitTest), so the layers
 * need no change. Each source keeps its own slot, so a zone card and a hex
 * card for the same click show one above the other.
 *
 * Cards stay small (issue 51). A card opens as its title and first line, with
 * the rest behind "More"; after a few seconds, or when the map is touched, it
 * shrinks to the title line, and a click on the title opens it in full. A card's
 * `pinned` line (an official zone's AIP line) stays under the folded title. All
 * lines stay in the page (the official AIP wording included). The cards move
 * aside when they would cover the clicked point. Escape closes them (issue 91).
 *
 * On a phone a card never covers an open sheet (issue 121): the cards stay
 * above the conditions sheet, fold to their titles when that is what fits, and
 * give way one at a time when nothing does. A card may cover the clicked spot
 * rather than show nothing. Under the Layers sheet they hide (side-dock.css).
 * The "zone data unavailable" warning is never covered either (issue 133).
 */

/** Sent on the document when the REPLAY banner moves the column (replayBanner.js). */
export const BANNER_SPACE_EVENT = 'gev:replay-banner-space';
/** How long a new card stays open before it shrinks to its title line. */
export const SIDE_CARD_COLLAPSE_MS = 7000;
/** A card published this soon after a click on the map was asked for again. */
const TAP_REOPEN_MS = 1000;
/** A pointer that moves further than this is a drag, not a click. */
const TAP_SLOP_PX = 6;
/** Room kept around the clicked point, for the reticle. */
const POINT_PAD_PX = 28;
/** Where the column may sit, tried in this order (see side-dock.css). */
const PLACES = ['', 'end', 'low'];
/** Room kept between a card and the sheet under it. */
const SHEET_GAP_PX = 6;
/** A card squeezed below this says nothing: it hides instead. */
const MIN_CARD_PX = 40;
/** The column has no room: hidden until the sheet is lowered (side-dock.css). */
export const AWAY_CLASS = 'side-cards--away';
/** Folded titles side by side: one line of map for two cards (phone). */
export const ROW_CLASS = 'side-cards--row';
/** One card with no room, while another still shows. */
export const GAVE_WAY_CLASS = 'side-card--gave-way';

/** True when the point (viewport pixels) is under, or right beside, one of the boxes. */
export function coversPoint(rects, point, pad = POINT_PAD_PX) {
  return rects.some(
    (r) =>
      r.width > 0 &&
      r.height > 0 &&
      point.x >= r.left - pad &&
      point.x <= r.right + pad &&
      point.y >= r.top - pad &&
      point.y <= r.bottom + pad,
  );
}

/** A field where Escape belongs to the typing, not to the cards. */
const FIELD = 'input, textarea, select, [contenteditable]';

/** A CSS colour string for the card's edge, or null. */
const cssAccent = (accent) =>
  typeof accent === 'string' && accent.trim() ? accent.trim() : null;

/** The plain words of one card (title and detail lines), for rendering and tests. */
export function sideCardParts(entry) {
  return {
    id: String(entry?.id ?? ''),
    title: typeof entry?.title === 'string' ? entry.title : '',
    details: (Array.isArray(entry?.details) ? entry.details : [])
      .filter((line) => typeof line === 'string' && line.trim())
      .map((line) => line.trim()),
    pinned: typeof entry?.pinned === 'string' ? entry.pinned.trim() : '',
    accent: cssAccent(entry?.accent),
  };
}

/**
 * A side card host bound to a document. The column element is made on first
 * use and appended to the body. Order of sources: first come, first shown.
 * @param {{document?: Document, setTimeout?: Function, clearTimeout?: Function,
 *   now?: () => number}} [options]
 */
export function createSideCards({
  document: doc = globalThis.document,
  setTimeout: later = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: cancel = (timer) => globalThis.clearTimeout(timer),
  now = () => Date.now(),
} = {}) {
  /** @type {Map<string, {entries: object[], visible: boolean}>} */
  const sources = new Map();
  let column = null;
  /** How each card on screen is folded: 'open', 'full' or 'collapsed'. */
  const states = new Map();
  let press = null;
  /** The last click on the map: {x, y, at}. Null once the map has moved. */
  let tap = null;

  const onMap = (event) => Boolean(event.target?.closest?.('#cesiumContainer'));

  function setMode(state, mode) {
    state.mode = mode;
    cancel(state.timer);
    state.apply?.();
  }

  function collapseAll() {
    for (const state of states.values()) setMode(state, 'collapsed');
    place();
  }

  function forget(key) {
    cancel(states.get(key)?.timer);
    states.delete(key);
  }

  /** The card's fold state: fresh for a new card, or one clicked again. */
  function stateFor(key) {
    let state = states.get(key);
    const askedAgain =
      tap && now() - tap.at < TAP_REOPEN_MS && state?.seenTap !== tap;
    if (state && !askedAgain) return state;
    cancel(state?.timer);
    state = { mode: 'open', seenTap: tap };
    state.timer = later(() => {
      setMode(state, 'collapsed');
      place();
    }, SIDE_CARD_COLLAPSE_MS);
    states.set(key, state);
    return state;
  }

  /**
   * The phone's conditions sheet where it stands under the cards (viewport
   * px), or null: desktop, no sheet on screen, or the sheet beside the map.
   * Worked out from the sheet's set height, so it is right while it moves.
   */
  function sheetUnder() {
    const body = doc.body;
    if (!body?.classList?.contains('mobile-shell')) return null;
    const sidebar = doc.getElementById?.('region-sidebar');
    const sheet = sidebar?.getBoundingClientRect();
    if (!sheet?.width || !sheet.height) return null;
    const column_ = column.getBoundingClientRect();
    if (sheet.left >= column_.right || sheet.right <= column_.left) return null;
    const grab = doc.getElementById('region-sidebar-toggle');
    const set = parseFloat(body.style.getPropertyValue('--region-sheet-h'));
    if (!Number.isFinite(set))
      return { top: grab?.getBoundingClientRect().top || sheet.top };
    const extra = parseFloat(
      doc.defaultView
        ?.getComputedStyle(body)
        .getPropertyValue('--region-sheet-extra'),
    );
    return {
      top: sheet.bottom - set - (extra || 0) - (grab?.offsetHeight ?? 0),
    };
  }

  /**
   * The highest thing the cards must stay above on a phone, or null: the
   * conditions sheet, or the "zone data unavailable" warning (issue 133). The
   * warning stands on the sheet, or beside it on a phone held sideways. On a
   * sheet its top is worked out, as it too moves with a transition.
   */
  function floorUnder() {
    const sheet = sheetUnder();
    const note = doc.getElementById?.('zones-note');
    if (!doc.body?.classList?.contains('mobile-shell') || note?.hidden)
      return sheet;
    const rect = note?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return sheet;
    const cards = column.getBoundingClientRect();
    if (rect.left >= cards.right || rect.right <= cards.left) return sheet;
    return {
      top: sheet ? sheet.top - SHEET_GAP_PX - rect.height : rect.top,
    };
  }

  /** Where the REPLAY banner ends, or 0 without one. */
  function bannerBottom() {
    const banner = doc.getElementById?.('replay-banner');
    return banner && !banner.hidden ? banner.getBoundingClientRect().bottom : 0;
  }

  const cardRects = () =>
    [...column.children].map((card) => card.getBoundingClientRect());

  /** Try each place in turn; true once one suits `ok`. */
  const tryPlaces = (ok) =>
    PLACES.some((where) => {
      column.dataset.place = where;
      return ok(cardRects());
    });

  /** Keep the clicked point, and on a phone the open sheet, in the clear. */
  function place() {
    if (!column || column.hidden) return;
    column.classList.remove(AWAY_CLASS, ROW_CLASS);
    for (const card of column.children) {
      card.style.maxHeight = '';
      card.classList.remove(GAVE_WAY_CLASS);
    }
    const sheet = floorUnder();
    if (!sheet) {
      column.style.removeProperty('--side-cards-floor');
      if (tap && !tryPlaces((rects) => !coversPoint(rects, tap)))
        column.dataset.place = '';
      return;
    }
    const view = doc.defaultView;
    column.style.setProperty(
      '--side-cards-floor',
      `${Math.ceil(view.innerHeight - sheet.top + SHEET_GAP_PX)}px`,
    );
    const ceiling = bannerBottom();
    const fits = (rects) =>
      rects.every(
        (r) => !r.height || (r.bottom <= sheet.top && r.top >= ceiling),
      );
    const clear = (rects) => fits(rects) && !(tap && coversPoint(rects, tap));
    if (tryPlaces(clear)) return;
    // Titles only: the spot and the verdict both stay readable.
    for (const state of states.values())
      if (state.mode === 'open') setMode(state, 'collapsed');
    // Then one card gives way at a time, so that the others still answer. A
    // zone goes first: the conditions sheet names it, but has no replayed GNSS
    // answer. A card the visitor opened in full goes last.
    const spare = (card) =>
      (card.dataset.mode === 'full' ? 2 : 0) +
      (card.dataset.source === 'drone-airspace' ? 0 : 1);
    const giveWay = [...column.children].sort((a, b) => spare(a) - spare(b));
    // Covering the spot's marker beats showing no answer: a second round
    // keeps clear of the sheet and the banner only.
    for (const ok of [clear, fits]) {
      for (const next of [null, ...giveWay.slice(0, -1)]) {
        next?.classList.add(GAVE_WAY_CLASS);
        if (roomFor(sheet, fits, ok)) return;
      }
      for (const card of giveWay) card.classList.remove(GAVE_WAY_CLASS);
    }
    column.dataset.place = '';
    column.classList.add(AWAY_CLASS);
  }

  /** Find a place for the cards still showing, folded as they are. */
  function roomFor(sheet, fits, clear) {
    column.classList.remove(ROW_CLASS);
    if (tryPlaces(clear)) return true;
    column.classList.add(ROW_CLASS);
    if (tryPlaces(clear)) return true;
    column.classList.remove(ROW_CLASS);
    // A card the visitor opened in full scrolls in the room there is.
    const cards = [...column.children].filter(
      (card) => !card.classList.contains(GAVE_WAY_CLASS),
    );
    for (const card of cards) card.style.maxHeight = '';
    if (!cards.some((card) => card.dataset.mode === 'full')) return false;
    column.dataset.place = '';
    const room = Math.floor(
      (sheet.top - column.getBoundingClientRect().top) / cards.length -
        SHEET_GAP_PX,
    );
    if (room < MIN_CARD_PX) return false;
    for (const card of cards) card.style.maxHeight = `${room}px`;
    if (tryPlaces(fits)) return true;
    for (const card of cards) card.style.maxHeight = '';
    return false;
  }

  /** The sheets move by classes and styles on <body>; the window can turn. */
  function watchSheets() {
    const view = doc.defaultView;
    view?.addEventListener?.('resize', place);
    // The zone warning comes and goes, and wraps by language and width.
    const note = doc.getElementById?.('zones-note');
    if (note && view?.MutationObserver)
      new view.MutationObserver(place).observe(note, {
        attributeFilter: ['hidden'],
      });
    if (note && view?.ResizeObserver)
      new view.ResizeObserver(place).observe(note);
    if (!view?.MutationObserver || !doc.body) return;
    new view.MutationObserver(place).observe(doc.body, {
      attributes: true,
      attributeFilter: [
        'class',
        'style',
        'data-region-sheet',
        'data-mobile-sheet',
      ],
    });
  }

  function watchMap() {
    const listen = (type, fn) =>
      doc.addEventListener(type, fn, { capture: true, passive: true });
    // The column moved down or back up: keep the clicked point clear (issue 84).
    listen(BANNER_SPACE_EVENT, place);
    listen('pointerdown', (event) => {
      press = onMap(event) ? { x: event.clientX, y: event.clientY } : null;
      if (press) collapseAll();
    });
    listen('pointerup', (event) => {
      if (!press) return;
      const moved = Math.hypot(
        event.clientX - press.x,
        event.clientY - press.y,
      );
      tap =
        moved > TAP_SLOP_PX
          ? null
          : { x: event.clientX, y: event.clientY, at: now() };
      press = null;
    });
    listen('wheel', (event) => {
      if (!onMap(event)) return;
      tap = null;
      collapseAll();
    });
  }
  // Listening from the start: the click that makes the first card counts.
  if (doc) watchMap();

  /** Where focus was before it moved into the cards. */
  let focusBefore = null;

  /** Escape closes every card on show. Dialogs, menus, Help and panels act
   * first: they listen below the window and prevent the default, so one press
   * does one thing. */
  function onEscape(event) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (!column?.isConnected || column.hidden) return;
    if (event.target?.matches?.(FIELD)) return;
    if (doc.querySelector?.('dialog[open]')) return;
    event.preventDefault();
    const hadFocus = column.contains(doc.activeElement);
    for (const entry of sources.values()) {
      if (!entry.visible) continue;
      const closed = entry.entries;
      entry.entries = [];
      closed.forEach(dismissed);
    }
    render();
    if (!hadFocus) return;
    let back = focusBefore?.isConnected ? focusBefore : null;
    if (!back) {
      back = doc.getElementById?.('cesiumContainer');
      back?.setAttribute('tabindex', '-1');
    }
    back?.focus({ preventScroll: true });
  }
  (doc?.defaultView ?? doc)?.addEventListener('keydown', onEscape);

  const slot = (sourceId) => {
    let entry = sources.get(sourceId);
    if (!entry) {
      entry = { entries: [], visible: true };
      sources.set(sourceId, entry);
    }
    return entry;
  };

  function ensureColumn() {
    if (column || !doc?.body) return column;
    column = doc.createElement('div');
    column.id = 'side-cards';
    column.className = 'side-cards';
    column.setAttribute('aria-live', 'polite');
    column.hidden = true;
    column.addEventListener?.('focusin', (event) => {
      if (event.relatedTarget && !column.contains(event.relatedTarget))
        focusBefore = event.relatedTarget;
    });
    doc.body.appendChild(column);
    watchSheets();
    return column;
  }

  /** Tell the card's layer the visitor closed it, so it does not publish it
   * again on its next redraw or refresh. */
  const dismissed = (card) => card?.onDismiss?.();

  function cardElement(sourceId, parts) {
    const key = `${sourceId} ${parts.id}`;
    const state = stateFor(key);
    const make = (tag, className, text) => {
      const element = doc.createElement(tag);
      element.className = className;
      if (text !== undefined) element.textContent = text;
      return element;
    };
    const button = (className, text) => {
      const element = doc.createElement('button');
      element.className = className;
      if (text !== undefined) element.textContent = text;
      element.type = 'button';
      return element;
    };
    const card = make('section', 'side-card');
    card.dataset.source = sourceId;
    card.dataset.cardId = parts.id;
    if (parts.accent)
      card.style.setProperty('--side-card-accent', parts.accent);

    const title = make('h3', 'side-card-title');
    const fold = button('side-card-fold', parts.title);
    title.appendChild(fold);
    card.appendChild(title);
    const [keyFact, ...others] = parts.details;
    const lead = keyFact ? make('p', 'side-card-detail', keyFact) : null;
    if (lead) card.appendChild(lead);
    // Already part of the open card's lines, so it shows only while folded.
    const pinned = parts.pinned
      ? make('p', 'side-card-pinned', parts.pinned)
      : null;
    if (pinned) card.appendChild(pinned);
    const rest = make('div', 'side-card-rest');
    for (const line of others)
      rest.appendChild(make('p', 'side-card-detail', line));
    const toggle = others.length ? button('side-card-more') : null;
    if (toggle) card.append(rest, toggle);

    state.apply = () => {
      const collapsed = state.mode === 'collapsed';
      const full = state.mode === 'full';
      card.dataset.mode = state.mode;
      fold.setAttribute('aria-expanded', String(!collapsed));
      if (lead) lead.hidden = collapsed;
      if (pinned) pinned.hidden = !collapsed;
      rest.hidden = !full;
      if (toggle) {
        toggle.hidden = collapsed;
        toggle.textContent = full ? t('Less') : t('More');
        toggle.setAttribute('aria-expanded', String(full));
      }
    };
    state.apply();
    // A click on the title line folds the card away, or opens it in full.
    fold.addEventListener('click', () => {
      setMode(state, state.mode === 'collapsed' ? 'full' : 'collapsed');
      place();
    });
    toggle?.addEventListener('click', () => {
      setMode(state, state.mode === 'full' ? 'open' : 'full');
      place();
    });

    const close = button('side-card-close', '×');
    close.setAttribute('aria-label', t('Close'));
    close.title = t('Close');
    close.addEventListener('click', () => {
      // Hide this card until its layer publishes a new one (another click).
      const entry = sources.get(sourceId);
      if (entry) {
        const closed = entry.entries.find((e) => String(e.id) === parts.id);
        entry.entries = entry.entries.filter((e) => e !== closed);
        dismissed(closed);
      }
      forget(key);
      render();
    });
    card.appendChild(close);
    return card;
  }

  function render() {
    const el = ensureColumn();
    if (!el) return;
    el.replaceChildren();
    for (const [sourceId, entry] of sources) {
      if (!entry.visible) continue;
      for (const card of entry.entries) {
        const parts = sideCardParts(card);
        if (!parts.title && !parts.details.length) continue;
        el.appendChild(cardElement(sourceId, parts));
      }
    }
    el.hidden = el.childElementCount === 0;
    // Drop the fold state of cards that are no longer published.
    const published = new Set(
      [...sources].flatMap(([sourceId, entry]) =>
        entry.entries.map((card) => `${sourceId} ${String(card?.id ?? '')}`),
      ),
    );
    for (const key of [...states.keys()]) if (!published.has(key)) forget(key);
    place();
  }

  return {
    setEntries(sourceId, entries) {
      slot(sourceId).entries = Array.isArray(entries) ? [...entries] : [];
      render();
    },
    clearSource(sourceId) {
      const entry = sources.get(sourceId);
      if (!entry) return false;
      entry.entries = [];
      render();
      return true;
    },
    setVisible(sourceId, visible) {
      slot(sourceId).visible = visible !== false;
      render();
    },
    /** The map slid under the last click: its spot is now here (client px). */
    moveTap(x, y) {
      if (!tap) return;
      // The same object: a new one would read as a fresh click and reopen cards.
      tap.x = x;
      tap.y = y;
      place();
    },
    /** The cards are page elements, not drawn on the map: a map click never hits one. */
    hitTest() {
      return null;
    },
    /** What is on show, for tests and the console. */
    shown() {
      return [...sources]
        .filter(([, entry]) => entry.visible)
        .flatMap(([sourceId, entry]) =>
          entry.entries.map((card) => ({ sourceId, ...sideCardParts(card) })),
        );
    },
  };
}

/** The page's one side card host (created lazily, so tests and other pages pay nothing). */
let _shared = null;
export function sideCards() {
  if (!_shared) _shared = createSideCards();
  return _shared;
}
