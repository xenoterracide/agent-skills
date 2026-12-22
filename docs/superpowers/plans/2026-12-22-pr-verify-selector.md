<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# PR Verify Selector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pass the PR selector in every `ghb pr verify` example in `skills/git-workflow/references/pull-request.md` and `skills/git-workflow/SKILL.md`.

**Architecture:** Replace bare commands in the reference and the skill entrypoint. Add one content test in `scripts/skill-content.test.ts`.

**Tech Stack:** Markdown skill, Vitest, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-22-pr-verify-selector-design.md`

## Global Constraints

- Scope the edit to `skills/git-workflow/references/pull-request.md` and
  `skills/git-workflow/SKILL.md`.
- Each verify example uses `ghb pr verify <PR>`.
- No bare `ghb pr verify` remains in either file.
- Do not change verify examples in other skills.
- Markdown prose follows `hemingway`.

## Review Focus

- A prose command without backticks still counts. Pin: the regex matches
  `ghb pr verify` with any following text except ` <PR>`.
- Other skills keep their existing examples. Pin: the test reads only the two
  git-workflow files.

---

### Task 1: Select the PR in verify examples

**Files:**

- Modify: `skills/git-workflow/references/pull-request.md:30,52,102,118,125,134`
- Modify: `skills/git-workflow/SKILL.md:31,64,66`
- Test: `scripts/skill-content.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: a passing `passes the PR selector to ghb pr verify` test.

- [ ] **Step 1: Write the failing test**

Append to `scripts/skill-content.test.ts`:

```ts
it("passes the PR selector to ghb pr verify", () => {
  for (const path of ["skills/git-workflow/references/pull-request.md", "skills/git-workflow/SKILL.md"]) {
    const text = readFileSync(path, "utf8");
    expect(text).toContain("`ghb pr verify <PR>`");
    expect(text).not.toMatch(/ghb pr verify(?! <PR>)/);
  }
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run scripts/skill-content.test.ts -t "passes the PR selector"`
Expected: FAIL — `not.toMatch` finds bare `ghb pr verify`.

- [ ] **Step 3: Add the PR selector to each verify example**

Replace each bare `ghb pr verify` occurrence in
`skills/git-workflow/references/pull-request.md` and
`skills/git-workflow/SKILL.md` with `ghb pr verify <PR>`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm exec vitest run scripts/skill-content.test.ts -t "passes the PR selector"`
Expected: PASS.

- [ ] **Step 5: Run the unit gate**

Run: `pnpm check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/git-workflow/references/pull-request.md skills/git-workflow/SKILL.md scripts/skill-content.test.ts
git commit -m "fix(skills): pass PR selector to ghb pr verify"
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
- Produces: catalog version `26.12.10`.

- [ ] **Step 1: Bump the version**

Set `26.12.9` to `26.12.10` in `.kimi-plugin/plugin.json` and `package.json`.

- [ ] **Step 2: Regenerate and check the catalog**

Run: `pnpm skills:catalog && pnpm skills:check`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add .kimi-plugin/plugin.json package.json skills/index.json
git commit -m "chore: bump version to 26.12.10"
```
