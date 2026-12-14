<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Refine Auto-Transition Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `refine` move a fully answered issue to `ready` instead of leaving it in `refining`.

**Architecture:** One skill edit plus a content pin and a new eval file. Step 4 owns refining → ready through the `jira-workflow` move rule. The catalog gains the new version.

**Tech Stack:** Markdown skills, Vitest content tests, OpenCode eval sandbox, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-14-refine-auto-transition-design.md`

## Global Constraints

- Step 2 owns captured → refining. No change to step 2.
- No new status or transition.
- No change to the pause path.
- No breakdown in `refining`.
- Open questions leave the issue in `refining`.
- The phase skill names only `tracker.statuses.*` keys, never literal statuses.
- Version moves to `26.12.4` in `.kimi-plugin/plugin.json` and `package.json`.

## Review Focus

- An issue with open questions must stay in `refining`. Pin: the move sentence follows the answered-questions sentence.
- Step 2 must keep owning captured → refining, unchanged. Pin: the step 2 strings stay.
- The pause path must not change. Pin: `Do not infer the next phase` stays.
- The phase skill must not gain literal status names. Pin: `PHASE_FORBIDDEN` covers it.
- The catalog must reflect the new version. Pin: `pnpm skills:check` in Task 4.

---

### Task 1: Commit the spec and this plan

**Files:**

- Create: `docs/superpowers/specs/2026-12-14-refine-auto-transition-design.md`
- Create: `docs/superpowers/plans/2026-12-14-refine-auto-transition.md`

**Interfaces:**

- Consumes: nothing.
- Produces: the spec path Task 4 cites; the plan link on XTC-121.

- [ ] **Step 1: Commit**

```bash
git add docs/superpowers/specs/2026-12-14-refine-auto-transition-design.md docs/superpowers/plans/2026-12-14-refine-auto-transition.md
git commit -m "docs: add refine auto-transition spec and plan"
```

---

### Task 2: Pin the new step-4 contract

**Files:**

- Modify: `scripts/phase-skill-content.test.ts:48-61`
- Modify: `skills/refine/SKILL.md:33-34`

**Interfaces:**

- Consumes: the spec's replacement text.
- Produces: `refine` moves a fully answered issue to `tracker.statuses.ready`.

- [ ] **Step 1: Write the failing pin**

In the refine pin list, replace
`"Leave the issue in \`tracker.statuses.refining\`"` with:

```ts
"Move the issue to `tracker.statuses.ready`",
"Use the `jira-workflow` move rule",
```

Add an ordering assertion after the pin call, like the implement gate:

```ts
const text = readFileSync("skills/refine/SKILL.md", "utf8").replace(/\s+/g, " ");
const stop = text.indexOf("Stop when all outstanding questions have been answered");
const move = text.indexOf("Move the issue to `tracker.statuses.ready`");
expect(stop).toBeGreaterThan(-1);
expect(move).toBeGreaterThan(stop);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run scripts/phase-skill-content.test.ts`
Expected: FAIL because step 4 still leaves the issue in `refining`.

- [ ] **Step 3: Replace step 4**

Replace lines 33-34 of `skills/refine/SKILL.md` with the spec's
replacement text. Keep `Do not infer the next phase`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec vitest run scripts/phase-skill-content.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/phase-skill-content.test.ts skills/refine/SKILL.md
git commit -m "feat(refine): move refined issues to ready"
```

---

### Task 3: Add the refine evals

**Files:**

- Create: `skills/refine/tests/evals.test.ts`

**Interfaces:**

- Consumes: the updated `skills/refine/SKILL.md`.
- Produces: `pnpm evals skills/refine` exits 0.

- [ ] **Step 1: Write the load cases**

Three cases share the phrase `refine phase trigger`. Prompts:

1. `can you refine XTC-121 for me?`
2. `I just moved the ticket into refinement; ask me your questions`
3. `we answered every refinement question for the ticket; finish the refine phase`

Each asserts `assertSkillLoads(prompt, "refine")`.

- [ ] **Step 2: Run the evals**

Run: `pnpm evals skills/refine`
Expected: PASS, 3 cases, 3 iterations each.

- [ ] **Step 3: Commit**

```bash
git add skills/refine/tests/evals.test.ts
git commit -m "test(refine): add skill evals"
```

---

### Task 4: Bump the version and regenerate the catalog

**Files:**

- Modify: `.kimi-plugin/plugin.json:3`
- Modify: `package.json:3`
- Modify: `skills/index.json`

**Interfaces:**

- Consumes: the skill edit from Task 2.
- Produces: catalog version `26.12.4`.

- [ ] **Step 1: Bump the version**

Set `26.12.3` to `26.12.4` in `.kimi-plugin/plugin.json` and `package.json`.

- [ ] **Step 2: Regenerate and check the catalog**

Run: `pnpm skills:catalog && pnpm skills:check`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add .kimi-plugin/plugin.json package.json skills/index.json
git commit -m "chore: bump version to 26.12.4"
```

---

### Task 5: Verify the suite

**Files:**

- Modify: none. Commit only on drift.

**Interfaces:**

- Consumes: all earlier tasks.
- Produces: a green suite.

- [ ] **Step 1: Run the full gate**

Run: `pnpm check`
Expected: PASS.

- [ ] **Step 2: Run the refine evals**

Run: `pnpm evals skills/refine`
Expected: PASS.

- [ ] **Step 3: Commit any catalog drift**

```bash
git add skills/index.json
git commit -m "chore: regenerate skill catalog"
```
