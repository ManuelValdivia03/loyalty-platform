import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const params = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const dummy = 'scrypt:' + '0'.repeat(32) + ':' + '0'.repeat(128);
let active = 0;
export class AuthBusyError extends Error {}

async function derive(password: string, salt: Buffer): Promise<Buffer> {
  if (active >= 4) throw new AuthBusyError();
  active++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 64, params, (err, key) => err ? reject(err) : resolve(key));
    });
  } finally { active--; }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password: string, encoded?: string): Promise<boolean> {
  const valid = typeof encoded === 'string' && /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/.test(encoded);
  const [, salt, hash] = (valid ? encoded : dummy).split(':');
  const key = await derive(password, Buffer.from(salt!, 'hex'));
  return timingSafeEqual(key, Buffer.from(hash!, 'hex')) && valid;
}
