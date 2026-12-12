import fs from 'node:fs';
import path from 'node:path';

/** Environment variable that sets where GNSS history is saved. */
export const GNSS_HISTORY_FILE_ENV = 'GEV_GNSS_HISTORY_FILE';

/**
 * Where to save the GNSS hourly summaries (ticket 13), from the environment.
 *
 * - unset or blank: `.gev-cache/gnss-history.json` under `root` (git-ignored
 *   and kept out of the Docker image);
 * - `off`: keep history in memory only;
 * - anything else: that path, relative paths taken from `root`. On a host
 *   with a volume, point it into the volume.
 *
 * @param {Record<string, string|undefined>} env
 * @param {string} root Absolute directory relative paths start from.
 * @returns {string|null} Absolute path, or null for memory only.
 */
export function gnssHistoryFileFromEnv(env, root) {
  const raw = String(env?.[GNSS_HISTORY_FILE_ENV] ?? '').trim();
  if (raw.toLowerCase() === 'off') return null;
  if (!raw) return path.join(root, '.gev-cache', 'gnss-history.json');
  return path.resolve(root, raw);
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
