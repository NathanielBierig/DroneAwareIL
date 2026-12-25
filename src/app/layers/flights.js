import { createCivilFlightLayer } from '../../layers/flights/index.js';
import * as picking from '../../data/pickRegistry.js';
import * as sprites from '../../data/spriteOrder.js';
import * as trails from '../../data/trailRenderer.js';
import * as camera from '../../data/trackedCamera.js';
import * as labels from '../../data/detectionDraw.js';
import * as geoid from '../../data/geoid.js';
import * as focus from '../../data/focusDeemphasis.js';
import * as readout from '../../data/trackedReadout.js';
import * as context from '../../data/contextStore.js';
import * as render from '../../renderGovernor.js';

/** Construct one layer using the application scene owners and a supplied source.
 * `placement`: a host-supplied placement for its live aircraft, or null. */
export function createApplicationFlights({
  surface,
  source,
  // Optional (snapshot) => boolean policy: a snapshot it refuses counts as a
  // failed feed, and every aircraft goes. null takes every snapshot.
  acceptSnapshot = null,
  // Optional (observation, snapshot) => boolean policy; null shows every
  // observation.
  acceptObservation = null,
  placement = null,
  resolveAsset = (url) =>
    `${import.meta.env?.BASE_URL || '/'}${url.replace(/^\//, '')}`,
}) {
  const { groundFloor, meshFloor, groundSnap } = surface;
  return createCivilFlightLayer({
    source,
    resolveAsset,
    services: {
      picking,
      sprites,
      trails,
      camera,
      acceptSnapshot,
      acceptObservation,
      labels,
      groundFloor,
      meshFloor,
      geoid,
      focus,
      readout,
      context,
      render,
      groundSnap,
      placement,
    },
  });
}
