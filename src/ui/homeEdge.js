// Which side of the screen the phone's bottom edge is on while it is held
// sideways (issue 140): the bar stays on that edge (styles/phone-sideways.css).

export const HOME_EDGE_ATTR = 'data-home-edge';

/**
 * 'left' or 'right'. The angle is 90 when the phone was turned anticlockwise,
 * which puts its bottom at the right, and 270 (or -90) for the other way. iOS
 * has always had `window.orientation`; `screen.orientation` is the standard.
 * With neither, right.
 */
export function homeEdgeOf(win) {
  const angle = Number.isFinite(win.orientation)
    ? win.orientation
    : win.screen?.orientation?.angle;
  return angle === -90 || angle === 270 ? 'left' : 'right';
}

/** Keep the edge on <html>. Turning from one side to the other keeps the size,
 * so `resize` alone would miss it. */
export function trackHomeEdge(win, doc) {
  const update = () =>
    doc.documentElement.setAttribute(HOME_EDGE_ATTR, homeEdgeOf(win));
  win.addEventListener('orientationchange', update);
  win.addEventListener('resize', update);
  win.screen?.orientation?.addEventListener?.('change', update);
  update();
}
