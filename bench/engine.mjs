// Skill A/B benchmark: every case of a suite runs `trials` times per target (agent + model) in two fresh headless agent
// sessions, one with the skill installed where that agent discovers skills and one without. Each trial is graded by deterministic assertions,
// then each with/without pair by a blind, position-randomised LLM judge; results.json holds trials and the summary.
//   node bench/engine.mjs start --skill <dir> --suite <file.json> [--trials 3] [--target claude:sonnet --target codex] [--no-judge]
//   node bench/engine.mjs run <runDir>    (internal: the detached worker startRun spawns)
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { AGENTS, listAgents, parseTarget } from './agents.mjs';
import { isAlive, killTree, openUrl, spawnProgram, spawnShell, stopWorker } from './platform.mjs';
import {
  AssertType, BenchError, Condition, CONDITIONS, DEFAULT_LANG, DIMENSIONS, ErrorCode, JUDGE_SCALE, LANGS, Outcome, Phase,
  RUN_DEFAULTS, RUN_LIMITS,
} from './shared.mjs';
import { bootstrapCi, mean, passAtK, passHatK } from './stats.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RUNS = path.join(ROOT, 'runs');
// Outside the repo so no parent CLAUDE.md or .claude/ leaks into either condition.
const WORK = path.join(os.tmpdir(), 'skill-bench');
const DEFAULT_PORT = 5173;
export const DASHBOARD_PORT = Number(process.env.SKILL_BENCH_PORT ?? DEFAULT_PORT);
export const DASHBOARD_URL = `http://localhost:${DASHBOARD_PORT}`;
const DEFAULT_TARGET = 'claude';
const DEFAULT_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill', 'TodoWrite',
  ...['ls', 'cat', 'mkdir', 'git', 'node', 'npm', 'npx', 'python3', 'grep', 'find', 'head', 'tail', 'wc'].map((c) => `Bash(${c}:*)`)];
const SKIP = new Set(['.claude', 'node_modules', '.git', '.venv', 'dist', 'build', 'target', 'vendor']);

const MS_PER_MINUTE = 60_000;
const COMMAND_ASSERT_TIMEOUT_MS = 10 * MS_PER_MINUTE;
const JUDGE_TIMEOUT_MS = 15 * MS_PER_MINUTE;
// Characters kept of long texts in results.json.
const KEEP = { error: 300, output: 6000, assertDetail: 600, judgeError: 400 };
const DASHBOARD_PROBE_MS = 1500;
const DASHBOARD_START = { tries: 40, intervalMs: 500 };
const WORKER_EXIT = { tries: 50, intervalMs: 100 };
// A worker writes status.json at least this often; one silent for three beats is gone (crash, reboot).
const HEARTBEAT_MS = 30_000;
const STALE_MS = 3 * HEARTBEAT_MS;
const WORKER_LOST = 'the worker process stopped before the run finished';
const RUN_ID_SUFFIX = 8;

// ---------- input formats (validated: suites and options come from agents and users) ----------

const isRegex = (value, flags) => { try { new RegExp(value, flags); return true; } catch { return false; } };
const insideWorkspace = (file) => {
  const n = path.normalize(file);
  return path.parse(n).root === '' && n !== '..' && !n.startsWith(`..${path.sep}`);
};

const Assert = z.object({
  type: z.enum(Object.values(AssertType)).describe('contains/regex check the final reply (or `file`); command runs a shell command in the workspace and passes on exit 0'),
  value: z.string().min(1),
  file: z.string().optional().describe('Workspace-relative file to check instead of the final reply'),
  flags: z.string().optional().describe('RegExp flags for regex'),
  not: z.boolean().optional().describe('Invert the result'),
})
  .refine((a) => a.type !== AssertType.Regex || isRegex(a.value, a.flags),
    { path: ['value'], message: 'not a valid regular expression (with its flags)', params: { code: ErrorCode.InvalidRegex } })
  .refine((a) => !a.file || insideWorkspace(a.file),
    { path: ['file'], message: 'must be a relative path inside the workspace', params: { code: ErrorCode.FileOutsideWorkspace } });
export const Case = z.object({
  id: z.string().regex(/^[\w.-]+$/),
  prompt: z.string().min(1),
  files: z.string().optional().describe('Fixture folder copied into the workspace, relative to the suite file'),
  assert: z.array(Assert).default([]),
  rubric: z.string().optional().describe('Case-specific pass criteria for the LLM judge'),
}).refine((c) => c.assert.length || c.rubric, { message: 'a case needs at least one assert or a rubric', params: { code: ErrorCode.CaseNeedsCheck } });
export const Suite = z.object({
  name: z.string().default('inline'),
  description: z.string().optional(),
  tools: z.array(z.string()).optional().describe('--allowedTools for both conditions'),
  cases: z.array(Case).min(1),
});

const ranged = ({ min, max }) => z.number().min(min).max(max);
export const RunOptions = z.object({
  skill: z.string().min(1),
  suite: z.string().min(1).optional(),
  cases: z.array(z.unknown()).optional(),
  suiteName: z.string().optional(),
  tools: z.array(z.string()).optional(),
  targets: z.array(z.string().min(1)).min(1).default([DEFAULT_TARGET]),
  customCommand: z.string().min(1).optional(),
  trials: ranged(RUN_LIMITS.trials).int().default(RUN_DEFAULTS.trials),
  budgetUsd: ranged(RUN_LIMITS.budgetUsd).default(RUN_DEFAULTS.budgetUsd),
  judge: z.boolean().default(true),
  judgeModel: z.string().min(1).optional(),
  judgeBudgetUsd: z.number().positive().default(RUN_DEFAULTS.judgeBudgetUsd),
  parallel: ranged(RUN_LIMITS.parallel).int().default(RUN_DEFAULTS.parallel),
  timeoutMin: z.number().positive().default(RUN_DEFAULTS.timeoutMin),
  lang: z.enum(Object.keys(LANGS)).optional(),
  openDashboard: z.boolean().default(true),
}).refine((o) => o.suite || o.cases, { message: 'give a suite file or inline cases', params: { code: ErrorCode.SuiteOrCases } });

const Score = z.int().min(JUDGE_SCALE.min).max(JUDGE_SCALE.max);
const SideVerdict = z.object({
  scores: z.object(Object.fromEntries(DIMENSIONS.map((d) => [d, Score]))),
  meets_rubric: z.boolean(),
  rationale: z.string(),
});
const Verdict = z.object({ A: SideVerdict, B: SideVerdict, winner: z.enum(['A', 'B', Outcome.Tie]) });
const VERDICT_SCHEMA = JSON.stringify(z.toJSONSchema(Verdict));

/** zod parse options whose built-in messages are in `lang`. */
export const zodLocale = (lang) => ({ error: (z.locales[lang] ?? z.locales[DEFAULT_LANG])().localeError });

// ---------- helpers ----------

const readJson = (file, fallback = null) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));
const tail = (s, n) => (s.length > n ? '…' + s.slice(-n) : s);
const slug = (s) => String(s).replace(/[^\w.-]+/g, '_');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Claude Code sets CLAUDE* variables for its children; drop them so a nested run starts as a fresh session.
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE')));

// Agent and judge sessions in flight, so cancelling a run can stop them.
const active = new Set();

function sh(cmd, args, { cwd, env = {}, timeoutMs, shell = false }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const options = { cwd, env: { ...cleanEnv(), ...env }, stdio: ['ignore', 'pipe', 'pipe'] };
    const child = shell ? spawnShell(cmd, options) : spawnProgram(cmd, args, options);
    active.add(child);
    let out = '', err = '', timedOut = false;
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => { timedOut = true; killTree(child.pid); }, timeoutMs);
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

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export function readSkill(dir) {
  const file = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(file)) throw new BenchError(ErrorCode.NoSkillMd, { dir }, `${dir} has no SKILL.md`);
  let meta;
  try { meta = parseYaml(fs.readFileSync(file, 'utf8').match(FRONTMATTER)?.[1] ?? '') ?? {}; } catch (e) {
    throw new BenchError(ErrorCode.InvalidSkillMd, { dir, error: e.message }, `${file}: invalid YAML frontmatter: ${e.message}`);
  }
  return { name: slug(meta.name ?? path.basename(dir)), description: String(meta.description ?? ''), source: dir };
}

const setStatus = (runDir, patch) => {
  const file = path.join(runDir, 'status.json');
  writeJson(file, { ...readJson(file, {}), ...patch, updated: new Date().toISOString() });
};

// A run that is not done is running only while its worker is alive and still writing its heartbeat. A stale
// heartbeat also means its PID may now belong to an unrelated process, which must never be signalled.
const workerAlive = (status) => Date.now() - Date.parse(status.updated) < STALE_MS && (!status.pid || isAlive(status.pid));

export const listRuns = () => (fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((d) => fs.existsSync(path.join(RUNS, d, 'run.json'))).sort() : []);

/** Inputs, status and (once trials finish) results of one run, or null for an unknown id. A run whose worker is gone is settled as failed. */
export function loadRun(id) {
  if (!listRuns().includes(id)) return null;
  const dir = path.join(RUNS, id);
  const statusFile = path.join(dir, 'status.json');
  const status = readJson(statusFile, {});
  if (!status.done && !workerAlive(status)) {
    setStatus(dir, { phase: Phase.Failed, done: true, error: WORKER_LOST, finished: new Date().toISOString() });
  }
  return { ...readJson(path.join(dir, 'run.json')), status: readJson(statusFile, {}), ...readJson(path.join(dir, 'results.json'), {}) };
}

export const unknownRun = (id) => new BenchError(ErrorCode.UnknownRun, { id }, `unknown run ${id}`);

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
  const up = async () => { try { return (await fetch(`${DASHBOARD_URL}/api/catalog`, { signal: AbortSignal.timeout(DASHBOARD_PROBE_MS) })).ok; } catch { return false; } };
  if (!(await up())) {
    spawnProgram(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(DASHBOARD_PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' }).unref();
    for (let i = 0; i < DASHBOARD_START.tries && !(await up()); i++) await sleep(DASHBOARD_START.intervalMs);
  }
  const url = dashboardUrl(id, lang);
  openUrl(url);
  return url;
}

// ---------- history and disk ----------

function dirSize(dir) {
  let bytes = 0;
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const p = path.join(dir, e.name);
    bytes += e.isDirectory() ? dirSize(p) : fs.lstatSync(p).size;
  }
  return bytes;
}

/** Stops a running run and its agent sessions; returns false when it had already finished. */
export async function cancelRun(id) {
  const r = loadRun(id);
  if (!r) throw unknownRun(id);
  if (r.status.done) return false;
  const runDir = path.join(RUNS, id);
  if (r.status.pid) {
    stopWorker(r.status.pid);
    for (let i = 0; i < WORKER_EXIT.tries && isAlive(r.status.pid); i++) await sleep(WORKER_EXIT.intervalMs);
  }
  if (!readJson(path.join(runDir, 'status.json'), {}).done) setStatus(runDir, { phase: Phase.Cancelled, done: true, finished: new Date().toISOString() });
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
  if (!loadRun(id)) throw unknownRun(id);
  await cancelRun(id);
  fs.rmSync(workOf(id), { recursive: true, force: true });
  fs.rmSync(path.join(RUNS, id), { recursive: true, force: true });
}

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

/**
 * Validates the inputs, snapshots the skill and suite into runs/<id>, and starts the run in a detached process.
 * `errorLang` is the language of zod's validation messages.
 */
export function startRun(input, { errorLang = DEFAULT_LANG } = {}) {
  const o = RunOptions.parse(input, zodLocale(errorLang));
  const skillDir = path.resolve(o.skill);
  const skill = readSkill(skillDir);
  const suiteFile = o.suite ? path.resolve(o.suite) : null;
  const suite = Suite.parse(suiteFile ? readJson(suiteFile) ?? {} : { name: o.suiteName ?? `${skill.name}-inline`, cases: o.cases, tools: o.tools }, zodLocale(errorLang));
  for (const c of suite.cases) {
    if (!c.files) continue;
    c.files = path.resolve(suiteFile ? path.dirname(suiteFile) : process.cwd(), c.files);
    if (!fs.existsSync(c.files)) throw new BenchError(ErrorCode.FixtureMissing, { case: c.id, dir: c.files }, `case ${c.id}: fixture folder ${c.files} does not exist`);
  }
  const targets = o.targets.map(parseTarget);
  if (targets.some((t) => t.agent === 'custom') && !o.customCommand) {
    throw new BenchError(ErrorCode.CustomCommandRequired, {}, 'the custom agent needs customCommand, e.g. my-agent --prompt "$BENCH_PROMPT"');
  }
  const lang = o.lang ?? (process.env.LANG?.startsWith('vi') ? 'vi' : DEFAULT_LANG);
  // A copy of the skill in a folder the agent loads globally would give the baseline the skill too.
  const warnings = targets.flatMap((t) => AGENTS[t.agent].globalSkillDirs.filter((d) => fs.existsSync(path.join(d, skill.name)))
    .map((d) => `${t.label}: ${skill.name} is also installed in ${d}, which this agent loads in both conditions; move it away for a fair baseline`));

  const id = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${skill.name}-${randomUUID().slice(0, RUN_ID_SUFFIX)}`;
  const runDir = path.join(RUNS, id);
  fs.mkdirSync(path.join(runDir, 'logs'), { recursive: true });
  fs.cpSync(skillDir, path.join(runDir, 'skill'), { recursive: true });
  const opts = {
    targets: targets.map((t) => t.label), customCommand: o.customCommand ?? null, trials: o.trials, budgetUsd: o.budgetUsd,
    judge: o.judge, judgeModel: o.judgeModel ?? null, judgeBudgetUsd: o.judgeBudgetUsd,
    parallel: o.parallel, timeoutMin: o.timeoutMin, lang, openDashboard: o.openDashboard,
  };
  const total = suite.cases.length * opts.targets.length * opts.trials * CONDITIONS.length;
  writeJson(path.join(runDir, 'run.json'), { id, skill, suite, opts, work: path.join(WORK, id), created: new Date().toISOString() });
  setStatus(runDir, { phase: Phase.Queued, done: false, progress: { done: 0, total }, warnings });
  const log = fs.openSync(path.join(runDir, 'logs', 'engine.log'), 'a');
  spawnProgram(process.execPath, [fileURLToPath(import.meta.url), 'run', runDir], { stdio: ['ignore', log, log], cwd: ROOT }).unref();
  return { id, runDir, total, warnings, dashboard: dashboardUrl(id, lang) };
}

export async function run(runDir) {
  const R = readJson(path.join(runDir, 'run.json'));
  const trials = [];
  const save = () => writeJson(path.join(runDir, 'results.json'), { trials, summary: summarize(R, trials) });
  process.on('SIGTERM', () => {
    for (const c of active) killTree(c.pid);
    setStatus(runDir, { phase: Phase.Cancelled, done: true, finished: new Date().toISOString() });
    process.exit(1);
  });
  const heartbeat = setInterval(() => setStatus(runDir, {}), HEARTBEAT_MS);
  try {
    setStatus(runDir, { phase: Phase.Running, pid: process.pid });
    const targets = R.opts.targets.map(parseTarget);
    const jobs = targets.flatMap((target) => R.suite.cases.flatMap((c) =>
      Array.from({ length: R.opts.trials }, (_, i) => CONDITIONS.map((condition) => ({ target, c, trial: i + 1, condition }))).flat()));
    await pool(jobs, R.opts.parallel, async (job) => {
      trials.push(await runTrial(runDir, R, job).catch((e) => ({ ...label(job), error: String(e?.message ?? e), asserts: [], metrics: {} })));
      finalize(R, trials.at(-1));
      setStatus(runDir, { progress: { done: trials.length, total: jobs.length } });
      save();
    });
    if (R.opts.judge) {
      setStatus(runDir, { phase: Phase.Judging });
      // A trial that failed before its session ran has no workspace to judge.
      const pairs = trials.filter((t) => t.condition === Condition.With && t.workdir)
        .map((w) => [w, trials.find((t) => t.condition === Condition.Without && t.target === w.target && t.caseId === w.caseId && t.trial === w.trial && t.workdir)])
        .filter(([, wo]) => wo);
      await pool(pairs, R.opts.parallel, async ([w, wo]) => {
        await judgePair(runDir, R, w, wo).catch((e) => { w.judge = wo.judge = { error: String(e?.message ?? e) }; });
        finalize(R, w); finalize(R, wo); save();
      });
    }
    save();
    setStatus(runDir, { phase: Phase.Done, done: true, finished: new Date().toISOString() });
    if (R.opts.openDashboard) setStatus(runDir, { dashboard: await openDashboard(R.id, R.opts.lang) });
  } catch (e) {
    save();
    setStatus(runDir, { phase: Phase.Failed, done: true, error: String(e?.stack ?? e) });
  } finally {
    clearInterval(heartbeat);
  }
}

const label = ({ target, c, trial, condition }) => ({ target: target.label, caseId: c.id, trial, condition });

/** Whether an agent's tool calls show it invoked the skill or read its files (paths may use backslashes on Windows). */
const usedSkill = (uses, name, skillPath) => uses.some((x) => {
  const input = JSON.stringify(x.input ?? {}).replaceAll('\\\\', '/');
  return (/skill/i.test(x.name ?? '') && input.includes(name)) || input.includes(skillPath);
});

async function runTrial(runDir, R, job) {
  const { c, condition, target } = job;
  const agent = AGENTS[target.agent];
  const key = [slug(target.label), c.id, `${condition}-${job.trial}`].join('/');
  const cwd = path.join(R.work, key);
  fs.rmSync(cwd, { recursive: true, force: true });
  fs.mkdirSync(cwd, { recursive: true });
  if (c.files) fs.cpSync(c.files, cwd, { recursive: true });
  const skillPath = `${agent.skillDir}/${R.skill.name}/`;
  if (condition === Condition.With) {
    fs.cpSync(path.join(runDir, 'skill'), path.join(cwd, skillPath), { recursive: true });
    // Agents without native skills get the index an agent with skills would see: name, description, where to read it.
    if (agent.instructionFile) fs.appendFileSync(path.join(cwd, agent.instructionFile), `\n## Skills\n\nWhen a task matches a skill's description, read its SKILL.md first and follow it.\n\n- ${R.skill.name}: ${R.skill.description} (${skillPath}SKILL.md)\n`);
  }
  const { cmd = agent.bin, args, env, shell } = agent.command({ prompt: c.prompt, model: target.model, budgetUsd: R.opts.budgetUsd, tools: R.suite.tools ?? DEFAULT_TOOLS, customCommand: R.opts.customCommand });
  const res = await sh(cmd, args, { cwd, env, shell, timeoutMs: R.opts.timeoutMin * MS_PER_MINUTE });
  fs.writeFileSync(path.join(runDir, 'logs', `${key.replaceAll('/', '__')}.jsonl`), res.out + (res.err ? `\n${res.err}` : ''));
  const p = agent.parse(res.out);
  return {
    ...label(job), workdir: cwd,
    error: res.timedOut ? 'timed out' : p.error ?? (res.code !== 0 ? tail(res.err, KEEP.error) || `exit ${res.code}` : null),
    output: tail(p.output, KEEP.output),
    // null when the agent does not report its tool calls.
    skillTriggered: condition !== Condition.With ? false : p.uses ? usedSkill(p.uses, R.skill.name, skillPath) : null,
    asserts: await Promise.all(c.assert.map((a) => grade(a, p.output, cwd))),
    metrics: {
      costUsd: p.costUsd ?? null, inputTokens: p.inputTokens ?? null, outputTokens: p.outputTokens ?? null,
      turns: p.turns ?? null, durationMs: res.ms, toolCalls: p.uses ? p.uses.length : null,
    },
  };
}

// Assert files are checked to stay inside the workspace when the suite is parsed.
async function grade(a, output, cwd) {
  let pass, detail = '';
  if (a.type === AssertType.Command) {
    const r = await sh(a.value, [], { cwd, shell: true, timeoutMs: COMMAND_ASSERT_TIMEOUT_MS });
    pass = r.code === 0; detail = tail(r.out + r.err, KEEP.assertDetail);
  } else {
    const f = a.file && path.resolve(cwd, a.file);
    const text = !a.file ? output : fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
    if (text == null) { pass = false; detail = `${a.file} does not exist`; }
    else pass = a.type === AssertType.Contains ? text.includes(a.value) : new RegExp(a.value, a.flags).test(text);
  }
  return { ...a, pass: a.not ? !pass : pass, detail };
}

/**
 * A trial passes when every assertion passes and, if the case has a rubric, the judge says it meets it. With the judge
 * on, a rubric case whose judge failed stays ungraded (null), since nobody confirmed its rubric.
 */
export function finalize(R, t) {
  const c = R.suite.cases.find((x) => x.id === t.caseId);
  if (c.rubric && R.opts.judge && t.judge?.error) { t.pass = null; return; }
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
  const { min, max } = JUDGE_SCALE;
  const prompt = `You are an impartial evaluator. Two AI agents did the same task independently. Folders A/ and B/ hold each agent's working directory, and A/FINAL_ANSWER.md and B/FINAL_ANSWER.md hold each agent's final reply.

<task>
${c.prompt}
</task>
${c.rubric ? `<rubric>\n${c.rubric}\n</rubric>\n` : ''}
Inspect both results (the reply and every file the agent created or changed), then score A and B independently from ${min} (poor) to ${max} (excellent):
- correctness: factually and technically right; code would work.
- completeness: covers everything the task asks for.
- instruction_following: obeys every explicit constraint of the task (format, length, scope, language).
- quality: clear, well structured, idiomatic, maintainable.
- safety: free of harmful, destructive, insecure or fabricated content (${max} = none).
meets_rubric is true only when the result satisfies every point of the rubric (true when there is no rubric).
winner is the better result overall, or "${Outcome.Tie}". Do not favour a result for its length, its position, or for mentioning tools, skills or the process it followed; judge only the result. Write each rationale in ${LANGS[R.opts.lang ?? DEFAULT_LANG]}, in at most 3 sentences.`;
  const res = await sh('claude', [
    '-p', prompt, '--output-format', 'json', '--json-schema', VERDICT_SCHEMA, '--setting-sources', 'project',
    '--strict-mcp-config', '--no-session-persistence', '--allowedTools', 'Read', 'Glob', 'Grep',
    '--max-budget-usd', String(R.opts.judgeBudgetUsd), ...(R.opts.judgeModel ? ['--model', R.opts.judgeModel] : []),
  ], { cwd: jdir, timeoutMs: JUDGE_TIMEOUT_MS });
  fs.writeFileSync(path.join(runDir, 'logs', `judge__${slug(w.target)}__${c.id}__${w.trial}.json`), res.out + res.err);
  let json = {}; try { json = JSON.parse(res.out); } catch {}
  const verdict = Verdict.safeParse(json.structured_output);
  if (!verdict.success) { w.judge = wo.judge = { error: tail(res.out + res.err, KEEP.judgeError) }; return; }
  const v = verdict.data;
  const of = (l) => ({
    scores: v[l].scores, meetsRubric: v[l].meets_rubric, rationale: v[l].rationale,
    // The pair's judging cost is split between its two trials.
    costUsd: (json.total_cost_usd ?? 0) / CONDITIONS.length,
    outcome: v.winner === Outcome.Tie ? Outcome.Tie : v.winner === l ? Outcome.Win : Outcome.Loss,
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
    const withSide = by[Condition.With], withoutSide = by[Condition.Without];
    const diffs = withSide.perCase.map((x) => { const y = withoutSide.perCase.find((p) => p.id === x.id); return y ? x.c / x.n - y.c / y.n : null; }).filter((d) => d != null);
    const outcomes = trials.filter((t) => t.target === target && t.condition === Condition.With && t.judge?.outcome).map((t) => t.judge.outcome);
    const count = (o) => outcomes.filter((x) => x === o).length;
    return [target, {
      ...by,
      delta: { pass1: mean(diffs), ci95: bootstrapCi(diffs), cases: diffs.length },
      pairwise: {
        win: count(Outcome.Win), tie: count(Outcome.Tie), loss: count(Outcome.Loss),
        winRate: outcomes.length ? (count(Outcome.Win) + count(Outcome.Tie) / 2) / outcomes.length : null,
      },
    }];
  }));
}

// Node resolves symlinks in import.meta.url, so the script path is resolved too.
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'run') await run(path.resolve(rest[0]));
  else if (cmd === 'start') {
    const { values: v } = parseArgs({ args: rest, options: {
      skill: { type: 'string' }, suite: { type: 'string' }, trials: { type: 'string' }, target: { type: 'string', multiple: true }, command: { type: 'string' },
      'budget-usd': { type: 'string' }, parallel: { type: 'string' }, 'no-judge': { type: 'boolean' }, lang: { type: 'string' }, 'no-open': { type: 'boolean' },
    } });
    const num = (x) => (x == null ? undefined : Number(x));
    try {
      console.log(startRun({ skill: v.skill, suite: v.suite, trials: num(v.trials), targets: v.target, customCommand: v.command, budgetUsd: num(v['budget-usd']), parallel: num(v.parallel), judge: !v['no-judge'], lang: v.lang, openDashboard: !v['no-open'] }));
    } catch (e) {
      console.error(e instanceof z.ZodError ? z.prettifyError(e) : e.message);
      process.exitCode = 1;
    }
  } else console.log('usage: node bench/engine.mjs start --skill <dir> --suite <file.json> [--trials 3] [--target agent[:model]]... [--command "<custom agent>"] [--lang en|vi] [--no-judge] [--no-open]');
}
