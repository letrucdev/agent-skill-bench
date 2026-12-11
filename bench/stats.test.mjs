import assert from 'node:assert/strict';
import test from 'node:test';
import { bootstrapCi, passAtK, passHatK } from './stats.mjs';

test('pass@k and pass^k', () => {
  assert.equal(passAtK(3, 0, 3), 0);
  assert.ok(Math.abs(passAtK(3, 1, 1) - 1 / 3) < 1e-12);
  assert.equal(passAtK(3, 1, 3), 1);
  assert.equal(passHatK(3, 3, 3), 1);
  assert.equal(passHatK(3, 2, 3), 0);
  assert.ok(Math.abs(passHatK(4, 2, 2) - 1 / 6) < 1e-12);
});

test('bootstrap CI brackets the mean and is reproducible', () => {
  const d = [0, 1, 1, 0.5, 1, 0];
  const [lo, hi] = bootstrapCi(d);
  assert.ok(lo <= 0.5833 && 0.5833 <= hi);
  assert.deepEqual(bootstrapCi(d), [lo, hi]);
  assert.equal(bootstrapCi([1]), null);
});
