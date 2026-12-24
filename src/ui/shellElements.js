/** Resolve the fixed DOM nodes used to assemble the application controls. */
export function readShellElements(document = globalThis.document) {
  return {
    _rightPanelStack: document.getElementById('right-context-rail'),
    _sliderPanel: document.getElementById('param-slider-panel'),
    _ppToggles: document.getElementById('pp-toggles'),
    _bloomBtn: document.getElementById('bloom-toggle'),
    _bloomSlider: document.getElementById('bloom-intensity-slider'),
    _hudBtn: document.getElementById('hud-toggle'),
    _cleanViewBtn: document.getElementById('clean-view-toggle'),
    _dataPanel: document.getElementById('data-panel'),
    _scenePanel: document.getElementById('scene-panel'),
    _cockpitUtilityControls: document.getElementById(
      'cockpit-utility-controls',
    ),
    _cockpitDisplayToggleBtn: document.getElementById(
      'cockpit-display-toggle-btn',
    ),
    _cockpitDisplayPanel: document.getElementById('cockpit-display-panel'),
    _leftPanelStack: document.getElementById('left-panel-stack'),
    _locationSearch: document.getElementById('location-search'),
    _detectionBtn: document.getElementById('detection-toggle'),
    _models3dBtn: document.getElementById('models3d-toggle'),
  };
}
