// Parse adsb.lol (readsb) per-aircraft trace files into navigation-quality
// observations. Node-only research tooling; the browser app never imports it.
import { gunzipSync } from 'node:zlib';

const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;

/**
 * Parse one trace file (gzip or plain JSON). Returns null when the file is
 * empty, unreadable or not a trace, so a bad file is skipped, never fatal.
 *
 * @param {Buffer} buffer
 * @returns {{icao: string, baseTs: number, points: unknown[][]} | null}
 */
export function parseTrace(buffer) {
  if (!buffer || buffer.length === 0) return null;
  try {
    const gz = buffer[0] === GZIP_MAGIC_0 && buffer[1] === GZIP_MAGIC_1;
    const json = JSON.parse((gz ? gunzipSync(buffer) : buffer).toString('utf8'));
    if (
      typeof json?.icao !== 'string' ||
      !Number.isFinite(json.timestamp) ||
      !Array.isArray(json.trace)
    )
      return null;
    return { icao: json.icao, baseTs: json.timestamp, points: json.trace };
  } catch {
    return null;
  }
}

const finiteOrNull = (value) => (Number.isFinite(value) ? value : null);

/**
 * Point layout (verified on the 2023-10-16 archive):
 * [offsetSec, lat, lon, baroAltFtOr"ground", gs, track, flags, vrate,
 *  detail|null, type, geomAlt, geomRate, ...]
 * Only points whose detail block carries `nic` or `nac_p` are observations.
 *
 * @returns {{icao: string, t: number, lat: number, lon: number,
 *   altFt: number|null, type: string, version: number|null,
 *   nic: number|null, nacp: number|null}[]}
 */
export function observationsOf({ icao, baseTs, points }) {
  const rows = [];
  for (const point of points) {
    const detail = point[8];
    if (!detail || typeof detail !== 'object') continue;
    const nic = finiteOrNull(detail.nic);
    const nacp = finiteOrNull(detail.nac_p);
    if (nic === null && nacp === null) continue;
    const lat = point[1];
    const lon = point[2];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const alt = point[3];
    rows.push({
      icao,
      t: baseTs + point[0],
      lat,
      lon,
      altFt: alt === 'ground' ? 0 : finiteOrNull(alt),
      type: point[9] ?? detail.type ?? 'unknown',
      version: finiteOrNull(detail.version),
      nic,
      nacp,
    });
  }
  return rows;
}
