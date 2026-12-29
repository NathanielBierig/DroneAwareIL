import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import {
  readEquipment,
  readGpsSignals,
} from '../../src/sources/groundReceivers/crinex.js';
import { readGpsOrbits } from '../../src/sources/groundReceivers/orbit.js';
import {
  readingsOf,
  weakMinutes,
} from '../../src/sources/groundReceivers/signal.js';
import {
  RECEIVERS,
  dayOfYear,
} from '../../src/sources/groundReceivers/stations.js';
import normals from '../../src/data/gnss-receivers/normals.json' with { type: 'json' };
import { coalesceProxyRequest } from './common/http.js';

// Files of fixed receivers from the IGS data centre at BKG (terms:
// docs/sources.md). Each station publishes one file a day, some hours after the
// UTC day ends, so this is never live. Only the hourly result is kept.
const ARCHIVE = 'https://igs.bkg.bund.de/root_ftp/IGS';
const USER_AGENT = 'osint-drone-map-receivers-proxy/1.0';
const DAY_MS = 86_400_000;
/** A receiver silent for longer than this shows "no data". */
export const RECEIVER_DAYS = 3;
/** How often a file that was not there yet is asked for again. */
const RETRY_MS = 3 * 3_600_000;
const FAILURE_RETRY_MS = 15 * 60_000;
const TIMEOUT_MS = 30_000;
const MAX_ZIPPED = 12 * 1024 * 1024;
const MAX_UNZIPPED = 80 * 1024 * 1024;
/** A broken daily file has been seen with no GPS in it at all. */
const MIN_ORBITS = 20;
const unzip = promisify(gunzip);

/** Fixed-origin, cached daily readings of the ground receivers. */
export function groundReceiversProxy({
  fetchImpl = (...args) => globalThis.fetch(...args),
  now = () => Date.now(),
  warn = (...args) => console.warn(...args),
} = {}) {
  const hoursOf = new Map(); // "BSHM 2026-12-28" -> 24 values
  const orbitsOf = new Map(); // day -> orbits, only while loading
  const inFlight = new Map();
  let nextCheck = -Infinity;

  /** The unzipped file, or null when the archive does not have it. */
  async function file(path) {
    const response = await fetchImpl(`${ARCHIVE}/${path}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
      headers: { 'User-Agent': USER_AGENT },
    });
    if (response.status === 404) {
      await response.body?.cancel?.();
      return null;
    }
    if (
      !response.ok ||
      Number(response.headers.get('content-length')) > MAX_ZIPPED
    ) {
      await response.body?.cancel?.();
      throw new Error(`upstream_${response.status}`);
    }
    const zipped = Buffer.from(await response.arrayBuffer());
    const text = await unzip(zipped, { maxOutputLength: MAX_UNZIPPED });
    return text.toString('latin1');
  }

  async function orbits(iso) {
    if (orbitsOf.has(iso)) return orbitsOf.get(iso);
    const { year, day } = dayOfYear(iso);
    let found = null;
    for (const kind of ['WRD_R', 'WRD_S', 'IGS_R']) {
      const text = await file(
        `BRDC/${year}/${day}/BRDC00${kind}_${year}${day}0000_01D_MN.rnx.gz`,
      );
      const read = text && readGpsOrbits(text);
      if (read?.size >= MIN_ORBITS) {
        found = read;
        break;
      }
    }
    orbitsOf.set(iso, found);
    return found;
  }

  async function load(days) {
    let failed = false;
    for (const iso of days)
      for (const receiver of RECEIVERS) {
        const key = `${receiver.id} ${iso}`;
        if (hoursOf.has(key)) continue;
        try {
          const { year, day } = dayOfYear(iso);
          const text = await file(
            `obs/${year}/${day}/${receiver.file(year, day)}`,
          );
          if (!text) continue;
          const usual = normals[receiver.id];
          if (readEquipment(text) !== usual.equipment) {
            warn(`[ground-receivers] ${receiver.id}: equipment changed`);
            continue;
          }
          const sky = await orbits(iso);
          if (!sky) continue;
          hoursOf.set(
            key,
            weakMinutes(
              readingsOf(readGpsSignals(text), sky, receiver),
              usual.normal,
              Date.parse(`${iso}T00:00:00Z`),
            ),
          );
        } catch (error) {
          failed = true;
          warn(`[ground-receivers] ${key}:`, error.message);
        }
      }
    orbitsOf.clear();
    for (const key of hoursOf.keys())
      if (!days.includes(key.slice(5))) hoursOf.delete(key);
    nextCheck = now() + (failed ? FAILURE_RETRY_MS : RETRY_MS);
  }

  async function acquire() {
    const days = Array.from({ length: RECEIVER_DAYS }, (_, i) =>
      new Date(now() - (i + 1) * DAY_MS).toISOString().slice(0, 10),
    );
    if (now() >= nextCheck)
      await coalesceProxyRequest(inFlight, 'load', () => load(days)).promise;
    return {
      source: 'IGS, files from BKG',
      receivers: RECEIVERS.map(({ id }) => {
        const day = days.find((iso) => hoursOf.has(`${id} ${iso}`)) ?? null;
        return { id, day, hours: day ? hoursOf.get(`${id} ${day}`) : null };
      }),
    };
  }

  async function handler(req, res) {
    const json = (status, value, headers = {}) => {
      if (res.destroyed) return;
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...headers,
      });
      res.end(JSON.stringify(value));
    };
    if (req.method !== 'GET')
      return json(405, { error: 'method_not_allowed' }, { Allow: 'GET' });
    if (new URL(req.url || '/', 'http://local').pathname !== '/')
      return json(404, { error: 'unknown_route' });
    json(200, await acquire());
  }

  return {
    name: 'ground-receivers',
    configureServer({ middlewares }) {
      middlewares.use('/api/ground-receivers', handler);
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use('/api/ground-receivers', handler);
    },
  };
}
