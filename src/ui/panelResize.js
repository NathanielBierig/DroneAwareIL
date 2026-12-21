/**
 * @module ui/panelResize
 * @description Drag handles for the two desktop side panels (issue 53): the
 * data layers dock on the left and the conditions sidebar on the right. A
 * handle sits on the panel's inner edge; dragging it, or the arrow keys while
 * it has focus, sets the panel's width CSS variable on <html>. Nothing is
 * stored: every visit opens at the default widths (owner, 2026-12-16).
 *
 * The panels stay on their physical sides in Hebrew too (see side-dock.css and
 * region-sidebar.css), so all the math here is in physical pixels: the right
 * arrow key moves the edge to the right in both languages.
 */

/** Map width the panels always leave free, in CSS px. */
export const MAP_MIN_PX = 320;

/** Size limits per panel. `cssVar` is the variable the stylesheets read. */
export const PANELS = Object.freeze({
  left: Object.freeze({ cssVar: '--side-dock-width', min: 220, max: 520 }),
  right: Object.freeze({
    cssVar: '--region-sidebar-width',
    min: 300,
    max: 720,
  }),
});

/**
 * The default widths before any drag, the same clamps as the stylesheets
 * (side-dock.css, region-sidebar.css; a test keeps them equal). `left` is the
 * whole left side over the map: the edge strip and the open dock.
 * @param {number} viewport Window width, CSS px.
 */
export function defaultPanelWidths(viewport) {
  const clamp = (min, share, max) =>
    Math.min(max, Math.max(min, viewport * share));
  return {
    strip: 48,
    dock: clamp(240, 0.24, 300),
    sidebar: clamp(320, 0.34, 440),
  };
}

/** Arrow key step, and the bigger step with Shift. */
export const KEY_STEP_PX = 16;
export const KEY_BIG_STEP_PX = 64;

/**
 * The widest this panel may be: its own maximum, or less when the window
 * would otherwise leave the map narrower than MAP_MIN_PX. Never below the
 * panel's minimum (a tiny window gets a narrow map, not a broken panel).
 * @param {'left'|'right'} side
 * @param {{viewport: number, reserved: number}} room `reserved` is everything
 *   else across the window: the edge strip and the other panel.
 */
export function maxWidth(side, { viewport, reserved }) {
  const { min, max } = PANELS[side];
  return Math.max(
    min,
    Math.min(max, Math.floor(viewport - reserved - MAP_MIN_PX)),
  );
}

/** `px` held between the panel's minimum and maxWidth(). */
export function clampWidth(side, px, room) {
  return Math.round(
    Math.min(maxWidth(side, room), Math.max(PANELS[side].min, px)),
  );
}

/**
 * The width a pointer at `clientX` asks for. The left panel starts after the
 * edge strip and grows to the right; the right panel ends at the window edge
 * and grows to the left.
 * @param {'left'|'right'} side
 * @param {number} clientX
 * @param {{viewport: number, strip: number}} frame
 */
export function widthFromPointer(side, clientX, { viewport, strip }) {
  return side === 'left' ? clientX - strip : viewport - clientX;
}

/**
 * The width after a key press, or null for a key the handle does not use.
 * Home and End go to the limits.
 */
export function widthFromKey(side, key, { width, shift = false, room }) {
  const step = shift ? KEY_BIG_STEP_PX : KEY_STEP_PX;
  // Physical direction: the right arrow moves the edge right.
  const grow = side === 'left' ? 1 : -1;
  if (key === 'ArrowRight') return clampWidth(side, width + grow * step, room);
  if (key === 'ArrowLeft') return clampWidth(side, width - grow * step, room);
  if (key === 'Home') return PANELS[side].min;
  if (key === 'End') return maxWidth(side, room);
  return null;
}

/**
 * Wire one handle.
 * @param {object} o
 * @param {Window} o.win
 * @param {Document} o.doc
 * @param {HTMLElement} o.handle role="separator" element on the panel's edge.
 * @param {'left'|'right'} o.side
 * @param {() => number} o.currentWidth The panel's width now, in px.
 * @param {() => number} o.reserved Width of everything else across the window.
 * @param {() => number} [o.strip] Left edge strip width (left panel only).
 * @param {() => void} [o.toggle] Collapse or open the panel (Enter key).
 * @param {() => void} [o.onChange] Called just before the width changes.
 * @returns {{apply(px: number): void, reclamp(): void}}
 */
export function bindPanelResize({
  win,
  doc,
  handle,
  side,
  currentWidth,
  reserved,
  strip = () => 0,
  toggle,
  onChange = () => {},
}) {
  const { cssVar } = PANELS[side];
  const root = doc.documentElement;
  const room = () => ({ viewport: win.innerWidth, reserved: reserved() });

  const syncAria = (px) => {
    handle.setAttribute('aria-valuemin', String(PANELS[side].min));
    handle.setAttribute('aria-valuemax', String(maxWidth(side, room())));
    handle.setAttribute('aria-valuenow', String(Math.round(px)));
  };
  const apply = (px) => {
    const width = clampWidth(side, px, room());
    onChange();
    root.style.setProperty(cssVar, `${width}px`);
    syncAria(width);
  };

  // Drag: one write per animation frame, and the pointer is captured so the
  // map never sees the moves.
  let pending = null;
  let frame = 0;
  const flush = () => {
    frame = 0;
    if (pending !== null) apply(pending);
    pending = null;
  };
  const onMove = (event) => {
    pending = widthFromPointer(side, event.clientX, {
      viewport: win.innerWidth,
      strip: strip(),
    });
    if (!frame) frame = win.requestAnimationFrame(flush);
  };
  const stop = (event) => {
    handle.removeEventListener('pointermove', onMove);
    handle.removeEventListener('pointerup', stop);
    handle.removeEventListener('pointercancel', stop);
    handle.removeEventListener('lostpointercapture', stop);
    try {
      handle.releasePointerCapture?.(event.pointerId);
    } catch {
      // the capture already ended
    }
    doc.body.classList.remove('panel-resizing');
    if (frame) win.cancelAnimationFrame(frame);
    flush();
  };
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    try {
      handle.setPointerCapture?.(event.pointerId);
    } catch {
      // no live pointer with this id (a synthetic event): plain events still work
    }
    doc.body.classList.add('panel-resizing');
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
    // A capture lost any other way ends the drag too, so the page is never
    // left in the resizing state (cursor and text selection off).
    handle.addEventListener('lostpointercapture', stop);
  });
  // Double click: back to the default width.
  handle.addEventListener('dblclick', () => {
    onChange();
    root.style.removeProperty(cssVar);
    syncAria(currentWidth());
  });

  handle.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      if (!toggle) return;
      event.preventDefault();
      toggle();
      return;
    }
    const next = widthFromKey(side, event.key, {
      width: currentWidth(),
      shift: event.shiftKey,
      room: room(),
    });
    if (next === null) return;
    event.preventDefault();
    apply(next);
  });
  handle.addEventListener('focus', () => syncAria(currentWidth()));

  // A smaller window must not squeeze the map away: hold a width the user set
  // inside the new limits. The default widths are already relative (CSS).
  const reclamp = () => {
    if (root.style.getPropertyValue(cssVar)) apply(currentWidth());
  };
  win.addEventListener('resize', reclamp);
  syncAria(currentWidth());
  return { apply, reclamp };
}
