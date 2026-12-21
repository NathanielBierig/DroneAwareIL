/**
 * @module app/panelScale
 * @description Keep the map steady when a desktop side panel changes width
 * (issue 53). The map canvas runs from one panel edge to the other
 * (side-dock.css), so its centre is the middle of the visible map, and the
 * camera keeps that point when the canvas resizes. What changes is the
 * scale: the renderer's field of view spans the wider side of the canvas, so
 * a narrower canvas would zoom in. This sets the camera height so the
 * metres per pixel stay the same.
 *
 * Only a resize that a panel caused is handled (`side-panels:change` arms it
 * for a moment). Window resizes and the first layout at boot keep the
 * renderer's own behaviour.
 */

export const PANEL_CHANGE_EVENT = 'side-panels:change';
/** How long a panel change keeps the keeper armed, ms. */
export const ARMED_MS = 1500;

/**
 * The camera height that keeps the ground scale when the canvas goes from
 * `from` to `to` (CSS px). Null when either size is unusable.
 * @param {number} height
 * @param {{width: number, height: number}} from
 * @param {{width: number, height: number}} to
 */
export function heightKeepingScale(height, from, to) {
  const before = Math.max(from?.width ?? 0, from?.height ?? 0);
  const after = Math.max(to?.width ?? 0, to?.height ?? 0);
  if (!(before > 0) || !(after > 0) || !Number.isFinite(height)) return null;
  return (height * after) / before;
}

/**
 * @param {object} o
 * @param {import('../render/contract/camera').CameraPort} o.camera
 * @param {HTMLElement} o.container The map canvas's container.
 * @param {Window} [o.win]
 * @returns {() => void} Undo.
 */
export function installPanelScaleKeeper({
  camera,
  container,
  win = globalThis.window,
}) {
  if (!container || !win || typeof win.ResizeObserver !== 'function')
    return () => {};
  let armedUntil = 0;
  let last = null;
  const arm = () => {
    armedUntil = Date.now() + ARMED_MS;
  };
  const observer = new win.ResizeObserver((entries) => {
    const rect = entries[entries.length - 1]?.contentRect;
    if (!rect) return;
    const size = { width: rect.width, height: rect.height };
    const from = last;
    last = size;
    if (!from || Date.now() > armedUntil) return;
    if (camera.flying || camera.followed) return;
    const pose = camera.pose();
    // a moved reference frame (the cockpit view) is left alone
    if (!pose || pose.frameIsIdentity === false) return;
    const height = heightKeepingScale(pose.height, from, size);
    if (height === null || Math.abs(height - pose.height) < 1) return;
    camera.setView({
      destination: { lon: pose.lon, lat: pose.lat, height },
      orientation: {
        heading: pose.heading,
        pitch: pose.pitch,
        roll: pose.roll,
      },
    });
  });
  observer.observe(container);
  win.addEventListener(PANEL_CHANGE_EVENT, arm);
  return () => {
    observer.disconnect();
    win.removeEventListener(PANEL_CHANGE_EVENT, arm);
  };
}
