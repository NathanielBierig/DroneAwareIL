import { useCockpitStore } from './stores/cockpit.js';
import { applicationPinia } from './vueRuntime.js';

/**
 * Own whether the Cockpit's Display popover is open: its launcher, its rail
 * item, Escape, an outside press and the other Cockpit surfaces that close it.
 * CockpitUtilityControls renders what this publishes and calls `toggle`
 * through the cockpit store.
 */
export class CockpitDisplayDisclosure {
  /**
   * @param {object} options
   * @param {HTMLElement|null} options.root The utility strip.
   * @param {HTMLElement|null} options.toggleButton The launcher's button.
   * @param {object} options.actions Application actions the disclosure needs.
   * @param {object} [options.store] The cockpit store.
   */
  constructor({
    root,
    toggleButton,
    actions,
    store = useCockpitStore(applicationPinia()),
  }) {
    this.root = root;
    this.toggleButton = toggleButton;
    this.actions = actions;
    this.store = store;
    this.open = false;
    this.destroyed = false;
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    store.connectDisplay({
      toggle: (options) => this.toggle(options),
    });
    document.addEventListener(
      'pointerdown',
      (event) => this._closeOnOutsidePress(event),
      { signal },
    );
    document.addEventListener(
      'keydown',
      (event) => this._closeOnEscape(event),
      { signal, capture: true },
    );
    window.addEventListener(
      'gev:cockpit-mode-changed',
      (event) => {
        if (!event?.detail?.active) this.setOpen(false);
      },
      { signal },
    );
    window.addEventListener(
      'gev:cockpit-signal-expanded',
      () => this.setOpen(false),
      { signal },
    );
  }

  /** @param {{returnFocus?: boolean}} [options] Focus the toggle on closing. */
  toggle({ returnFocus = false } = {}) {
    const open = !this.open;
    this.setOpen(open, { returnFocus: !open && returnFocus });
  }

  /**
   * @param {boolean} open
   * @param {{returnFocus?: boolean}} [options]
   */
  setOpen(open, { returnFocus = false } = {}) {
    if (this.destroyed) return;
    this.open = Boolean(open);
    if (this.open) this.actions.setSignalCollapsed(true);
    this.store.publishDisplayOpen(this.open);
    if (this.open) this.actions.revealStyleParameters();
    else if (returnFocus) this._focusToggle();
    if (
      !this.open &&
      this.actions.isCockpitActive() &&
      !this.actions.signalUserCollapsed()
    )
      this.actions.setSignalCollapsed(false);
    this.actions.layoutCockpit();
  }

  _focusToggle() {
    // The desktop cockpit hides the launcher's toggle behind its rail, so
    // focus goes to whichever of the two is shown.
    const toggle = this.toggleButton;
    const railItem = toggle?.ownerDocument?.querySelector?.(
      '[data-cockpit-rail-item="display"]',
    );
    (toggle?.getClientRects?.().length ? toggle : railItem || toggle)?.focus({
      preventScroll: true,
    });
  }

  _closeOnOutsidePress(event) {
    if (!this.root || event.target?.closest?.('#cockpit-utility-controls'))
      return;
    if (event.target?.closest?.('.cockpit-vision-controls')) return;
    if (event.target?.closest?.('#left-panel-stack')) return;
    this.setOpen(false);
  }

  _closeOnEscape(event) {
    if (event.key !== 'Escape' || !this.open) return;
    const nestedPanel = event.target?.closest?.(
      '.panel-collapsible:not(.collapsed), #param-slider-panel:not(.collapsed)',
    );
    if (nestedPanel) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const toggle = this.toggleButton;
    const escapedFromToggle =
      event.target === toggle || toggle?.contains?.(event.target);
    this.setOpen(false, { returnFocus: !escapedFromToggle });
    if (escapedFromToggle) toggle?.blur?.();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.listeners.abort();
    this.store.connectDisplay(null);
  }
}
