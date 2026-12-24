/** Measure Cockpit panels against visible HUD and viewport obstacles. */
import { resolveCockpitUtilityAnchor } from '../cockpitUtilityLayout.js';
import {
  COCKPIT_UTILITY_REC_GAP_PX,
  COCKPIT_UTILITY_SIGNAL_GAP_PX,
  COCKPIT_UTILITY_MIN_TOP_PX,
  COCKPIT_UTILITY_MIN_TOP_RATIO,
  COCKPIT_UTILITY_LAUNCHER_MIN_HEIGHT_PX,
  isRenderedOnScreen,
} from './cockpitPresentation.js';

export function scheduleContextLayout() {
  if (this.destroyed) return false;
  // The published presence shows the card on Vue's next flush, before this
  // frame runs, so it counts as visible already.
  const signalVisible =
    this.signalStream && (this.presence?.active || !this.signalStream.hidden);
  if (!signalVisible || this.contextLayoutFrame !== null) return;
  this.contextLayoutFrame = requestAnimationFrame(() => {
    this.contextLayoutFrame = null;
    if (this.destroyed) return;
    this.syncSignalLayout();
  });
}

export function setSignalCollapsed(collapsed, { user = false } = {}) {
  const wasCollapsed = this.signalCollapsed;
  this.signalCollapsed = Boolean(collapsed);
  if (user) this.signalUserCollapsed = this.signalCollapsed;
  // The briefing card and its toggle render the collapse from the presence.
  if (this.presence.signalCollapsed !== this.signalCollapsed) {
    this.presence.signalCollapsed = this.signalCollapsed;
    this.publishPresenceView();
  }
  if (this.signalCollapsed) this.stopBriefRotation();
  else this.startBriefRotation({ reset: true });
  if (this.active && wasCollapsed && !this.signalCollapsed) {
    window.dispatchEvent(new CustomEvent('gev:cockpit-signal-expanded'));
  }
  this.scheduleContextLayout();
}

export function syncSignalLayout() {
  if (!this.signalStream || this.signalStream.hidden) return;
  const utilityControls = document.getElementById('cockpit-utility-controls');
  if (window.matchMedia('(max-width: 760px)').matches) {
    this.signalStream.dataset.layoutMode = 'compact-top';
    this.publishUtilityLayout(utilityLayoutView());
    this.signalStream.style.removeProperty('--cockpit-signal-right');
    return;
  }

  const desktopInset = Math.max(24, Math.min(58, window.innerWidth * 0.04));
  this.signalStream.dataset.layoutMode = 'bottom-right';
  this.signalStream.style.setProperty(
    '--cockpit-signal-right',
    `${desktopInset.toFixed(1)}px`,
  );
  const signalBounds = this.signalStream.getBoundingClientRect();
  const utilityBounds = utilityControls?.getBoundingClientRect();
  if (utilityBounds) {
    const collapsedLauncher = utilityControls.querySelector(
      '.cockpit-utility-control:not(.is-expanded) .cockpit-utility-launcher',
    );
    const collapsedHeight = collapsedLauncher
      ? Math.max(
          COCKPIT_UTILITY_LAUNCHER_MIN_HEIGHT_PX,
          collapsedLauncher.scrollHeight,
        )
      : 0;
    // The REC readout and the briefing card bound the utility corridor.
    // The readout only anchors the strip while it is genuinely on screen:
    // the Minimal variant drops it with `display:none`, but HUD Off hides the
    // whole Intel HUD with `visibility`/`opacity`, which keeps its rect.
    const recReadout = document.querySelector('#intel-hud .hud-top-right');
    const recBounds = isRenderedOnScreen(recReadout)
      ? recReadout.getBoundingClientRect()
      : null;
    const utilityAnchor = resolveCockpitUtilityAnchor({
      recBottom: recBounds ? recBounds.bottom : 0,
      signalTop: signalBounds.top,
      stripHeight: utilityBounds.height,
      viewportHeight: window.innerHeight,
      collapsedHeight,
      recGap: COCKPIT_UTILITY_REC_GAP_PX,
      signalGap: COCKPIT_UTILITY_SIGNAL_GAP_PX,
      minTopFloor: COCKPIT_UTILITY_MIN_TOP_PX,
      minTopRatio: COCKPIT_UTILITY_MIN_TOP_RATIO,
    });
    const availableHeight = utilityAnchor.maxHeight;
    this.publishUtilityLayout(
      utilityLayoutView({
        top: `${utilityAnchor.top.toFixed(1)}px`,
        maxHeight: `${availableHeight.toFixed(2)}px`,
        expandedMaxHeight: `${availableHeight.toFixed(2)}px`,
      }),
    );
  }
}

/**
 * The utility strip's layout as CockpitView renders it: its anchor and
 * height limits on the HUD.
 */
function utilityLayoutView({
  top = null,
  maxHeight = null,
  expandedMaxHeight = null,
} = {}) {
  return { top, maxHeight, expandedMaxHeight };
}
