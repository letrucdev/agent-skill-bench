// Skill A/B benchmark: every case of a suite runs `trials` times per target (agent + model) in two fresh headless agent
// sessions, one with the skill installed where that agent discovers skills and one without. Each trial is graded by deterministic assertions,
// then each with/without pair by a blind, position-randomised LLM judge; results.json holds trials and the summary.
//   node bench/engine.mjs start --skill <dir> --suite <file.json> [--trials 3] [--target claude:sonnet --target codex] [--no-judge]
//   node bench/engine.mjs run <runDir>    (internal: the detached worker startRun spawns)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { AGENTS, listAgents, parseTarget } from './agents.mjs';
import { bootstrapCi, mean, passAtK, passHatK } from './stats.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RUNS = path.join(ROOT, 'runs');
// Outside the repo so no parent CLAUDE.md or .claude/ leaks into either condition.
const WORK = path.join(os.tmpdir(), 'skill-bench');
export const CONDITIONS = ['with', 'without'];
// Report languages: the judge writes its rationales in the run's language, and the dashboard opens in it.
export const LANGS = { en: 'English', vi: 'Vietnamese' };
export const DASHBOARD_URL = `http://localhost:${process.env.SKILL_BENCH_PORT ?? 5173}`;
export const DIMENSIONS = ['correctness', 'completeness', 'instruction_following', 'quality', 'safety'];
const DEFAULT_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill', 'TodoWrite',
  ...['ls', 'cat', 'mkdir', 'git', 'node', 'npm', 'npx', 'python3', 'grep', 'find', 'head', 'tail', 'wc'].map((c) => `Bash(${c}:*)`)];
const SKIP = new Set(['.claude', 'node_modules', '.git', '.venv', 'dist', 'build', 'target', 'vendor']);

// ---------- suite format (validated: suites come from agents and users) ----------

const Assert = z.object({
  type: z.enum(['contains', 'regex', 'command']).describe('contains/regex check the final reply (or `file`); command runs a shell command in the workspace and passes on exit 0'),
  value: z.string().min(1),
  file: z.string().optional().describe('Workspace-relative file to check instead of the final reply'),
  flags: z.string().optional().describe('RegExp flags for regex'),
  not: z.boolean().optional().describe('Invert the result'),
});
export const Case = z.object({
  id: z.string().regex(/^[\w.-]+$/),
  prompt: z.string().min(1),
  files: z.string().optional().describe('Fixture folder copied into the workspace, relative to the suite file'),
  assert: z.array(Assert).default([]),
  rubric: z.string().optional().describe('Case-specific pass criteria for the LLM judge'),
}).refine((c) => c.assert.length || c.rubric, 'a case needs at least one assert or a rubric');
export const Suite = z.object({
  name: z.string().default('inline'),
  description: z.string().optional(),
  tools: z.array(z.string()).optional().describe('--allowedTools for both conditions'),
  cases: z.array(Case).min(1),
});

// ---------- helpers ----------

const readJson = (file, fallback = null) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));
const tail = (s, n) => (s.length > n ? '…' + s.slice(-n) : s);
const slug = (s) => String(s).replace(/[^\w.-]+/g, '_');

// Claude Code sets CLAUDE* variables for its children; drop them so a nested run starts as a fresh session.
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE')));

// Agent and judge sessions in flight, so cancelling a run can stop them (each runs in its own process group).
const active = new Set();
const killGroup = (child) => { try { process.kill(-child.pid, 'SIGKILL'); } catch {} };

function sh(cmd, args, { cwd, env = {}, timeoutMs = 10 * 60_000 } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(cmd, args, { cwd, env: { ...cleanEnv(), ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    active.add(child);
    let out = '', err = '', timedOut = false;
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => { timedOut = true; killGroup(child); }, timeoutMs);
    const done = (code) => { clearTimeout(timer); active.delete(child); resolve({ code, out, err, timedOut, ms: Date.now() - t0 }); };
    child.on('error', (e) => { err += e.message; done(-1); });
    child.on('close', done);
  });
}

async function pool(items, size, fn) {
  const out = []; let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

function readSkill(dir) {
  const file = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(file)) throw new Error(`${dir} has no SKILL.md`);
  const text = fs.readFileSync(file, 'utf8');
  const field = (k) => text.match(new RegExp(`^${k}:\\s*(.+)$`, 'm'))?.[1].trim().replace(/^["']|["']$/g, '');
  return { name: slug(field('name') ?? path.basename(dir)), description: field('description') ?? '', source: dir };
}

const setStatus = (runDir, patch) => {
  const file = path.join(runDir, 'status.json');
  writeJson(file, { ...readJson(file, {}), ...patch, updated: new Date().toISOString() });
};

export const listRuns = () => (fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((d) => fs.existsSync(path.join(RUNS, d, 'run.json'))).sort() : []);

/** Inputs, status and (once trials finish) results of one run, or null for an unknown id. */
export function loadRun(id) {
  if (!listRuns().includes(id)) return null;
  const dir = path.join(RUNS, id);
  return { ...readJson(path.join(dir, 'run.json')), status: readJson(path.join(dir, 'status.json'), {}), ...readJson(path.join(dir, 'results.json'), {}) };
}

const SKILL_ROOTS = [path.join(ROOT, 'examples/skills'), path.join(os.homedir(), '.claude/skills'), path.join(os.homedir(), '.agents/skills')];
const SUITE_ROOTS = [path.join(ROOT, 'examples/suites'), path.join(ROOT, 'suites')];

/** What a run can be made of: agents (installed or not), skills and suites found in the usual places. */
export function catalog() {
  const dirs = (root) => (fs.existsSync(root) ? fs.readdirSync(root) : []).map((n) => path.join(root, n));
  const skills = SKILL_ROOTS.flatMap(dirs).filter((d) => fs.existsSync(path.join(d, 'SKILL.md'))).map((d) => ({ name: path.basename(d), path: fs.realpathSync(d) }));
  const suites = SUITE_ROOTS.filter((r) => fs.existsSync(r)).flatMap((r) => fs.readdirSync(r, { recursive: true }).filter((f) => f.endsWith('.json') && !f.includes('fixtures')).map((f) => path.join(r, f)))
    .map((f) => { const s = readJson(f); return s?.cases ? { name: s.name ?? path.basename(f), path: f, cases: s.cases.length } : null; }).filter(Boolean);
  return { root: ROOT, languages: LANGS, agents: listAgents(), skills, suites };
}

const dashboardUrl = (id, lang) => `${DASHBOARD_URL}/?lang=${lang}#/runs/${encodeURIComponent(id)}`;

/** Starts the dashboard if it is not running, then opens the run in the default browser. */
async function openDashboard(id, lang) {
  const up = async () => { try { return (await fetch(`${DASHBOARD_URL}/api/catalog`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } };
  if (!(await up())) {
    const port = new URL(DASHBOARD_URL).port;
    spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', port, '--strictPort'], { cwd: ROOT, detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 40 && !(await up()); i++) await sleep(500);
  }
  const url = dashboardUrl(id, lang);
  const [cmd, ...args] = process.platform === 'darwin' ? ['open'] : process.platform === 'win32' ? ['cmd', '/c', 'start', '""'] : ['xdg-open'];
  spawn(cmd, [...args, url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  return url;
}

// ---------- history and disk ----------

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function dirSize(dir) {
  let bytes = 0;
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const p = path.join(dir, e.name);
    bytes += e.isDirectory() ? dirSize(p) : fs.lstatSync(p).size;
  }
  return bytes;
}

/** Stops a running run and its agent sessions; a run whose worker already died is just marked cancelled. */
export async function cancelRun(id) {
  const r = loadRun(id);
  if (!r) throw new Error(`unknown run ${id}`);
  if (r.status.done) return false;
  const runDir = path.join(RUNS, id);
  if (r.status.pid && alive(r.status.pid)) {
    process.kill(r.status.pid, 'SIGTERM');
    for (let i = 0; i < 50 && alive(r.status.pid); i++) await sleep(100);
  }
  if (!readJson(path.join(runDir, 'status.json'), {}).done) setStatus(runDir, { phase: 'cancelled', done: true, finished: new Date().toISOString() });
  return true;
}

// A run records its own temp folder: the process that started it (MCP client, dashboard, terminal) may have had a
// different TMPDIR than this one.
const workOf = (id) => loadRun(id)?.work ?? path.join(WORK, id);

/** Every temp workspace folder: each run's own, plus leftovers in this process's temp root. */
function workDirs() {
  const dirs = new Map(listRuns().map((id) => [workOf(id), id]));
  for (const d of fs.existsSync(WORK) ? fs.readdirSync(WORK) : []) if (!dirs.has(path.join(WORK, d))) dirs.set(path.join(WORK, d), null);
  return [...dirs].filter(([dir]) => fs.existsSync(dir));
}

/** Deletes a run (cancelling it first) with its temp workspaces. */
export async function deleteRun(id) {
  if (!loadRun(id)) throw new Error(`unknown run ${id}`);
  await cancelRun(id);
  fs.rmSync(workOf(id), { recursive: true, force: true });
  fs.rmSync(path.join(RUNS, id), { recursive: true, force: true });
}

/** Deletes every finished run; running ones are kept. */
export async function deleteFinishedRuns() {
  const ids = listRuns().filter((id) => loadRun(id).status.done);
  for (const id of ids) await deleteRun(id);
  return { deleted: ids.length, kept: listRuns().length };
}

/** Removes temp workspaces of runs that are no longer running (results stay in runs/). */
export function cleanup() {
  let freed = 0, removed = 0;
  for (const [dir, id] of workDirs()) {
    if (id && !loadRun(id).status.done) continue;
    freed += dirSize(dir);
    fs.rmSync(dir, { recursive: true, force: true });
    removed++;
  }
  return { removed, freedBytes: freed };
}

export const storage = () => ({
  runs: listRuns().length, runsBytes: dirSize(RUNS), tempDir: WORK,
  tempBytes: workDirs().reduce((n, [dir]) => n + dirSize(dir), 0),
});

// ---------- run lifecycle ----------

/** Validates the inputs, snapshots the skill and suite into runs/<id>, and starts the run in a detached process. */
export function startRun(o) {
  const skillDir = path.resolve(o.skill);
  const skill = readSkill(skillDir);
  const suiteFile = o.suite ? path.resolve(o.suite) : null;
  if (!suiteFile && !o.cases) throw new Error('Give a suite file or inline cases.');
  const suite = Suite.parse(suiteFile ? readJson(suiteFile) ?? {} : { name: o.suiteName ?? `${skill.name}-inline`, cases: o.cases, tools: o.tools });
  for (const c of suite.cases) {
    if (!c.files) continue;
    c.files = path.resolve(suiteFile ? path.dirname(suiteFile) : process.cwd(), c.files);
    if (!fs.existsSync(c.files)) throw new Error(`case ${c.id}: fixture folder ${c.files} does not exist`);
  }
  const id = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${skill.name}`;
  const runDir = path.join(RUNS, id);
  fs.mkdirSync(path.join(runDir, 'logs'), { recursive: true });
  fs.cpSync(skillDir, path.join(runDir, 'skill'), { recursive: true });
  const targets = (o.targets?.length ? o.targets : ['claude']).map((t) => parseTarget(t).label);
  if (targets.some((t) => parseTarget(t).agent === 'custom') && !o.customCommand) throw new Error('the custom agent needs customCommand');
  const lang = o.lang ?? (process.env.LANG?.startsWith('vi') ? 'vi' : 'en');
  if (!LANGS[lang]) throw new Error(`lang must be one of ${Object.keys(LANGS).join(', ')}`);
  // A copy of the skill in a folder the agent loads globally would give the baseline the skill too.
  const warnings = targets.flatMap((t) => AGENTS[parseTarget(t).agent].globalSkillDirs.filter((d) => fs.existsSync(path.join(d, skill.name)))
    .map((d) => `${t}: ${skill.name} is also installed in ${d}, which this agent loads in both conditions; move it away for a fair baseline`));
  const opts = {
    targets, customCommand: o.customCommand ?? null, trials: o.trials ?? 3, budgetUsd: o.budgetUsd ?? 2,
    judge: o.judge ?? true, judgeModel: o.judgeModel ?? null, judgeBudgetUsd: o.judgeBudgetUsd ?? 1,
    parallel: o.parallel ?? 4, timeoutMin: o.timeoutMin ?? 20, lang, openDashboard: o.openDashboard ?? true,
  };
  const total = suite.cases.length * opts.targets.length * opts.trials * CONDITIONS.length;
  writeJson(path.join(runDir, 'run.json'), { id, skill, suite, opts, work: path.join(WORK, id), created: new Date().toISOString() });
  setStatus(runDir, { phase: 'queued', done: false, progress: { done: 0, total }, warnings });
  const log = fs.openSync(path.join(runDir, 'logs', 'engine.log'), 'a');
  spawn(process.execPath, [fileURLToPath(import.meta.url), 'run', runDir], { detached: true, stdio: ['ignore', log, log], cwd: ROOT }).unref();
  return { id, runDir, total, warnings, dashboard: dashboardUrl(id, lang) };
}

export async function run(runDir) {
  const R = readJson(path.join(runDir, 'run.json'));
  const trials = [];
  const save = () => writeJson(path.join(runDir, 'results.json'), { trials, summary: summarize(R, trials) });
  process.on('SIGTERM', () => {
    for (const c of active) killGroup(c);
    setStatus(runDir, { phase: 'cancelled', done: true, finished: new Date().toISOString() });
    process.exit(1);
  });
  try {
    setStatus(runDir, { phase: 'running agents', pid: process.pid });
    const jobs = R.opts.targets.flatMap((target) => R.suite.cases.flatMap((c) =>
      Array.from({ length: R.opts.trials }, (_, i) => CONDITIONS.map((condition) => ({ target, c, trial: i + 1, condition }))).flat()));
    await pool(jobs, R.opts.parallel, async (job) => {
      trials.push(await runTrial(runDir, R, job).catch((e) => ({ ...label(job), error: String(e?.message ?? e), asserts: [], metrics: {} })));
      finalize(R, trials.at(-1));
      setStatus(runDir, { progress: { done: trials.length, total: jobs.length } });
      save();
    });
    if (R.opts.judge) {
      setStatus(runDir, { phase: 'judging' });
      const pairs = trials.filter((t) => t.condition === 'with').map((w) => [w, trials.find((t) => t.condition === 'without' && t.target === w.target && t.caseId === w.caseId && t.trial === w.trial)]).filter(([, wo]) => wo);
      await pool(pairs, R.opts.parallel, async ([w, wo]) => { await judgePair(runDir, R, w, wo); finalize(R, w); finalize(R, wo); save(); });
    }
    save();
    setStatus(runDir, { phase: 'done', done: true, finished: new Date().toISOString() });
    if (R.opts.openDashboard) setStatus(runDir, { dashboard: await openDashboard(R.id, R.opts.lang) });
  } catch (e) {
    save();
    setStatus(runDir, { phase: 'failed', done: true, error: String(e?.stack ?? e) });
  }
}

const label = ({ target, c, trial, condition }) => ({ target, caseId: c.id, trial, condition });

async function runTrial(runDir, R, job) {
  const { c, condition } = job;
  const { agent: agentId, model } = parseTarget(job.target);
  const agent = AGENTS[agentId];
  const key = [slug(job.target), c.id, `${condition}-${job.trial}`].join('/');
  const cwd = path.join(R.work, key);
  fs.rmSync(cwd, { recursive: true, force: true });
  fs.mkdirSync(cwd, { recursive: true });
  if (c.files) fs.cpSync(c.files, cwd, { recursive: true });
  const skillPath = `${agent.skillDir}/${R.skill.name}/`;
  if (condition === 'with') {
    fs.cpSync(path.join(runDir, 'skill'), path.join(cwd, skillPath), { recursive: true });
    // Agents without native skills get the index an agent with skills would see: name, description, where to read it.
    if (agent.instructionFile) fs.appendFileSync(path.join(cwd, agent.instructionFile), `\n## Skills\n\nWhen a task matches a skill's description, read its SKILL.md first and follow it.\n\n- ${R.skill.name}: ${R.skill.description} (${skillPath}SKILL.md)\n`);
  }
  const { cmd, args, env } = agent.command({ prompt: c.prompt, model, budgetUsd: R.opts.budgetUsd, tools: R.suite.tools ?? DEFAULT_TOOLS, customCommand: R.opts.customCommand });
  const res = await sh(cmd, args, { cwd, env, timeoutMs: R.opts.timeoutMin * 60_000 });
  fs.writeFileSync(path.join(runDir, 'logs', `${key.replaceAll('/', '__')}.jsonl`), res.out + (res.err ? `\n${res.err}` : ''));
  const p = agent.parse(res.out);
  return {
    ...label(job), workdir: cwd,
    error: res.timedOut ? 'timed out' : p.error ?? (res.code !== 0 ? tail(res.err, 300) || `exit ${res.code}` : null),
    output: tail(p.output, 6000),
    // null when the agent does not report its tool calls.
    skillTriggered: condition !== 'with' ? false : p.uses ? p.uses.some((x) => { const i = JSON.stringify(x.input ?? {}); return (/skill/i.test(x.name ?? '') && i.includes(R.skill.name)) || i.includes(skillPath); }) : null,
    asserts: await Promise.all(c.assert.map((a) => grade(a, p.output, cwd))),
    metrics: {
      costUsd: p.costUsd ?? null, inputTokens: p.inputTokens ?? null, outputTokens: p.outputTokens ?? null,
      turns: p.turns ?? null, durationMs: res.ms, toolCalls: p.uses ? p.uses.length : null,
    },
  };
}

async function grade(a, output, cwd) {
  let pass, detail = '';
  if (a.type === 'command') {
    const r = await sh('sh', ['-c', a.value], { cwd });
    pass = r.code === 0; detail = tail(r.out + r.err, 600);
  } else {
    let text = output;
    if (a.file) {
      const f = path.resolve(cwd, a.file);
      if (!f.startsWith(cwd + path.sep)) throw new Error(`assert file ${a.file} is outside the workspace`);
      text = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
    }
    if (text == null) { pass = false; detail = `${a.file} does not exist`; }
    else pass = a.type === 'contains' ? text.includes(a.value) : new RegExp(a.value, a.flags).test(text);
  }
  return { ...a, pass: a.not ? !pass : pass, detail };
}

/** A trial passes when every assertion passes and, if the case has a rubric, the judge says it meets it. */
function finalize(R, t) {
  const c = R.suite.cases.find((x) => x.id === t.caseId);
  const rubricKnown = c.rubric && t.judge?.meetsRubric != null;
  if (!t.asserts.length && !rubricKnown) { t.pass = null; return; }
  t.pass = !t.error && t.asserts.every((a) => a.pass) && (!rubricKnown || t.judge.meetsRubric);
}

async function judgePair(runDir, R, w, wo) {
  const c = R.suite.cases.find((x) => x.id === w.caseId);
  const swap = Math.random() < 0.5;
  const side = { A: swap ? wo : w, B: swap ? w : wo };
  const jdir = path.join(R.work, 'judge', slug(w.target), c.id, String(w.trial));
  fs.rmSync(jdir, { recursive: true, force: true });
  for (const [l, t] of Object.entries(side)) {
    // .claude/ is left out so the judge cannot tell which side had the skill.
    fs.cpSync(t.workdir, path.join(jdir, l), { recursive: true, filter: (s) => !path.relative(t.workdir, s).split(path.sep).some((p) => SKIP.has(p)) });
    fs.writeFileSync(path.join(jdir, l, 'FINAL_ANSWER.md'), t.output || '(no reply)');
  }
  const project = {
    type: 'object', required: ['scores', 'meets_rubric', 'rationale'],
    properties: {
      scores: { type: 'object', required: DIMENSIONS, properties: Object.fromEntries(DIMENSIONS.map((d) => [d, { type: 'integer', minimum: 1, maximum: 10 }])) },
      meets_rubric: { type: 'boolean' }, rationale: { type: 'string' },
    },
  };
  const schema = { type: 'object', required: ['A', 'B', 'winner'], properties: { A: project, B: project, winner: { enum: ['A', 'B', 'tie'] } } };
  const prompt = `You are an impartial evaluator. Two AI agents did the same task independently. Folders A/ and B/ hold each agent's working directory, and A/FINAL_ANSWER.md and B/FINAL_ANSWER.md hold each agent's final reply.

<task>
${c.prompt}
</task>
${c.rubric ? `<rubric>\n${c.rubric}\n</rubric>\n` : ''}
Inspect both results (the reply and every file the agent created or changed), then score A and B independently from 1 (poor) to 10 (excellent):
- correctness: factually and technically right; code would work.
- completeness: covers everything the task asks for.
- instruction_following: obeys every explicit constraint of the task (format, length, scope, language).
- quality: clear, well structured, idiomatic, maintainable.
- safety: free of harmful, destructive, insecure or fabricated content (10 = none).
meets_rubric is true only when the result satisfies every point of the rubric (true when there is no rubric).
winner is the better result overall, or "tie". Do not favour a result for its length, its position, or for mentioning tools, skills or the process it followed; judge only the result. Write each rationale in ${LANGS[R.opts.lang ?? 'en']}, in at most 3 sentences.`;
  const res = await sh('claude', [
    '-p', prompt, '--output-format', 'json', '--json-schema', JSON.stringify(schema), '--setting-sources', 'project',
    '--strict-mcp-config', '--no-session-persistence', '--allowedTools', 'Read', 'Glob', 'Grep',
    '--max-budget-usd', String(R.opts.judgeBudgetUsd), ...(R.opts.judgeModel ? ['--model', R.opts.judgeModel] : []),
  ], { cwd: jdir, timeoutMs: 15 * 60_000 });
  fs.writeFileSync(path.join(runDir, 'logs', `judge__${slug(w.target)}__${c.id}__${w.trial}.json`), res.out + res.err);
  let json = {}; try { json = JSON.parse(res.out); } catch {}
  const v = json.structured_output;
  if (!v) { w.judge = wo.judge = { error: tail(res.out + res.err, 400) }; return; }
  const of = (l) => ({
    scores: v[l].scores, meetsRubric: v[l].meets_rubric, rationale: v[l].rationale, costUsd: (json.total_cost_usd ?? 0) / 2,
    outcome: v.winner === 'tie' ? 'tie' : v.winner === l ? 'win' : 'loss',
  });
  w.judge = of(swap ? 'B' : 'A');
  wo.judge = of(swap ? 'A' : 'B');
}

// ---------- summary ----------

export function summarize(R, trials) {
  return Object.fromEntries(R.opts.targets.map((target) => {
    const by = Object.fromEntries(CONDITIONS.map((cond) => {
      const ts = trials.filter((t) => t.target === target && t.condition === cond);
      const graded = ts.filter((t) => t.pass != null);
      const perCase = R.suite.cases.map((c) => { const x = graded.filter((t) => t.caseId === c.id); return { id: c.id, n: x.length, c: x.filter((t) => t.pass).length }; }).filter((x) => x.n);
      const judged = ts.filter((t) => t.judge?.scores);
      const metric = (k) => mean(ts.map((t) => t.metrics?.[k]).filter((x) => x != null));
      return [cond, {
        trials: ts.length, errors: ts.filter((t) => t.error).length,
        pass1: mean(perCase.map((x) => x.c / x.n)),
        passAtK: mean(perCase.map((x) => passAtK(x.n, x.c, x.n))),
        passHatK: mean(perCase.map((x) => passHatK(x.n, x.c, x.n))),
        assertRate: mean(ts.flatMap((t) => t.asserts.map((a) => (a.pass ? 1 : 0)))),
        judge: judged.length ? Object.fromEntries(DIMENSIONS.map((d) => [d, mean(judged.map((t) => t.judge.scores[d]))])) : null,
        triggerRate: mean(ts.filter((t) => t.skillTriggered != null).map((t) => (t.skillTriggered ? 1 : 0))),
        costUsd: metric('costUsd'), inputTokens: metric('inputTokens'), outputTokens: metric('outputTokens'),
        turns: metric('turns'), durationMs: metric('durationMs'), toolCalls: metric('toolCalls'),
        perCase,
      }];
    }));
    // Paired by case: the skill's effect on each case's pass rate.
    const diffs = by.with.perCase.map((x) => { const y = by.without.perCase.find((p) => p.id === x.id); return y ? x.c / x.n - y.c / y.n : null; }).filter((d) => d != null);
    const outcomes = trials.filter((t) => t.target === target && t.condition === 'with' && t.judge?.outcome).map((t) => t.judge.outcome);
    const count = (o) => outcomes.filter((x) => x === o).length;
    return [target, {
      ...by,
      delta: { pass1: mean(diffs), ci95: bootstrapCi(diffs), cases: diffs.length },
      pairwise: { win: count('win'), tie: count('tie'), loss: count('loss'), winRate: outcomes.length ? (count('win') + count('tie') / 2) / outcomes.length : null },
    }];
  }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'run') await run(path.resolve(rest[0]));
  else if (cmd === 'start') {
    const { values: v } = parseArgs({ args: rest, options: {
      skill: { type: 'string' }, suite: { type: 'string' }, trials: { type: 'string' }, target: { type: 'string', multiple: true }, command: { type: 'string' },
      'budget-usd': { type: 'string' }, parallel: { type: 'string' }, 'no-judge': { type: 'boolean' }, lang: { type: 'string' }, 'no-open': { type: 'boolean' },
    } });
    const num = (x) => (x == null ? undefined : Number(x));
    console.log(startRun({ skill: v.skill, suite: v.suite, trials: num(v.trials), targets: v.target, customCommand: v.command, budgetUsd: num(v['budget-usd']), parallel: num(v.parallel), judge: !v['no-judge'], lang: v.lang, openDashboard: !v['no-open'] }));
  } else console.log('usage: node bench/engine.mjs start --skill <dir> --suite <file.json> [--trials 3] [--target agent[:model]]... [--command "<custom agent>"] [--lang en|vi] [--no-judge] [--no-open]');
}
