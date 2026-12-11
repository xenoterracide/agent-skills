<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Implement Reads the Plan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `implement` use a committed plan file as the work breakdown instead of requiring a Jira child in `To Do`.

**Architecture:** Three skill edits and content tests. `implement` reads a plan linked from the issue, writes one when absent, and creates Subtasks only for multi-session or multi-PR work. `iterative-development` points at the plan file. Plans move under version control.

**Tech Stack:** Markdown skills, Vitest content tests, pnpm.

**Spec:** XTC-146 (`https://xenoterracide.atlassian.net/browse/XTC-146`)

## Global Constraints

- Plan path: `docs/superpowers/plans/YYYY-MM-DD-<feature-name>.md`, set by `writing-plans`.
- Subtasks only when the plan says the work spans sessions or ships as multiple PRs.
- No new status or transition.
- A missing plan never blocks `implement`.

## Review Focus

- A ticket that still has a child in `To Do` must keep working.
- A description with no plan link must not block.
- A single-session ticket must not get a Subtask batch.
- A design-note link is not a plan.
- An unrefined issue is rejected. Only `ready` or `building` enters.
- `iterative-development` must not name a tracker.

---

### Task 1: Track plans under `docs/superpowers/plans`

**Files:**

- Modify: `.gitignore`
- Test: `scripts/skill-content.test.ts`
- Create: `docs/superpowers/plans/2026-12-03-implement-reads-plan.md`

**Interfaces:**

- Consumes: nothing.
- Produces: the plan directory is committed; later tasks link this plan from XTC-146.

- [x] **Step 1: Write the failing test**

Add to `scripts/skill-content.test.ts`:

```ts
it("commits implementation plans", () => {
  const text = readFileSync(".gitignore", "utf8");
  expect(text).not.toContain("docs/superpowers/plans/");
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run scripts/skill-content.test.ts -t "commits implementation plans"`
Expected: FAIL because `.gitignore` lists `docs/superpowers/plans/`.

- [x] **Step 3: Remove the ignore entry**

Delete the `docs/superpowers/plans/` line from `.gitignore`.

- [x] **Step 4: Run the test to verify it passes**

Run: `pnpm exec vitest run scripts/skill-content.test.ts -t "commits implementation plans"`
Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add .gitignore scripts/skill-content.test.ts docs/superpowers/plans/2026-12-03-implement-reads-plan.md
git commit -m "docs: track implementation plans"
```

---

### Task 2: Implement works from a plan

**Files:**

- Modify: `skills/implement/SKILL.md`
- Test: `scripts/skill-content.test.ts`
- Test: `scripts/phase-skill-content.test.ts`

**Interfaces:**

- Consumes: the plan directory from Task 1.
- Produces: `implement` reads and writes plan files. Task 3 names the same file.

- [x] **Step 1: Write the failing tests**

Add to `scripts/skill-content.test.ts`:

```ts
it("makes implement work from a plan", () => {
  const text = readFileSync("skills/implement/SKILL.md", "utf8");

  expect(text).toContain("Read the plan linked from its description");
  expect(text).toContain("A missing plan never blocks");
  expect(text).toContain("docs/superpowers/plans/");
  expect(text).toContain("Create Subtasks only when the plan says the work spans sessions or ships as multiple PRs");
  expect(text).toContain("Do not create write-only Subtask batches");
  expect(text).not.toContain("Require at least one child");
});
```

Replace the implement required list in `scripts/phase-skill-content.test.ts`. Drop
`tracker.statuses.ready`, `no child is in tracker.statuses.ready`, and
`name the missing ready breakdown`. Add:

```ts
"plan linked from its description",
"A missing plan never blocks",
"docs/superpowers/plans/",
"Create Subtasks only when the plan says the work spans sessions or ships as multiple PRs",
```

- [x] **Step 2: Run the tests to verify they fail**

Run: `pnpm exec vitest run scripts/skill-content.test.ts scripts/phase-skill-content.test.ts`
Expected: FAIL because the skill still requires a child in `To Do`.

- [x] **Step 3: Rewrite the skill**

Replace the description tail and the Procedure section. New interactions:

- Procedure step 1 reads the plan linked from the issue description.
- Procedure step 2 rejects an issue outside `ready` and `building`.
- Procedure step 3 writes, commits, and links a plan when none is linked.
- Procedure step 5 creates Subtasks only for multi-session or multi-PR work.
- Non-goals say "No work outside a plan" and "No blanket Subtask creation".
- Companion skills add `writing-plans`.

Keep `jira-workflow` for reads, moves, and comments. Keep the `building` role.

- [x] **Step 4: Run the test to verify it passes**

Run: `pnpm exec vitest run scripts/skill-content.test.ts -t "makes implement work from a plan"`
Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add skills/implement/SKILL.md scripts/skill-content.test.ts
git commit -m "feat(implement): read the plan instead of Jira children"
```

---

### Task 3: Iterative-development points at the plan file

**Files:**

- Modify: `skills/iterative-development/SKILL.md`
- Test: `scripts/skill-content.test.ts`

**Interfaces:**

- Consumes: the plan location from Task 1.
- Produces: no tracker reference in `iterative-development`.

- [x] **Step 1: Write the failing test**

Add to `scripts/skill-content.test.ts`:

```ts
it("points iterative-development at the plan file", () => {
  const text = readFileSync("skills/iterative-development/SKILL.md", "utf8");

  expect(text).toContain("Write the work breakdown to the plan file.");
  expect(text).not.toContain("Record work breakdown in the tracker.");
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run scripts/skill-content.test.ts -t "points iterative-development at the plan file"`
Expected: FAIL because the skill still says `Record work breakdown in the tracker.`

- [x] **Step 3: Replace the line**

Replace `Record work breakdown in the tracker.` with
`Write the work breakdown to the plan file.`

- [x] **Step 4: Run the test to verify it passes**

Run: `pnpm exec vitest run scripts/skill-content.test.ts -t "points iterative-development at the plan file"`
Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add skills/iterative-development/SKILL.md scripts/skill-content.test.ts
git commit -m "docs(iterative-development): point at the plan file"
```

---

### Task 4: Commit plans in the PR reference

**Files:**

- Modify: `skills/git-workflow/references/pull-request.md`
- Test: `scripts/skill-content.test.ts`

**Interfaces:**

- Consumes: the plan directory from Task 1.
- Produces: no reference says plans stay gitignored.

- [x] **Step 1: Write the failing test**

Extend `it("commits implementation plans")` in
`scripts/skill-content.test.ts`:

```ts
const reference = readFileSync("skills/git-workflow/references/pull-request.md", "utf8");
expect(reference).not.toContain("the directory is gitignored");
expect(reference).toContain("Commit plans under `docs/superpowers/plans/`");
```

- [x] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run scripts/skill-content.test.ts -t "commits implementation plans"`
Expected: FAIL because the reference still says plans are gitignored.

- [x] **Step 3: Replace the line**

Replace `Keep plans local in docs/superpowers/plans/; the directory is gitignored.`
with `Commit plans under docs/superpowers/plans/; the issue description links them.`

- [x] **Step 4: Run the test to verify it passes**

Run: `pnpm exec vitest run scripts/skill-content.test.ts -t "commits implementation plans"`
Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add skills/git-workflow/references/pull-request.md scripts/skill-content.test.ts
git commit -m "docs(git-workflow): commit plans with the branch"
```

---

### Task 5: Verify the suite and catalog

**Files:**

- Modify: `skills/index.json` only if `skills:check` reports drift.

**Interfaces:**

- Consumes: all earlier tasks.
- Produces: a green suite.

- [x] **Step 1: Run the content and unit tests**

Run: `pnpm check`
Expected: PASS. If the catalog drifts, run `pnpm skills:catalog` and commit the result.

- [x] **Step 2: Run the iterative-development evals**

Run: `pnpm evals skills/iterative-development`
Expected: PASS. If `opencode/big-pickle` is unavailable, set `EVAL_MODEL` to an
available model.

- [x] **Step 3: Commit any catalog change**

```bash
git add skills/index.json
git commit -m "chore: regenerate skill catalog"
```
