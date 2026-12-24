/**
 * Body classes that mean "another surface owns the screen": cockpit, recording
 * and clean view. First run yields to them and the phone shell closes its
 * sheets for them.
 */
export const EXCLUSIVE_SURFACE_CLASSES = Object.freeze([
  'cockpit-mode',
  'recording-mode',
  'ui-clean-view',
]);
