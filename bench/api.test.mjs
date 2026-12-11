import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { benchApi } from './api.mjs';
import { DASHBOARD_PORT, listRuns, ROOT } from './engine.mjs';
import { ErrorCode } from './shared.mjs';

// The plugin's own middleware, served by a plain HTTP server on a free port.
let handler;
benchApi().configureServer({ middlewares: { use: (h) => { handler = h; } } });
const server = http.createServer((req, res) => handler(req, res, () => { res.statusCode = 404; res.end('{}'); }));
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

const call = async (method, url, { body, headers = {} } = {}) => {
  const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...headers }, body });
  return { status: res.status, json: await res.json() };
};
const skill = path.join(ROOT, 'examples/skills/changelog-entry');
const suite = path.join(ROOT, 'examples/suites/changelog-entry/suite.json');

test('the dashboard serves on the engine port', () => {
  const c = benchApi().config();
  assert.deepEqual([c.server.port, c.preview.port, c.server.strictPort], [DASHBOARD_PORT, DASHBOARD_PORT, true]);
});

test('an opaque origin ("null") is refused, not crashed on', async () => {
  const r = await call('POST', '/api/cleanup', { headers: { origin: 'null' } });
  assert.equal(r.status, 403);
});

test('error statuses keep their HTTP meaning', async () => {
  assert.equal((await call('POST', '/api/runs', { headers: { 'content-type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await call('POST', '/api/runs', { body: 'x'.repeat(1_000_001) })).status, 413);
  assert.equal((await call('POST', '/api/runs', { body: '{' })).status, 400);
  const unknown = await call('GET', '/api/runs/nope');
  assert.deepEqual([unknown.status, unknown.json.code, unknown.json.params], [404, ErrorCode.UnknownRun, { id: 'nope' }]);
});

test('invalid run options: 400 with codes, zod messages in the requested language, nothing started', async () => {
  const before = listRuns().length;
  const body = JSON.stringify({ skill, suite, trials: 0, cases: undefined });
  const r = await call('POST', '/api/runs', { body, headers: { 'accept-language': 'vi' } });
  assert.equal(r.status, 400);
  assert.equal(r.json.code, ErrorCode.InvalidInput);
  assert.equal(r.json.issues[0].path, 'trials');
  assert.match(r.json.issues[0].message, /Quá nhỏ/);
  const missing = await call('POST', '/api/runs', { body: JSON.stringify({ skill: '/nope', suite }) });
  assert.deepEqual([missing.status, missing.json.code], [400, ErrorCode.NoSkillMd]);
  assert.equal(listRuns().length, before);
});
