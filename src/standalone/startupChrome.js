import { startApplicationChrome } from '../app/startupChrome.js';
import { initKeySetup } from '../keySetup.js';

// Provider Settings answers only under the dev server. A built site has no
// /api/setup routes, so asking there only logs a 404 (issue 67).
const initializeSettings = import.meta.env?.DEV ? initKeySetup : null;

export function startStandaloneChrome(options) {
  return startApplicationChrome({
    initializeSettings,
    ...options,
  });
}
