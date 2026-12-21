#!/usr/bin/env node
/**
 * Docker launcher — the container's entry point (see Dockerfile).
 *
 * `compose.yaml` publishes the port on the host's loopback, but Docker still
 * delivers the host's own browser to the container FROM the container
 * network's gateway address, never from 127.0.0.1. Provider Settings admits
 * loopback only, so without this the POWER UP panel refuses the very machine
 * running the container. This launcher reads the gateway out of the kernel
 * routing table and declares exactly that one address trusted, then starts
 * Vite the way scripts/pinokio-start.mjs does.
 */
import {
  accessSync,
  chownSync,
  constants,
  existsSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDirectInvocation } from './pinokio-install.mjs';
import { loadViteFromCanonicalRoot } from './pinokio-start.mjs';
import {
  isHostedMode,
  isPublicMode,
} from '../server/standalone/site-password.js';

const MODULE_PATH = fileURLToPath(import.meta.url);
const ROOT = realpathSync(path.resolve(path.dirname(MODULE_PATH), '..'));
const ROUTE_TABLE = '/proc/net/route';

/**
 * Old-space heap cap for the hosted server, in MB. Railway's free plan gives
 * a service 0.5 GB and bills RAM by the minute, so the hosted server must stay
 * well under it. Measured 2026-12-13 (docs/HOSTING-RESEARCH.md): the built
 * site under `vite preview` with the GNSS poller idles near 240 MB of process
 * memory with this cap.
 */
export const HOSTED_HEAP_MB = 256;

/**
 * Node flags the hosted server still needs, or null when none: the heap cap,
 * unless the operator already set one (command line or NODE_OPTIONS).
 * @param {{env?: NodeJS.ProcessEnv, execArgv?: string[]}} input
 * @returns {string[]|null}
 */
export function hostedNodeFlags({
  env = process.env,
  execArgv = process.execArgv,
} = {}) {
  if (!isHostedMode(env)) return null;
  const capped = [...execArgv, String(env.NODE_OPTIONS ?? '')].some((arg) =>
    /--max-old-space-size/.test(arg),
  );
  return capped ? null : [`--max-old-space-size=${HOSTED_HEAP_MB}`];
}

/**
 * Extract the IPv4 default gateway from Linux `/proc/net/route` text. The
 * addresses there are little-endian hex and only the default route (a
 * destination of 00000000 on an interface flagged up) names a gateway.
 * Returns null when there is none — the `--network none` case, which must
 * never fabricate an address.
 * @param {string} text Raw routing-table contents.
 * @returns {string|null} Dotted-quad gateway, or null.
 */
export function defaultGatewayFromRouteTable(text) {
  const lines = String(text || '').split(/\r?\n/).slice(1);
  for (const line of lines) {
    const fields = line.trim().split(/\s+/);
    if (fields.length < 4) continue;
    const [, destination, gateway, flags] = fields;
    if (destination !== '00000000' || !/^[0-9a-f]{8}$/i.test(gateway)) continue;
    if ((Number.parseInt(flags, 16) & 0x1) === 0) continue; // RTF_UP
    const octets = [6, 4, 2, 0].map((offset) =>
      Number.parseInt(gateway.slice(offset, offset + 2), 16),
    );
    if (octets.every((octet) => octet === 0)) continue;
    return octets.join('.');
  }
  return null;
}

/**
 * Decide this launch's trusted-peer list. An operator value always wins, so a
 * compose override stays authoritative; `none` trusts no additional peers.
 * An unset or blank value means the gateway alone is trusted, except in
 * hosted mode (GEV_HOSTED), where it means nothing is. No gateway trusts
 * nothing and Provider Settings stays loopback-only, exactly as under
 * `npm run dev`.
 * Public mode (GEV_PUBLIC, issue 60) trusts nothing, whatever the operator
 * set: with no password every visitor is a stranger, so no address may reach
 * key setup. (The hosted server is `vite preview`, which never mounts Provider
 * Settings at all; this is the second lock.)
 * @param {{env?: NodeJS.ProcessEnv, routeTable?: string}} input
 * @returns {string} Value for GEV_KEY_SETUP_TRUSTED_PEERS ('' trusts nothing).
 */
export function resolveTrustedPeers({ env = process.env, routeTable = '' } = {}) {
  if (isPublicMode(env)) return '';
  const explicit = String(env.GEV_KEY_SETUP_TRUSTED_PEERS ?? '').trim();
  if (explicit.toLowerCase() === 'none') return '';
  if (explicit) return explicit;
  // Hosted (GEV_HOSTED): behind a host's proxy every visitor can arrive from
  // the gateway, so the gateway is never trusted by default there.
  if (isHostedMode(env)) return '';
  return defaultGatewayFromRouteTable(routeTable) ?? '';
}

/**
 * A checkout the container cannot write fails quietly: Provider Settings
 * answers 500 and `.gev-cache` is never created, with nothing in the log. The
 * usual cause is a clone made as root on a NAS or Proxmox host while the
 * container runs as 1000:1000. Say so at start, naming both sets of ids.
 * @param {{root: string, writable: boolean, owner: {uid: number, gid: number}, runAs: {uid: number, gid: number}}} input
 * @returns {string|null} A warning, or null when the checkout is writable.
 */
export function unwritableRootWarning({ root, writable, owner, runAs }) {
  if (writable) return null;
  return (
    `[Docker] ${root} is owned by ${owner.uid}:${owner.gid} but the container runs as ` +
    `${runAs.uid}:${runAs.gid}, so saving keys and caching will fail. Either give ` +
    `the checkout to that user (chown -R ${runAs.uid}:${runAs.gid} on the host) or ` +
    `run as its owner (env UID=${owner.uid} GID=${owner.gid} docker compose up)`
  );
}

function readRouteTable() {
  try {
    return readFileSync(ROUTE_TABLE, 'utf8');
  } catch {
    return '';
  }
}

/** The image's own unprivileged user (`node`). */
const NODE_USER = 1000;

/**
 * Railway mounts volumes as root, so the owner sets RAILWAY_RUN_UID=0 to make
 * the history volume usable. That starts us as root: hand the volume to the
 * image's user and become that user before anything else runs.
 * @returns {boolean} Whether privileges were dropped.
 */
export function dropRootAfterVolume({
  env = process.env,
  proc = process,
  chown = chownSync,
  exists = existsSync,
  warn = console.warn,
} = {}) {
  if (proc.getuid?.() !== 0) return false;
  const volume = String(env.RAILWAY_VOLUME_MOUNT_PATH ?? '').trim();
  if (!isHostedMode(env) && !volume) return false;
  if (volume) {
    for (const target of [volume, path.join(volume, 'gnss-history.json')]) {
      try {
        if (exists(target)) chown(target, NODE_USER, NODE_USER);
      } catch (error) {
        warn(`[Docker] Could not hand ${target} to the node user (${error?.code || error}).`);
      }
    }
  }
  proc.setgroups([NODE_USER]);
  proc.setgid(NODE_USER);
  proc.setuid(NODE_USER);
  env.HOME = '/home/node';
  return true;
}

async function start() {
  dropRootAfterVolume();
  let writable = true;
  try {
    accessSync(ROOT, constants.W_OK);
  } catch {
    writable = false;
  }
  if (!writable) {
    const { uid, gid } = statSync(ROOT);
    console.warn(
      unwritableRootWarning({
        root: ROOT,
        writable,
        owner: { uid, gid },
        runAs: { uid: process.getuid?.() ?? -1, gid: process.getgid?.() ?? -1 },
      }),
    );
  }

  const fromOperator =
    !isPublicMode(process.env) &&
    Boolean(String(process.env.GEV_KEY_SETUP_TRUSTED_PEERS ?? '').trim());
  const trustedPeers = resolveTrustedPeers({ routeTable: readRouteTable() });
  // Set even an empty list before Vite loads .env: the resolved launcher policy
  // must remain authoritative when there is no trusted gateway.
  process.env.GEV_KEY_SETUP_TRUSTED_PEERS = trustedPeers;
  if (trustedPeers) {
    console.log(
      fromOperator
        ? `[Docker] Provider Settings trusted peers: ${trustedPeers} (GEV_KEY_SETUP_TRUSTED_PEERS).`
        : `[Docker] Provider Settings trusts the container gateway (${trustedPeers}).`,
    );
  } else if (isPublicMode(process.env)) {
    console.log('[Docker] Public mode: Provider Settings trusts no address.');
  } else if (fromOperator) {
    console.log('[Docker] Provider Settings trusts no additional peers (GEV_KEY_SETUP_TRUSTED_PEERS=none).');
  } else {
    console.log('[Docker] No default gateway; Provider Settings stays loopback-only.');
  }

  const port = Number.parseInt(process.env.PORT, 10) || 4173;
  const vite = await loadViteFromCanonicalRoot(ROOT);
  if (isHostedMode(process.env)) return startHosted(vite, port);
  const { createServer } = vite;
  const server = await createServer({
    root: ROOT,
    server: {
      // The container's own namespace. compose publishes this to the host's
      // 127.0.0.1 only; widening that mapping is the LAN opt-in.
      host: '0.0.0.0',
      port,
      strictPort: true,
    },
  });
  await server.listen();
  server.printUrls();
  console.log(`[Docker] Ready at http://localhost:${port}/`);

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, async () => {
      await server.close();
      process.exit(0);
    });
  }
}

/**
 * Hosted mode serves the site built into the image (`vite build` in the
 * Dockerfile) with `vite preview`: the same password gate, providers and GNSS
 * poller, without the dev server's on-demand compiling, which peaked near
 * 1 GB on the first page load. Provider Settings is a dev-server feature and
 * is absent here, as a host wants.
 */
async function startHosted({ preview }, port) {
  if (!existsSync(path.join(ROOT, 'dist', 'index.html')))
    throw new Error(
      'hosted mode serves the built site, but dist/index.html is missing. Build the image from the Dockerfile (it runs vite build).',
    );
  const server = await preview({
    root: ROOT,
    preview: { host: '0.0.0.0', port, strictPort: true },
  });
  server.printUrls();
  console.log(`[Docker] Hosted: serving the built site at port ${port}.`);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, async () => {
      await server.close();
      process.exit(0);
    });
  }
}

/**
 * The heap cap must be set when Node starts, so the hosted server replaces
 * this process with one that has it (process.execve, Linux; no parent stays
 * behind using memory). Returns true when the process was replaced.
 */
function relaunchWithHostedFlags() {
  const flags = hostedNodeFlags();
  if (!flags) return false;
  if (typeof process.execve !== 'function') {
    console.warn(
      `[Docker] Hosted mode wants ${flags.join(' ')} but this Node cannot relaunch itself; running without the cap.`,
    );
    return false;
  }
  console.log(`[Docker] Hosted: restarting Node with ${flags.join(' ')}.`);
  try {
    process.execve(
      process.execPath,
      [process.execPath, ...process.execArgv, ...flags, MODULE_PATH],
      process.env,
    );
  } catch (error) {
    // Not on Linux (Windows has no execve): run on, without the cap.
    console.warn(
      `[Docker] Could not relaunch with ${flags.join(' ')} (${error?.code || error?.message}); running without the cap.`,
    );
    return false;
  }
  return true;
}

if (isDirectInvocation(process.argv[1], MODULE_PATH) && !relaunchWithHostedFlags()) {
  start().catch((error) => {
    console.error(`[Docker] Start refused: ${error.message}`);
    process.exitCode = 1;
  });
}
