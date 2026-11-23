// Collapse the conditions sidebar: a button on the map page flips one class on
// <body>, and the stylesheet does the rest. On a phone it starts collapsed so
// the map is the first thing seen.
export const COLLAPSED_CLASS = 'region-sidebar-collapsed';
/** At or below this width the sidebar is a bottom sheet (see region-sidebar.css). */
export const PHONE_MAX_PX = 700;

export const startsCollapsed = (widthPx) => widthPx <= PHONE_MAX_PX;

/** Flip the collapsed state on `body`; returns true when now collapsed. */
export function toggleCollapsed(body) {
  return body.classList.toggle(COLLAPSED_CLASS);
}
