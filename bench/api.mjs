// Vite plugin: JSON API over runs/ for the dashboard, in `vite dev` and `vite preview`.
//   GET    /api/runs | /api/runs/:id | /api/catalog | /api/storage
//   POST   /api/runs (start) | /api/runs/:id/cancel | /api/cleanup | /api/shutdown
//   DELETE /api/runs/:id | /api/runs (every finished run)
import { cancelRun, catalog, cleanup, deleteFinishedRuns, deleteRun, listRuns, loadRun, startRun, storage } from './engine.mjs';

const send = (res, status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1_000_000) reject(new Error('body too large')); });
    req.on('end', () => { try { resolve(JSON.parse(data)); } catch { reject(new Error('body is not JSON')); } });
  });
}

async function handler(req, res, next) {
  const m = req.url?.match(/^\/api\/(runs|catalog|storage|cleanup|shutdown)(?:\/([^/?]+))?(?:\/(cancel))?\/?(?:\?|$)/);
  if (!m) return next();
  const [, route, rawId, action] = m;
  const id = rawId && decodeURIComponent(rawId);
  if (req.method === 'GET') {
    if (route === 'catalog') return send(res, 200, catalog());
    if (route === 'storage') return send(res, 200, storage());
    if (route !== 'runs' || action) return send(res, 404, { error: 'not found' });
    // Only ids listRuns() returns are read, so a crafted id cannot escape runs/.
    if (id) { const r = loadRun(id); return r ? send(res, 200, r) : send(res, 404, { error: 'unknown run' }); }
    return send(res, 200, listRuns().reverse().map((x) => { const { trials: _trials, ...rest } = loadRun(x); return rest; }));
  }
  // Everything below starts, stops or deletes things: refuse requests a page on another origin sends.
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'cross-origin request refused' });
  if (id && !loadRun(id)) return send(res, 404, { error: 'unknown run' });
  try {
    if (req.method === 'POST' && route === 'runs' && !id) {
      if (!req.headers['content-type']?.startsWith('application/json')) return send(res, 415, { error: 'send application/json' });
      const b = await readBody(req);
      return send(res, 201, startRun({
        skill: b.skill, suite: b.suite || undefined, cases: b.cases, targets: b.targets, customCommand: b.customCommand || undefined,
        trials: b.trials, budgetUsd: b.budgetUsd, judge: b.judge, parallel: b.parallel, lang: b.lang,
        openDashboard: false, // the page that started it already shows the run
      }));
    }
    if (req.method === 'POST' && route === 'runs' && action === 'cancel') return send(res, 200, { cancelled: await cancelRun(id) });
    if (req.method === 'POST' && route === 'cleanup') return send(res, 200, cleanup());
    if (req.method === 'POST' && route === 'shutdown') {
      send(res, 202, { stopping: true });
      // Benchmark runs are separate detached processes and keep going; only this server stops.
      setTimeout(() => process.exit(0), 200);
      return;
    }
    if (req.method === 'DELETE' && route === 'runs' && !action) return send(res, 200, id ? (await deleteRun(id), { deleted: 1 }) : await deleteFinishedRuns());
    return send(res, 405, { error: 'method not allowed' });
  } catch (e) {
    return send(res, 400, { error: e.issues ? e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') : e.message });
  }
}

export const benchApi = () => ({
  name: 'bench-api',
  configureServer: (s) => { s.middlewares.use(handler); },
  configurePreviewServer: (s) => { s.middlewares.use(handler); },
});
