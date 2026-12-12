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
 */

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
    accent: cssAccent(entry?.accent),
  };
}

/**
 * A side card host bound to a document. The column element is made on first
 * use and appended to the body. Order of sources: first come, first shown.
 * @param {{document?: Document}} [options]
 */
export function createSideCards({ document: doc = globalThis.document } = {}) {
  /** @type {Map<string, {entries: object[], visible: boolean}>} */
  const sources = new Map();
  let column = null;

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
    doc.body.appendChild(column);
    return column;
  }

  function cardElement(sourceId, parts) {
    const card = doc.createElement('section');
    card.className = 'side-card';
    card.dataset.source = sourceId;
    card.dataset.cardId = parts.id;
    if (parts.accent) card.style.setProperty('--side-card-accent', parts.accent);
    const title = doc.createElement('h3');
    title.className = 'side-card-title';
    title.textContent = parts.title;
    card.appendChild(title);
    for (const line of parts.details) {
      const p = doc.createElement('p');
      p.className = 'side-card-detail';
      p.textContent = line;
      card.appendChild(p);
    }
    const close = doc.createElement('button');
    close.type = 'button';
    close.className = 'side-card-close';
    close.setAttribute('aria-label', t('Close'));
    close.title = t('Close');
    close.textContent = '×';
    close.addEventListener('click', () => {
      // Hide this card until its layer publishes a new one (another click).
      const entry = sources.get(sourceId);
      if (entry) entry.entries = entry.entries.filter((e) => String(e.id) !== parts.id);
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
