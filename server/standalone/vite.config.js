import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { resolveAllowedHosts } from '../../build/allowedHosts.js';
import { createBrowserViteConfig } from '../../build/vite.js';
import { localProviderPlugins } from '../providers/local.js';
import { localMcpPlugin } from '../mcp/plugin.js';
import { apiNotFoundPlugin } from './api-not-found.js';
import { apiRateLimitPlugin } from './api-rate-limit.js';
import { conformanceReferencesPlugin } from './conformance-references.js';
import { googleTokenUnavailablePlugin } from './google-token-unavailable.js';
import {
  isHostedMode,
  resolveGuestToken,
  resolveSitePassword,
  sitePasswordPlugin,
} from './site-password.js';
import { staticCachePlugin } from './static-cache.js';
import { standaloneVoiceTools } from './voiceTools.js';
import { visitorStatsPlugin } from './visitor-stats.js';
import { unwatchedRuntimeDirsPlugin } from './unwatched-cache.js';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** Load this checkout's configuration and attach its local provider middleware. */
export function standaloneConfig(
  { command, mode },
  { nominatimStorageDir } = {},
) {
  const loaded = loadEnv(mode, root, '');
  for (const [key, value] of Object.entries(loaded)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  // After the .env copy, so a password set there counts. Throws in hosted
  // mode without a password, which stops the server from starting.
  const sitePassword = resolveSitePassword(process.env);
  // Guest link (issue 59): only means something behind a password.
  const guestToken = sitePassword ? resolveGuestToken(process.env) : '';
  const tools = standaloneVoiceTools();
  const hosted = isHostedMode(process.env);
  return createBrowserViteConfig({
    plugins: [
      sitePasswordPlugin({
        password: sitePassword,
        hosted,
        guestToken,
      }),
      // Issue 60: per-visitor /api limit (hosted only) and browser caching
      // for the built site (preview only). Both before any provider route.
      apiRateLimitPlugin({ hosted }),
      staticCachePlugin(),
      // Issue 61: private visitor counter and owner-only stats view (hosted only).
      visitorStatsPlugin({ hosted, password: sitePassword, root }),
      ...localProviderPlugins({
        realtime: { tools },
        gemini: { tools },
        nominatimStorageDir,
      }),
      localMcpPlugin(),
      googleTokenUnavailablePlugin(),
      conformanceReferencesPlugin(),
      apiNotFoundPlugin(),
      unwatchedRuntimeDirsPlugin(),
    ],
    googleApiKey: process.env.GOOGLE_MAPS_API_KEY,
    cesiumToken: process.env.CESIUM_ION_TOKEN,
    photonUrl: process.env.PHOTON_URL,
    mapillaryToken: process.env.MAPILLARY_CLIENT_TOKEN,
    host: process.env.HOST,
    port: process.env.PORT,
    allowedHosts: resolveAllowedHosts(process.env.GEV_ALLOWED_HOSTS),
    command,
  });
}

export default defineConfig(standaloneConfig);
