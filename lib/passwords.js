'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const N = 16384, r = 8, p = 1, LENGTH = 32;
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, LENGTH, { N, r, p });
  return ['scrypt', N, r, p, salt.toString('base64'), key.toString('base64')].join('$');
}
async function verifyPassword(password, stored) {
  const [scheme, n, r2, p2, salt, key] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r2), p: Number(p2) });
  return crypto.timingSafeEqual(actual, expected);
}
// Checked when a username does not exist, so a login attempt takes the same time either way.
const DUMMY = hashPassword(crypto.randomBytes(16).toString('hex'));
module.exports = { hashPassword, verifyPassword, DUMMY };
