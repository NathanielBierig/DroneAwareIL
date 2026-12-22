export const MOBILE_SHELL_CLASS = 'mobile-shell';
export const MOBILE_SHEET_ATTR = 'data-mobile-sheet';

/**
 * Panels each sheet expands. A sheet also shows its rail's other panels
 * collapsed (Scenes under Layers), per styles/mobile-shell.css.
 */
export const MOBILE_SHEET_PANELS = Object.freeze({
  layers: Object.freeze(['data-panel']),
  cameras: Object.freeze(['cctv-panel', 'street-level-panel']),
  context: Object.freeze(['global-context-panel']),
  missions: Object.freeze(['space-missions-panel']),
  search: Object.freeze(['location-bar']),
  more: Object.freeze(['control-panel', 'pp-toggles']),
});

/**
 * @param {string} panelId
 * @returns {string|null} The sheet that presents `panelId`.
 */
export function sheetForPanelId(panelId) {
  for (const [sheet, ids] of Object.entries(MOBILE_SHEET_PANELS)) {
    if (ids.includes(panelId)) return sheet;
  }
  return null;
}

/**
 * The sheets the phone bar shows as tabs (issue 64). The bar holds Layers,
 * then the Help (?) and History buttons, which CSS places in its other two
 * columns (styles/mobile-shell.css). Briefing (the upstream context rail,
 * which could freeze a phone) and Search (the upstream search dock; search
 * lives in the Conditions sheet) are left out; Cameras, Missions and More
 * were already unused. The other sheets stay defined, so upstream code and
 * its tests keep working.
 */
export const PHONE_BAR_SHEETS = Object.freeze(['layers']);

/**
 * @template {{sheet: string}} T
 * @param {readonly T[]} tabs
 * @returns {T[]} The tabs the phone bar shows, in their order.
 */
export function phoneBarTabs(tabs) {
  return tabs.filter((tab) => PHONE_BAR_SHEETS.includes(tab.sheet));
}
