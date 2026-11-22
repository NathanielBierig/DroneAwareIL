// Geomagnetic activity (Kp) as a confounder for GNSS interference indicators.
// Kp comes from GFZ German Research Centre for Geosciences, CC BY 4.0
// (Matzka et al., 2021). Space weather can degrade GNSS, so an anomaly on a
// disturbed day is weaker evidence of interference.

/** Kp at or above this is a minor geomagnetic storm (NOAA G1). */
export const KP_DISTURBED = 5;

/** @returns {{t: string, kp: number}[]} */
export function parseKpJson(payload) {
  if (!payload || !Array.isArray(payload.Kp) || !Array.isArray(payload.datetime))
    throw new Error('Kp payload needs Kp and datetime arrays');
  if (payload.Kp.length !== payload.datetime.length)
    throw new Error('Kp payload arrays mismatch in length');
  const rows = [];
  payload.Kp.forEach((kp, i) => {
    if (typeof kp === 'number' && Number.isFinite(kp))
      rows.push({ t: payload.datetime[i], kp });
  });
  return rows;
}

/** Highest 3-hour Kp per UTC day. A day with no rows is absent. */
export function dailyMaxKp(rows) {
  const max = new Map();
  for (const { t, kp } of rows) {
    const day = t.slice(0, 10);
    if (!(max.get(day) >= kp)) max.set(day, kp);
  }
  return max;
}

/** Days whose maximum Kp reaches the disturbed threshold, sorted. */
export function disturbedDays(maxByDay, threshold = KP_DISTURBED) {
  return [...maxByDay]
    .filter(([, kp]) => kp >= threshold)
    .map(([day]) => day)
    .sort();
}
