/**
 * Look-around policy for an application subject's view: how the arrow keys
 * turn the camera away from ahead and back. Yaw is relative to the subject's
 * heading; pitch is the view's absolute pitch. Pure: no DOM, no Cesium and no
 * translated text; the provider words the readout.
 */

/** One arrow press turns the view this far. */
export const LOOK_STEP_DEG = 5;

/** One Shift+arrow press turns the view this far. */
export const LOOK_COARSE_STEP_DEG = 45;

/** The view pitches no further than straight up or straight down. */
export const LOOK_PITCH_LIMIT_DEG = 90;

/**
 * The eased view's time constant. Three of them (about 180 ms) close 95% of
 * a step, so a press glides rather than snaps and a held key turns smoothly.
 */
export const LOOK_EASE_TAU_MS = 60;

/** Closer than this the eased view lands on its target. */
const LOOK_SETTLE_DEG = 0.05;

/** Arrow key → the axis it turns and the direction it turns it. */
const LOOK_ARROWS = Object.freeze({
  ArrowLeft: Object.freeze({ axis: 'yaw', sign: -1 }),
  ArrowRight: Object.freeze({ axis: 'yaw', sign: 1 }),
  ArrowUp: Object.freeze({ axis: 'pitch', sign: 1 }),
  ArrowDown: Object.freeze({ axis: 'pitch', sign: -1 }),
});

/**
 * Wrap a yaw to (-180, 180]: negative to the left, positive to the right.
 * @param {number} deg Yaw in degrees; a non-finite yaw reads as ahead.
 * @returns {number}
 */
export function wrapLookYaw(deg) {
  if (!Number.isFinite(deg)) return 0;
  const wrapped = (((deg % 360) + 360) % 360) - 360;
  const yaw = wrapped <= -180 ? wrapped + 360 : wrapped;
  return yaw === 0 ? 0 : yaw;
}

/**
 * Clamp a view pitch to [-90, 90].
 * @param {number} deg Pitch in degrees; a non-finite pitch reads as level.
 * @returns {number}
 */
export function clampLookPitch(deg) {
  if (!Number.isFinite(deg)) return 0;
  const pitch = Math.min(
    LOOK_PITCH_LIMIT_DEG,
    Math.max(-LOOK_PITCH_LIMIT_DEG, deg),
  );
  return pitch === 0 ? 0 : pitch;
}

/**
 * The step an arrow key asks for, or null for any other key.
 * @param {string} key `KeyboardEvent.key`.
 * @param {boolean} [coarse] Shift is held: step 45° instead of 5°.
 * @returns {{axis: 'yaw'|'pitch', sign: 1|-1, stepDeg: number}|null}
 */
export function lookKeyStep(key, coarse = false) {
  const arrow = LOOK_ARROWS[key];
  if (!arrow) return null;
  return {
    ...arrow,
    stepDeg: coarse ? LOOK_COARSE_STEP_DEG : LOOK_STEP_DEG,
  };
}

/**
 * Move one value to the next multiple of `stepDeg` in the direction `sign`.
 * A value off the grid (a -2° rest pitch) lands on it first, so
 * the readout shows round angles.
 */
function nextOnGrid(value, sign, stepDeg) {
  const cells = value / stepDeg;
  const next =
    sign > 0 ? Math.floor(cells + 1e-9) + 1 : Math.ceil(cells - 1e-9) - 1;
  return next * stepDeg;
}

/**
 * Apply one key step to a look target.
 * @param {{yawDeg: number, pitchDeg: number}} target Current look target.
 * @param {{axis: 'yaw'|'pitch', sign: number, stepDeg: number}} step From
 *   {@link lookKeyStep}.
 * @returns {{yawDeg: number, pitchDeg: number}} The new target: yaw wrapped
 *   to (-180, 180], pitch clamped to [-90, 90].
 */
export function stepLook(target, step) {
  const yawDeg = wrapLookYaw(target?.yawDeg ?? 0);
  const pitchDeg = clampLookPitch(target?.pitchDeg ?? 0);
  if (!step) return { yawDeg, pitchDeg };
  if (step.axis === 'yaw')
    return {
      yawDeg: wrapLookYaw(nextOnGrid(yawDeg, step.sign, step.stepDeg)),
      pitchDeg,
    };
  return {
    yawDeg,
    pitchDeg: clampLookPitch(nextOnGrid(pitchDeg, step.sign, step.stepDeg)),
  };
}

/**
 * Advance the eased view toward its target. Yaw takes the shorter way
 * round; with `immediate` (reduced motion) the view jumps to the target.
 * @param {{yawDeg: number, pitchDeg: number}} current Eased view now.
 * @param {{yawDeg: number, pitchDeg: number}} target Look target.
 * @param {number} dtMs Milliseconds since the previous step.
 * @param {{immediate?: boolean}} [options]
 * @returns {{yawDeg: number, pitchDeg: number}}
 */
export function easeLook(current, target, dtMs, { immediate = false } = {}) {
  const goalYaw = wrapLookYaw(target?.yawDeg ?? 0);
  const goalPitch = clampLookPitch(target?.pitchDeg ?? 0);
  if (immediate || !current) return { yawDeg: goalYaw, pitchDeg: goalPitch };
  const fraction =
    Number.isFinite(dtMs) && dtMs > 0
      ? 1 - Math.exp(-dtMs / LOOK_EASE_TAU_MS)
      : 0;
  const fromYaw = wrapLookYaw(current.yawDeg);
  const yawError = wrapLookYaw(goalYaw - fromYaw);
  const pitchError = goalPitch - clampLookPitch(current.pitchDeg);
  const yawDeg =
    Math.abs(yawError * (1 - fraction)) < LOOK_SETTLE_DEG
      ? goalYaw
      : wrapLookYaw(fromYaw + yawError * fraction);
  const pitchDeg =
    Math.abs(pitchError * (1 - fraction)) < LOOK_SETTLE_DEG
      ? goalPitch
      : clampLookPitch(current.pitchDeg + pitchError * fraction);
  return { yawDeg, pitchDeg };
}

/**
 * Whether a look differs from the rest view (ahead at `restPitchDeg`).
 * @param {{yawDeg: number, pitchDeg: number}} look
 * @param {number} restPitchDeg The camera profile's pitch.
 * @returns {boolean}
 */
export function lookIsOffset(look, restPitchDeg) {
  return (
    wrapLookYaw(look?.yawDeg ?? 0) !== 0 ||
    clampLookPitch(look?.pitchDeg ?? restPitchDeg) !==
      clampLookPitch(restPitchDeg)
  );
}
