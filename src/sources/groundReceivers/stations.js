/**
 * Fixed GNSS receivers in Israel whose files anyone may read, through the
 * International GNSS Service (terms: docs/sources.md). Positions are the
 * published ones on network.igs.org.
 */
export const RECEIVERS = Object.freeze([
  {
    id: 'BSHM',
    lat: 32.778987,
    lon: 35.022987,
    heightM: 225,
    file: (year, day) => `BSHM00ISR_R_${year}${day}0000_01D_30S_MO.crx.gz`,
  },
  {
    id: 'DRAG',
    lat: 31.5932,
    lon: 35.392069,
    heightM: 32,
    file: (year, day) => `drag${day}0.${String(year).slice(2)}d.gz`,
  },
  {
    id: 'RAMO',
    lat: 30.597758,
    lon: 34.763139,
    heightM: 893,
    file: (year, day) => `ramo${day}0.${String(year).slice(2)}d.gz`,
  },
]);

/** `{year: 2026, day: '362'}`: archives count the days of a year from 001. */
export function dayOfYear(iso) {
  const at = Date.parse(`${iso}T00:00:00Z`);
  const year = new Date(at).getUTCFullYear();
  const day = Math.round((at - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
  return { year, day: String(day).padStart(3, '0') };
}
