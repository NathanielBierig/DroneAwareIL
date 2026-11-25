// Fetch OpenAIP airspaces for a list of countries. Pure of the filesystem and
// the real network: `fetchImpl` and `sleep` are injected so it can be tested.
// The key travels in a request header only; it never appears in an error
// message or a log line. OpenAIP does not publish rate limits, so pages are
// requested one per second (set by the caller's `sleep`).

const BASE = 'https://api.core.openaip.net/api/airspaces';
export const PAGE_LIMIT = 200;
export const DEFAULT_MAX_PAGES = 50;
const COUNTRY_CODE = /^[A-Z]{2}$/;

/**
 * @param {string[]} countries ISO 3166 alpha-2 codes, upper case.
 * @param {{key: string, fetchImpl?: typeof fetch, sleep?: (ms: number) => Promise<void>,
 *   maxPages?: number, log?: (line: string) => void}} options
 * @returns {Promise<{items: object[], perCountry: Record<string, number>}>}
 */
export async function fetchOpenAipCountries(
  countries,
  {
    key,
    fetchImpl = (...args) => globalThis.fetch(...args),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    maxPages = DEFAULT_MAX_PAGES,
    log = () => {},
  } = {},
) {
  if (typeof key !== 'string' || !key.trim())
    throw new Error('An OpenAIP API key is required (free: openaip.net, profile, API Clients).');
  for (const country of countries)
    if (!COUNTRY_CODE.test(country))
      throw new Error(`Bad country code (expected two capital letters): ${JSON.stringify(country)}`);

  const items = [];
  const perCountry = {};
  for (const country of countries) {
    let total = 0;
    for (let page = 1; page <= maxPages; page += 1) {
      const response = await fetchImpl(
        `${BASE}?country=${country}&limit=${PAGE_LIMIT}&page=${page}`,
        { headers: { 'x-openaip-api-key': key, Accept: 'application/json' } },
      );
      if (!response.ok)
        throw new Error(`OpenAIP ${country} page ${page}: HTTP ${response.status}. Nothing written.`);
      const body = await response.json();
      const got = Array.isArray(body.items) ? body.items : [];
      items.push(...got);
      total += got.length;
      log(`${country} page ${page}: ${got.length} items (OpenAIP total ${body.totalCount ?? '?'})`);
      if (got.length < PAGE_LIMIT || total >= (body.totalCount ?? Infinity)) break;
      await sleep(1000);
    }
    perCountry[country] = total;
  }
  return { items, perCountry };
}
