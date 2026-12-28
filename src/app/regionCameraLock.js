import {
  LOCK_MIN_HEIGHT_M,
  clampToLockBox,
  lockBox,
  lockBoxForView,
  lockMaxHeightM,
} from '../config/cameraLock.js';

/**
 * How much of a view change the lock answers: small, so a zoom out glides to
 * the middle of the region instead of jumping there when it stops.
 */
const WATCH = Object.freeze({ threshold: 0.01 });

/**
 * Lock the camera to the region plus a margin (practical map design, step 3):
 * zoom in and out and pan inside the box, but never tilt, never reach a globe
 * view, never leave the box, and never zoom into a blur (issue 98). The room to pan narrows as the camera climbs
 * (`lockBoxForView`), so fully zoomed out the region is what is on screen.
 * Renderer-neutral: it speaks only the camera port. A camera command in
 * flight, a followed contact and a moved reference frame are left alone, so
 * the flight tracker keeps working.
 *
 * @param {import('../render/contract/camera').CameraPort} camera
 * @returns {() => void} Undo the lock.
 */
export function installRegionCameraLock(camera, { box = lockBox() } = {}) {
  const { controls } = camera;
  const maxHeight = lockMaxHeightM(box);
  const before = {
    enableTilt: controls.enableTilt,
    keepEarthFramed: controls.keepEarthFramed,
    minDistance: controls.minDistance,
    maxDistance: controls.maxDistance,
  };
  controls.enableTilt = false;
  if ('keepEarthFramed' in controls) controls.keepEarthFramed = false;
  // The floor, above the ground: Cesium measures it from the terrain, so wheel
  // and pinch stop there and a view that ends lower is lifted. `enforce` must
  // not repeat it: pose heights are above the ellipsoid, not the ground.
  controls.minDistance = LOCK_MIN_HEIGHT_M;
  controls.maxDistance = maxHeight;

  let inside = false;
  const enforce = () => {
    if (inside || camera.flying || camera.followed) return;
    const pose = camera.pose();
    if (!pose.frameIsIdentity) return;
    const height = Number.isFinite(pose.height)
      ? Math.min(pose.height, maxHeight)
      : maxHeight;
    const spot = clampToLockBox(
      pose.lat,
      pose.lon,
      lockBoxForView({ ...pose, height }, box),
    );
    if (!spot.moved && height === pose.height) return;
    inside = true;
    try {
      camera.setView({
        destination: { lon: spot.lon, lat: spot.lat, height },
        orientation: {
          heading: pose.heading,
          pitch: pose.pitch,
          roll: pose.roll,
        },
      });
    } finally {
      inside = false;
    }
  };
  const offChanged = camera.on('changed', enforce, WATCH);
  const offMoveEnd = camera.on('moveEnd', enforce);
  return () => {
    offChanged();
    offMoveEnd();
    controls.enableTilt = before.enableTilt;
    if ('keepEarthFramed' in controls)
      controls.keepEarthFramed = before.keepEarthFramed;
    controls.minDistance = before.minDistance;
    controls.maxDistance = before.maxDistance;
  };
}
