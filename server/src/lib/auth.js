// Password hashing (scrypt, built into Node) and JWT helpers + Express middleware.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import { httpError } from './http.js';

const scrypt = promisify(crypto.scrypt);
const KEY_LEN = 64;
const TOKEN_TTL = '30d'; // she shouldn't have to log in again in the store aisle

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw httpError(500, 'JWT_SECRET is not set in server/.env');
  return s;
}

/** "scrypt$<salt hex>$<hash hex>" */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LEN);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password, stored = '') {
  const [algo, saltHex, hashHex] = stored.split('$');
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

export const signToken = (user) => jwt.sign({ sub: String(user._id), name: user.name }, secret(), { expiresIn: TOKEN_TTL });

function readToken(req) {
  const h = req.get('authorization') || '';
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  try {
    const p = jwt.verify(m[1], secret());
    return { id: p.sub, name: p.name };
  } catch {
    throw httpError(401, 'Your session expired. Please log in again.');
  }
}

/** Rejects the request unless it has a valid token; sets req.user = { id, name }. */
export function requireAuth(req, res, next) {
  let user;
  try {
    user = readToken(req);
  } catch (err) {
    return next(err);
  }
  if (!user) return next(httpError(401, 'Please log in first.'));
  req.user = user;
  next();
}

/** Sets req.user when a valid token is sent, but lets anonymous requests through. */
export function optionalAuth(req, res, next) {
  try {
    req.user = readToken(req) ?? null;
  } catch {
    req.user = null;
  }
  next();
}
