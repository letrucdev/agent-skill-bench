---
name: changelog-entry
description: Write CHANGELOG.md entries and release notes in this house style. Use when asked to write a changelog entry, release notes or a "what changed" summary from commits.
---

# Changelog entry

Write the entry at the top of `CHANGELOG.md` (below the `# Changelog` title; create the file with that title if it is missing).

1. Header: `## [<version>] - <YYYY-MM-DD>`.
2. Sections, in this order, only those that have items: `### Added`, `### Changed`, `### Fixed`, `### Removed`.
   Map commit types: feat → Added, fix → Fixed, perf/refactor that users notice → Changed, removals → Removed.
3. Leave out `chore`, `ci`, `docs`, `test` and `style` commits.
4. One bullet per user-visible change, in the imperative ("Add …", "Fix …"), ending with the short hash in
   backticks: `- Fix crash when the cart is empty (`a1b2c3d`)`.
5. A breaking change (`!` after the type, or `BREAKING CHANGE:` in the body) goes under `### Changed` and starts with
   `**BREAKING:**`, followed by one sentence telling users what to do.
