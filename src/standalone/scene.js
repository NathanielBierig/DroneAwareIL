import { createApplicationScene, loadDefaultRenderer } from '../app/scene.js';
import { createApplicationRequestServices } from '../services/requests.js';
/** The default renderer plugin, loading from the first call (`app/scene.js`). */
export { loadDefaultRenderer };

/** Supply standalone request services when directly constructing a scene. */
export function createStandaloneScene(options) {
  return createApplicationScene({
    // The AI summary line is switched off in this app, and the hosted server
    // refuses its route, so the page never asks for it (issue 67).
    requestServices: createApplicationRequestServices({
      endpoints: { summary: null },
    }),
    ...options,
  });
}
