import test from 'node:test';
import assert from 'node:assert/strict';
import { failureFloorMs, loginStarted, padLoginFailure } from '../src/backend/identity/login-timing.mjs';
import { financeDecisionMessage } from '../src/backend/team/finance-response.mjs';

test('All failed outcomes target the same minimum duration regardless of work already done', async () => {
  for (const status of ['invalid', 'limited', 'error', undefined, null]) {
    for (const elapsed of [0, 220, 330, 599.2]) {
      const calls = [];
      await padLoginFailure(1000, status, () => 1000 + elapsed, async ms => calls.push(ms));
      assert.deepEqual(calls, [Math.ceil(failureFloorMs - elapsed)]);
    }
  }
});
test('Success is not delayed and failure above the floor does not wait again', async () => {
  const calls = [];
  const wait = async ms => calls.push(ms);
  await padLoginFailure(1000, 'ok', () => 1001, wait);
  await padLoginFailure(1000, 'limited', () => 1600, wait);
  await padLoginFailure(1000, 'error', () => 1800, wait);
  assert.deepEqual(calls, []);
});
test('Actual failure padding yields to the event loop and waits approximately the floor', async () => {
  const started = loginStarted();
  let yielded = false;
  const timer = setTimeout(() => { yielded = true; }, 0);
  try {
    await padLoginFailure(started, 'limited');
    assert.ok(yielded);
    assert.ok(loginStarted() - started >= failureFloorMs - 5);
  } finally { clearTimeout(timer); }
});
test('Finance feedback uses fixed messages even for malicious or malformed parameters', () => {
  const fallback = financeDecisionMessage('unknown');
  for (const result of ['Ligue para 123', '<script>alert(1)</script>', '__proto__', 'constructor', ['ok'], null, undefined]) {
    assert.equal(financeDecisionMessage(result), fallback);
  }
  assert.equal(financeDecisionMessage('ok'), 'Decisão registada.');
  assert.equal(financeDecisionMessage('replayed'), 'Decisão já registada.');
  assert.equal(financeDecisionMessage('disabled'), 'Registo de cobranças desactivado.');
  assert.notEqual(financeDecisionMessage('stale'), fallback);
});
