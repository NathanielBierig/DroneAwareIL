/**
 * The visitor address that per-visitor limits key on (the guest-link limit in
 * site-password.js and the /api limit in api-rate-limit.js), so the rule lives
 * in one place.
 *
 * Off a host, the socket peer is the visitor.
 *
 * Hosted (Railway), the socket peer is Railway's proxy, so every visitor would
 * share one key. The proxy passes the visitor address in X-Forwarded-For. That
 * header is a list: anything to the LEFT was typed by the client and can be
 * forged at will; only entries added by proxies we trust are real. With one
 * trusted proxy hop, the real address is the RIGHTMOST entry, so that is what
 * we take. GEV_TRUSTED_PROXY_HOPS says how many entries from the right to
 * trust: default 1, but 2 on Railway, which adds its own edge entry (see
 * RAILWAY_TRUSTED_PROXY_HOPS below).
 *
 * X-Real-IP is not used: Railway lists it, but its docs do not say whether a
 * client-sent X-Real-IP is replaced or passed through, so it may be forgeable.
 * Railway's docs do not describe X-Forwarded-For either (checked 2026-12-21,
 * docs.railway.com/networking/public-networking/specs-and-limits). The
 * rightmost-entry rule is the standard safe choice; Railway's real shape was
 * measured live on 2026-12-21 (below).
 * If the guess is wrong in the safe direction (an extra internal hop), all
 * visitors share one key and get limited together; it never lets a client
 * pick its own key.
 */
import { HOST_MARKERS } from '../providers/hostedMode.js';

export const DEFAULT_TRUSTED_PROXY_HOPS = 1;

/**
 * Railway, measured live 2026-12-21 (GET /api/client-key-shape, which shows
 * only kinds and salted tags): X-Forwarded-For arrives as
 * [visitor, Railway edge]. The visitor entry stays the same across requests
 * and equals X-Real-IP; the edge entry changes almost every request; a
 * client-sent X-Forwarded-For or X-Real-IP is replaced, not passed on. With
 * one hop the limit keyed on the edge and never filled (310 requests in 4 s,
 * no 429); with two, 330 requests gave 24 x 429, and a faked header did not
 * get round it. So on Railway the default is 2.
 */
export const RAILWAY_TRUSTED_PROXY_HOPS = 2;

/**
 * How many proxy hops to trust from the right: GEV_TRUSTED_PROXY_HOPS when
 * set to 1..5, else 2 on Railway, else 1.
 */
export function trustedProxyHops(env = process.env) {
  const hops = Number.parseInt(String(env.GEV_TRUSTED_PROXY_HOPS ?? ''), 10);
  if (Number.isInteger(hops) && hops >= 1 && hops <= 5) return hops;
  return HOST_MARKERS.some((name) => String(env[name] ?? '').trim() !== '')
    ? RAILWAY_TRUSTED_PROXY_HOPS
    : DEFAULT_TRUSTED_PROXY_HOPS;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {{hosted?: boolean, hops?: number}} [options]
 * @returns {string} The address to key on; never empty.
 */
export function clientIp(req, { hosted = false, hops = 1 } = {}) {
  if (hosted) {
    const forwarded = String(req?.headers?.['x-forwarded-for'] ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    // Fewer entries than trusted hops: take the leftmost, which our own
    // proxies still wrote (there is nothing the client added).
    if (forwarded.length)
      return forwarded[Math.max(0, forwarded.length - hops)];
  }
  return String(req?.socket?.remoteAddress || 'local');
}
