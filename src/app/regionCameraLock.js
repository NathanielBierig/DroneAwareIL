import {
  clampToLockBox,
  lockBox,
  lockMaxHeightM,
} from '../config/cameraLock.js';

/**
 * Lock the camera to the region plus a margin (practical map design, step 3):
 * zoom in and out and pan inside the box, but never tilt, never reach a globe
 * view, never leave the box. Renderer-neutral: it speaks only the camera
 * port. A camera command in flight, a followed contact and a moved reference
 * frame (the cockpit view) are left alone, so the flight tracker keeps working.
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
    maxDistance: controls.maxDistance,
  };
  controls.enableTilt = false;
  if ('keepEarthFramed' in controls) controls.keepEarthFramed = false;
  controls.maxDistance = maxHeight;

  let inside = false;
  const enforce = () => {
    if (inside || camera.flying || camera.followed) return;
    const pose = camera.pose();
    if (!pose.frameIsIdentity) return;
    const spot = clampToLockBox(pose.lat, pose.lon, box);
    const height = Number.isFinite(pose.height)
      ? Math.min(pose.height, maxHeight)
      : maxHeight;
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
  const offChanged = camera.on('changed', enforce);
  const offMoveEnd = camera.on('moveEnd', enforce);
  return () => {
    offChanged();
    offMoveEnd();
    controls.enableTilt = before.enableTilt;
    if ('keepEarthFramed' in controls)
      controls.keepEarthFramed = before.keepEarthFramed;
    controls.maxDistance = before.maxDistance;
  };
}
