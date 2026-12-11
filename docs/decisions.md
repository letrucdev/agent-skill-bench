# Decisions

Decisions and recorded deviations for Skill Bench. Newest first. Each entry says what was decided, why, and its
sources.

## 2026-12-11: fixes from the research-first audit (branch `fix/audit-findings`)

### Problem

The audit of the whole project found 35 must-fix items. The worst ones:

- In a folder whose path has a space, the engine's "run directly" check fails, so every run stays queued.
- A trial passes without the judge confirming its rubric when the judge fails.
- A worker that died leaves its run "running" forever, and cancelling it can signal an unrelated process that
  reused its PID.

### Decisions taken with the user

| Question | Decision |
|---|---|
| Run defaults | 3 trials, $2 per session, everywhere (engine, form, MCP, agent prompt), from `bench/shared.mjs`. |
| Translate errors | Validation errors only: an `ErrorCode` enum mapped to dashboard strings. zod's own messages use zod's locale for the page language. Unexpected errors stay raw. |
| Platforms | Add Windows support (see below). |
| SKILL.md frontmatter | Parse it with the `yaml` package. |
| Cases an agent writes | 6-15 (the agent prompt's range); the MCP tool description used 5-20. Recommended answer taken, as one constant. |

### Options and choices

| Concern | Choice | Source |
|---|---|---|
| Entry-point check | `pathToFileURL(process.argv[1]).href` (handles spaces and Windows drive letters) | https://nodejs.org/api/url.html#urlpathtofileurlpath-options |
| YAML frontmatter | `yaml` 2.9.1 (`parse`), new dependency approved by the user | https://eemeli.org/yaml/ |
| Judge JSON Schema | zod 4.6.7 `z.toJSONSchema(Verdict)`, output checked with `Verdict.safeParse` | https://zod.dev/json-schema, `node_modules/zod/v4/core/to-json-schema.d.ts` |
| Validation messages | `z.prettifyError` (API, MCP) and `z.locales.vi()` / `en()` as the per-parse error map | https://zod.dev/error-formatting, https://zod.dev/error-customization |
| Numbers, %, $, bytes, seconds | `Intl.NumberFormat` styles `percent`, `currency`, `unit` (byte, kilobyte, megabyte, gigabyte, second) | https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat, https://tc39.es/ecma402/#table-sanctioned-single-unit-identifiers |
| Plurals | `Intl.PluralRules` in the dashboard's `t()` (one/other forms per key) | https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/PluralRules |
| Run ids | sortable timestamp + skill + a `crypto.randomUUID()` prefix | https://nodejs.org/api/crypto.html#cryptorandomuuidoptions |
| Spawning agent CLIs on Windows | `cross-spawn` 8.0.0: resolves `.cmd` shims (PATHEXT) and escapes arguments for the MSVCRT convention. Node's `spawn` refuses `.cmd` files without `shell: true` since the CVE-2024-27980 fix, and `shell: true` does not escape. | https://github.com/moxystudio/node-cross-spawn, https://nodejs.org/api/child_process.html#spawning-bat-and-cmd-files-on-windows |
| Shell commands (`command` asserts, the custom agent) | Node `spawn(command, { shell: true })`: `/bin/sh` on POSIX, `cmd.exe` on Windows | https://nodejs.org/api/child_process.html#shell-requirements |
| Stopping a process tree | POSIX: kill the process group (`process.kill(-pid)`); Windows: `taskkill /pid <pid> /T /F`, because Windows has no process groups and `process.kill` there terminates without running signal handlers | https://nodejs.org/api/process.html#signal-events, https://learn.microsoft.com/windows-server/administration/windows-commands/taskkill |
| Finding a CLI on PATH | `which` (POSIX) / `where` (Windows) | https://learn.microsoft.com/windows-server/administration/windows-commands/where |
| Worker liveness | heartbeat in `status.json` every 30 s; a run whose worker is gone or silent for 90 s is settled as failed, and is never signalled | own design; no library covers it |
| Dashboard port | the `bench-api` Vite plugin's `config` hook sets `server.port` / `preview.port` from `SKILL_BENCH_PORT` | https://vite.dev/guide/api-plugin#config |
| Error responses | 413 body too large, 415 wrong content type, 400 validation, 404 unknown run, 500 anything else | https://www.rfc-editor.org/rfc/rfc9110#name-status-codes |
| Keyboard access to table rows | a real link (run id) and a real button (case toggle) | https://www.w3.org/WAI/WCAG21/Understanding/keyboard.html |

### What changes

- New `bench/shared.mjs` (browser-safe): enums (condition, phase, outcome, assert type, error code), dimensions, judge
  scale, report languages, run defaults and limits, suite size, locale-aware formatters, `BenchError`.
- New `bench/platform.mjs`: the Windows/POSIX differences in one place.
- `bench/engine.mjs`: `RunOptions` zod schema (the single validation of run options), assert checks in the suite
  schema, typed targets, finalize rule for a failed judge, heartbeat and liveness, YAML, zod verdict.
- `bench/api.mjs`, `bench/mcp.mjs`, `bench/agents.mjs`, `bench/agent-prompt.mjs`: use the above.
- Dashboard: `src/i18n/` (strings, context, provider), `src/hooks/usePoll.ts`, `src/lib/api.ts`,
  `src/components/StatusBadge.tsx`, `src/components/Logo.tsx`; shadcn components regenerated.
- Tests: `bench/engine.test.mjs`, `bench/api.test.mjs`, `bench/shared.test.mjs`, parse tests for every agent.
- README: requirements, Windows, port, strings location, pass rule.

### Agent skills looked up (`npx skills find`, 2026-12-11)

| Library or area | Candidate (source, installs) | Decision |
|---|---|---|
| React | vercel-labs/agent-skills@vercel-react-best-practices (980K) | pending the user; covers performance, not touched here |
| Vite | antfu/skills@vite (44K) | pending the user |
| Tailwind | lombiq/tailwind-agent-skills@tailwind-4-docs (20K), wshobson/agents@tailwind-design-system (78K) | pending the user |
| shadcn/ui | shadcn-ui/ui@shadcn (453K, vendor) | pending the user |
| zod | pproenca/dot-skills@zod (8.5K) | pending the user; official docs used |
| MCP SDK | only modelcontextprotocol/ext-apps skills (MCP apps, not servers) | none fits; official docs used |
| Accessibility | addyosmani/web-quality-skills@accessibility (80K) | pending the user |
| Windows | no skill for Node process handling on Windows | none fits; Node and Microsoft docs used |

### Library tooling

- shadcn CLI 4.24.1: `npx shadcn add <component> --overwrite` regenerated the 13 components. `npx shadcn mcp init`
  offers a shadcn MCP server; it is not added because it changes the agents' configuration. Pending the user.
- No CLI generator exists for the rest; the code is hand-written inside the existing modules.

### Recorded deviations

- `bench/agents.mjs` Cursor: the `AGENTS.md` skill index is added because native skill loading is unconfirmed
  (`shortcut:` comment, README "Agents").
- `bench/agents.mjs` Copilot: the plain reply is read because its JSON schema is undocumented.
- `bench/agents.mjs` Gemini: `GEMINI_SANDBOX=false`, because the workspace is already a throwaway temp folder.
- Agents run in auto-approve mode and `command` asserts run shell commands; the API refuses cross-origin requests
  and the dashboard must not be exposed to the network (README "Caveats").
- Windows: prompts travel as command-line arguments, and `cmd.exe` limits a command line to 8191 characters, so a
  very long case prompt can fail on Windows for agents installed as `.cmd` shims. Not verified on a Windows machine
  yet.
- API and engine messages for MCP and the CLI stay in English: their readers are agents.
