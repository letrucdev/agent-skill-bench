// Agent adapters: how to run each agent CLI headlessly in a workspace, where it discovers skills, and how to read
// its output. Add an agent by adding an entry; `custom` runs any command line.
//   command(o) -> { cmd, args, env? }   o = { prompt, model, budgetUsd, tools, customCommand }
//   skillDir         project folder the agent discovers SKILL.md skills in (the "with" condition copies the skill there)
//   instructionFile  set when native skill loading is absent or unconfirmed: a skill index is appended to it
//   globalSkillDirs  user-level skill folders the agent also loads: a copy of the skill there leaks into the baseline
//   parse(stdout) -> { output, error, costUsd, inputTokens, outputTokens, turns, uses: [{ name, input }] | null }
// Flags follow each CLI's docs as of 2026-12; see README for what is unconfirmed.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const lines = (out) => out.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const home = (...p) => path.join(os.homedir(), ...p);
const sum = (xs) => (xs.length ? xs.reduce((a, b) => a + (b ?? 0), 0) : null);

// Claude Code's stream-json; Qwen Code emits the same shape.
function claudeStyle(out) {
  const ev = lines(out);
  const r = ev.findLast((e) => e.type === 'result') ?? {};
  const u = r.usage ?? {};
  return {
    output: String(r.result ?? ''), error: r.is_error ? r.subtype ?? 'error' : null, costUsd: r.total_cost_usd ?? null,
    inputTokens: r.usage ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : null,
    outputTokens: u.output_tokens ?? null, turns: r.num_turns ?? null,
    uses: ev.filter((e) => e.type === 'assistant').flatMap((e) => e.message?.content ?? []).filter((x) => x.type === 'tool_use').map((x) => ({ name: x.name, input: x.input })),
  };
}

export const AGENTS = {
  claude: {
    label: 'Claude Code', bin: 'claude', skillDir: '.claude/skills', globalSkillDirs: [], // --setting-sources project hides user skills
    command: ({ prompt, model, budgetUsd, tools }) => ({
      cmd: 'claude',
      args: ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--setting-sources', 'project', '--strict-mcp-config',
        '--no-session-persistence', '--permission-mode', 'acceptEdits', '--allowedTools', ...tools,
        '--max-budget-usd', String(budgetUsd), ...(model ? ['--model', model] : [])],
    }),
    parse: claudeStyle,
  },
  codex: {
    label: 'OpenAI Codex CLI', bin: 'codex', skillDir: '.agents/skills', globalSkillDirs: [home('.agents/skills')],
    command: ({ prompt, model }) => ({
      cmd: 'codex',
      args: ['exec', '--json', '--sandbox', 'workspace-write', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', ...(model ? ['-m', model] : []), prompt],
    }),
    parse(out) {
      const ev = lines(out);
      const items = ev.filter((e) => e.type === 'item.completed').map((e) => e.item ?? {});
      const usage = ev.filter((e) => e.type === 'turn.completed').map((e) => e.usage ?? {});
      const failed = ev.findLast((e) => e.type === 'turn.failed' || e.type === 'error');
      return {
        output: items.findLast((i) => i.type === 'agent_message')?.text ?? '',
        error: failed ? String(failed.error?.message ?? failed.message ?? 'error') : null,
        costUsd: null, inputTokens: sum(usage.map((u) => u.input_tokens)), outputTokens: sum(usage.map((u) => u.output_tokens)),
        turns: usage.length || null,
        uses: items.filter((i) => ['command_execution', 'file_change', 'mcp_tool_call', 'web_search'].includes(i.type))
          .map((i) => ({ name: i.type === 'mcp_tool_call' ? i.tool : i.type, input: i.command ?? i.changes ?? i.arguments ?? i.query })),
      };
    },
  },
  gemini: {
    label: 'Gemini CLI', bin: 'gemini', skillDir: '.agents/skills', globalSkillDirs: [home('.gemini/skills'), home('.agents/skills')],
    command: ({ prompt, model }) => ({
      cmd: 'gemini',
      args: ['-p', prompt, '--approval-mode=yolo', '--skip-trust', '--output-format', 'stream-json', ...(model ? ['-m', model] : [])],
      // YOLO turns on Docker sandboxing by default; the workspace is already a throwaway temp folder.
      env: { GEMINI_SANDBOX: 'false' },
    }),
    parse(out) {
      const ev = lines(out);
      const r = ev.findLast((e) => e.type === 'result') ?? {};
      const err = r.error ?? ev.findLast((e) => e.type === 'error' && e.severity !== 'warning');
      return {
        output: ev.filter((e) => e.type === 'message' && e.role === 'assistant').map((e) => e.content ?? '').join(''),
        error: r.status && r.status !== 'success' ? String(err?.message ?? r.status) : null,
        costUsd: null, inputTokens: r.stats?.input_tokens ?? null, outputTokens: r.stats?.output_tokens ?? null, turns: null,
        uses: ev.filter((e) => e.type === 'tool_use').map((e) => ({ name: e.tool_name, input: e.parameters })),
      };
    },
  },
  opencode: {
    label: 'OpenCode', bin: 'opencode', skillDir: '.agents/skills',
    globalSkillDirs: [home('.config/opencode/skills'), home('.agents/skills')],
    command: ({ prompt, model }) => ({
      cmd: 'opencode',
      args: ['run', '--standalone', '--auto', '--format', 'json', ...(model ? ['-m', model] : []), prompt],
      env: { OPENCODE_DISABLE_CLAUDE_CODE: '1' }, // else it also loads ~/.claude/skills and CLAUDE.md
    }),
    parse(out) {
      const ev = lines(out);
      const steps = ev.filter((e) => e.type === 'step_finish').map((e) => e.part ?? {});
      const err = ev.findLast((e) => e.type === 'error');
      return {
        output: ev.filter((e) => e.type === 'text').map((e) => e.part?.text ?? '').join(''),
        error: err ? String(err.error?.message ?? 'error') : null,
        costUsd: sum(steps.map((s) => s.cost)),
        inputTokens: sum(steps.map((s) => (s.tokens?.input ?? 0) + (s.tokens?.cache?.read ?? 0) + (s.tokens?.cache?.write ?? 0))),
        outputTokens: sum(steps.map((s) => s.tokens?.output)), turns: steps.length || null,
        uses: ev.filter((e) => e.type === 'tool_use').map((e) => ({ name: e.part?.tool, input: e.part?.state?.input })),
      };
    },
  },
  cursor: {
    // shortcut: native skill loading by the CLI is unconfirmed, so the AGENTS.md index is added too; drop it once confirmed.
    label: 'Cursor CLI', bin: 'cursor-agent', skillDir: '.agents/skills', instructionFile: 'AGENTS.md',
    globalSkillDirs: [home('.cursor/skills'), home('.agents/skills'), home('.claude/skills')],
    command: ({ prompt, model }) => ({
      cmd: 'cursor-agent',
      args: ['-p', prompt, '--force', '--trust', '--output-format', 'stream-json', ...(model ? ['--model', model] : [])],
    }),
    parse(out) {
      const ev = lines(out);
      const r = ev.findLast((e) => e.type === 'result') ?? {};
      return {
        output: String(r.result ?? ''), error: r.is_error ? r.subtype ?? 'error' : null, costUsd: null, inputTokens: null, outputTokens: null, turns: null,
        uses: ev.filter((e) => e.type === 'tool_call' && e.subtype === 'started').map((e) => {
          const [name, call] = Object.entries(e.tool_call ?? {})[0] ?? ['?', {}];
          return { name, input: call?.args };
        }),
      };
    },
  },
  copilot: {
    // Its JSON event schema is undocumented, so read the plain reply (-s); tool calls, tokens and cost stay unknown.
    label: 'GitHub Copilot CLI', bin: 'copilot', skillDir: '.agents/skills', globalSkillDirs: [home('.copilot/skills'), home('.agents/skills')],
    command: ({ prompt, model }) => ({
      cmd: 'copilot',
      args: ['-p', prompt, '--allow-all', '--no-ask-user', '-s', ...(model ? [`--model=${model}`] : [])],
      env: { COPILOT_ALLOW_ALL: 'true' }, // also trusts the workspace, which is what loads its skills
    }),
    parse: (out) => ({ output: out.trim(), uses: null }),
  },
  qwen: {
    label: 'Qwen Code', bin: 'qwen', skillDir: '.agents/skills', globalSkillDirs: [home('.qwen/skills'), home('.agents/skills')],
    command: ({ prompt, model }) => ({ cmd: 'qwen', args: ['-p', prompt, '--yolo', '-o', 'stream-json', ...(model ? ['-m', model] : [])] }),
    parse: claudeStyle,
  },
  custom: {
    label: 'Custom command', bin: 'sh', skillDir: '.agents/skills', instructionFile: 'AGENTS.md', globalSkillDirs: [],
    // The prompt travels in an environment variable, never spliced into the shell line.
    command: ({ prompt, model, customCommand }) => {
      if (!customCommand) throw new Error('the custom agent needs a command, e.g. my-agent --prompt "$BENCH_PROMPT"');
      return { cmd: 'sh', args: ['-c', customCommand], env: { BENCH_PROMPT: prompt, BENCH_MODEL: model ?? '' } };
    },
    parse: (out) => ({ output: out.trim(), uses: null }),
  },
};

const has = (bin) => { try { execFileSync('which', [bin], { stdio: 'ignore' }); return true; } catch { return false; } };

/** Adapters with whether their binary is on PATH. */
export const listAgents = () => Object.entries(AGENTS).map(([id, a]) => ({ id, label: a.label, bin: a.bin, available: has(a.bin), nativeSkills: !a.instructionFile }));

/** "agent" or "agent:model" (split at the first colon, so "custom:llama3:8b" keeps the model's own colon). */
export function parseTarget(s) {
  const i = s.indexOf(':');
  const agent = i < 0 ? s : s.slice(0, i), model = i < 0 ? null : s.slice(i + 1) || null;
  if (!AGENTS[agent]) throw new Error(`unknown agent "${agent}"; known: ${Object.keys(AGENTS).join(', ')}`);
  return { agent, model, label: s };
}
