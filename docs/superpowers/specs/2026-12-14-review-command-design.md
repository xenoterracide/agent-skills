<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Review Command Override Design

## Intent

The built-in `/review` loads the plugin's skills through the session bootstrap
but never tells the reviewer to apply them. Its template ranks bugs,
structure, performance, and behavior changes, and closes with "Don't be a
zealot about style." On code-dominant diffs the prose pass drowns: the skills
sit loaded and unused until someone asks for them by name. The plugin replaces
the command with one whose template carries the mandate.

## Evidence

A spike on opencode v2.4.4 settled the risky assumption:

- `Command` state is a `Map<string, Definition>`; `editor.add` is
  `editor.set(name, definition)`. Last writer wins, and no duplicate error
  exists.
- User plugins activate after OpenCode's own `opencode.command` plugin, so a
  plugin-registered `review` replaces the built-in.
- Proven live: a scratch project's probe plugin registered `review` through
  `ctx.command.transform`, and a session there received the probe's prompt
  text, not the built-in template.
- The promise adapter wraps a plugin's `execute` into the Effect the host
  calls, so `async (input) => { await ctx.session.prompt(...) }` works.

## Goals

1. Keep the built-in's diff selection: uncommitted changes, a commit, a
   branch comparison, or a PR.
2. Keep its context rule: read the whole file, not just the diff.
3. Mandate loading `code-review` first and routing the diff by its rules.
   The routed companions decide what to check, prose included.
4. Hold the report itself to `hemingway`.
5. Register guarded and option-gated. The plugin never throws into OpenCode.

## Non-goals

- No review rules copied into the template. The template defers to
  `code-review` and its companions.
- No skill content changes.
- No override of `init`, `goal`, or `automation`.

## Decisions

- `registerReviewCommand(ctx)` in `index.js`, shaped like `registerJavadocs`:
  guarded on `ctx.command.transform`, gated by `options.review !== false`,
  `warn()` on failure.
- The template lives in `commands/review.txt` with a `.license` sidecar, the
  repo's REUSE pattern for files without comment syntax. The submitted prompt
  stays pure template; no header stripping at read time.
- The diff-selection section paraphrases the built-in's method in this repo's
  words, same git commands. No upstream prose lands in a CC-licensed file.
- `append()` copies the built-in's `$ARGUMENTS` semantics: replace the
  placeholder when the template has one, else append the argument text.
- "Don't be a zealot about style" is dropped. The rest of the built-in's
  calibration stays: review only the changes, be certain, no flattery, plain
  severity.
- Version bumps to 26.12.3 so OpenCode refreshes cached plugin copies.

## Tests

`createContext` in `scripts/opencode-plugin.test.mjs` gains a `command`
domain whose editor records registrations.

- `setup` registers one `review` command.
- `execute` submits the template through `ctx.session.prompt` with the
  session's ID, delivery, and spread prompt.
- `append` replaces `$ARGUMENTS` when present and appends otherwise.
- `review: false` registers nothing.
- A missing `ctx.command` registers nothing and does not throw.
- A failing transform warns and does not reject `setup`.
- The template pins: the `code-review` mandate is present, the zealot line
  is absent.

## Files

- `index.js`
- `commands/review.txt` with `commands/review.txt.license`
- `scripts/opencode-plugin.test.mjs`
- `.kimi-plugin/plugin.json` and `package.json` at 26.12.3
- `skills/index.json`, regenerated
- `AGENTS.md`, the OpenCode Plugin paragraph
