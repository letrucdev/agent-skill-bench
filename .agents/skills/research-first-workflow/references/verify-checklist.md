# Verify checklist

Go through every item during step 6, after the tests pass. Each one catches what tests usually miss; fix what fails and
note in the report what could not be checked.

- **Runtime requirements are declared** in the project's manifest or setup: the language version the code relies on
  (for example PHP 8.4 for `BcMath\Number`), extensions (`ext-bcmath`, `ext-intl`), and database extensions and
  privileges (for example `btree_gist` for an exclusion constraint).
- **Defaults and fallbacks follow the business documents literally.** When the documents say "otherwise use the system
  clock", an invalid value falls back instead of crashing.
- **Every input the documents provide is honoured.** When connection settings come both as one URL and as separate
  variables, both forms work.
- **Error precedence matches the documents.** Send one request that breaks two rules at once and check that the first
  rule in the documented order is the one reported.
- **Concurrency holds.** When the documents promise a guarantee under concurrent requests, a test sends at least as
  many parallel requests as the connection pool allows and asserts the result. It also checks that no request fails
  with a deadlock or timeout. How to get there (locks, constraints, retries) comes from the database skill found in step 3.
- **Every line is live**: no dead code, unused constants, sample code or dependencies left by a generator, and no build
  outputs, caches or tool folders committed.
- **Comments and records**: comments explain only the why; documents, records, comments and commit messages are in
  English unless the user asked for another language.
- **Records are complete**: the assessment lists the searches, technical concerns, agent skills and library tooling
  from step 3.
