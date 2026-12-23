<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# GHB PR Arguments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Document the supported argument forms for `ghb pr verify` and
`ghb pr sync` in `skills/git-workflow`.

**Architecture:** Add the two constraints to the skill entrypoint and the
pull-request reference. Add eval cases in
`skills/git-workflow/tests/evals.test.ts`.

**Tech Stack:** Markdown skill, Vitest, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-22-ghb-pr-arguments-design.md`

## Global Constraints

- Scope the edit to `skills/git-workflow/SKILL.md`,
  `skills/git-workflow/references/pull-request.md`, and
  `skills/git-workflow/tests/evals.test.ts`.
- `ghb pr verify <PR>` takes no `--repo` flag.
- `ghb pr sync` takes no PR selector.
- Markdown prose follows `hemingway`.

## Review Focus

- Behavior is tested through agent runs, not source-text assertions. Pin:
  eval cases forbid `ghb pr verify ... --repo` and `ghb pr sync <PR>`.
- Other skills keep their existing examples. Pin: eval cases run only
  `git-workflow`.

---

### Task 1: Pin the ghb pr argument constraints

**Files:**

- Modify: `skills/git-workflow/SKILL.md:28-32`
- Modify: `skills/git-workflow/references/pull-request.md:35-37,50-55`
- Test: `skills/git-workflow/tests/evals.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: passing `settles checks through ghb pr verify` and
  `syncs the current branch without a PR selector` eval cases.

- [ ] **Step 1: Add the eval cases**

In `skills/git-workflow/tests/evals.test.ts`, forbid `--repo` on
`ghb pr verify` in `settles checks through ghb pr verify`. Add a case that
runs `ghb pr sync` and forbids a numeric PR selector after it.

- [ ] **Step 2: Add the constraints to both files**

In `skills/git-workflow/SKILL.md`, state that `ghb pr sync` takes no PR
selector and syncs the current branch, `ghb pr verify <PR>` takes no `--repo`
flag, and both run from the target repository.

In `skills/git-workflow/references/pull-request.md`, state the `ghb pr sync`
constraint in the branch-sync bullet and the `ghb pr verify <PR>` constraint in
`Settling Checks`.

- [ ] **Step 3: Run the targeted evals**

Run:
`EVAL_ITERATIONS=1 pnpm evals skills/git-workflow -t "ghb pr verify|syncs the current branch"`
Expected: PASS.

- [ ] **Step 4: Run the unit gate**

Run: `pnpm check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/git-workflow/SKILL.md skills/git-workflow/references/pull-request.md skills/git-workflow/tests/evals.test.ts
git commit -m "fix(skills): document ghb pr argument limits"
```

---

### Task 2: Bump the version and regenerate the catalog

Run only after the human approves the version bump.

**Files:**

- Modify: `.kimi-plugin/plugin.json:3`
- Modify: `package.json:3`
- Modify: `skills/index.json`

**Interfaces:**

- Consumes: the skill edit from Task 1.
- Produces: catalog version `26.12.11`.

- [ ] **Step 1: Bump the version**

Set `26.12.10` to `26.12.11` in `.kimi-plugin/plugin.json` and `package.json`.

- [ ] **Step 2: Regenerate and check the catalog**

Run: `pnpm skills:catalog && pnpm skills:check`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add .kimi-plugin/plugin.json package.json skills/index.json
git commit -m "chore: bump version to 26.12.11"
```
