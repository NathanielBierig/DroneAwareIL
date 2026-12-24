/** When the Cockpit view may be entered. */

/** The layers an aircraft Cockpit subject can come from. */
export const COCKPIT_AIRCRAFT_LAYER_IDS = Object.freeze(['flights']);

/**
 * Cockpit entry needs only the aircraft it rides: that aircraft's own layer
 * must be on.
 * @param {object} input Current subject.
 * @param {string|null} input.subjectLayerId Layer of the tracked aircraft,
 *   or null with none tracked.
 * @param {boolean} input.subjectLayerEnabled Whether that layer is enabled.
 * @returns {boolean} Whether cockpit entry may be offered or activated.
 */
export function cockpitEntryAllowed({ subjectLayerId, subjectLayerEnabled }) {
  return (
    COCKPIT_AIRCRAFT_LAYER_IDS.includes(subjectLayerId) &&
    Boolean(subjectLayerEnabled)
  );
}

/**
 * Whether an application subject provider's candidate can be ridden: its own
 * layer is on and the provider agrees (`isEntryAllowed`).
 * @param {{layerEnabled: boolean, providerAllows: boolean}} state
 * @returns {boolean}
 */
export function subjectEntryAllowed({ layerEnabled, providerAllows }) {
  return Boolean(layerEnabled) && providerAllows === true;
}
