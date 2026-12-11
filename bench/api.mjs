// Vite plugin: JSON API over runs/ for the dashboard, in `vite dev` and `vite preview`.
//   GET    /api/runs | /api/runs/:id | /api/catalog | /api/storage
//   POST   /api/runs (start) | /api/runs/:id/cancel | /api/cleanup | /api/shutdown
//   DELETE /api/runs/:id | /api/runs (every finished run)
// Errors: 400 invalid input, 403 cross-origin, 404 unknown run, 405, 413 body too large, 415 not JSON, 500 otherwise.
// Validation errors carry `code` (shared ErrorCode) and `params` so the dashboard can translate them; zod's own
// messages come in the language the request's Accept-Language names (the dashboard sends its UI language).
import { z } from 'zod';
import { cancelRun, catalog, cleanup, DASHBOARD_PORT, deleteFinishedRuns, deleteRun, listRuns, loadRun, startRun, storage, unknownRun } from './engine.mjs';
import { BenchError, DEFAULT_LANG, ErrorCode, LANGS } from './shared.mjs';

const MAX_BODY_BYTES = 1_000_000;
// Lets the 202 reach the browser before the server exits.
const SHUTDOWN_DELAY_MS = 200;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const send = (res, status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '', tooLarge = false;
    req.on('data', (c) => {
      if (tooLarge) return; // drained, not kept, so the 413 response still reaches the client
      data += c;
      if (data.length > MAX_BODY_BYTES) { tooLarge = true; data = ''; reject(new HttpError(413, 'body too large')); }
    });
    req.on('end', () => { if (tooLarge) return; try { resolve(JSON.parse(data)); } catch { reject(new HttpError(400, 'body is not JSON')); } });
  });
}

function errorResponse(e) {
  if (e instanceof HttpError) return [e.status, { error: e.message }];
  if (e instanceof z.ZodError) {
    const issues = e.issues.map((i) => ({ path: i.path.join('.'), message: i.message, code: i.params?.code }));
    return [400, { error: z.prettifyError(e), code: ErrorCode.InvalidInput, issues }];
  }
  if (e instanceof BenchError) return [e.code === ErrorCode.UnknownRun ? 404 : 400, { error: e.message, code: e.code, params: e.params }];
  return [500, { error: e?.message ?? String(e) }];
}

async function route(req, res, next) {
  const m = req.url?.match(/^\/api\/(runs|catalog|storage|cleanup|shutdown)(?:\/([^/?]+))?(?:\/(cancel))?\/?(?:\?|$)/);
  if (!m) return next();
  const [, name, rawId, action] = m;
  const id = rawId && decodeURIComponent(rawId);
  if (req.method === 'GET') {
    if (name === 'catalog') return send(res, 200, catalog());
    if (name === 'storage') return send(res, 200, storage());
    if (name !== 'runs' || action) return send(res, 404, { error: 'not found' });
    // Only ids listRuns() returns are read, so a crafted id cannot escape runs/.
    if (id) { const r = loadRun(id); if (!r) throw unknownRun(id); return send(res, 200, r); }
    return send(res, 200, listRuns().reverse().map((x) => { const { trials: _trials, ...rest } = loadRun(x); return rest; }));
  }
  // Everything below starts, stops or deletes things: refuse requests a page on another origin sends.
  const origin = req.headers.origin;
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) return send(res, 403, { error: 'cross-origin request refused' });
  if (id && !loadRun(id)) throw unknownRun(id);
  if (req.method === 'POST' && name === 'runs' && !id) {
    if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'send application/json' });
    const b = await readBody(req);
    const lang = req.headers['accept-language'];
    return send(res, 201, startRun({
      skill: b.skill, suite: b.suite || undefined, cases: b.cases, targets: b.targets, customCommand: b.customCommand || undefined,
      trials: b.trials, budgetUsd: b.budgetUsd, judge: b.judge, parallel: b.parallel, lang: b.lang,
      openDashboard: false, // the page that started it already shows the run
    }, { errorLang: LANGS[lang] ? lang : DEFAULT_LANG }));
  }
  if (req.method === 'POST' && name === 'runs' && action === 'cancel') return send(res, 200, { cancelled: await cancelRun(id) });
  if (req.method === 'POST' && name === 'cleanup') return send(res, 200, cleanup());
  if (req.method === 'POST' && name === 'shutdown') {
    send(res, 202, { stopping: true });
    // Benchmark runs are separate detached processes and keep going; only this server stops.
    setTimeout(() => process.exit(0), SHUTDOWN_DELAY_MS);
    return;
  }
  if (req.method === 'DELETE' && name === 'runs' && !action) return send(res, 200, id ? (await deleteRun(id), { deleted: 1 }) : await deleteFinishedRuns());
  return send(res, 405, { error: 'method not allowed' });
}

async function handler(req, res, next) {
  try { await route(req, res, next); } catch (e) { send(res, ...errorResponse(e)); }
}

export const benchApi = () => ({
  name: 'bench-api',
  // The engine looks for the dashboard on DASHBOARD_PORT (SKILL_BENCH_PORT), so `npm run dev` must serve there too.
  config: () => ({ server: { port: DASHBOARD_PORT, strictPort: true }, preview: { port: DASHBOARD_PORT, strictPort: true } }),
  configureServer: (s) => { s.middlewares.use(handler); },
  configurePreviewServer: (s) => { s.middlewares.use(handler); },
});
