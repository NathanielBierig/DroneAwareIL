import { defineStore } from 'pinia';
import { markRaw, shallowRef } from 'vue';

/**
 * What panels may ask of the shell. The shell connects `layers()`, the data
 * layers as `{id, name, enabled}`, and `setLayer(id, enabled)`, which turns
 * one on or off as a user click would.
 */
export const useShellActionsStore = defineStore('gev-shell-actions', () => {
  /** `{layers(), setLayer(id, enabled)}`, or null while disconnected. */
  const controls = shallowRef(null);

  /** @param {?object} next The shell's actions, or null. */
  function connect(next) {
    controls.value = next && markRaw(next);
  }

  /**
   * The app's view actions, `(name, args) → Promise<result>` (see
   * app/viewActions.js). Null until the app's tools are up.
   */
  const runner = shallowRef(null);

  /** @param {?Function} next The runner, or null to disconnect. */
  function connectRunner(next) {
    runner.value = next ? markRaw(next) : null;
  }

  return { controls, connect, runner, connectRunner };
});
