import assert from 'node:assert/strict';
import test from 'node:test';
import { AGENTS, parseTarget } from './agents.mjs';

const jsonl = (...xs) => xs.map((x) => JSON.stringify(x)).join('\n');

test('codex exec --json (sample events from the Codex docs)', () => {
  const p = AGENTS.codex.parse(jsonl(
    { type: 'thread.started', thread_id: 't' },
    { type: 'item.completed', item: { id: 'item_1', type: 'command_execution', command: 'bash -lc cat .agents/skills/x/SKILL.md', status: 'completed' } },
    { type: 'item.completed', item: { id: 'item_2', type: 'agent_message', text: 'Done.' } },
    { type: 'turn.completed', usage: { input_tokens: 24763, cached_input_tokens: 24448, output_tokens: 122 } },
  ));
  assert.equal(p.output, 'Done.');
  assert.equal(p.inputTokens, 24763);
  assert.equal(p.outputTokens, 122);
  assert.equal(p.uses[0].name, 'command_execution');
  assert.match(p.uses[0].input, /\.agents\/skills\/x\//);
  assert.equal(p.error, null);
});

test('opencode run --format json sums cost and tokens per step', () => {
  const p = AGENTS.opencode.parse(jsonl(
    { type: 'tool_use', part: { tool: 'skill', state: { input: { name: 'x' }, status: 'completed' } } },
    { type: 'text', part: { text: 'Hel' } }, { type: 'text', part: { text: 'lo' } },
    { type: 'step_finish', part: { cost: 0.01, tokens: { input: 10, output: 5, cache: { read: 100, write: 0 } } } },
    { type: 'step_finish', part: { cost: 0.02, tokens: { input: 20, output: 7, cache: { read: 0, write: 0 } } } },
  ));
  assert.equal(p.output, 'Hello');
  assert.equal(p.costUsd, 0.03);
  assert.equal(p.inputTokens, 130);
  assert.equal(p.turns, 2);
});

test('gemini stream-json and cursor tool_call', () => {
  const g = AGENTS.gemini.parse(jsonl(
    { type: 'tool_use', tool_name: 'activate_skill', tool_id: '1', parameters: { name: 'x' } },
    { type: 'message', role: 'assistant', content: 'Hi', delta: true },
    { type: 'result', status: 'success', stats: { input_tokens: 9, output_tokens: 3 } },
  ));
  assert.deepEqual([g.output, g.inputTokens, g.uses[0].name, g.error], ['Hi', 9, 'activate_skill', null]);
  const c = AGENTS.cursor.parse(jsonl(
    { type: 'tool_call', subtype: 'started', call_id: '1', tool_call: { readToolCall: { args: { path: '.agents/skills/x/SKILL.md' } } } },
    { type: 'result', subtype: 'success', is_error: false, result: 'ok' },
  ));
  assert.deepEqual([c.output, c.uses[0].name, c.uses[0].input.path], ['ok', 'readToolCall', '.agents/skills/x/SKILL.md']);
});

test('targets', () => {
  assert.deepEqual(parseTarget('custom:llama3:8b'), { agent: 'custom', model: 'llama3:8b', label: 'custom:llama3:8b' });
  assert.equal(parseTarget('codex').model, null);
  assert.throws(() => parseTarget('nope'));
});

const claudeStream = jsonl(
  { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: 'x' } }, { type: 'text', text: 'ok' }] } },
  { type: 'result', subtype: 'success', is_error: false, result: 'Done.', total_cost_usd: 0.04, num_turns: 3,
    usage: { input_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 5, output_tokens: 7 } },
);

test('claude stream-json: reply, cost, turns, tokens with cache, tool calls', () => {
  const p = AGENTS.claude.parse(claudeStream);
  assert.deepEqual([p.output, p.costUsd, p.turns, p.inputTokens, p.outputTokens, p.error], ['Done.', 0.04, 3, 115, 7, null]);
  assert.deepEqual(p.uses, [{ name: 'Skill', input: { skill: 'x' } }]);
  assert.equal(AGENTS.claude.parse(jsonl({ type: 'result', is_error: true, subtype: 'error_max_budget_usd' })).error, 'error_max_budget_usd');
});

test('qwen reads the same stream as claude', () => {
  assert.deepEqual(AGENTS.qwen.parse(claudeStream), AGENTS.claude.parse(claudeStream));
});

test('copilot and custom read the plain reply and report no tool calls', () => {
  for (const id of ['copilot', 'custom']) assert.deepEqual(AGENTS[id].parse('  Answer.\n'), { output: 'Answer.', uses: null });
});

test('custom runs its command line in the shell with the prompt in an environment variable', () => {
  const c = AGENTS.custom.command({ prompt: 'p "q"', model: 'm', customCommand: 'my-agent "$BENCH_PROMPT"' });
  assert.deepEqual(c, { cmd: 'my-agent "$BENCH_PROMPT"', args: [], shell: true, env: { BENCH_PROMPT: 'p "q"', BENCH_MODEL: 'm' } });
});
