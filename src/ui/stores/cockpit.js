import { defineStore } from 'pinia';
import { markRaw, shallowRef } from 'vue';

/**
 * Cockpit content as its views render it. The Cockpit controller presents
 * which Cockpit surfaces are shown, the briefing card's pages, cycle toggle, regional news and local
 * conditions, the
 * instruments, the flight plan, the vision selector and the signal rows,
 * and publishes them
 * here; it keeps the controls' listeners.
 */
export const useCockpitStore = defineStore('gev-cockpit', () => {
  /** Which Cockpit surfaces are shown; null until the controller first syncs. */
  const presence = shallowRef(null);

  /** @param {?object} next A fresh presentation of the shown surfaces. */
  function publishPresence(next) {
    presence.value = next && markRaw(next);
  }

  /** The presented briefing; null until the controller first presents it. */
  const brief = shallowRef(null);

  /** @param {?object} next A fresh presentation of the briefing card. */
  function publishBrief(next) {
    brief.value = next && markRaw(next);
  }

  /**
   * The presented instruments; null until the first HUD update. Besides the
   * readouts, `look: { offset, yawDeg, readout }` says whether a provider's
   * view is turned off its rest, the yaw it is turned to (degrees in
   * -180..180, right positive) and the worded readout. An aircraft's look always rests (`offset: false`).
   */
  const instruments = shallowRef(null);

  /** @param {?object} next A fresh presentation of the instruments. */
  function publishInstruments(next) {
    instruments.value = next && markRaw(next);
  }

  /** The presented flight plan and destination arrow; null until the first. */
  const route = shallowRef(null);

  /** @param {?object} next A fresh presentation of the route. */
  function publishRoute(next) {
    route.value = next && markRaw(next);
  }

  /** The presented vision selector; null until the first vision change. */
  const vision = shallowRef(null);

  /** @param {?object} next A fresh presentation of the vision selector. */
  function publishVision(next) {
    vision.value = next && markRaw(next);
  }

  /** The presented signal rows; null until the controller first presents them. */
  const signals = shallowRef(null);

  /** @param {?object[]} next A fresh presentation of the signal rows. */
  function publishSignals(next) {
    signals.value = next && markRaw(next);
  }

  /**
   * The utility strip's measured layout: its top and height limits as CSS
   * lengths (null leaves the stylesheet's). Null until the first layout pass.
   */
  const utilityLayout = shallowRef(null);

  /** @param {?object} next A fresh layout; one equal to the current is dropped. */
  function publishUtilityLayout(next) {
    const current = utilityLayout.value;
    if (
      next &&
      current &&
      Object.keys(next).every((key) => next[key] === current[key])
    )
      return;
    utilityLayout.value = next && markRaw(next);
  }

  /** Whether the Display popover is open (CockpitDisplayDisclosure). */
  const displayOpen = shallowRef(false);
  let displayOwner = null;

  /** @param {boolean} open */
  function publishDisplayOpen(open) {
    displayOpen.value = open;
  }

  /** @param {?{toggle: Function}} owner The disclosure, or null as it goes. */
  function connectDisplay(owner) {
    displayOwner = owner;
    displayOpen.value = false;
  }

  /** @param {{returnFocus?: boolean}} [options] */
  function toggleDisplay(options) {
    displayOwner?.toggle(options);
  }

  return {
    displayOpen,
    publishDisplayOpen,
    connectDisplay,
    toggleDisplay,
    presence,
    publishPresence,
    brief,
    publishBrief,
    instruments,
    publishInstruments,
    route,
    publishRoute,
    vision,
    publishVision,
    signals,
    publishSignals,
    utilityLayout,
    publishUtilityLayout,
  };
});
