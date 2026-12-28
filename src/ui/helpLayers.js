/**
 * The layers panel while the help holds it closed (issue 92). The help panel
 * marks it; a share link reads it, so it records the visitor's own choice.
 */
let borrowed = false;

export const setLayersBorrowed = (value) => {
  borrowed = value;
};
export const layersBorrowed = () => borrowed;

/** The panel's state for a share link: undefined when the help has not closed it. */
export function helpSharedCollapsed(panelId) {
  return borrowed && panelId === 'data-panel' ? false : undefined;
}
