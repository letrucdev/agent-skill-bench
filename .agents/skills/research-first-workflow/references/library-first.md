# Library first: search, technical concerns, agent skills, tooling

Apply every section during step 3. Each one ends with what to record in the assessment.

## 1. Search before deciding

Whether an installed library feature, a platform API or a maintained library already does the job is found by
searching outside the repository. Search, with the web search and page-fetch tools or a research subagent:

- the documentation of the installed libraries at their versions;
- the platform's documentation;
- the package registry (npm, Maven Central, Packagist, pub.dev, PyPI, …);
- how well-maintained projects solve the same thing.

A registry query such as `npm view`, or reading the installed packages, shows versions; it is a complement to the web
search, which shows how a problem is meant to be solved. Search for every part and every technical concern before
choosing new code, and choose new code only when the search found nothing that fits. When the agent has no web
access, say so and ask the user for the documents or URLs instead.

**Record**: each search (query or URL) and what it found.

## 2. Technical concerns always go to a library

These concerns get a library, framework or platform implementation, even when the hand-written version would pass the
tests:

- dates, times and time zones (parsing, formatting, offsets, calendar arithmetic);
- money and decimals;
- input formats (ISO dates, email, phone, URL, UUID);
- IDs;
- internationalisation (plurals, number and date formats);
- file and data formats (CSV, YAML, JSON Schema);
- crypto, hashing and random tokens;
- HTTP retries, timeouts and rate limits.

For each concern, search as in section 1, then take the first of these that works:

1. A feature of a library already installed, for example a validation library's ISO date-time and date validators,
   or the framework's own date type (Carbon in Laravel, `java.time` in Spring).
2. The platform's standard API, for example `Intl`, `Temporal` where the runtime ships it, `crypto.randomUUID`, `URL`,
   PHP's `BcMath\Number`, Java's `BigDecimal`.
3. A maintained library for that concern, for example Luxon or date-fns-tz for time zones, decimal.js or brick/money
   for money.

Signs that a concern was hand-written, to replace with the choice above: a regex that parses a date or number format,
arithmetic on milliseconds or offsets, manual zero-padding or formatting, a home-made parser or serializer, binary
floating point for amounts.

**Record**: each concern, its choice and the documentation URL.

## 3. Agent skills for the libraries and the technical areas

The workflow skill covers process and code style only; expertise comes from dedicated skills. Look up an agent skill,
unless one is already installed, for:

- each library or framework the change uses, installed or newly chosen;
- each deep technical area the change touches: database design, migrations, indexes, locking and concurrency;
  security (authentication, authorisation, secrets, OWASP risks); performance and caching; infrastructure, CI and
  deployment; accessibility; and the internals of the framework in use.

Search by the product and the area (`npx skills find postgres`, `npx skills find mysql`, `npx skills find owasp`,
`npx skills find nestjs`), and prefer the skill published by the technology's own vendor or maintainers. For example,
PostgreSQL work can use `supabase/agent-skills@supabase-postgres-best-practices`, Postgres best practices maintained by
Supabase for Postgres anywhere.

Steps:

1. Install the `find-skills` skill if it is missing: `npx skills add https://github.com/vercel-labs/skills --skill
   find-skills`.
2. Run `npx skills find <library>` for each library, and check each candidate's quality the way find-skills says:
   install count, source, stars.
3. A skill that a generator installed (for example a framework CLI that adds its official agent skills) counts as
   found: report it like the others.

The lookup always runs, also when no one can answer questions; only installing waits for the user.

- **A skill is found**: show the user each candidate (name, source, installs, what it covers) and ask before installing
  or using it. Install only what the user approves. Load it before designing the part it covers, follow it within the
  project's rules, and note which of its rules the change applies.
- **No skill is found**: ask the user what they want, with a recommended answer. Possible answers: create a project
  skill for that library from its official documentation (with a skill-authoring skill such as `skill-creator` or
  `writing-for-agents`), go on with the official documentation only, or switch to a comparable library that has a
  skill.
- **No one can answer**: install nothing, go on with the official documentation, and record the candidates and the
  open question.

**Record**: a table of library or area, skill found (source, installs) or none, and the user's decision or "pending".

## 4. The library's own tooling

For each library or framework in use, check its documentation for two kinds of tooling, and use them in place of
copied or retyped code.

- **An MCP server**, official or listed in its documentation, for docs lookup, code generation or inspecting a running
  app.
  - When it is configured, use it for those jobs.
  - When it is not configured, propose it with its source and ask the user before adding it, because it changes the
    agent's configuration.
- **CLI commands** that create, initialise, generate, update, migrate and remove, for example `npm create …`,
  `ng generate`, `nest g`, `composer create-project`, `php artisan make:*`, `flutter create`, Spring Initializr,
  `prisma migrate`, `rails generate`, `shadcn add`, or an upgrade codemod.
  - Run the command and pass the project's options, so the result follows its conventions; then adapt only what the
    project's rules require.
  - Afterwards remove what the project does not use (sample code, extra dependencies and scripts), and list build
    outputs, caches and tool folders in `.gitignore`.
  - Ask the user before a command that deletes or resets data, such as dropping a database or resetting migrations.

**Record**: the MCP servers and commands used, and what was hand-written because the library offers no tooling for it.
