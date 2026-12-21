/**
 * Whether the server runs in hosted mode. Shared by the site password gate
 * (server/standalone/site-password.js) and providers that change behaviour
 * when hosted (the GNSS poller), so a provider never imports standalone setup.
 */

/** Whether an env value turns a switch on. */
function isOn(value) {
  return ['1', 'true', 'yes', 'on'].includes(
    String(value ?? '')
      .trim()
      .toLowerCase(),
  );
}

/**
 * Variables a host sets on every deployment, so forgetting GEV_HOSTED there
 * still fails closed. Railway lists these as provided to all deployments
 * (docs.railway.com/reference/variables, checked 2026-12-12).
 */
export const HOST_MARKERS = Object.freeze([
  'RAILWAY_PROJECT_ID',
  'RAILWAY_ENVIRONMENT_ID',
  'RAILWAY_SERVICE_ID',
]);

/** Whether the server runs in hosted mode (GEV_HOSTED, or a known host). */
export function isHostedMode(env = process.env) {
  if (isOn(env.GEV_HOSTED)) return true;
  return HOST_MARKERS.some((name) => String(env[name] ?? '').trim() !== '');
}

/**
 * Whether the owner opened the hosted site to everyone (GEV_PUBLIC, issue 60).
 * Public mode turns the site password off on purpose; without it, hosted mode
 * still refuses to start with no password. Only exact on-words count, so a
 * typo or `0` keeps the site closed.
 */
export function isPublicMode(env = process.env) {
  return isOn(env.GEV_PUBLIC);
}
