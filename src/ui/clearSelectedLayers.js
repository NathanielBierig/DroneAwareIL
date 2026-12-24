import { t, tn } from '../i18n/index.js';

/** The answer when no clear ran. */
const nothingCleared = (extra = {}) => ({
  targetIds: [],
  items: [],
  clearedIds: [],
  notClearedIds: [],
  ...extra,
});

/** Own the "clear selected layers" action: one clear at a time, then a toast. */
export class LayerClearing {
  /**
   * @param {object} options
   * @param {() => object|null} options.getDataManager The layer manager.
   * @param {(message: string) => void} options.showToast
   * @param {(busy: boolean) => void} options.setClearBusy
   */
  constructor({ getDataManager, showToast, setClearBusy }) {
    this.getDataManager = getDataManager;
    this.showToast = showToast;
    this.setClearBusy = setClearBusy;
    this.destroyed = false;
    this.pending = null;
  }

  /** @returns {Promise<object>} What the manager cleared and what it could not. */
  clear() {
    if (this.destroyed)
      return Promise.resolve(nothingCleared({ cancelled: true }));
    if (this.pending) return this.pending;
    const manager = this.getDataManager();
    if (!manager?.clearSelectedLayers) return Promise.resolve(nothingCleared());
    this.setClearBusy(true);
    this.pending = manager
      .clearSelectedLayers({
        origin: 'user',
        notificationToken: Symbol('clear-selected-layers'),
      })
      .then((result) => {
        this._announce(result);
        return result;
      })
      .catch((error) => {
        console.warn('[Data] clear selected layers failed', error);
        this._toast(t('Selected data layers could not be cleared'));
        return nothingCleared({ error });
      })
      .finally(() => {
        this.pending = null;
        if (!this.destroyed) this.setClearBusy(false);
      });
    return this.pending;
  }

  _toast(message) {
    if (!this.destroyed) this.showToast(message);
  }

  _announce(result) {
    if (result.targetIds.length === 0)
      this._toast(t('No selected data layers'));
    else if (result.notClearedIds.length > 0)
      this._toast(
        tn(
          result.notClearedIds.length,
          '{count} data layer could not be cleared',
          '{count} data layers could not be cleared',
        ),
      );
    else
      this._toast(
        tn(
          result.clearedIds.length,
          'Cleared {count} data layer',
          'Cleared {count} data layers',
        ),
      );
  }

  destroy() {
    this.destroyed = true;
  }
}
