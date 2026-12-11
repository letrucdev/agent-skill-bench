# Assessment template

Write this before the first edit. Keep each part to a few lines.

```markdown
**Problem**
<What fails, for whom, with one concrete case: input or state → wrong result.>

**Versions in use**
<library@version from the lock or build file, for each library involved>

**Technical concerns**
| Concern | Choice: installed library feature / platform API / new maintained library | Source |
|---|---|---|
| <e.g. date-time parsing and time zone> | <e.g. zod `z.iso.datetime({ offset: true })` + Luxon `DateTime.setZone`> | <URL> |

**Searches**
<What was searched for each part and concern (docs, registry queries, projects) and what was found. Required before
any hand-written code.>

**Library tooling**
<MCP servers used (or proposed, with the user's answer) and CLI commands run (create, generate, migrate, update,
remove); anything hand-written because the library has no tool for it.>

**Agent skills for the libraries**
| Library | Skill found (source, installs) or none | User's decision (install / create a project skill / docs only / pending) |
|---|---|---|

**Options**
1. <Option> — <how it works in one line>. Source: <URL>. Fits / breaks: <project rule it follows or breaks>.
2. <Option> — … Source: <URL>. Fits / breaks: …
3. (optional) …

**Choice and why**
<The smallest option that is correct, follows the library's documentation and keeps the project's structure.>

**What changes**
- Code: <files or modules, and the callers that must follow>
- Tests: <the test that fails without the change>
- Docs and decisions: <conventions, feature docs, decision log entries>

**Open questions for the user**
<Only decisions that are the user's to make, each with a recommended answer.>
```
