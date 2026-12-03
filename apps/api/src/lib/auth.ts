import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { sign, verify } from 'hono/jwt';

const KEY_LENGTH = 64;
// scrypt cost parameters (N=2^15, r=8, p=1): ~32 MB memory, slow enough to resist brute force.
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, KEY_LENGTH, SCRYPT, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, keyB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export interface SessionClaims {
  sub: string; // user id
  cid: string; // company id
  exp: number;
  [key: string]: unknown;
}

const SESSION_SECONDS = 7 * 24 * 60 * 60;

export async function createSessionToken(userId: string, companyId: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000), ttlSeconds = SESSION_SECONDS): Promise<string> {
  const claims: SessionClaims = { sub: userId, cid: companyId, exp: nowSeconds + ttlSeconds };
  return sign(claims, secret, 'HS256');
}

export async function readSessionToken(token: string, secret: string): Promise<SessionClaims | null> {
  try {
    const claims = (await verify(token, secret, 'HS256')) as Partial<SessionClaims>;
    if (typeof claims.sub !== 'string' || typeof claims.cid !== 'string' || typeof claims.exp !== 'number') return null;
    return claims as SessionClaims;
  } catch {
    return null;
  }
}
