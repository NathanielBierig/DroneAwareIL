/** Environment variable for an optional adsb.lol API key. */
export const ADSBLOL_KEY_ENV = 'GEV_ADSBLOL_API_KEY';

/**
 * The adsb.lol key from the environment, or null. Anything but printable ASCII
 * counts as no key, so fetch never throws an error that quotes it.
 */
export function adsbLolKeyFromEnv(env = process.env) {
  const key = String(env?.[ADSBLOL_KEY_ENV] ?? '').trim();
  return /^[\x21-\x7e]+$/.test(key) ? key : null;
}
