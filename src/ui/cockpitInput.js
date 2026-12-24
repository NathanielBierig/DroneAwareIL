/** Route Cockpit keys while preserving the active disclosure and form-control owner. */
import { followedOf } from '../data/followed.js';
import { lookKeyStep } from '../cockpitLook.js';
import { isPointerFree } from '../data/inputOwnership.js';
import { inputFor } from '../input/dispatcher.js';
import { findInput, findQuery } from '../render/rendererOf.js';
import { trackedPositionNow } from './cockpitCamera.js';

/** How far from the followed track a double-click may land, CSS pixels. */
export const SUBJECT_DOUBLE_CLICK_RADIUS_PX = 32;

/**
 * Whether a double-click landed on the followed track's mark.
 * @param {{x: number, y: number}|null} click Canvas position of the click.
 * @param {{x: number, y: number}|null|undefined} subject Canvas position of
 *   the track, or nothing when it is off screen.
 * @param {number} [radiusPx]
 */
export function doubleClickHitsSubject(
  click,
  subject,
  radiusPx = SUBJECT_DOUBLE_CLICK_RADIUS_PX,
) {
  if (!click || !subject) return false;
  const distance = Math.hypot(click.x - subject.x, click.y - subject.y);
  return Number.isFinite(distance) && distance <= radiusPx;
}

/** Where the track `kind` would ride is drawn now, as a world position. */
function subjectWorldPosition(kind) {
  if (kind === 'aircraft')
    return trackedPositionNow(this.viewer, followedOf(this.viewer));
  // An application's subject has no position before its view is entered.
  return null;
}

/** The followed track's canvas position now, or null off screen. */
function subjectCanvasPosition() {
  const kind = this.resolveEntryKind();
  const world = kind ? subjectWorldPosition.call(this, kind) : null;
  if (!world) return null;
  return findQuery(this.viewer)?.project(world) ?? null;
}

/**
 * Enter first person when the followed track itself is double-clicked: the
 * same entry, and the same gates, as the entry buttons. A
 * double-click anywhere else, or one a tool owns (drawing ends a shape with
 * one), is left alone.
 * @param {{x: number, y: number}|null|undefined} position Canvas position.
 * @returns {boolean} True when it landed on the followed track, entered or
 *   refused by the gate: the caller does nothing else with it.
 */
export function onSceneDoubleClick(position) {
  if (this.active || this.destroyed || !isPointerFree()) return false;
  if (!Number.isFinite(position?.x) || !Number.isFinite(position?.y))
    return false;
  if (!doubleClickHitsSubject(position, subjectCanvasPosition.call(this)))
    return false;
  this.enter();
  return true;
}

/** Hold the renderer's own double-click follow off; returns the release. */
const holdStockFollow = (viewer) =>
  findInput(viewer)?.behaviours?.dblclickFollow?.suppress?.() ?? null;

/**
 * How long a press on the followed track keeps the stock follow off, and
 * how soon after a press the next one may end a double-click with it.
 */
const SUBJECT_PRESS_HOLD_MS = 700;

/** How far apart, CSS pixels, two presses of one double-click may land. */
const DOUBLE_CLICK_SLOP_PX = 8;

/**
 * Take the scene's double-click on the followed track for the Cockpit. The
 * renderer's own double-click follow lets go of whatever is followed when
 * the double-click does not land on something it can follow itself: on a
 * followed aircraft's model it would drop the very track the double-click
 * means to ride. It runs before any subscriber and cannot be refused from
 * one, so a press on the followed track holds it off for that press
 * (`behaviours.dblclickFollow`, a hold a `down` subscriber takes covers its
 * press), and the double-click it ends in enters. A double-click anywhere
 * else is the renderer's, as before. The renderer decides a double-click's
 * stock follow from its second press, as the hold stood when that press
 * went down, so a press that cannot end a double-click on the track (no
 * press on the track came just before it, at about the same spot) gives
 * its hold back at its release: a second press off the track then finds
 * the follow free. `this.holdStockFollow`, when set, takes
 * the hold in place of the renderer's input port (tests).
 * @returns {() => void} Stops listening and lets any hold go.
 */
export function routeSceneDoubleClick() {
  let input;
  try {
    input = inputFor(this.viewer);
  } catch {
    // A viewer with no input to take (headless tools, partial stubs) has no
    // double-click to route.
    return () => {};
  }
  let release = null;
  let timer = null;
  // The last left press (when, where, and whether it was on the track),
  // and whether the held press could end a double-click on the track.
  let last = null;
  let endsDouble = false;
  const drop = () => {
    globalThis.clearTimeout(timer);
    timer = null;
    release?.();
    release = null;
  };
  // Ambient `down`/`up` are the unmodified left button's, while the
  // pointer is free.
  const offDown = input.onPointer('down', ({ position }) => {
    drop();
    const at = Date.now();
    const onSubject =
      !this.destroyed &&
      isPointerFree() &&
      !this.active &&
      doubleClickHitsSubject(position, subjectCanvasPosition.call(this));
    endsDouble =
      !!last?.onSubject &&
      at - last.at <= SUBJECT_PRESS_HOLD_MS &&
      Math.hypot(position?.x - last.x, position?.y - last.y) <=
        DOUBLE_CLICK_SLOP_PX;
    last = { at, x: position?.x, y: position?.y, onSubject };
    if (!onSubject) return;
    release = this.holdStockFollow
      ? this.holdStockFollow()
      : holdStockFollow(this.viewer);
    // A press that ends in no double-click gives the follow back by itself.
    timer = globalThis.setTimeout(drop, SUBJECT_PRESS_HOLD_MS);
  });
  const offUp = input.onPointer('up', () => {
    if (!endsDouble) drop();
  });
  const offDouble = input.onPointer('dblclick', ({ position }) => {
    this.onSceneDoubleClick(position);
    // The hold covers the whole double-click: it is given back once the
    // dispatch is over.

    queueMicrotask(drop);
  });
  return () => {
    offDown();
    offUp();
    offDouble();
    drop();
  };
}

/**
 * Focus inside one of these keeps its arrows (and Home): text entry, sliders,
 * tabs, radio groups, lists and menus all move with them.
 */
const LOOK_KEY_OWNERS = [
  'input',
  'textarea',
  'select',
  '[contenteditable]',
  '[role=combobox]',
  '[role=grid]',
  '[role=menubar]',
  '[role=menuitemcheckbox]',
  '[role=menuitemradio]',
  '[role=scrollbar]',
  '[role=searchbox]',
  '[role=slider]',
  '[role=spinbutton]',
  '[role=textbox]',
  '[role=tree]',
  '[role=treeitem]',
  '[role=tab]',
  '[role=tablist]',
  '[role=radio]',
  '[role=radiogroup]',
  '[role=listbox]',
  '[role=menu]',
  '[role=menuitem]',
  '[role=option]',
].join(', ');

/**
 * Turn a provider's view with the arrow keys (Shift for 45° steps) and bring
 * it back to its rest with Home or 0. Only a view with a look turns, and only
 * while focus is on the scene or a plain HUD button.
 * @returns {boolean} True when the key was taken.
 */
function handleLookKey(event) {
  if (!this.looksAround) return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  const step = lookKeyStep(event.key, event.shiftKey);
  const reset = !event.repeat && (event.key === 'Home' || event.key === '0');
  if (!step && !reset) return false;
  if (event.target?.closest?.(LOOK_KEY_OWNERS)) return false;
  if (this.isUtilityDisclosureOpen?.()) return false;
  event.preventDefault();
  if (step) this.turnLook(step);
  else this.lookAhead();
  return true;
}

/**
 * The Cockpit's capture-phase keydown: Escape and, in
 * a view that looks around, the look keys; entry is by double-click or the entry buttons.
 * @param {KeyboardEvent} event
 */
export function onKeyDown(event) {
  if (this.destroyed) return false;
  if (event.isComposing) return;
  // Held arrows turn a view smoothly; every other key acts once.
  if (event.repeat && !lookKeyStep(event.key)) return;
  if (event.key === 'Escape' && this.active) {
    // The credit lightbox owns Escape while its Close control or links hold
    // focus. Its target handler closes the overlay and restores attribution
    // focus; Cockpit must stay active behind it.
    if (event.target?.closest?.('.cesium-credit-lightbox')) return;
    // An open Display or Radio popover takes Escape itself.
    if (this.isUtilityDisclosureOpen?.()) return;
    // So do the Data Layers search field and filter menu.
    if (event.target?.closest?.('.layer-finder__field, .layer-finder__menu'))
      return;
    if (this.signalStream?.contains(event.target) && !this.signalCollapsed) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.setSignalCollapsed(true, { user: true });
      if (
        event.target === this.signalToggle ||
        this.signalToggle?.contains?.(event.target)
      ) {
        this.signalToggle?.blur?.();
      } else {
        this.signalToggle?.focus({ preventScroll: true });
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    this.exit();
    return;
  }
  if (event.target?.closest?.('input, textarea, select, [contenteditable]'))
    return;
  handleLookKey.call(this, event);
}
