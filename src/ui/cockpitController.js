/** Coordinate Cockpit lifecycle through supplied aircraft, terrain, rendering and briefing operations. */
import { onFollowChanged } from '../data/followed.js';
import { canvasOf, frameOf } from '../render/rendererOf.js';
import {
  readAircraftInfo,
  readSubjectCandidate,
  readSubjectLayerId,
  subjectContext,
  subjectInfo,
  entryCandidates,
  resolveEntry,
  resolveEntryKind,
  dispatchCockpitModeChanged,
  toggleTrackedTr3b,
  syncTr3bToggle,
  syncEntry,
  refreshSubjectWords,
  publishPresenceView,
  _adoptTrackedEntity,
  enter,
  exit,
} from './cockpitTrackingController.js';
import { update } from './cockpitCamera.js';
import {
  publishInstrumentsView,
  publishRouteView,
  updateHud,
  updateRoute,
  presentLook,
  setVisionMode,
  cycleVisionMode,
  clearPredictiveRoute,
} from './cockpitInstruments.js';
import { createBriefState } from './cockpitBriefPages.js';
import {
  createInstrumentState,
  createRouteState,
  createVisionState,
} from './cockpitInstrumentState.js';
import { onLocaleChange } from '../i18n/index.js';
import {
  publishBriefView,
  showBriefPage,
  setBriefAutoRotate,
  startBriefRotation,
  stopBriefRotation,
  updateLocalPosition,
  maybeRefreshRegionalBrief,
  renderRegionalBriefStatus,
  renderRegionalBrief,
  relocalizeBrief,
} from './cockpitBriefing.js';
import {
  dropCockpitSignal,
  publishCockpitSignals,
  pushCockpitSignal,
} from './cockpitSignals.js';
import {
  scheduleContextLayout,
  setSignalCollapsed,
  syncSignalLayout,
} from './cockpitLayout.js';
import {
  onKeyDown,
  onSceneDoubleClick,
  routeSceneDoubleClick,
} from './cockpitInput.js';
import { stepLook } from '../cockpitLook.js';
import { createCockpitSubjectCaller } from '../cockpitSubjectProviders.js';

/** Where a look rests when its provider names no pitch: level. */
const DEFAULT_LOOK_PITCH_DEG = 0;

/** Whether the user asked for reduced motion: look turns then jump. */
function prefersReducedMotion() {
  return Boolean(
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
  );
}

export class CockpitViewController {
  constructor(
    viewer,
    {
      services,
      onVisionChange = null,
      getInitialVisionMode = null,
      onCameraTakeover = null,
      isEntryAllowed = null,
      subjectProviders = [],
      isSubjectEntryAllowed = null,
      isUtilityDisclosureOpen = null,
      onEntered = null,
      onExited = null,
      restoreTrackingFrame = null,
      publish = {},
    } = {},
  ) {
    // Before anything subscribes: a viewer with no frame port throws here.
    const frame = frameOf(viewer);
    this.viewer = viewer;
    this.services = services;
    this.destroyed = false;
    this.disposed = false;
    this.active = false;
    /** Gives camera input back; held from enter to exit. */
    this.releaseCameraInput = null;
    /**
     * 'aircraft' or a provider's kind while active: which subject the camera
     * rides.
     */
    this.subjectKind = null;
    /**
     * The application's subject providers (cockpitSubjectProviders.js),
     * checked by the coordinator; the one ridden while active, else null.
     */
    this.subjectProviders = Array.isArray(subjectProviders)
      ? subjectProviders
      : [];
    this.subjectProvider = null;
    /** The ridden provider subject's last frame and normalized HUD view. */
    this.lastSubjectFrame = null;
    this.subjectHud = null;
    /** The Live Signals rows the provider's HUD view pushed. */
    this.subjectSignalKeys = new Set();
    /** Provider methods run through one guard: a throw warns once. */
    this.callSubject = createCockpitSubjectCaller();
    /** The look's rest pitch for a provider's view. */
    this.lookRestPitchDeg = null;
    /** The provider subject's id; aircraft are identified by trackedEntity. */
    this.subjectId = null;
    this.trackedEntity = null;
    /** What the camera followed before Cockpit took it, to follow again. */
    this.trackedFollow = null;
    this.trackedEntityWasShown = true;
    this.heading = null;
    this.lastFrameMs = 0;
    this.lastCameraUpdateMs = 0;
    this.lastHudUpdateMs = 0;
    this.lastContextUpdateMs = 0;
    this.lastGroundProbeMs = 0;
    this.surfaceWaitStartedMs = 0;
    this.surfaceAcquiring = false;
    this.surfaceFallback = false;
    /** The height an application subject's eye last stood at (m). */
    this.subjectHeightM = null;
    /** Whether `subjectHeightM` is still the one its entry frame gave. */
    this.subjectHeightFromEntry = false;
    /** The ground clamp's eased lift under that subject's eye (m). */
    this.subjectLiftM = null;
    /**
     * Where a provider's view is turned to (`lookTarget`) and where the camera
     * looks on its way there (`lookView`): yaw off the heading, right
     * positive, and absolute pitch. Aircraft never turn it.
     */
    this.lookTarget = { yawDeg: 0, pitchDeg: DEFAULT_LOOK_PITCH_DEG };
    this.lookView = { ...this.lookTarget };
    this.lookLastMs = 0;
    this.entry = document.getElementById('cockpit-entry');
    this.tr3bToggle = document.getElementById('tr3b-toggle');
    this._tr3bSignature = null;
    this.mapViewButton = document.getElementById('map-view-switch');
    this.hud = document.getElementById('cockpit-hud');
    this.entryFocusOrigin = null;
    this.visionPrevious = document.getElementById('cockpit-vision-previous');
    this.visionCurrent = document.getElementById('cockpit-vision-current');
    this.visionNext = document.getElementById('cockpit-vision-next');
    this.visionMode = 'optical';
    this.onVisionChange = onVisionChange;
    this.getInitialVisionMode =
      typeof getInitialVisionMode === 'function'
        ? getInitialVisionMode
        : () => 'optical';
    this.onCameraTakeover = onCameraTakeover;
    this.onEntered = onEntered;
    this.onExited = onExited;
    this.restoreTrackingFrame =
      typeof restoreTrackingFrame === 'function'
        ? restoreTrackingFrame
        : () => false;
    this.isEntryAllowed =
      typeof isEntryAllowed === 'function' ? isEntryAllowed : () => true;
    // No provider's subject without a gate for it.
    this.isSubjectEntryAllowed =
      typeof isSubjectEntryAllowed === 'function'
        ? isSubjectEntryAllowed
        : () => false;
    this.isUtilityDisclosureOpen =
      typeof isUtilityDisclosureOpen === 'function'
        ? isUtilityDisclosureOpen
        : () => false;
    this.signalStream = document.getElementById('cockpit-signal-stream');
    this.signalList = document.getElementById('cockpit-signal-list');
    this.signalToggle = document.getElementById('cockpit-signal-toggle');
    this.briefPrevious = document.getElementById('cockpit-brief-previous');
    this.briefNext = document.getElementById('cockpit-brief-next');
    this.briefAutoToggle = document.getElementById('cockpit-brief-auto');
    this.briefTabs = Array.from(
      document.querySelectorAll('[data-cockpit-brief-index]'),
    );
    this.signalCollapsed = false;
    this.signalUserCollapsed = false;
    this.signalItems = [];
    this.signalSignatures = new Map();
    this.briefPageIndex = 0;
    this.briefAutoRotateEnabled = false;
    // Cockpit's views render what these receive.
    this.publishPresence = publish.presence ?? (() => {});
    this.publishBrief = publish.brief ?? (() => {});
    this.publishInstruments = publish.instruments ?? (() => {});
    this.publishRoute = publish.route ?? (() => {});
    this.publishVision = publish.vision ?? (() => {});
    this.publishSignals = publish.signals ?? (() => {});
    this.publishUtilityLayout = publish.utilityLayout ?? (() => {});
    this.presence = {
      active: false,
      entryAvailable: false,
      // Which subject the entry button would enter, and the active subject.
      entryKind: null,
      // A provider's entry face, `{icon, label}`; null for the built-ins.
      entryFace: null,
      subjectKind: null,
      // While a provider's subject is ridden: its HUD and exit labels, and
      // `{aheadLabel}` when it looks around.
      subjectGeneric: false,
      subjectLabels: null,
      subjectLook: null,
      tr3b: null,
      // The briefing card's collapse, which its toggle shows.
      signalCollapsed: false,
    };
    this.instruments = createInstrumentState();
    this.routeView = createRouteState();
    this.routeSignature = null;
    this.brief = createBriefState();
    this.briefTimer = null;
    // The last subject the HUD drew.
    this.lastSubjectInfo = null;
    this.regionalBrief = null;
    this.regionalBriefAnchor = null;
    this.regionalBriefFetchedAt = 0;
    this.regionalBriefAbort = null;
    this.regionalBriefRequestToken = 0;
    this.regionalBriefSubjectId = null;
    this.contextLayoutFrame = null;
    /** Where the Cockpit eye is carried from, as ECEF; see cockpitCamera.js. */
    this.cockpitAnchor = null;
    this.cockpitAnchorValid = false;
    this._listenerRemovers = [onLocaleChange(() => this.relocalize())];

    // Camera mutations belong before scene update/culling. Changing the camera
    // from preRender makes 3D Tiles discover a new view after traversal and can
    // create a self-sustaining refinement loop under a moving cockpit camera.
    this._listenerRemovers.push(
      frame.on('preUpdate', () => this.update()),
      onFollowChanged(viewer, () => {
        if (this.active) this._adoptTrackedEntity(performance.now());
        else this.syncEntry();
      }),
    );
    this._listen(this.entry, 'click', () => this.enter());
    // Double-clicking the followed track is a third way in.
    this._listenerRemovers.push(routeSceneDoubleClick.call(this));
    // The readout's entry renders inside the Intel HUD, which may mount after
    // this controller, so it is delegated.
    this._listen(document, 'click', (event) => {
      if (event.target?.closest?.('#cockpit-entry-readout')) this.enter();
    });
    this._listen(this.tr3bToggle, 'click', () => this.toggleTrackedTr3b());
    this._listen(this.mapViewButton, 'click', () => this.exit());
    this._listen(this.visionPrevious, 'click', () => this.cycleVisionMode(-1));
    this._listen(this.visionCurrent, 'click', () => this.cycleVisionMode(1));
    this._listen(this.visionNext, 'click', () => this.cycleVisionMode(1));
    // The look-ahead button shows only on a turned view; delegated.
    this._listen(document, 'click', (event) => {
      if (event.target?.closest?.('#cockpit-look-ahead')) this.lookAhead();
    });
    this._listen(this.signalToggle, 'click', () =>
      this.setSignalCollapsed(!this.signalCollapsed, { user: true }),
    );
    this._listen(this.briefPrevious, 'click', () =>
      this.showBriefPage(this.briefPageIndex - 1, { manual: true }),
    );
    this._listen(this.briefNext, 'click', () =>
      this.showBriefPage(this.briefPageIndex + 1, { manual: true }),
    );
    this._listen(this.briefAutoToggle, 'click', () => {
      this.setBriefAutoRotate(!this.briefAutoRotateEnabled);
    });
    this.briefTabs.forEach((button) =>
      this._listen(button, 'click', () => {
        this.showBriefPage(Number(button.dataset.cockpitBriefIndex), {
          manual: true,
        });
      }),
    );
    this._listen(document, 'visibilitychange', () => {
      if (document.hidden) this.stopBriefRotation();
      else if (this.briefAutoRotateEnabled) this.startBriefRotation();
    });
    this._listen(window, 'resize', () => this.scheduleContextLayout());
    this._listen(document, 'keydown', (event) => this.onKeyDown(event), true);
  }

  _listen(target, type, handler, options) {
    if (!target?.addEventListener) return;
    target.addEventListener(type, handler, options);
    this._listenerRemovers.push(() =>
      target.removeEventListener(type, handler, options),
    );
  }

  readAircraftInfo() {
    return readAircraftInfo.call(this);
  }
  readSubjectCandidate(provider) {
    return readSubjectCandidate.call(this, provider);
  }
  subjectContext() {
    return subjectContext.call(this);
  }
  subjectInfo(frame) {
    return subjectInfo.call(this, frame);
  }
  entryCandidates(nowMs) {
    return entryCandidates.call(this, nowMs);
  }
  resolveEntry(nowMs) {
    return resolveEntry.call(this, nowMs);
  }
  readSubjectLayerId() {
    return readSubjectLayerId.call(this);
  }
  resolveEntryKind() {
    return resolveEntryKind.call(this);
  }
  dispatchCockpitModeChanged(active, info) {
    return dispatchCockpitModeChanged.call(this, active, info);
  }
  toggleTrackedTr3b() {
    return toggleTrackedTr3b.call(this);
  }
  publishPresenceView() {
    return publishPresenceView.call(this);
  }
  syncTr3bToggle(info) {
    return syncTr3bToggle.call(this, info);
  }
  syncEntry() {
    return syncEntry.call(this);
  }
  refreshSubjectWords() {
    return refreshSubjectWords.call(this);
  }
  _adoptTrackedEntity(nowMs, suppliedInfo) {
    return _adoptTrackedEntity.call(this, nowMs, suppliedInfo);
  }
  enter(options) {
    return enter.call(this, options);
  }
  exit(options) {
    return exit.call(this, options);
  }
  update() {
    return update.call(this);
  }
  publishInstrumentsView() {
    return publishInstrumentsView.call(this);
  }
  publishRouteView() {
    return publishRouteView.call(this);
  }
  updateHud(info, nowMs, forceContext) {
    return updateHud.call(this, info, nowMs, forceContext);
  }
  updateRoute(info) {
    return updateRoute.call(this, info);
  }
  presentLook() {
    return presentLook.call(this);
  }
  /** Whether the active view looks around: a provider's with `look`. */
  get looksAround() {
    return this.active && Boolean(this.subjectProvider?.look);
  }
  /** Where the look rests: the provider's pitch. */
  get lookRestPitch() {
    return Number.isFinite(this.lookRestPitchDeg)
      ? this.lookRestPitchDeg
      : DEFAULT_LOOK_PITCH_DEG;
  }
  /**
   * Turn the view one arrow step (see `lookKeyStep`). The camera
   * eases there unless the user prefers reduced motion.
   * @param {{axis: 'yaw'|'pitch', sign: number, stepDeg: number}} step
   * @returns {boolean} True when the view was turned.
   */
  turnLook(step) {
    if (!this.looksAround || !step) return false;
    this.lookTarget = stepLook(this.lookTarget, step);
    if (prefersReducedMotion()) this.lookView = { ...this.lookTarget };
    this.presentLook();
    this.publishInstrumentsView();
    return true;
  }
  /**
   * Point the view back ahead at the rest pitch.
   * @param {{immediate?: boolean}} [options] Jump there instead of easing,
   *   as entry and exit do.
   */
  resetLook({ immediate = false } = {}) {
    this.lookTarget = { yawDeg: 0, pitchDeg: this.lookRestPitch };
    if (immediate || prefersReducedMotion())
      this.lookView = { ...this.lookTarget };
    this.lookLastMs = performance.now();
    this.presentLook();
    this.publishInstrumentsView();
  }
  /**
   * The LOOK AHEAD control and the Home and 0 keys: ease the view
   * back ahead. Focus leaves the button before it hides.
   * @returns {boolean} True in a view that looks around.
   */
  lookAhead() {
    if (!this.looksAround) return false;
    const button = document.getElementById('cockpit-look-ahead');
    const hadFocus = !!button && button.contains(document.activeElement);
    this.resetLook();
    if (hadFocus) this.mapViewButton?.focus({ preventScroll: true });
    return true;
  }
  setVisionMode(mode, options) {
    return setVisionMode.call(this, mode, options);
  }
  cycleVisionMode(direction) {
    return cycleVisionMode.call(this, direction);
  }
  clearPredictiveRoute() {
    return clearPredictiveRoute.call(this);
  }
  publishBriefView() {
    return publishBriefView.call(this);
  }
  showBriefPage(index, options) {
    return showBriefPage.call(this, index, options);
  }
  setBriefAutoRotate(enabled) {
    return setBriefAutoRotate.call(this, enabled);
  }
  startBriefRotation(options) {
    return startBriefRotation.call(this, options);
  }
  stopBriefRotation() {
    return stopBriefRotation.call(this);
  }
  updateLocalPosition(info) {
    return updateLocalPosition.call(this, info);
  }
  maybeRefreshRegionalBrief(info) {
    return maybeRefreshRegionalBrief.call(this, info);
  }
  renderRegionalBriefStatus(status, info) {
    return renderRegionalBriefStatus.call(this, status, info);
  }
  relocalizeBrief() {
    return relocalizeBrief.call(this);
  }
  renderRegionalBrief(payload, info) {
    return renderRegionalBrief.call(this, payload, info);
  }
  publishCockpitSignals() {
    return publishCockpitSignals.call(this);
  }
  pushCockpitSignal(key, tone, title, detail, options) {
    return pushCockpitSignal.call(this, key, tone, title, detail, options);
  }
  dropCockpitSignal(key) {
    return dropCockpitSignal.call(this, key);
  }
  scheduleContextLayout() {
    return scheduleContextLayout.call(this);
  }
  setSignalCollapsed(collapsed, options) {
    return setSignalCollapsed.call(this, collapsed, options);
  }
  syncSignalLayout() {
    return syncSignalLayout.call(this);
  }
  onKeyDown(event) {
    return onKeyDown.call(this, event);
  }
  onSceneDoubleClick(position) {
    return onSceneDoubleClick.call(this, position);
  }
  /**
   * Word every Cockpit surface again in the current locale. In flight the
   * last reading is shown again; otherwise the surfaces go back to their
   * placeholders, which the next entry replaces.
   */
  relocalize() {
    if (this.destroyed) return;
    this.relocalizeBrief();
    this.publishVision(createVisionState(this.visionMode));
    this.routeSignature = null;
    // A provider's words, ridden or on the entry, follow the language.
    this.refreshSubjectWords();
    if (!this.active) this.syncEntry();
    if (this.active && this.lastSubjectInfo) {
      this.rewordingSignals = true;
      try {
        this.updateHud(this.lastSubjectInfo, performance.now(), true);
      } finally {
        this.rewordingSignals = false;
      }
      return;
    }
    this.instruments = createInstrumentState();
    this.publishInstrumentsView();
    this.routeView = createRouteState();
    this.publishRouteView();
  }

  /** Revoke new work before the shell awaits layer restoration. */
  stop() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.regionalBriefAbort?.abort();
    this.regionalBriefAbort = null;
    this.regionalBriefRequestToken += 1;
    this.stopBriefRotation();
    if (this.contextLayoutFrame !== null)
      cancelAnimationFrame(this.contextLayoutFrame);
    this.contextLayoutFrame = null;
    for (const removeListener of this._listenerRemovers.splice(0))
      removeListener?.();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.exit({ restoreTracking: false });
  }
}
