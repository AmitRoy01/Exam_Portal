'use strict';
const crypto = require('node:crypto');
// Seeded generator (mulberry32): the same seed always builds the same model test.
function seeded(seedText) {
  let a = crypto.createHash('sha256').update(String(seedText)).digest().readUInt32LE(0);
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const secure = () => crypto.randomInt(0, 2 ** 32) / 2 ** 32;
function shuffle(items, random = secure) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
module.exports = { seeded, secure, shuffle };
