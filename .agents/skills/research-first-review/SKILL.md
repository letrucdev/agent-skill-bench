---
name: research-first-review
description: Review the current changes or existing code of a project against the research-first-workflow skill, the project's own conventions and its business documents, and list every non-compliance as a bullet to fix. Deviations backed by a written decision are reported as intentional; anything else must be brought into line. Run it only on request, with /research-first-review in Claude Code or $research-first-review in Codex.
compatibility: Any Agent Skills client. Needs git and the research-first-workflow skill, and web search to cite sources. Meant to run only on request; agents/openai.yaml turns off implicit use in Codex, and disable-model-invocation does so in Claude Code.
disable-model-invocation: true
argument-hint: "[git ref | path | all]"
---

# Research-first review

A read-only review. It finds and explains problems; it does not edit code. Write the report in the user's language.

## 1. Pin the scope

Read the scope the user gave: the argument after the command (`/research-first-review main` in Claude Code), or the
words of the request in agents without arguments (`$research-first-review on main` in Codex):

- **Nothing**: the uncommitted changes plus the commits of the current branch since it left the default branch
  (`git diff $(git merge-base HEAD <default>)` and `git status`). On the default branch with a clean tree, ask
  whether to review the last commit or the whole project.
- **A git ref** (`main`, a SHA, `HEAD~3`): `git diff <ref>` (working tree included) and `git log <ref>..HEAD`.
- **A path, or `all`**: the existing code under that path, or the whole project (audit mode). In audit mode on a
  large project, review one feature or module per subagent in parallel when the agent supports subagents, otherwise one after
  another.

Confirm the ref resolves and the scope is not empty before going further.

## 2. Gather the yardsticks

Read all of these before judging any line. Facts come from files and searches, not from memory. Before you judge code
by a term that is unfamiliar or open to more than one reading (a business term, a pattern, a principle such as DDD or
Clean Architecture), read its authoritative source and cite it. When the source and the project disagree, or it is
still unclear, list it under "Questions for the user" and ask for the documents the user follows.

1. **Rules**: load the `research-first-workflow` skill (invoke it, or read its `SKILL.md` where the agent installs
   skills, such as `.claude/skills/`, `.agents/skills/` or `.cursor/skills/`), then read its three rule files in that
   folder: `references/library-first.md`, `references/clean-code.md` and `references/verify-checklist.md`. Its steps 0-6 and
   every rule in those files are the checklist. If the skill is not installed, tell the user to install it
   (`npx skills add https://github.com/letrucdev/agent-skills --skill research-first-workflow`) and stop.
2. **The project's own conventions**: `CLAUDE.md`, `AGENTS.md`, `.cursor/rules`, `.github/copilot-instructions.md`,
   `CONTRIBUTING.md`, coding-standards and architecture docs they point to, lint and format config. Where they are
   more specific than the skill, they are the rule.
3. **Business sources**: specs, requirements, use cases, user stories, glossaries, feature docs and API contracts
   (`docs/`, `specs/`, design docs, issue or ticket references in commit messages), and the reference documents
   they cite. If none exist, say so in the report and review conventions only.
4. **Decision records**: ADRs, a decisions or deviations file, notes in the instruction files, commit messages and
   PR descriptions, and code comments that state a reason (`shortcut: …`, `// intentionally …`, a suppressed lint
   rule with a reason).

## 3. Review

Check every file in scope against every rule of the yardsticks, grouped as below. Each rule broken without a decision
record is a must-fix whose fix names the constant, enum, helper, library, command or layer to use.

- **Workflow** (steps 0, 1, 4, 6 and `verify-checklist.md`, every item): branch when required; callers of a changed
  function updated; a test that fails without the change; the assessment and its step 3 records present; runtime
  requirements, documented fallbacks, inputs, error precedence and concurrency checked; docs and decision log updated.
- **Library first** (`library-first.md`, every section):
  - Before reporting hand-written code as a library's job, search the docs of the installed libraries, the platform
    docs and the registry yourself, and cite what you found.
  - Look for the signs of hand-written technical concerns the file lists, such as date or number regexes, arithmetic
    on milliseconds or offsets, manual padding and floats for money.
  - Files a library's CLI generates match its command's output.
  - Each library in use and each deep technical area touched (database, security, performance, infrastructure, …) has
    a recorded agent-skill lookup and decision, and code in that area follows the installed skill's rules.
- **Clean code** (`clean-code.md`, every section). Search the code in scope actively:
  - literals in conditions, calculations, schemas, annotations and messages (named values);
  - closed sets that are not enums, comparisons with literals, and repeated `switch` statements (enums);
  - comments and doc blocks that restate a self-explanatory name or narrate steps;
  - strings parsed again in inner layers, and one rule validated in two places;
  - user texts outside the constants holder or in another language;
  - near-copies of the same logic;
  - layers or interfaces without a real boundary;
  - test-only code in production classes;
  - records, comments or commit messages not in English when the user did not ask for another language.
- **Business**: every rule, state, limit, permission and message in the business sources is implemented correctly in
  scope; nothing in scope contradicts them; nothing is built that they do not ask for. Quote the document line for
  each finding.

Then sort every non-compliance:

- **Intentional**: a decision record from 2.4 names this deviation and its reason. Report it with the record's
  location. If the reason no longer holds (the code changed, the record contradicts a newer one), say so.
- **Must fix**: no written record. A verbal intent, a guess or "it looks deliberate" does not count: the code must
  follow the skill and the project's rules, or the deviation must be recorded and approved by the user.

Before reporting, open the code again and confirm each finding; drop any you cannot point to a line for. Skip what
the project's tooling already enforces.

## 4. Report

Use this shape, headings translated into the user's language, and one bullet per finding:

```markdown
## Must fix: conventions
- `path/to/file.ext:42`: <what is wrong>. Rule: <skill step or project doc + rule>. Fix: <the change that follows
  the convention, naming the existing helper, constants file or layer to use>.

## Must fix: business
- `path/to/file.ext:88`: <behaviour> contradicts <doc path or URL>: "<quoted line>". Fix: <the correct behaviour>.

## Intentional deviations
- `path/to/file.ext:120`: <deviation>. Recorded in <file:line or commit>: <reason>. <Still valid / stale, why>.

## Questions for the user
- <Only when two documents contradict each other or a business rule is ambiguous; give a recommended answer.>

**Summary**: <n> must fix (conventions), <n> must fix (business), <n> intentional; worst issue: <one line>.
```

Leave out an empty section. End by offering to fix the must-fix items; fixes then follow the
`research-first-workflow` skill.
