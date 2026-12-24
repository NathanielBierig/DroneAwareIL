/** Own loading notices, toast timing and visibility cleanup. */
import {
  aggregateLayerLoading,
  createGlobalStatusNotice,
  createLoadingFeedbackState,
  presentGlobalLoadingStatus,
  reduceLoadingFeedback,
} from '../loadingFeedback.js';
import { msg, onLocaleChange, t } from '../i18n/index.js';
import { localizeLayerName } from './layerPanel.js';
import { useStatusStore } from './stores/status.js';
import { createToast } from './toast.js';
import { applicationPinia } from './vueRuntime.js';

// The server also loads loadingFeedback.js (through the HUD summary), so its
// labels stay English. Translate the known ones; pass anything else (a live
// provider error) through.
const STATUS_LABEL_KEYS = Object.freeze({
  'LOADING LIVE DATA': msg('LOADING LIVE DATA'),
  'LOAD COMPLETE': msg('LOAD COMPLETE'),
  'LOAD CANCELLED': msg('LOAD CANCELLED'),
  'LOAD FAILED': msg('LOAD FAILED'),
  'KEY REQUIRED': msg('KEY REQUIRED'),
  'LIVE DATA OFF': msg('LIVE DATA OFF'),
  'TURNING OFF LIVE DATA': msg('TURNING OFF LIVE DATA'),
  'REFRESHING LIVE DATA': msg('REFRESHING LIVE DATA'),
});

function localizeStatusLabel(label) {
  if (typeof label !== 'string' || !label) return label;
  const text = label.trim();
  const key = STATUS_LABEL_KEYS[text];
  if (key) return t(key);
  return label;
}

// The loading detail is the active layers' English names joined by " · ",
// with " +N" when more are loading. Translate each known layer name; anything
// else (a provider such as "OpenStreetMap · Overpass") passes through.
function localizeLayerRoster(detail) {
  if (typeof detail !== 'string' || !detail) return detail;
  const [, names, suffix = ''] = detail.match(/^(.*?)( \+\d+)?$/s) || [];
  if (!names) return detail;
  return (
    names
      .split(' · ')
      .map((name) => localizeLayerName(name))
      .join(' · ') + suffix
  );
}

/** The chip's label and detail in the UI language (exported for tests). */
export function localizeLoadingPresentation(presentation) {
  if (!presentation) return presentation;
  return {
    ...presentation,
    label: localizeStatusLabel(presentation.label),
    detail: localizeLayerRoster(presentation.detail),
  };
}
export class ShellFeedback {
  /**
   * @param {object} options
   * @param {() => object[]} options.readLayers The data layers' states.
   * @param {object} [options.store] The status store the chips render from.
   */
  constructor({ readLayers, store = useStatusStore(applicationPinia()) }) {
    this.readLayers = readLayers;
    this.store = store;
    this.destroyed = false;
    // The chips keep the English they were given, to show it again in a new
    // locale.
    this._loadingSource = { label: msg('LOADING LIVE DATA'), detail: '' };
    this._offLocale = onLocaleChange(() => this._relocalize());
    this._loadingFeedbackState = createLoadingFeedbackState();
    this._loadingFeedbackEvent = null;
    this._globalStatusNotice = null;
    this._loadingFeedbackTicker = this._loadingStatusTicker = null;
    this._loadingVisibilityHandler = null;
    this._lastLoadingFeedbackUpdateAt = 0;
    // What the chips last showed; a label stays while its chip is hidden.
    this._loadingView = {
      hidden: true,
      state: null,
      label: t('LOADING LIVE DATA'),
      detail: '',
      stopped: false,
    };
    this._toast = createToast({ durationMs: 2000, store });
  }
  observeVisibility() {
    if (this.destroyed || this._loadingVisibilityHandler) return;
    this._loadingVisibilityHandler = () => {
      if (!document.hidden) this._updateGlobalLoadingFeedback();
      else this._stopLoadingFeedbackTicker();
    };
    document.addEventListener(
      'visibilitychange',
      this._loadingVisibilityHandler,
    );
  }
  _updateGlobalLoadingFeedback(now = performance.now()) {
    if (this.destroyed) return;
    const summary = aggregateLayerLoading(this.readLayers() || []);
    this._loadingFeedbackState = reduceLoadingFeedback(
      this._loadingFeedbackState,
      summary,
      now,
      this._loadingFeedbackEvent,
    );
    this._loadingFeedbackEvent = null;
    const presentation = presentGlobalLoadingStatus(
      this._globalStatusNotice,
      this._loadingFeedbackState,
      summary,
      now,
    );
    if (
      this._globalStatusNotice?.persistent !== true &&
      Number.isFinite(this._globalStatusNotice?.hideAt) &&
      now >= this._globalStatusNotice.hideAt
    ) {
      this._globalStatusNotice = null;
    }
    // Loading phases and universal notices both have time-driven transitions.
    // Compute this after arbitration: a queued finite notice starts its dwell
    // only on its first visible frame, then keeps the ticker alive to expiry.
    const noticeNeedsTicker = Number.isFinite(this._globalStatusNotice?.hideAt);
    if (this._loadingFeedbackState?.phase !== 'idle' || noticeNeedsTicker) {
      this._armLoadingFeedbackTicker();
    }
    if (!presentation) {
      this._publishLoading({ hidden: true, state: null });
      return;
    }
    this._loadingSource = presentation;
    const localized = localizeLoadingPresentation(presentation);
    // The LABEL flaps ("LOADING LIVE DATA" -> "LOAD COMPLETE") only when it
    // changes, which matters here: this runs on every 60 ms and 500 ms tick.
    // The detail is the live layer roster inside an ellipsised, width-capped
    // span; flapping a list that churns as layers join would be noise.
    this._publishLoading({
      hidden: false,
      state: presentation.state,
      label: localized.label,
      detail: localized.detail,
    });
  }

  /** Show the chips' last text in the current locale. */
  _relocalize() {
    if (this.destroyed) return;
    if (this._loadingSource) {
      const { label, detail } = localizeLoadingPresentation(
        this._loadingSource,
      );
      this._publishLoading({ label, detail });
    }
  }

  _publishLoading(patch) {
    const next = { ...this._loadingView, ...patch };
    if (Object.keys(next).every((key) => next[key] === this._loadingView[key]))
      return;
    this._loadingView = next;
    this.store.publishLoading(next);
  }

  /** Drop any retained notice and hide the loading status. */
  clearLoadingStatus() {
    this._globalStatusNotice = null;
    this._publishLoading({ hidden: true, state: null });
  }

  _showGlobalStatusNotice(message, options = {}) {
    if (this.destroyed) return;
    const now = performance.now();
    this._globalStatusNotice = createGlobalStatusNotice(message, now, options);
    this._updateGlobalLoadingFeedback(now);
  }

  _startLoadingStatusTicker() {
    if (this.destroyed || this._loadingStatusTicker) return;
    this._loadingStatusTicker = setInterval(() => {
      if (!document.hidden) this._updateGlobalLoadingFeedback();
    }, 500);
  }

  _armLoadingFeedbackTicker() {
    if (this.destroyed) return;
    // Never arm behind a hidden tab: the reducer cannot usefully advance a
    // chip nobody can see, and the old `return` INSIDE the interval left the
    // 60ms timer scheduled for the entire hidden period (a batch completing
    // while hidden could never clear it — the idle check sat behind the
    // hidden guard). visibilitychange resamples and re-arms on return.
    if (this._loadingFeedbackTicker || document.hidden) return;
    this._loadingFeedbackTicker = setInterval(() => {
      if (document.hidden) {
        this._stopLoadingFeedbackTicker();
        return;
      }
      const now = performance.now();
      this._lastLoadingFeedbackUpdateAt = now;
      this._updateGlobalLoadingFeedback(now);
      const noticeNeedsTicker = Number.isFinite(
        this._globalStatusNotice?.hideAt,
      );
      if (this._loadingFeedbackState?.phase === 'idle' && !noticeNeedsTicker) {
        this._stopLoadingFeedbackTicker();
      }
    }, 60);
  }

  _stopLoadingFeedbackTicker() {
    if (!this._loadingFeedbackTicker) return;
    clearInterval(this._loadingFeedbackTicker);
    this._loadingFeedbackTicker = null;
  }

  _showToast(message) {
    if (this.destroyed) return;
    this._toast.show(message);
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this._offLocale();
    this._stopLoadingFeedbackTicker();
    clearInterval(this._loadingStatusTicker);
    this._loadingStatusTicker = null;
    if (this._loadingVisibilityHandler)
      document.removeEventListener(
        'visibilitychange',
        this._loadingVisibilityHandler,
      );
    this._loadingVisibilityHandler = null;
    this._toast.hide();
    // The labels rest at once; a cascade does not outlive its owner.
    this._publishLoading({ hidden: true, state: null, stopped: true });
  }
}
