import { followedOf } from '../data/followed.js';
import { nextTick } from 'vue';
import { CockpitViewController, CockpitDisplayPortal } from './cockpit.js';
import {
  COCKPIT_AIRCRAFT_LAYER_IDS,
  cockpitEntryAllowed,
  subjectEntryAllowed,
} from '../cockpitEntryPolicy.js';
import { cockpitSubjectProviders } from '../cockpitSubjectProviders.js';
import { enterCockpitWithTracking } from '../cockpitTracking.js';
import { cockpitVisionModeForStyle } from '../cockpitVisionPolicy.js';
import { readEntityRecord } from '../data/entityRecords.js';

/** Own Cockpit entry/rollback, readouts and the single Display portal. */
export class CockpitCoordinator {
  constructor({
    viewer,
    services,
    elements,
    operations,
    readDataManager,
    readActiveStyle,
    readUtilityDisclosureOpen,
    enterPanels,
    exitPanels,
  }) {
    Object.assign(
      this,
      {
        viewer,
        services,
        readDataManager,
        readActiveStyle,
        readUtilityDisclosureOpen,
        enterPanels,
        exitPanels,
      },
      elements,
      operations,
    );
    const {
      flightsLayer,
      isTr3b,
      toggleTr3b,
      cachedGroundFloor,
      cachedMeshFloor,
      GROUND_FLOOR_LIFT_M,
      meshFloorPreferred,
      warmGroundFloor,
      sampleMeshFloorCells,
      trackedEntityDrawn,
      holdContinuousRender,
      releaseContinuousRender,
      fetchRegionalBrief,
      regionalDistanceM,
      weatherCodeLabel,
      cockpitSubjects,
    } = services;
    this._cockpitDisplayPortal = null;
    // The application's own subjects (services.cockpitSubjects), checked once.
    const subjectProviders = cockpitSubjectProviders(cockpitSubjects ?? []);
    this.cockpitView = new CockpitViewController(viewer, {
      services: {
        flightsLayer,
        isTr3b,
        toggleTr3b,
        cachedGroundFloor,
        cachedMeshFloor,
        GROUND_FLOOR_LIFT_M,
        meshFloorPreferred,
        warmGroundFloor,
        sampleMeshFloorCells,
        trackedEntityDrawn,
        holdContinuousRender,
        releaseContinuousRender,
        fetchRegionalBrief,
        regionalDistanceM,
        weatherCodeLabel,
      },
      onVisionChange: (mode, active, options) =>
        this._setCockpitVision(mode, active, options),
      getInitialVisionMode: () => cockpitVisionModeForStyle(this.activeStyle),
      onCameraTakeover: () =>
        this._stampNavigation({ cancelPendingSelection: false }),
      // Only the tracked aircraft's own layer gates entry (see the policy).
      isEntryAllowed: () => {
        const subjectLayerId =
          this.cockpitView?.readAircraftInfo?.()?.layerId ?? null;
        return cockpitEntryAllowed({
          subjectLayerId,
          subjectLayerEnabled: this._isLayerEnabled(subjectLayerId),
        });
      },
      subjectProviders,
      // A provider's subject needs its own layer on and the provider's
      // own say.
      isSubjectEntryAllowed: (provider, candidate) =>
        subjectEntryAllowed({
          layerEnabled: this._isLayerEnabled(provider.layerId),
          providerAllows:
            this.cockpitView?.callSubject(
              provider,
              'isEntryAllowed',
              [candidate],
              false,
            ) === true,
        }),
      publish: this.publishCockpit,
      isUtilityDisclosureOpen: () => !!this.readUtilityDisclosureOpen?.(),
      onEntered: () => this.enterPanels(),
      onExited: () => this.exitPanels(),
      restoreTrackingFrame: (entity) => {
        const [layerId, ...idParts] = String(
          readEntityRecord(entity)?.trackedId || '',
        ).split(':');
        const trackedId = idParts.join(':');
        if (!trackedId) return false;
        if (layerId === 'flights')
          return flightsLayer.refocusTrackedById?.(trackedId) === true;
        return false;
      },
    });
  }
  get _dataManager() {
    return this.readDataManager();
  }
  get activeStyle() {
    return this.readActiveStyle();
  }
  /** Whether a data layer is enabled; false for no layer. */
  _isLayerEnabled(layerId) {
    return Boolean(layerId) && !!this._dataManager?.isEnabled(layerId);
  }
  /** End the view when the layer it rides is off; other layers are free to go. */
  endWithoutLayer() {
    if (!this.cockpitView?.active) return;
    const layerId = this.cockpitView.readSubjectLayerId();
    if (layerId && !this._isLayerEnabled(layerId))
      this.cockpitView.exit({ restoreTracking: false });
  }
  /** Whether an aircraft layer is on, so there is an aircraft to ride. */
  get _aircraftLayerEnabled() {
    return COCKPIT_AIRCRAFT_LAYER_IDS.some((layerId) =>
      this._isLayerEnabled(layerId),
    );
  }
  /**
   * Why voice entry must refuse before it touches tracking, or null. The
   * tracked aircraft's own layer is checked again by the entry itself.
   * @returns {string|null}
   */
  _cockpitEntryRefusal() {
    // Tracking an aircraft from an application's own first-person view ends
    // that view before the entry can run.
    if (this.cockpitView?.active && this.cockpitView.subjectProvider)
      return 'Cockpit is in another first-person view — exit it first, then track an aircraft to enter Cockpit';
    if (!this._aircraftLayerEnabled)
      return 'No aircraft layer is on — turn on Flights and track an aircraft to enter Cockpit';
    return null;
  }
  getCockpitState() {
    const info = this.cockpitView?.readAircraftInfo?.();
    const active = Boolean(this.cockpitView?.active);
    // A provider's subject in use is reported as it is, never as an aircraft.
    const provided =
      active && this.cockpitView?.subjectProvider
        ? {
            kind: this.cockpitView.subjectProvider.kind,
            id: this.cockpitView.subjectId,
            layerId: this.cockpitView.subjectProvider.layerId,
            callsign: null,
            name: this.cockpitView.lastSubjectFrame?.name ?? null,
          }
        : null;
    const gateOpen = Boolean(this.cockpitView?.isEntryAllowed?.());
    // "Could Cockpit be ENTERED right now" — so it is false while already
    // inside, unconditionally. Cockpit takes the entity off
    // the camera's follow on entry, so a caller must not read this as a
    // half-entered state.
    const entryAllowed =
      !active &&
      Boolean(gateOpen && info && followedOf(this.viewer)?.entity?.position);
    // Entry needs only the ridden aircraft's own layer: with one tracked,
    // that layer; with none, any aircraft layer to track one from.
    const subjectLayerOff = info
      ? !this._isLayerEnabled(info.layerId)
      : !this._aircraftLayerEnabled;
    return {
      active,
      entryAllowed,
      // Why entry is unavailable, so a refusal can be explained rather than
      // guessed at.
      entryBlockedReason:
        entryAllowed || active
          ? null
          : subjectLayerOff
            ? 'subject-layer-off'
            : 'no-tracked-aircraft',
      visionMode: this.cockpitView?.visionMode || null,
      subject: provided
        ? provided
        : info
          ? {
              kind: 'aircraft',
              id: info.icao24 || info.id || null,
              layerId: info.layerId || null,
              callsign: info.callsign || null,
            }
          : null,
      activeTracked: this.cockpitView?.active
        ? Boolean(this.cockpitView?.trackedEntity)
        : false,
      activeMapView: !this.cockpitView?.active && entryAllowed,
    };
  }

  controlCockpit(
    action,
    {
      notificationToken = null,
      selectedTarget = null,
      rollbackTarget = undefined,
    } = {},
  ) {
    const { flightsLayer } = this.services;
    const normalized = String(action || '').toLowerCase();
    if (!this.cockpitView) {
      return {
        ok: false,
        action: 'control_cockpit',
        error: 'Cockpit controller unavailable',
        state: this.getCockpitState(),
      };
    }
    if (normalized === 'status') {
      return {
        ok: true,
        action: 'control_cockpit',
        state: this.getCockpitState(),
        notificationToken: notificationToken || null,
      };
    }
    if (normalized === 'enter') {
      // Attempting entry while the gate is shut produced the half-entered look
      // the operator reported (a plane anchored under the camera with no
      // cockpit around it), so refuse with the reason instead of trying. The
      // aircraft may not be tracked yet (a selection is adopted below), so this checks what can be known now; the entry
      // itself then applies the manual chip's gate to the aircraft it rides.
      const refusal = this._cockpitEntryRefusal();
      if (refusal) {
        return {
          ok: false,
          action: 'control_cockpit',
          error: refusal,
          state: this.getCockpitState(),
        };
      }
      const currentTarget = this.getAircraftTrackingTarget();
      const layerForTarget = (target) =>
        target?.layerId === 'flights' ? flightsLayer : null;
      const entry = enterCockpitWithTracking({
        cockpitView: this.cockpitView,
        selectedLayer: layerForTarget(selectedTarget),
        selectedTarget,
        currentLayer: layerForTarget(currentTarget),
        rollbackLayer: layerForTarget(
          rollbackTarget === undefined ? currentTarget : rollbackTarget,
        ),
        rollbackTarget,
        selectionOrigin: 'voice',
      });
      return {
        ok: entry.entered,
        action: 'control_cockpit',
        state: this.getCockpitState(),
        error: entry.error,
      };
    }
    if (normalized === 'exit') {
      const exited = !!this.cockpitView.exit();
      return {
        ok: exited,
        action: 'control_cockpit',
        state: this.getCockpitState(),
        error: exited ? null : 'Cockpit was already inactive',
      };
    }
    return {
      ok: false,
      action: 'control_cockpit',
      error: `Unknown cockpit action: ${action}`,
      state: this.getCockpitState(),
    };
  }

  _initCockpitDisplayPortal() {
    this._cockpitDisplayPortal?.destroy();
    this._cockpitDisplayPortal = new CockpitDisplayPortal({
      standardPanel: this._ppToggles,
      cockpitPanel: this._cockpitDisplayPanel,
      groups: [
        ['hud', this._hudBtn?.closest('.pp-toggle-group')],
        ['detection', this._detectionBtn?.closest('.pp-toggle-group')],
        ['parameters', this._sliderPanel],
        ['models3d', this._models3dBtn?.closest('.pp-toggle-group')],
      ],
      layout: () => {
        this._layoutRightPanels();
        this.cockpitView?.scheduleContextLayout();
      },
      publish: (slots) => this.publishCockpitPortal?.(slots),
      afterRender: (callback) => {
        void nextTick(callback);
      },
    });
  }

  _setCockpitDisplayPortalActive(active) {
    this._cockpitDisplayPortal?.setActive(active);
  }

  get _cockpitDisplayPortalActive() {
    return this._cockpitDisplayPortal?.active ?? false;
  }

  get _displayPortalScrollRestoreOwner() {
    return this._cockpitDisplayPortal?.restoreOwner ?? null;
  }

  get _standardDisplayScrollTop() {
    return this._cockpitDisplayPortal?.standardScrollTop ?? 0;
  }
  stop() {
    this.cockpitView?.stop();
    this._cockpitDisplayPortal?.stop();
  }
  destroy() {
    this.cockpitView?.dispose();
    this._cockpitDisplayPortal?.destroy();
    this._cockpitDisplayPortal = null;
  }
}
