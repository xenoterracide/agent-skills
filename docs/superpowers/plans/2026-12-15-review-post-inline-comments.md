<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Review Command Inline PR Comments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `/review` post PR findings as inline comments through the existing `code-review` and `github` rules.

**Architecture:** Remove the conflicting no-post rule from the template. Mandate the existing skills for posting behavior and API mechanics. Update docs and pinned tests.

**Tech Stack:** Node.js test runner

**Spec:** `docs/superpowers/specs/2026-12-15-review-post-inline-comments-design.md`

## Global Constraints

- Never approve a PR review.
- Keep non-PR reviews in chat.
- Do not duplicate API mechanics in `commands/review.txt`.

## Review Focus

- A PR review must post comments inline, not only a summary body.
- A non-PR review must stay in chat.
- The template must exclude the old no-post rule.

---

### Task 1: Update review command and docs

**Files:**

- Modify: `commands/review.txt:1-6`
- Modify: `README.md:84-89`
- Modify: `AGENTS.md:152-155`
- Test: `scripts/opencode-plugin.test.mjs:481-494`

**Interfaces:**

- Consumes: existing `REVIEW_COMMAND_FILE` template and plugin tests.
- Produces: no new interfaces.

- [ ] **Step 1: Write the failing test**

In `scripts/opencode-plugin.test.mjs`, update
`"the template mandates the skills and keeps the arguments hook"`:

```js
assert.equal(template.includes("code-review"), true);
assert.equal(template.includes("github"), true);
assert.equal(template.includes("hemingway"), true);
assert.equal(argumentsHooks.length, 1);
assert.equal(template.includes("zealot"), false);
assert.equal(template.includes("Post nothing to GitHub."), false);
assert.equal(template.includes("inline comments"), true);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test --test-name-pattern="template mandates" scripts/opencode-plugin.test.mjs`
Expected: FAIL on the `github` or `inline comments` assertion.

- [ ] **Step 3: Update the template and docs**

In `commands/review.txt`, replace the mandate list:

```text
1. Invoke the `code-review` skill. Route the diff by its rules.
2. Invoke every companion skill it names, such as `java-creator` for Java or `docs-creator` for docs. Invoke `github` before posting a PR review.
3. Invoke `hemingway` before you write any prose, and read the facet it names.
4. Post a PR review as one review with inline comments, per `code-review` and `github`. Report non-PR reviews in chat. Never approve.
```

In `README.md`, replace the review paragraph's final two sentences:

```text
`hemingway`. A PR review posts inline comments through `github`. Other reviews
stay in chat. Set `review: false` to keep the built-in command.
```

In `AGENTS.md`, update the OpenCode Plugin review sentence:

```text
It also registers a `review` command that replaces the built-in with one mandating `code-review` routing, `hemingway` prose checks, and inline PR review comments; `review: false` keeps the built-in.
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test --test-name-pattern="template mandates" scripts/opencode-plugin.test.mjs`
Expected: PASS

- [ ] **Step 5: Run full plugin tests**

Run: `pnpm test:opencode`
Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add commands/review.txt README.md AGENTS.md scripts/opencode-plugin.test.mjs
git commit -m "fix(plugin): post inline comments from review command"
```
