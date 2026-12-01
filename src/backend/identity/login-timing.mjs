import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';

// Mitigate the obvious early-return timing channel without extra scrypt work.
// This is a minimum, not a constant-time guarantee under load.
export const failureFloorMs = 600;
export const loginStarted = () => performance.now();
export async function padLoginFailure(started, status, clock = loginStarted, wait = sleep) {
  if (status === 'ok') return;
  const remaining = failureFloorMs - (clock() - started);
  if (remaining > 0) await wait(Math.ceil(remaining));
}
