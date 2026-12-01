// Password key derivation for request paths (F3).
// scrypt runs on the libuv threadpool (crypto.scrypt), never on the event loop, behind a
// process-wide gate: at most KDF_CONCURRENCY derivations run at once and at most
// KDF_QUEUE_LIMIT wait; beyond that callers get KdfBusyError immediately. This bounds CPU
// (threads) and memory (~32 MiB per running derivation) whatever the request rate.
// Every authentication attempt that reaches the gate pays exactly one derivation, whatever
// the outcome (known, unknown, locked), so concurrent bursts cost the same for all usernames.
import { scrypt, scryptSync } from 'node:crypto';

export const KDF_PARAMS = Object.freeze({ N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
export const KDF_CONCURRENCY = 2;
export const KDF_QUEUE_LIMIT = 64;
// Fixed, public, never-stored salt for derivations whose result is discarded.
export const DUMMY_SALT = '00000000000000000000000000000000';

export class KdfBusyError extends Error {
  constructor() { super('Password derivation queue full'); this.name = 'KdfBusyError'; }
}

export function deriveKeySync(password, saltHex) {
  return scryptSync(password, Buffer.from(saltHex, 'hex'), 64, KDF_PARAMS).toString('hex');
}

let running = 0;
const waiting = [];
function acquire() {
  if (running < KDF_CONCURRENCY) { running++; return Promise.resolve(); }
  if (waiting.length >= KDF_QUEUE_LIMIT) return Promise.reject(new KdfBusyError());
  return new Promise(resolve => waiting.push(resolve));
}
function release() {
  const next = waiting.shift();
  if (next) next(); else running--;
}

export async function deriveKey(password, saltHex) {
  await acquire();
  try {
    return await new Promise((resolve, reject) =>
      scrypt(password, Buffer.from(saltHex, 'hex'), 64, KDF_PARAMS, (error, key) => (error ? reject(error) : resolve(key.toString('hex')))));
  } finally {
    release();
  }
}

export function kdfGateState() { return { running, waiting: waiting.length }; }
