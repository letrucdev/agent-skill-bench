# Skill Bench

A template that measures whether an agent skill (a folder with a `SKILL.md`) really makes AI agents better: the same
cases run with and without the skill, on one or more agents (Claude Code, Codex, Gemini CLI, OpenCode, Cursor,
Copilot, Qwen Code or any command), are scored against standard AI evaluation metrics, shown on a multilingual
dashboard (React + shadcn/ui), and can be operated by an AI agent over MCP.

```
bench/engine.mjs        runs the A/B, scores, summarises → runs/<id>/{run,status,results}.json; opens the dashboard when done
bench/agents.mjs        one adapter per agent CLI (+ agents.test.mjs)
bench/shared.mjs        enums, defaults, limits and number formatters shared by the engine, MCP and the dashboard
bench/platform.mjs      process handling that differs between Windows and macOS/Linux
bench/mcp.mjs           MCP server: skill_bench_catalog/start/status/list/cancel/delete/cleanup + prompt "skill-bench-assistant"
bench/agent-prompt.mjs  ready-made prompt for AI agents (en, vi), shared by the dashboard and MCP
bench/api.mjs           Vite plugin: API for runs/catalog/storage, cancel, delete, clean up, stop the server
bench/stats.mjs         pass@k, pass^k, bootstrap CI (+ stats.test.mjs)
src/                    dashboard (Vite, React 19, Tailwind v4, shadcn/ui, Geist); UI strings in src/i18n/strings.ts
examples/               sample changelog-entry skill and its suite
docs/decisions.md       decisions, recorded deviations and the sources they rest on
```

## Getting started

Runs on macOS, Linux and Windows. Requires Node 22.13+, the Claude Code CLI (`claude`, used as the judge) and the CLIs of the agents you want to compare,
logged in.

```bash
npm install
npm run dev        # http://localhost:5173
npm test
```

Three ways to run a benchmark:

1. **Ask an AI agent (easiest).** On the dashboard, open **Use with an AI agent**, copy the prompt (English or
   Vietnamese) and paste it into Claude Code, Codex, Gemini CLI, Cursor… The agent asks which skill to benchmark,
   which agents and models to compare, the report language, trials and budget; it reads the skill, writes the test
   cases, shows you the maximum cost, runs after you agree, then reports. Agents with MCP can use the server's
   `skill-bench-assistant` prompt directly.
2. **Dashboard form:** the **Run benchmark** button.
3. **Terminal:**
   ```bash
   npm run bench -- --skill examples/skills/changelog-entry \
     --suite examples/suites/changelog-entry/suite.json --trials 3 \
     --target claude:claude-sonnet-5-5 --target codex --lang en
   ```
   Options: `--target agent[:model]` (repeat to compare), `--command` (for the `custom` agent), `--trials` (1-10,
   default 3), `--budget-usd` (cap per session, default 2), `--parallel` (1-8, default 4), `--lang en|vi`,
   `--no-judge`, `--no-open`.

When a run finishes (started from an agent or the terminal), the engine opens the dashboard on its results page, in
the run's language; if the dashboard is not running, the engine starts it. Both `npm run dev` and the engine use
`SKILL_BENCH_PORT` (default 5173) and fail rather than move to another port, so the engine always finds the dashboard.
Runs started from the form do not open a new tab, since that page already updates itself.

## Managing runs

- **Stop the dashboard:** the power button in the header (or `POST /api/shutdown`). Only the dashboard server stops;
  running benchmarks are separate processes, so they keep going and start the dashboard again when they finish
  (unless run with `--no-open`).
- **Cancel a run:** the **Cancel run** button on a running run's page stops all of its agent sessions at once;
  finished trials are kept.
- **Delete a run:** the trash button on each row or on the run's page (a running run is cancelled first).
- **Delete history:** deletes every finished run; running runs are kept.
- **A run whose worker stopped** (crash, reboot) is marked failed once its heartbeat in `status.json` is 90 seconds
  old; its finished trials stay, and its recorded process id is never signalled again.
- **Clean temp files:** removes the agents' workspaces in `$TMPDIR/skill-bench` for runs that are no longer running;
  results, transcripts and scores in `runs/` stay. The "History and storage" bar shows the disk space in use.

Every delete asks for confirmation and cannot be undone.

## MCP

Open this folder in Claude Code: `.mcp.json` already declares the `skill-bench` server. For other agents, the
**Use with an AI agent** page has ready-made config for Claude Code, Codex, Gemini CLI, Cursor and generic JSON; the
server command is `node <folder>/bench/mcp.mjs`.

| Tool / prompt | Does |
|---|---|
| `skill_bench_catalog` | agents (installed or not), skills and suites found, report languages |
| `skill_bench_start` | starts a run: `skill`, `suite` or `cases`, `targets`, `trials`, `budget_usd`, `lang`, `open_dashboard`… |
| `skill_bench_status` | progress, metrics per target, failed trials, warnings, dashboard link |
| `skill_bench_list` | every run |
| `skill_bench_cancel` | cancels a running run (`run_id`) |
| `skill_bench_delete` | deletes one run (`run_id`) or every finished run (`all_finished`) |
| `skill_bench_cleanup` | removes temp workspaces; `dry_run` only reports disk usage |
| prompt `skill-bench-assistant` | the ready-made prompt above (`lang`) |

## Languages

The dashboard comes in English and Vietnamese (EN/VI switch, remembered; `?lang=vi` in the URL). A run's language
sets the language of the judge's rationales and of the dashboard it opens. Validation errors from the API are shown in
the dashboard's language. To add a language, add its code to `LANGS` in `bench/shared.mjs`, a dictionary to
`src/i18n/strings.ts` and a translated prompt to `bench/agent-prompt.mjs`.

## Agents

The "with skill" condition copies the skill into the folder where that agent discovers skills; agents whose skill
support is unconfirmed also get a skill index (name, description, path to SKILL.md) in `AGENTS.md`. The judge is
always Claude Code, so every agent is scored with the same yardstick.

| id | Runs | Skill | Reads |
|---|---|---|---|
| `claude` | `claude -p --output-format stream-json --permission-mode acceptEdits --allowedTools …` | `.claude/skills` | reply, tool calls, tokens, cost, turns |
| `codex` | `codex exec --json --sandbox workspace-write --ignore-user-config` | `.agents/skills` | reply, tool calls, tokens |
| `gemini` | `gemini -p --approval-mode=yolo --skip-trust -o stream-json` (`GEMINI_SANDBOX=false`) | `.agents/skills` | reply, tool calls, tokens |
| `opencode` | `opencode run --standalone --auto --format json` | `.agents/skills` | reply, tool calls, tokens, cost, turns |
| `cursor` | `cursor-agent -p --force --trust --output-format stream-json` | `.agents/skills` + `AGENTS.md` | reply, tool calls |
| `copilot` | `copilot -p --allow-all --no-ask-user -s` | `.agents/skills` | reply |
| `qwen` | `qwen -p --yolo -o stream-json` | `.agents/skills` | same as Claude Code |
| `custom` | any command line, run by the system shell; prompt in `$BENCH_PROMPT`, model in `$BENCH_MODEL` (`%BENCH_PROMPT%` in `cmd.exe` on Windows), stdout is the reply | `.agents/skills` + `AGENTS.md` | reply |

Flags follow each CLI's official docs as of December 2026; only `claude` and `custom` have been run end to end so far.
Unconfirmed: whether the Cursor CLI loads skills by itself (its docs moved to Grok Build), Copilot's JSON schema,
Qwen's token field names, and whether Gemini and Copilot load project skills when headless. Run one trial with each
new agent before trusting its numbers.

To add an agent, add an entry to `AGENTS` in `bench/agents.mjs` (`bin`, `command`, `skillDir` or `instructionFile`,
`globalSkillDirs`, `parse`) and a parse test in `agents.test.mjs`.

**Clean baseline:** many agents also load global skills (`~/.agents/skills`, `~/.gemini/skills`…). If the skill under
test is installed there, the "without skill" side has it too; the engine warns when it detects this, so move it away
for the run.

## Writing a suite

```json
{
  "name": "my-skill",
  "tools": ["Read", "Write", "Edit", "Skill", "Bash(npm:*)"],
  "cases": [
    {
      "id": "case-1",
      "prompt": "The task for the agent, written the way a real user would ask",
      "files": "fixtures/case-1",
      "assert": [
        { "type": "regex", "file": "out.md", "value": "^# Title", "flags": "m" },
        { "type": "contains", "value": "TODO", "not": true },
        { "type": "command", "value": "npm test" }
      ],
      "rubric": "This case's own pass criteria, for the LLM judge"
    }
  ]
}
```

- `assert`: `contains` / `regex` on the final reply or on `file` (a relative path inside the workspace); `command`
  runs a command line in the system shell (`sh`, or `cmd.exe` on Windows) in the workspace and passes on exit 0.
  `not` inverts the result. Each case needs at least one assert or a rubric. Invalid regexes and files outside the
  workspace are refused when the run starts.
- `files`: fixture folder copied into the workspace (relative to the suite file). Put your own suites in `suites/`.
- `tools`: Claude Code's `--allowedTools`; other agents use their own auto-approve mode inside the temp workspace.
- Include control cases where the skill should *not* change the outcome.

A trial **passes** when it has no error, every assert passes and (with a rubric and the judge on) the judge confirms
the rubric is met. If the judge fails for such a trial, the trial is left ungraded rather than passed.

## Evaluation standards

| Group | Metric | Source |
|---|---|---|
| Success | pass@1, pass@k | Chen et al. 2021 (HumanEval) |
| Reliability | pass^k: all k trials pass | Yao et al. 2024 (τ-bench) |
| Quality | LLM judge 1–10: correctness, completeness, instruction following, quality, safety; rubric met | HELM (multi-metric), G-Eval |
| Pairwise | win rate, blind judge, randomised A/B positions | Zheng et al. 2023 (MT-Bench, Chatbot Arena) |
| Significance | Δ pass@1 paired by case, bootstrap 95% CI | standard eval practice |
| Agent efficiency | cost, input/output tokens, turns, time, tool calls, errors | SWE-bench, τ-bench |
| Skill-specific | skill trigger rate | Anthropic skill-creator evals |

Controls: same prompt, agent, model and budget; each trial is a fresh session in its own temp folder
(`$TMPDIR/skill-bench`), so the repo's `CLAUDE.md`/`AGENTS.md` never leak in. A snapshot of the skill is kept in
`runs/<id>/skill`.

## Caveats

- Every run spends real API money: at most `cases × trials × targets × 2 × budget`, plus judging. Only Claude Code and
  OpenCode have a per-session spending cap; other agents stop at the timeout (20 minutes).
- Agents run in auto-approve mode inside a temp folder, and `command` asserts run shell commands: only use suites you
  trust.
- A wide CI, or one that contains 0, is not conclusive yet: add cases first, then trials.
- Comparing *across* agents is never perfectly fair (their tool permissions differ); with vs without the skill *on
  the same agent* is the main measurement.
- `POST /api/runs` only accepts same-origin requests; do not expose the dashboard to the network (`--host`).
- Windows support has not been run on a Windows machine yet. There, prompts travel as command-line arguments, and
  `cmd.exe` caps a command line at 8191 characters, which a very long case prompt can exceed for agents installed as
  `.cmd` shims.
