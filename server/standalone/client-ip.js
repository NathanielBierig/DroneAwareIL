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
 * we take. GEV_TRUSTED_PROXY_HOPS (default 1) says how many entries from the
 * right to skip past if Railway turns out to add internal hops.
 *
 * X-Real-IP is not used: Railway lists it, but its docs do not say whether a
 * client-sent X-Real-IP is replaced or passed through, so it may be forgeable.
 * Railway's docs do not describe X-Forwarded-For either (checked 2026-12-21,
 * docs.railway.com/networking/public-networking/specs-and-limits). The
 * rightmost-entry rule is the standard safe choice, but it is UNVERIFIED on
 * Railway: docs/PUBLIC-RELEASE-CHECKLIST.md has the post-deploy check.
 * If the guess is wrong in the safe direction (an extra internal hop), all
 * visitors share one key and get limited together; it never lets a client
 * pick its own key.
 */
export const DEFAULT_TRUSTED_PROXY_HOPS = 1;

/** How many proxy hops to trust from the right, from GEV_TRUSTED_PROXY_HOPS. */
export function trustedProxyHops(env = process.env) {
  const hops = Number.parseInt(String(env.GEV_TRUSTED_PROXY_HOPS ?? ''), 10);
  return Number.isInteger(hops) && hops >= 1 && hops <= 5
    ? hops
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
