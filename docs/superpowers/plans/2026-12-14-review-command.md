<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Review Command Override Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace OpenCode's built-in `/review` command with a plugin-registered one whose template mandates applying `code-review` and its companions to the diff, prose included.

**Architecture:** `index.js` registers a `review` command through `ctx.command.transform`, mirroring `registerJavadocs` (guarded, option-gated, warn-only). The template lives in `commands/review.txt` and paraphrases the built-in's diff selection; the mandate section replaces the built-in's priorities. A spike on opencode v2.4.4 proved a plugin command replaces the built-in: command state is a `Map`, `editor.add` is `Map.set`, and user plugins activate after OpenCode's own command plugin.

**Tech Stack:** Plain Node ESM plugin, `node:test` in `scripts/opencode-plugin.test.mjs`, REUSE sidecar licensing.

**Spec:** `docs/superpowers/specs/2026-12-14-review-command-design.md`

## Global Constraints

- The plugin must never throw into OpenCode; every registration guards its domain and warns on failure.
- The template defers all review rules to `code-review` and its companions; no rules are duplicated into it.
- `$ARGUMENTS` semantics match the built-in: replace the placeholder when present, else append; an empty argument is dropped.
- CalVer `26.12.3` in `.kimi-plugin/plugin.json` and `package.json`; `skills/index.json` regenerated from it.
- New files carry SPDX: `commands/review.txt` through a `.license` sidecar (CC-BY-NC-SA-4.0); no header lands in the submitted prompt.
- The diff-selection section paraphrases the built-in; no upstream prose is copied.
- Markdown prose follows `hemingway` (skills/hemingway/references/prose.md).

## Review Focus

1. Unreadable template file (partial checkout) → registration warns, `/review` stays the built-in, `setup` resolves. Test in Task 1.
2. `/review <hash>` argument replaces `$ARGUMENTS`, so the argument reaches the prompt. Test in Task 1.
3. Empty argument (`text: ""`) submits the template alone, no trailing blank line. Test in Task 1.
4. `sessionID` and `delivery` pass through the `ctx.session.prompt` call unchanged. Test in Task 1.
5. Template drift (a "zealot" line or a dropped `code-review` mandate re-added later) trips a pinned test. Test in Task 1.

---

### Task 1: review command registration

**Files:**

- Create: `commands/review.txt`
- Create: `commands/review.txt.license`
- Modify: `index.js`
- Modify: `scripts/opencode-plugin.test.mjs`

**Interfaces:**

- Produces in `index.js`:
  - `export const REVIEW_COMMAND_FILE = new URL("./commands/review.txt", import.meta.url)`
  - `export function appendCommandArguments(template, input)` — returns the template with `$ARGUMENTS` replaced by the trimmed input when the placeholder exists, else `[template, trimmedInput].filter(Boolean).join("\n\n")`.
  - `export async function registerReviewCommand(ctx, templateFile = REVIEW_COMMAND_FILE)` — reads the template, then `ctx.command.transform((editor) => editor.add({ name: "review", description, execute }))`. The function catches its own failures: it `warn`s and returns rather than rejecting. `description` is `"review changes against the repo's standards [commit|branch|pr], defaults to uncommitted"`. `execute` is `async (input) => ctx.session.prompt({ ...input.prompt, sessionID: input.sessionID, text: appendCommandArguments(template, input.prompt.text), delivery: input.delivery })`.
  - `setup` wiring, after the javadocs block: `if (options.review !== false && typeof ctx?.command?.transform === "function")` → `try { await registerReviewCommand(ctx) } catch (error) { warn("review command registration failed", error) }` — the outer catch mirrors every other registration.
- Consumes: `createContext` in the test file, which gains a `command` domain (editor records `add` calls into a `commands` array, transform returns `{ dispose: async () => {} }`, and the transform throws when the new `commandTransformThrows` context option is `true`) and a `session.prompt` recorder (`prompts` array, returns `undefined`). Harness returns `commands`, `getCommand(name)`, `prompts`.

- [ ] **Step 1: Write the failing tests**

Test names and assertions, appended near the javadocs tests in `scripts/opencode-plugin.test.mjs`:

- `"registers the review command"` — `plugin.setup(createContext().ctx)`; `getCommand("review")` exists; description equals the string above; `commands.filter((c) => c.name === "review").length === 1`.
- `"review execute submits the template with session and delivery"` — `setup`, then `getCommand("review").execute({ sessionID: "ses_1", prompt: { text: "abc123", agent: "build" }, delivery })` where `delivery = { queue: "shared" }`; assert `prompts[0].sessionID === "ses_1"`, `prompts[0].delivery === delivery`, `prompts[0].agent === "build"`, and `prompts[0].text` contains the template's first line and `"abc123"` but not `"$ARGUMENTS"`.
- `"appendCommandArguments replaces the placeholder"` — `appendCommandArguments("Review $ARGUMENTS now.", " hash ")` → `"Review hash now."` (trimmed).
- `"appendCommandArguments appends when no placeholder exists"` — `appendCommandArguments("Review.", "hash")` → `"Review.\n\nhash"`.
- `"appendCommandArguments drops an empty argument"` — `appendCommandArguments("Review $ARGUMENTS.", "")` → `"Review ."`; and `appendCommandArguments("Review.", "")` → `"Review."`.
- `"review: false disables the override"` — `createContext({ options: { review: false } })`; `setup`; `getCommand("review")` is `undefined`.
- `"a missing command domain does not throw"` — `plugin.setup({ ...ctx, command: undefined })` resolves.
- `"an unreadable template warns and skips registration"` — capture `console.warn`; `await registerReviewCommand(ctx, new URL("file:///nonexistent/review.txt"))` resolves; `commands` is empty; exactly one warning.
- `"a failing command transform warns and does not reject setup"` — capture `console.warn`; `createContext({ commandTransformThrows: true })`; `await plugin.setup(ctx)` resolves; exactly one warning.
- `"the template mandates the skills and keeps the arguments hook"` — `readFileSync(REVIEW_COMMAND_FILE, "utf8")`: contains `"code-review"`, contains `"hemingway"`, contains exactly one `"$ARGUMENTS"`, and does not contain `"zealot"`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm test:opencode`
Expected: FAIL — `REVIEW_COMMAND_FILE`, `appendCommandArguments`, `registerReviewCommand` are not exported.

- [ ] **Step 3: Create `commands/review.txt` and its sidecar**

`commands/review.txt.license` carries the standard CC-BY-NC-SA-4.0 block (`SPDX-FileCopyrightText: 2026 Caleb Cushing`). The template holds these sections, in this repo's words:

1. Role: a code reviewer held to the repo's skills. First action: invoke the `code-review` skill and route the diff by its rules; invoke every companion it names for the file types in the diff; invoke `hemingway` before writing prose findings.
2. `Input: $ARGUMENTS` (single placeholder).
3. Determining what to review — four cases with the built-in's git commands: no arguments → `git diff`, `git diff --cached`, `git status --short`; commit hash → `git show`; branch name → `git diff <branch>...HEAD`; PR URL or number → `gh pr view`, `gh pr diff`.
4. Gathering context: read the full files behind the diff; read conventions files the repo keeps.
5. The standards pass: every changed file judged by its routed skill; prose in the diff — docs, comments, Javadoc, commit messages — judged by `hemingway`; the report itself written to `hemingway`.
6. Calibration: review only the changes; be certain before calling something a bug; state severity plainly; no flattery. No "zealot" line.

- [ ] **Step 4: Implement in `index.js`**

Add the three exports and the `setup` wiring per the Interfaces block. Read the template inside `registerReviewCommand` with `readFileSync(templateFile, "utf8")`, wrapped with the transform in a try/catch that `warn`s and returns — a missing file must never fail the module. `replaceAll("$ARGUMENTS", () => value)` — the callback form avoids `$`-pattern interpretation.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm test:opencode`
Expected: PASS, all tests.

- [ ] **Step 6: Commit**

```bash
git add commands/review.txt commands/review.txt.license index.js scripts/opencode-plugin.test.mjs
git commit -m "feat(plugin): override /review with a skills-bound command"
```

### Task 2: version bump, catalog, docs

**Files:**

- Modify: `.kimi-plugin/plugin.json`
- Modify: `package.json`
- Modify: `skills/index.json` (generated)
- Modify: `AGENTS.md` (OpenCode Plugin paragraph)
- Modify: `README.md` (options block and option paragraphs)

**Interfaces:**

- Consumes: Task 1's registration and the `review` option name.

- [ ] **Step 1: Bump both manifests to 26.12.3**

`.kimi-plugin/plugin.json` and `package.json`: `"version": "26.12.2"` → `"26.12.3"`.

- [ ] **Step 2: Regenerate the catalog**

Run: `pnpm skills:catalog`
Expected: `wrote skills/index.json (22 skills, version 26.12.3)`.

- [ ] **Step 3: Document the option and behavior**

`README.md`: add `"review": true` to the example options block; one paragraph — `review` defaults to `true`; the plugin replaces the built-in `/review` with a template that mandates `code-review` routing and `hemingway` prose checks; `review: false` keeps the built-in. `AGENTS.md` OpenCode Plugin paragraph: one sentence saying the same, in repo-facing words.

- [ ] **Step 4: Verify**

Run: `pnpm skills:check && pnpm test:opencode`
Expected: `skill catalog is up to date (22 skills, version 26.12.3)`; PASS.

- [ ] **Step 5: Commit**

```bash
git add .kimi-plugin/plugin.json package.json skills/index.json README.md AGENTS.md
git commit -m "chore(release): bump the plugin version to 26.12.3"
```
