/**
 * Bind the application's bubbling keyboard shortcuts.
 * This map keeps only the shortcuts for features it shows: F opens and closes
 * the layer key, and Escape closes the place search. The upstream keys for
 * features it hides (1 to 6 visual styles, H HUD, O globe orbit, V clean view,
 * D detection boxes, C CCTV) were removed (issue 4).
 * Capture-phase surfaces keep first refusal. The caller owns each action and
 * persistence; form controls keep native typing except for Escape, and a key
 * held with Cmd, Ctrl or Alt is left to the browser.
 * @param {object} options
 * @param {Document} options.documentRef Keyboard event target.
 * @param {HTMLElement} options.searchInput Additional editing target.
 * @param {{dismissSearch: Function, toggleLayers: Function}} options.actions
 * @returns {{destroy: Function}} Synchronous, idempotent listener cleanup.
 */
export function bindApplicationShortcuts({
  documentRef,
  searchInput,
  actions,
}) {
  const onKeyDown = (event) => {
    const isFormControl =
      event.target?.matches?.('select, input, textarea') ||
      event.target === searchInput;
    if (isFormControl && event.key !== 'Escape') return;
    // Ctrl+F and the like belong to the browser and the system.
    // Shift is not a chord here: Shift+F is still F.
    if (
      (event.metaKey || event.ctrlKey || event.altKey) &&
      event.key !== 'Escape'
    )
      return;

    if (event.key === 'Escape') actions.dismissSearch();
    if (event.key.toLowerCase() === 'f') actions.toggleLayers();
  };
  documentRef.addEventListener('keydown', onKeyDown);
  return {
    destroy() {
      documentRef.removeEventListener('keydown', onKeyDown);
    },
  };
}
