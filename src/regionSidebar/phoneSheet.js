// The conditions side bar as a phone bottom sheet (issue 22). Three heights:
// down (only the slim verdict bar), half and full.
//
// State lives on <body>, so the stylesheet does the layout:
//   region-sidebar-collapsed     down (the class the side bar already used)
//   (no class, no attribute)     half
//   data-region-sheet="full"     full
// and --region-sheet-h holds the sheet's height in px (set here, also while
// dragging). Keeping the old class for "down" means a map click, which
// removes it (boot.js), raises the sheet to half with no extra code.
//
// Gestures:
// - the grab bar (the existing toggle button): tap steps up, drag moves the
//   sheet; pointer events, so a mouse works too;
// - the sheet when down: tap raises it to half, drag moves it;
// - the content when raised (touch only): a pull down while scrolled to the
//   top lowers it, a push up from half raises it to full. Everything else is
//   ordinary scrolling.
import { COLLAPSED_CLASS, PHONE_MAX_PX } from './collapse.js';
import { isPhoneWindow, LANDSCAPE_PHONE_QUERY } from '../config/phone.js';
import {
  TAP_SLOP_PX,
  clampHeight,
  sideHeights,
  snapAfterDrag,
  snapAfterTap,
  snapHeights,
} from './sheetSnap.js';

export const FULL_ATTR = 'data-region-sheet';
export const DRAGGING_CLASS = 'region-sheet-dragging';
const HEIGHT_VAR = '--region-sheet-h';
const HANDLE_PX = 24;
const NOT_A_PULL =
  'input, select, textarea, label, a, [contenteditable]:not([contenteditable="false"]), [role="slider"]';

/**
 * Where the raised sheet's top edge is (or is heading), in viewport px; null
 * when it covers no map (desktop, or the sheet is down). Worked out from the
 * sheet's set height, so it is right while the sheet is still moving.
 * @param {Window} win @param {Document} doc
 */
export function raisedSheetTop(win, doc) {
  if (
    !isPhoneWindow(win.innerWidth, PHONE_MAX_PX, win) ||
    snapOf(doc.body) === 'peek'
  )
    return null;
  const sidebar = doc.getElementById('region-sidebar');
  const grab = doc.getElementById('region-sidebar-toggle');
  const height = parseFloat(doc.body.style.getPropertyValue(HEIGHT_VAR));
  if (!sidebar || !grab || !Number.isFinite(height)) return null;
  return sidebar.getBoundingClientRect().bottom - height - grab.offsetHeight;
}

/** Whether the phone is held sideways, with the sheet beside the map. */
const isSideways = (win) =>
  win.matchMedia?.(LANDSCAPE_PHONE_QUERY)?.matches === true;

/**
 * On a phone held sideways the raised sheet and the bar stand at the two sides
 * of the map: what is left open between them, `{from, to}` in viewport px. Null
 * for a bottom sheet, or while the sheet is down.
 * @param {Window} win @param {Document} doc
 */
export function openMapStrip(win, doc) {
  if (!isSideways(win) || snapOf(doc.body) === 'peek') return null;
  const box = (id) => doc.getElementById(id)?.getBoundingClientRect();
  const sheet = box('region-sidebar');
  const bar = box('mobile-tab-bar');
  if (!sheet?.width) return null;
  return sheet.left > win.innerWidth - sheet.right
    ? { from: bar?.width ? bar.right : 0, to: sheet.left }
    : { from: sheet.right, to: bar?.width ? bar.left : win.innerWidth };
}

/** @param {HTMLElement} body */
export function snapOf(body) {
  if (body.classList.contains(COLLAPSED_CLASS)) return 'peek';
  return body.getAttribute(FULL_ATTR) === 'full' ? 'full' : 'half';
}

/** @param {HTMLElement} body @param {'peek'|'half'|'full'} snap */
export function setSnapOn(body, snap) {
  body.classList.toggle(COLLAPSED_CLASS, snap === 'peek');
  if (snap === 'full') body.setAttribute(FULL_ATTR, 'full');
  else body.removeAttribute(FULL_ATTR);
}

/**
 * @param {{ win: Window, doc: Document, sidebar: HTMLElement, toggle: HTMLElement|null }} input
 * @returns {{ isPhone: () => boolean, destroy: () => void }}
 */
export function bindPhoneSheet({ win, doc, sidebar, toggle }) {
  const body = doc.body;
  const isPhone = () => isPhoneWindow(win.innerWidth, PHONE_MAX_PX, win);
  const heights = () => {
    if (isSideways(win)) return sideHeights(win.innerHeight, HANDLE_PX);
    // The raised sheet stands on the credit line, which stands on the phone
    // tab bar (issues 63 and 72); ui/creditLineHeight.js measures the line.
    const bar = doc.getElementById('mobile-tab-bar');
    const top = bar?.getBoundingClientRect?.().top;
    const bottom = top > 0 ? win.innerHeight - top : 58;
    const credits =
      parseFloat(
        doc.documentElement?.style?.getPropertyValue('--credit-line-height'),
      ) || 0;
    return snapHeights(win.innerHeight, bottom + credits, HANDLE_PX);
  };

  let drag = null;
  // After a drag the browser may still send a click; swallow that one only.
  let suppressClick = false;
  const swallowNextClick = () => {
    suppressClick = true;
    win.setTimeout(() => {
      suppressClick = false;
    }, 400);
  };

  const apply = () => {
    if (!isPhone()) {
      body.removeAttribute(FULL_ATTR);
      body.style.removeProperty(HEIGHT_VAR);
      // The observer below runs this on every body class write, and a browser
      // counts remove() of an absent class as one: unguarded, it loops forever.
      if (body.classList.contains(DRAGGING_CLASS))
        body.classList.remove(DRAGGING_CLASS);
      return;
    }
    if (drag?.moving) return;
    body.style.setProperty(HEIGHT_VAR, `${heights()[snapOf(body)]}px`);
    toggle?.setAttribute('aria-expanded', String(snapOf(body) !== 'peek'));
  };

  const goTo = (snap) => {
    const was = snapOf(body);
    setSnapOn(body, snap);
    // Raised from down: start at the top of the briefing.
    if (was === 'peek' && snap !== 'peek') sidebar.scrollTop = 0;
    apply();
  };

  // --- dragging, shared by the pointer and touch paths ---
  const start = (y, from) => {
    drag = {
      from,
      y0: y,
      h0: heights()[from],
      h: heights()[from],
      last: [y, Date.now()],
      v: 0,
      moving: false,
    };
  };
  const move = (y) => {
    if (!drag) return false;
    if (!drag.moving) {
      if (Math.abs(y - drag.y0) < TAP_SLOP_PX) return false;
      drag.moving = true;
      body.classList.add(DRAGGING_CLASS);
    }
    const now = Date.now();
    const [ly, lt] = drag.last;
    if (now > lt) drag.v = (ly - y) / (now - lt);
    drag.last = [y, now];
    drag.h = clampHeight(drag.h0 + (drag.y0 - y), heights());
    body.style.setProperty(HEIGHT_VAR, `${Math.round(drag.h)}px`);
    return true;
  };
  const end = () => {
    const done = drag;
    drag = null;
    body.classList.remove(DRAGGING_CLASS);
    if (!done?.moving) return false;
    // A pause before letting go is not a flick.
    const v = Date.now() - done.last[1] > 120 ? 0 : done.v;
    goTo(
      snapAfterDrag({
        from: done.from,
        height: done.h,
        velocity: v,
        heights: heights(),
      }),
    );
    return true;
  };

  const listeners = [];
  const on = (target, type, fn, opts) => {
    target?.addEventListener(type, fn, opts);
    listeners.push(() => target?.removeEventListener(type, fn, opts));
  };

  // Grab bar, and the whole sheet while it is down: pointer events.
  const pointerDown = (event) => {
    if (!isPhone() || event.button > 0) return;
    if (event.currentTarget === sidebar && snapOf(body) !== 'peek') return;
    start(event.clientY, snapOf(body));
    drag.pointer = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const pointerMove = (event) => {
    if (drag?.pointer === event.pointerId) move(event.clientY);
  };
  const pointerUp = (event) => {
    if (drag?.pointer !== event.pointerId) return;
    if (end()) swallowNextClick();
  };
  for (const el of [toggle, sidebar]) {
    on(el, 'pointerdown', pointerDown);
    on(el, 'pointermove', pointerMove);
    on(el, 'pointerup', pointerUp);
    on(el, 'pointercancel', () => {
      drag = null;
      body.classList.remove(DRAGGING_CLASS);
      apply();
    });
  }

  // Taps. Capture phase on the sheet, so a tap on the verdict bar while down
  // raises the sheet instead of running the bar's own "back to top".
  on(toggle, 'click', (event) => {
    if (!isPhone()) return;
    event.stopImmediatePropagation();
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    goTo(snapAfterTap(snapOf(body), isSideways(win)));
  });
  on(
    sidebar,
    'click',
    (event) => {
      if (!isPhone()) return;
      if (suppressClick) {
        suppressClick = false;
        event.stopPropagation();
        event.preventDefault();
        return;
      }
      if (snapOf(body) !== 'peek') return;
      event.stopPropagation();
      event.preventDefault();
      goTo('half');
    },
    true,
  );

  // Content of the raised sheet: touch events, so native scrolling keeps
  // working until a pull is clearly meant for the sheet.
  let touch = null;
  on(
    sidebar,
    'touchstart',
    (event) => {
      touch = null;
      const snap = snapOf(body);
      if (!isPhone() || snap === 'peek' || event.touches.length !== 1) return;
      if (event.target?.closest?.(NOT_A_PULL)) return;
      const t = event.touches[0];
      touch = {
        id: t.identifier,
        x: t.clientX,
        y: t.clientY,
        snap,
        claimed: false,
      };
    },
    { passive: true },
  );
  on(
    sidebar,
    'touchmove',
    (event) => {
      if (!touch) return;
      const t = [...event.touches].find((x) => x.identifier === touch.id);
      if (!t || event.touches.length !== 1) {
        touch = null;
        return;
      }
      const dx = t.clientX - touch.x;
      const dy = t.clientY - touch.y;
      if (!touch.claimed) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) return;
        const vertical = Math.abs(dy) > Math.abs(dx) * 1.25;
        const pullDown = dy > 0 && sidebar.scrollTop <= 0;
        // Sideways, half is already the whole height: a push up scrolls.
        const pushUp = dy < 0 && touch.snap === 'half' && !isSideways(win);
        if (!vertical || !(pullDown || pushUp) || !event.cancelable) {
          touch = null;
          return;
        }
        touch.claimed = true;
        start(touch.y, touch.snap);
      }
      event.preventDefault();
      move(t.clientY);
    },
    { passive: false },
  );
  const touchEnd = () => {
    if (touch?.claimed) {
      end();
      swallowNextClick();
    }
    touch = null;
  };
  on(sidebar, 'touchend', touchEnd, { passive: true });
  on(sidebar, 'touchcancel', touchEnd, { passive: true });

  // Other code changes the class (a map click raises the sheet): follow it.
  const observer = new win.MutationObserver(apply);
  observer.observe(body, {
    attributes: true,
    attributeFilter: ['class', FULL_ATTR],
  });
  on(win, 'resize', apply);
  apply();

  return {
    isPhone,
    destroy() {
      observer.disconnect();
      for (const off of listeners) off();
    },
  };
}
