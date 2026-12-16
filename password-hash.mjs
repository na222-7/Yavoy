import crypto from 'node:crypto';

export function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain || ''), salt, 64).toString('hex');
  return 'scrypt:' + salt + ':' + derived;
}

export function verifyPassword(plain, stored) {
  const raw = String(stored || '');
  if (!raw.startsWith('scrypt:')) {
    return String(plain || '') === raw;
  }
  const parts = raw.split(':');
  if (parts.length !== 3) return false;
  const salt = parts[1];
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(String(plain || ''), salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}
