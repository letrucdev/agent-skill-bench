import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { cancelRun, finalize, listRuns, loadRun, readSkill, ROOT, RunOptions, RUNS, startRun, Suite, summarize, zodLocale } from './engine.mjs';
import { BenchError, ErrorCode, Phase, RUN_DEFAULTS } from './shared.mjs';

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), name));
const issueCodes = (r) => r.error.issues.map((i) => i.params?.code ?? i.code);

test('finalize: a rubric case whose judge failed is ungraded, not passed', () => {
  const R = { opts: { judge: true }, suite: { cases: [{ id: 'c', rubric: 'r' }] } };
  const trial = (judge) => ({ caseId: 'c', error: null, asserts: [{ pass: true }], judge });
  const cases = [
    [trial({ error: 'over budget' }), null],
    [trial({ meetsRubric: false }), false],
    [trial({ meetsRubric: true }), true],
    [trial(undefined), true], // before the judge ran: asserts only, for now
  ];
  for (const [t, expected] of cases) { finalize(R, t); assert.equal(t.pass, expected); }
  const noJudge = trial({ error: 'x' });
  finalize({ ...R, opts: { judge: false } }, noJudge);
  assert.equal(noJudge.pass, true);
});

test('summarize: Δpass@1 paired by case and judge win rate', () => {
  const R = { opts: { targets: ['claude'] }, suite: { cases: [{ id: 'a' }, { id: 'b' }] } };
  const t = (caseId, condition, pass, outcome) => ({ target: 'claude', caseId, condition, pass, asserts: [], metrics: {}, judge: outcome && { outcome } });
  const s = summarize(R, [
    t('a', 'with', true, 'win'), t('a', 'without', false, 'loss'),
    t('b', 'with', true, 'tie'), t('b', 'without', true, 'tie'),
  ]).claude;
  assert.equal(s.delta.pass1, 0.5);
  assert.deepEqual(s.pairwise, { win: 1, tie: 1, loss: 0, winRate: 0.75 });
});

test('suite: bad regexes and files outside the workspace are refused when parsed', () => {
  const suite = (asserts) => Suite.safeParse({ cases: [{ id: 'c', prompt: 'p', assert: asserts }] });
  assert.deepEqual(issueCodes(suite([{ type: 'regex', value: '(' }])), [ErrorCode.InvalidRegex]);
  assert.deepEqual(issueCodes(suite([{ type: 'regex', value: 'a', flags: 'zz' }])), [ErrorCode.InvalidRegex]);
  for (const file of ['../x', 'a/../../x', path.resolve('/etc/passwd')]) {
    assert.deepEqual(issueCodes(suite([{ type: 'contains', value: 'x', file }])), [ErrorCode.FileOutsideWorkspace], file);
  }
  assert.ok(suite([{ type: 'contains', value: 'x', file: 'out/a.md' }, { type: 'regex', value: '^#', flags: 'm' }]).success);
  assert.deepEqual(issueCodes(suite([])), [ErrorCode.CaseNeedsCheck]);
});

test('run options: one schema checks ranges, types and defaults', () => {
  const ok = RunOptions.parse({ skill: 's', suite: 'x.json' });
  assert.deepEqual([ok.trials, ok.budgetUsd, ok.parallel, ok.targets], [RUN_DEFAULTS.trials, RUN_DEFAULTS.budgetUsd, RUN_DEFAULTS.parallel, ['claude']]);
  for (const bad of [{ trials: Number('abc') }, { trials: 0 }, { trials: 1.5 }, { parallel: 0 }, { budgetUsd: '2' }]) {
    assert.equal(RunOptions.safeParse({ skill: 's', suite: 'x.json', ...bad }).success, false, JSON.stringify(bad));
  }
  assert.deepEqual(issueCodes(RunOptions.safeParse({ skill: 's' })), [ErrorCode.SuiteOrCases]);
  const vi = RunOptions.safeParse({ skill: 's', suite: 'x.json', trials: 0 }, zodLocale('vi'));
  assert.match(vi.error.issues[0].message, /Quá nhỏ/);
});

test('startRun refuses invalid input before writing a run', () => {
  const before = listRuns().length;
  assert.throws(() => startRun({ skill: path.join(ROOT, 'examples/skills/changelog-entry'), suite: 'x.json', parallel: 0 }));
  assert.throws(() => startRun({ skill: tmp('no-skill-'), suite: 'x.json' }), (e) => e instanceof BenchError && e.code === ErrorCode.NoSkillMd);
  assert.equal(listRuns().length, before);
});

test('readSkill parses YAML frontmatter, including folded descriptions', () => {
  const dir = tmp('skill-');
  fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: my skill\ndescription: >-\n  Writes things.\n  Use when asked.\n---\n\nname: not this\n');
  assert.deepEqual(readSkill(dir), { name: 'my_skill', description: 'Writes things. Use when asked.', source: dir });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: [unclosed\n---\n');
  assert.throws(() => readSkill(dir), (e) => e instanceof BenchError && e.code === ErrorCode.InvalidSkillMd);
});

test('a run whose worker went silent is settled as failed and its PID is never signalled', async (t) => {
  const id = `test-stale-${process.pid}`;
  const dir = path.join(RUNS, id);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ id, skill: { name: 's' }, suite: { name: 'x', cases: [] }, opts: {} }));
  // This test's own PID stands for an unrelated process that reused the dead worker's PID after a reboot.
  fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ phase: Phase.Running, done: false, pid: process.pid, updated: '2020-01-01T00:00:00.000Z' }));
  const r = loadRun(id);
  assert.deepEqual([r.status.phase, r.status.done], [Phase.Failed, true]);
  assert.equal(await cancelRun(id), false);
});

test('the engine runs from a folder whose path has a space', () => {
  const root = path.join(tmp('skill bench-'), 'my repo');
  fs.mkdirSync(path.join(root, 'bench'), { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'bench')).filter((f) => f.endsWith('.mjs') && !f.includes('.test.'))) {
    fs.copyFileSync(path.join(ROOT, 'bench', f), path.join(root, 'bench', f));
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(root, 'node_modules'), 'junction');
  assert.match(execFileSync(process.execPath, [path.join(root, 'bench', 'engine.mjs')], { encoding: 'utf8' }), /^usage: /);
});
