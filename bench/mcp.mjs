// MCP server (stdio): lets an agent benchmark any skill, with versus without it, and read the results.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { agentPrompt } from './agent-prompt.mjs';
import { listAgents } from './agents.mjs';
import { cancelRun, Case, catalog, cleanup, deleteFinishedRuns, deleteRun, DIMENSIONS, LANGS, listRuns, loadRun, ROOT, startRun, storage } from './engine.mjs';

const text = (s) => ({ content: [{ type: 'text', text: s }] });
const pct = (x) => (x == null ? '—' : `${(x * 100).toFixed(0)}%`);
const f = (x, d = 1) => (x == null ? '—' : Number(x).toFixed(d));

function report(id) {
  const r = loadRun(id);
  const s = r.status;
  const lines = [`run ${id}: skill ${r.skill.name}, suite ${r.suite.name} (${r.suite.cases.length} cases × ${r.opts.trials} trials × ${r.opts.targets.join(', ')}), ${s.phase} ${s.progress?.done}/${s.progress?.total}${s.error ? `\nerror: ${s.error.split('\n')[0]}` : ''}`, ...(s.warnings ?? []).map((w) => `warning: ${w}`)];
  for (const [target, m] of Object.entries(r.summary ?? {})) {
    const side = (c) => `pass@1 ${pct(m[c].pass1)}, pass@k ${pct(m[c].passAtK)}, pass^k ${pct(m[c].passHatK)}, asserts ${pct(m[c].assertRate)}, judge ${m[c].judge ? DIMENSIONS.map((d) => `${d} ${f(m[c].judge[d])}`).join(' ') : '—'}, cost $${f(m[c].costUsd, 3)}, tokens ${f(m[c].inputTokens, 0)}/${f(m[c].outputTokens, 0)}, turns ${f(m[c].turns)}, errors ${m[c].errors}`;
    lines.push(`target ${target}`,
      `  with skill:    ${side('with')}, skill triggered ${m.with.triggerRate == null ? 'unknown (agent hides tool calls)' : pct(m.with.triggerRate)}`,
      `  without skill: ${side('without')}`,
      `  Δ pass@1 ${m.delta.pass1 == null ? '—' : `${(m.delta.pass1 * 100).toFixed(0)} pts`}${m.delta.ci95 ? ` (95% CI ${m.delta.ci95.map((x) => (x * 100).toFixed(0)).join('…')})` : ''}, judge win rate ${pct(m.pairwise.winRate)} (${m.pairwise.win}W/${m.pairwise.tie}T/${m.pairwise.loss}L)`);
    for (const t of (r.trials ?? []).filter((x) => x.target === target && (x.error || x.pass === false)).slice(0, 8)) {
      lines.push(`  ✗ ${t.caseId} ${t.condition}#${t.trial}: ${t.error ?? (t.asserts.filter((a) => !a.pass).map((a) => `${a.type} ${a.value}`).join('; ') || 'rubric not met')}`);
    }
  }
  lines.push(s.dashboard ? `dashboard (opened in the browser): ${s.dashboard}` : `dashboard: opens by itself when the run is done${r.opts.openDashboard ? '' : ' (disabled for this run)'}`);
  return lines.join('\n');
}

const server = new McpServer({ name: 'skill-bench', version: '1.0.0' });

server.registerTool('skill_bench_start', {
  title: 'Benchmark a skill (with vs without)',
  description: `A/B benchmark of one agent skill (a folder with SKILL.md). Each case runs \`trials\` times per target (agent CLI + model) in two fresh headless sessions, one with the skill installed where that agent discovers skills and one without. Agents: ${listAgents().map((a) => `${a.id}${a.available ? '' : ' (not installed)'}`).join(', ')}. Graded by deterministic assertions (contains / regex / command on the final reply or a file), a blind position-randomised LLM judge (scores ${DIMENSIONS.join(', ')}; pairwise win/tie/loss; case rubric pass), and efficiency (cost, tokens, turns, time, tool calls). Reports pass@1, pass@k, pass^k, Δpass@1 with bootstrap 95% CI, judge win rate and skill trigger rate. To benchmark a skill the user names, write 5-20 realistic cases that need the skill, each with checkable asserts or a rubric, and include cases where the skill should not change the outcome. Runs in the background and spends real API money (up to cases × trials × targets × 2 × budget_usd, plus the judge); poll skill_bench_status.`,
  inputSchema: {
    skill: z.string().describe('Absolute path of the skill folder (contains SKILL.md).'),
    suite: z.string().optional().describe('Absolute path of a suite JSON file ({name, cases:[{id, prompt, files?, assert?, rubric?}], tools?}). Give this or cases.'),
    cases: z.array(Case).optional().describe('Inline cases, instead of a suite file.'),
    targets: z.array(z.string()).optional().describe('Agents to compare as "agent" or "agent:model", e.g. ["claude:claude-sonnet-5-5", "claude:claude-opus-5-5", "codex"]; default ["claude"].'),
    custom_command: z.string().optional().describe('Shell command for the "custom" agent; the prompt is in $BENCH_PROMPT and the model in $BENCH_MODEL, stdout is the final reply. Example: my-agent run --yes "$BENCH_PROMPT"'),
    trials: z.number().int().min(1).max(10).optional().describe('Trials per case and condition (default 3; pass^k needs ≥ 2).'),
    budget_usd: z.number().positive().optional().describe('Spending cap per agent session (default 2).'),
    judge: z.boolean().optional().describe('Run the blind LLM judge (default true).'),
    judge_model: z.string().optional(),
    parallel: z.number().int().min(1).max(8).optional().describe('Sessions at the same time (default 4).'),
    lang: z.enum(Object.keys(LANGS)).optional().describe('Language of the judge rationales and of the dashboard; use the user\'s language.'),
    open_dashboard: z.boolean().optional().describe('Open the results dashboard in the user\'s browser when the run finishes (default true).'),
  },
}, async (a) => {
  try {
    const { id, total, warnings } = startRun({ skill: a.skill, suite: a.suite, cases: a.cases, targets: a.targets, customCommand: a.custom_command, trials: a.trials, budgetUsd: a.budget_usd, judge: a.judge, judgeModel: a.judge_model, parallel: a.parallel, lang: a.lang, openDashboard: a.open_dashboard });
    return text(`Started run ${id} (${total} agent sessions). Poll skill_bench_status with run_id "${id}"; the dashboard opens when it finishes.${warnings.map((w) => `\nwarning: ${w}`).join('')}`);
  } catch (e) { return text(`Not started: ${e.message}`); }
});

server.registerTool('skill_bench_status', {
  title: 'Skill benchmark status and results',
  description: 'Progress of a run and, as trials finish, its metrics per target: with vs without skill, deltas, judge scores and failed trials. Defaults to the latest run.',
  inputSchema: { run_id: z.string().optional() },
}, async ({ run_id }) => {
  const id = run_id ?? listRuns().at(-1);
  return text(id && loadRun(id) ? report(id) : id ? `Unknown run ${id}.` : 'No runs yet.');
});

server.registerTool('skill_bench_list', {
  title: 'List skill benchmark runs',
  description: 'Every run, oldest first: id, skill, suite, phase and headline Δpass@1 per target.',
  inputSchema: {},
}, async () => text(listRuns().map((id) => {
  const r = loadRun(id);
  const d = Object.entries(r.summary ?? {}).map(([t, s]) => `${t} Δpass@1 ${s.delta.pass1 == null ? '—' : (s.delta.pass1 * 100).toFixed(0) + ' pts'}`).join(', ');
  return `${id}  ${r.skill.name} / ${r.suite.name}  ${r.status.phase}  ${d}`;
}).join('\n') || 'No runs yet.'));

server.registerTool('skill_bench_catalog', {
  title: 'What can be benchmarked',
  description: 'Agents (installed or not), skills found in examples/, ~/.claude/skills and ~/.agents/skills, suite files, and report languages. Call it before asking the user which skill and agents to benchmark.',
  inputSchema: {},
}, async () => text(JSON.stringify(catalog(), null, 2)));

const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;
const usage = () => { const s = storage(); return `${s.runs} runs, results ${mb(s.runsBytes)} in ${ROOT}/runs, temp workspaces ${mb(s.tempBytes)} in ${s.tempDir}`; };
const known = (id) => (loadRun(id) ? null : text(`Unknown run ${id}. Known: ${listRuns().join(', ') || 'none'}.`));

server.registerTool('skill_bench_cancel', {
  title: 'Cancel a running benchmark',
  description: 'Stops a running run and every agent session it started; trials that already finished stay in its results. Ask the user before cancelling.',
  inputSchema: { run_id: z.string() },
  annotations: { destructiveHint: true, idempotentHint: true },
}, async ({ run_id }) => known(run_id) ?? text(await cancelRun(run_id) ? `Cancelled ${run_id}.` : `${run_id} had already finished (${loadRun(run_id).status.phase}).`));

server.registerTool('skill_bench_delete', {
  title: 'Delete benchmark history',
  description: 'Deletes one run (run_id), cancelling it first if it is running, or every finished run (all_finished: true). Results, transcripts and temp files are removed for good: tell the user exactly what will be deleted and get their OK first.',
  inputSchema: {
    run_id: z.string().optional().describe('Run to delete.'),
    all_finished: z.boolean().optional().describe('Delete every finished run instead; running runs are kept.'),
  },
  annotations: { destructiveHint: true, idempotentHint: true },
}, async ({ run_id, all_finished }) => {
  if (!!run_id === !!all_finished) return text('Give either run_id or all_finished: true.');
  if (run_id) return known(run_id) ?? (await deleteRun(run_id), text(`Deleted ${run_id}. Now: ${usage()}.`));
  const r = await deleteFinishedRuns();
  return text(`Deleted ${r.deleted} finished runs; ${r.kept} running kept. Now: ${usage()}.`);
});

server.registerTool('skill_bench_cleanup', {
  title: 'Clean up temp files',
  description: 'Removes the agents\' temp workspaces of every run that is not running; results, transcripts and scores stay. Call with dry_run: true first to tell the user how much space is used.',
  inputSchema: { dry_run: z.boolean().optional().describe('Only report disk usage, delete nothing.') },
  annotations: { destructiveHint: true, idempotentHint: true },
}, async ({ dry_run }) => {
  if (dry_run) return text(`Disk usage: ${usage()}.`);
  const r = cleanup();
  return text(`Removed ${r.removed} temp workspace folders, freed ${mb(r.freedBytes)}. Now: ${usage()}.`);
});

server.registerPrompt('skill-bench-assistant', {
  title: 'Skill Bench assistant',
  description: 'Guides the user through choosing a skill, agents and language, writes the test cases, runs the benchmark and reports.',
  argsSchema: { lang: z.enum(Object.keys(LANGS)).optional().describe('Language to talk in') },
}, ({ lang }) => ({ messages: [{ role: 'user', content: { type: 'text', text: agentPrompt(lang ?? 'en', ROOT) } }] }));

await server.connect(new StdioServerTransport());
