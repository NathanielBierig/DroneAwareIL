/**
 * Address-free description of the proxy headers on a request, to find out how
 * Railway fills X-Forwarded-For (the per-visitor limit keys on it, see
 * client-ip.js). Never returns an address: each value becomes a kind
 * (public/private, v4/v6, with or without a port) and a short tag, a salted
 * hash with a random salt that lives only in this process. Tags let you see
 * which entries stay the same between requests and which change, and nothing
 * else: they cannot be turned back into an address.
 *
 * Served to the caller at GET /api/client-key-shape (hosted only) and logged
 * for the first few hosted /api requests.
 */
import { createHash, randomBytes } from 'node:crypto';

const SALT = randomBytes(32);
export const SHAPE_PATH = '/api/client-key-shape';
export const SHAPE_LOG_COUNT = 3;

/** A short, salted, one-way tag for a value. */
export function shapeTag(value, salt = SALT) {
  return createHash('sha256')
    .update(salt)
    .update(String(value))
    .digest('hex')
    .slice(0, 6);
}

function splitPort(raw) {
  const value = String(raw).trim();
  const bracketed = /^\[([^\]]+)\](?::(\d+))?$/.exec(value);
  if (bracketed) return { host: bracketed[1], port: Boolean(bracketed[2]) };
  const v4port = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d+)$/.exec(value);
  if (v4port) return { host: v4port[1], port: true };
  return { host: value, port: false };
}

/** 'public' or 'private' (loopback, private, CGNAT, link-local, ULA). */
export function addressScope(host) {
  const value = String(host)
    .toLowerCase()
    .replace(/^::ffff:/, '');
  const v4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(value);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127) return 'private';
    if (a === 172 && b >= 16 && b <= 31) return 'private';
    if (a === 192 && b === 168) return 'private';
    if (a === 100 && b >= 64 && b <= 127) return 'private';
    if (a === 169 && b === 254) return 'private';
    return 'public';
  }
  if (value === '::1') return 'private';
  if (/^f[cd]/.test(value)) return 'private';
  if (/^fe[89ab]/.test(value)) return 'private';
  return 'public';
}

/** Kind of one header value, e.g. "public-v4", "private-v6:port", "other". */
export function addressKind(raw) {
  const { host, port } = splitPort(raw);
  const plain = host.replace(/^::ffff:/i, '');
  const family = /^\d{1,3}(\.\d{1,3}){3}$/.test(plain)
    ? 'v4'
    : plain.includes(':')
      ? 'v6'
      : null;
  if (!family) return 'other';
  return `${addressScope(plain)}-${family}${port ? ':port' : ''}`;
}

function describe(value, salt) {
  return value
    ? { kind: addressKind(value), tag: shapeTag(value, salt) }
    : null;
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {{key?: string, salt?: Buffer}} [options] key = what the limit keyed on
 */
export function clientKeyShape(req, { key, salt = SALT } = {}) {
  const forwarded = String(req?.headers?.['x-forwarded-for'] ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const realIp = String(req?.headers?.['x-real-ip'] ?? '').trim();
  const socket = String(req?.socket?.remoteAddress ?? '');
  return {
    forwarded: forwarded.map((entry) => describe(entry, salt)),
    realIp: describe(realIp, salt),
    socket: describe(socket, salt),
    ...(key === undefined ? {} : { key: describe(key, salt) }),
  };
}

/** One log line, no addresses. */
export function clientKeyShapeLine(shape) {
  const one = (item) => (item ? `${item.kind}#${item.tag}` : 'none');
  return `[api-rate-limit] address shape: X-Forwarded-For [${shape.forwarded.map(one).join(', ')}], X-Real-IP ${one(shape.realIp)}, socket ${one(shape.socket)}, limit key ${one(shape.key)}.`;
}
