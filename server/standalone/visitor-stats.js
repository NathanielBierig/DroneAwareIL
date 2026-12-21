/**
 * Private visitor counter (issue 61), owner only. No third party, no cookies,
 * no stored addresses.
 *
 * What counts: a page load is a GET of `/` or `/index.html` that a browser
 * makes as a document (Sec-Fetch-Dest: document, or Accept text/html where
 * that header is missing) and that ends in 200 or 304. API calls never count,
 * and neither do the probes bots send (`/wp-login.php` and the like get the
 * app's HTML fallback, but are not `/`). User agents that say they are a bot
 * or a script are counted apart and are not visitors.
 *
 * Distinct visitors: an HMAC of the visitor address (client-ip.js, the same
 * rule as the per-visitor limit) with a random salt made each day. The salt
 * and the day's hashes live only in memory and are dropped at midnight, so
 * nothing written can be turned back into an address (IPv4 is small enough to
 * try every address against a stored salt). The cost: a restart in the middle
 * of a day starts a new salt, so someone who comes back after it is counted
 * again; that day is marked `restarted`.
 *
 * While a password is set, visits split into password vs guest link. The gate
 * (site-password.js) runs first, so a request that reaches here without the
 * password came in on the guest cookie.
 *
 * Saved: daily counts only, about KEEP_DAYS days, in `visits.json` on the
 * Railway volume next to the GNSS history, so they survive a redeploy.
 *
 * Owner view: GET /api/visits/<GEV_STATS_TOKEN> answers JSON. Any other
 * /api/visits path, or a wrong token, falls through to the normal API 404.
 * Never linked from the site. One summary line a day goes to the log.
 *
 * Days are Israel calendar days (Asia/Jerusalem).
 */
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isAuthorized } from './site-password.js';
import { clientIp, trustedProxyHops } from './client-ip.js';

export const MIN_STATS_TOKEN_LENGTH = 24;
export const KEEP_DAYS = 90;
export const VISITS_FILE_ENV = 'GEV_VISITS_FILE';
const VOLUME_MOUNT_ENV = 'RAILWAY_VOLUME_MOUNT_PATH';
/** Cap on one day's distinct visitors held in memory. */
export const MAX_VISITORS_PER_DAY = 100000;
const SAVE_EVERY_MS = 60 * 1000;
const STATS_PATH = /^\/api\/visits\/([^/]+)$/;
const BOT_AGENT =
  /bot|crawl|spider|slurp|curl|wget|python|httpclient|okhttp|go-http|java\/|headless|scrapy|axios|node-fetch|powershell|^$/i;

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The Israel calendar day of a time, as YYYY-MM-DD. */
export function dayKey(time) {
  return dayFormat.format(new Date(time));
}

function pathOf(url) {
  const raw = String(url ?? '/');
  const cut = raw.search(/[?#]/);
  return cut < 0 ? raw : raw.slice(0, cut);
}

/** Whether a request is a browser loading the page itself. */
export function isPageLoad(req) {
  if ((req?.method ?? 'GET') !== 'GET') return false;
  const target = pathOf(req.url);
  if (target !== '/' && target !== '/index.html') return false;
  const dest = String(req.headers?.['sec-fetch-dest'] ?? '').trim();
  if (dest) return dest === 'document';
  return String(req.headers?.accept ?? '').includes('text/html');
}

/**
 * Decide the stats token for this start.
 * @returns {string} The token, or '' when the owner view is off (unset, or too
 *   short, which logs a warning that never includes the value).
 */
export function resolveStatsToken(env = process.env, warn = console.warn) {
  const token = String(env.GEV_STATS_TOKEN ?? '').trim();
  if (!token) return '';
  if (token.length < MIN_STATS_TOKEN_LENGTH) {
    warn(
      `[visitor-stats] GEV_STATS_TOKEN is shorter than ${MIN_STATS_TOKEN_LENGTH} characters, so the stats view stays off.`,
    );
    return '';
  }
  return token;
}

/**
 * Where to save the daily counts: GEV_VISITS_FILE (`off` keeps them in memory
 * only), else `visits.json` on the Railway volume, else `.gev-cache/`.
 * @returns {string|null}
 */
export function visitorStatsFileFromEnv(env, root) {
  const raw = String(env?.[VISITS_FILE_ENV] ?? '').trim();
  if (raw.toLowerCase() === 'off') return null;
  if (raw) return path.resolve(root, raw);
  const volume = String(env?.[VOLUME_MOUNT_ENV] ?? '').trim();
  if (volume) return path.resolve(root, volume, 'visits.json');
  return path.join(root, '.gev-cache', 'visits.json');
}

const digest = (text) => createHash('sha256').update(text, 'utf8').digest();
const sameSecret = (a, b) => timingSafeEqual(digest(a), digest(b));

function readDays(file, warn) {
  if (!file) return {};
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT')
      warn(`[visitor-stats] could not read ${file}: ${error?.code || error}`);
    return {};
  }
  try {
    const parsed = JSON.parse(text);
    const days = {};
    for (const [day, counts] of Object.entries(parsed?.days ?? {}))
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(day) &&
        counts &&
        typeof counts === 'object'
      )
        days[day] = { ...counts };
    return days;
  } catch {
    warn(`[visitor-stats] ${file} is not valid JSON; starting empty`);
    return {};
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The day's log line: counts only. */
export function summaryLine(day, c) {
  let line = `[visitor-stats] ${day}: ${plural(c.loads ?? 0, 'page load')}, ${plural(c.visitors ?? 0, 'visitor')}`;
  if (c.passwordLoads !== undefined || c.guestLoads !== undefined)
    line += ` (password ${c.passwordVisitors ?? 0}, guest link ${c.guestVisitors ?? 0})`;
  line += `, ${plural(c.bots ?? 0, 'bot load')}`;
  if (c.restarted) line += ', restarted (visitors may be counted twice)';
  if (c.capped) line += `, capped at ${MAX_VISITORS_PER_DAY} visitors`;
  return `${line}.`;
}

/**
 * The counter. `file` null keeps counts in memory only.
 * @param {{file?: string|null, token?: string, password?: string, hosted?: boolean,
 *   hops?: number, now?: () => number, log?: (l: string) => void, warn?: (l: string) => void}} [options]
 */
export function createVisitorStats({
  file = null,
  token = '',
  password = '',
  hosted = true,
  hops = 1,
  now = Date.now,
  log = console.log,
  warn = console.warn,
} = {}) {
  const days = readDays(file, warn);
  let today = dayKey(now());
  let salt = randomBytes(32);
  // In memory only: today's hashes, per access kind ('all', 'password', 'guest').
  let seen = { all: new Set(), password: new Set(), guest: new Set() };
  let dirty = false;
  let lastSave = 0;
  if (days[today]) {
    days[today].restarted = true;
    dirty = true;
  }

  const counts = () => (days[today] ??= { loads: 0, visitors: 0, bots: 0 });

  function save() {
    if (!file || !dirty) return;
    // Trim to the newest KEEP_DAYS days.
    for (const day of Object.keys(days).sort().slice(0, -KEEP_DAYS))
      delete days[day];
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temp = `${file}.tmp`;
      fs.writeFileSync(temp, `${JSON.stringify({ version: 1, days })}\n`);
      fs.renameSync(temp, file);
      dirty = false;
      lastSave = now();
    } catch (error) {
      warn(`[visitor-stats] could not save ${file}: ${error?.code || error}`);
    }
  }

  /** Roll to a new day if midnight passed: log yesterday, drop salt and hashes. */
  function rollover() {
    const day = dayKey(now());
    if (day === today) return;
    if (days[today]) log(summaryLine(today, days[today]));
    today = day;
    salt = randomBytes(32);
    seen = { all: new Set(), password: new Set(), guest: new Set() };
    dirty = true;
    save();
  }

  function visitorHash(address) {
    rollover();
    return createHmac('sha256', salt).update(String(address)).digest('base64');
  }

  function addVisitor(kind, hash, field, c) {
    const set = seen[kind];
    if (set.has(hash)) return;
    if (set.size >= MAX_VISITORS_PER_DAY) {
      c.capped = true;
      return;
    }
    set.add(hash);
    c[field] = (c[field] ?? 0) + 1;
  }

  function count(req) {
    const hash = visitorHash(clientIp(req, { hosted, hops }));
    const c = counts();
    dirty = true;
    if (BOT_AGENT.test(String(req.headers?.['user-agent'] ?? '').trim())) {
      c.bots = (c.bots ?? 0) + 1;
      return;
    }
    c.loads = (c.loads ?? 0) + 1;
    addVisitor('all', hash, 'visitors', c);
    if (password) {
      const kind = isAuthorized(req.headers?.authorization, password)
        ? 'password'
        : 'guest';
      c[`${kind}Loads`] = (c[`${kind}Loads`] ?? 0) + 1;
      addVisitor(kind, hash, `${kind}Visitors`, c);
    }
    if (now() - lastSave >= SAVE_EVERY_MS) save();
  }

  function snapshot() {
    rollover();
    return { days: structuredClone(days) };
  }

  function serveStats(res) {
    const list = Object.entries(snapshot().days)
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([day, c]) => ({ day, ...c }));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.end(
      `${JSON.stringify(
        {
          note: 'Israel calendar days, newest first. A visitor is one address on one day. "restarted": the server restarted that day, so some visitors may be counted twice.',
          days: list,
        },
        null,
        2,
      )}\n`,
    );
  }

  function middleware(req, res, next) {
    if (token) {
      const match = STATS_PATH.exec(pathOf(req.url));
      if (match && /^(GET|HEAD)$/.test(req.method ?? 'GET')) {
        let given = '';
        try {
          given = decodeURIComponent(match[1]);
        } catch {
          given = '';
        }
        if (given && sameSecret(given, token)) return serveStats(res);
      }
    }
    if (isPageLoad(req))
      res.once('finish', () => {
        if (res.statusCode === 200 || res.statusCode === 304) count(req);
      });
    next();
  }

  return {
    middleware,
    snapshot,
    visitorHash,
    /** Check for midnight and save if a minute has passed; the plugin calls it each minute. */
    tick() {
      rollover();
      if (now() - lastSave >= SAVE_EVERY_MS) save();
    },
    flush() {
      dirty = true;
      save();
    },
  };
}

/**
 * Vite plugin. On only in hosted mode. Installed directly (not a returned post
 * hook), so it sees the page request before the static server answers it.
 * @param {{hosted?: boolean, password?: string, env?: NodeJS.ProcessEnv, root?: string}} options
 */
export function visitorStatsPlugin({
  hosted = false,
  password = '',
  env = process.env,
  root = process.cwd(),
} = {}) {
  let stats = null;
  const install = (server) => {
    if (!hosted) return;
    if (!stats) {
      const file = visitorStatsFileFromEnv(env, root);
      const token = resolveStatsToken(env);
      stats = createVisitorStats({
        file,
        token,
        password,
        hosted: true,
        hops: trustedProxyHops(env),
      });
      const timer = setInterval(() => stats.tick(), SAVE_EVERY_MS);
      // Saved at most a minute late; no SIGTERM hook, which would stop
      // Node from exiting on the host's stop signal.
      timer.unref?.();
      console.log(
        `[visitor-stats] counting page loads${file ? `, saving to ${file}` : ' in memory only'}; stats view ${token ? 'on' : 'off'}`,
      );
    }
    server.middlewares.use(stats.middleware);
  };
  return {
    name: 'visitor-stats',
    enforce: 'pre',
    configureServer: install,
    configurePreviewServer: install,
  };
}
