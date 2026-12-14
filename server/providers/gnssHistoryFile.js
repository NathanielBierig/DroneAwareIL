import fs from 'node:fs';
import path from 'node:path';

/** Environment variable that sets where GNSS history is saved. */
export const GNSS_HISTORY_FILE_ENV = 'GEV_GNSS_HISTORY_FILE';
/** Set by Railway when a volume is attached to the service. */
export const VOLUME_MOUNT_ENV = 'RAILWAY_VOLUME_MOUNT_PATH';

/**
 * Where to save the GNSS hourly summaries (ticket 13), from the environment.
 *
 * - `off`: keep history in memory only;
 * - any other value: that path, relative paths taken from `root`;
 * - unset or blank, on a host with a volume (Railway sets
 *   RAILWAY_VOLUME_MOUNT_PATH): `gnss-history.json` on the volume;
 * - otherwise: `.gev-cache/gnss-history.json` under `root` (git-ignored and
 *   kept out of the Docker image).
 *
 * @param {Record<string, string|undefined>} env
 * @param {string} root Absolute directory relative paths start from.
 * @returns {string|null} Absolute path, or null for memory only.
 */
export function gnssHistoryFileFromEnv(env, root) {
  const raw = String(env?.[GNSS_HISTORY_FILE_ENV] ?? '').trim();
  if (raw.toLowerCase() === 'off') return null;
  if (raw) return path.resolve(root, raw);
  const volume = String(env?.[VOLUME_MOUNT_ENV] ?? '').trim();
  if (volume) return path.resolve(root, volume, 'gnss-history.json');
  return defaultHistoryFile(root);
}

const defaultHistoryFile = (root) =>
  path.join(root, '.gev-cache', 'gnss-history.json');

/**
 * The path to really use: `file` if its folder can be written, else the
 * default one with a warning that history will not survive a redeploy. Says
 * where history goes, so the host's log shows whether the volume is in use.
 *
 * @returns {string|null}
 */
export function usableGnssHistoryFile(
  file,
  root,
  { warn = console.warn, log = console.log } = {},
) {
  if (file === null) return null;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.accessSync(path.dirname(file), fs.constants.W_OK);
    log(`[gnss-history] saving to ${file}`);
    return file;
  } catch (error) {
    const fallback = defaultHistoryFile(root);
    warn(
      `[gnss-history] cannot write ${file} (${error?.code || error}); saving to ${fallback} instead, which a redeploy erases`,
    );
    return fallback;
  }
}

/**
 * Read saved history. A missing file is a quiet empty start; an unreadable or
 * non-JSON file warns and is an empty start too. Shape checks are the store's.
 *
 * @returns {unknown|null}
 */
export function readGnssHistoryFile(file, warn = console.warn) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT')
      warn(`[gnss-history] could not read ${file}: ${error?.code || error}`);
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    warn(`[gnss-history] ${file} is not valid JSON; starting empty`);
    return null;
  }
}

/**
 * Write history: to a temporary file in the same folder, then renamed over the
 * target, so a crash mid-write never leaves half a file. Never throws.
 *
 * @returns {boolean} Whether the file was written.
 */
export function writeGnssHistoryFile(file, data, warn = console.warn) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
    return true;
  } catch (error) {
    warn(`[gnss-history] could not save ${file}: ${error?.code || error}`);
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // Nothing more to do.
    }
    return false;
  }
}
