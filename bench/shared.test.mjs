import assert from 'node:assert/strict';
import test from 'node:test';
import { formatters } from './shared.mjs';

test('formatters follow the locale and show a dash for missing values', () => {
  const en = formatters('en-US'), vi = formatters('vi-VN');
  assert.equal(en.pct(0.583), '58%');
  assert.equal(en.pts(0.25), '+25 pp');
  assert.equal(en.pts(0), '0 pp');
  assert.equal(en.signedPct(-0.1), '-10%');
  assert.equal(en.usd(0.0123), '$0.012');
  assert.equal(en.secs(1500), '1.5s');
  assert.equal(vi.secs(1500), '1,5 giây');
  assert.equal(en.bytes(512), '512 byte');
  assert.equal(en.bytes(12_345_678), '12.3 MB');
  assert.equal(vi.bytes(12_345_678), '12,3 MB');
  assert.equal(en.num(null), '—');
  assert.equal(en.usd(undefined), '—');
});
