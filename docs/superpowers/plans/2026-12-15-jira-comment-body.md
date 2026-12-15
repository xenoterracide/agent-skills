<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Jira Comment Body Rule Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop the failed `addOrEditJiraIssueComment` call that passes `body` instead of `commentBody`.

**Architecture:** One rule under Update issues in `skills/jira-workflow/SKILL.md` plus a live eval case in `skills/jira-workflow/tests/evals.test.ts`.

**Tech Stack:** Markdown skill, Vitest eval file, OpenCode eval sandbox, pnpm.

**Spec:** XTC-114 description (`https://xenoterracide.atlassian.net/browse/XTC-114`)

## Global Constraints

- Pass comment text to `addOrEditJiraIssueComment` in `commentBody`, not `body`.
- No general schema rule.
- No change to other skills.
- No eval helper change.
- Markdown prose follows `hemingway`.

## Review Focus

- `detectProse` strips inline code, so the model must answer plainly. Pin: the eval prompt asks for plain text, and the assertion checks `commentBody` in prose.
- The rule must sit under Update issues, not Move issues. Pin: the diff in Task 2.
- Other Jira rules must keep passing. Pin: `pnpm check` in Task 2.

---

### Task 1: Commit this plan

**Files:**

- Create: `docs/superpowers/plans/2026-12-15-jira-comment-body.md`

**Interfaces:**

- Consumes: nothing.
- Produces: the plan link on XTC-114.

- [ ] **Step 1: Commit**

```bash
git add docs/superpowers/plans/2026-12-15-jira-comment-body.md
git commit -m "docs: add jira comment body plan"
```

---

### Task 2: Add the commentBody rule and eval

**Files:**

- Modify: `skills/jira-workflow/SKILL.md:96-103`
- Modify: `skills/jira-workflow/tests/evals.test.ts`

**Interfaces:**

- Consumes: the spec from XTC-114.
- Produces: the `commentBody` rule and a passing eval case.

- [ ] **Step 1: Write the failing eval**

Append to `skills/jira-workflow/tests/evals.test.ts`:

```ts
it("loads and names commentBody for Jira comment input", () => {
  assertSkillBehavior(
    "Which skill should I use? I need to update a Jira ticket with a comment. Which input carries the text for addOrEditJiraIssueComment? Reply with the field name in plain text, no backticks.",
    "jira-workflow",
    {
      prose: { includes: ["commentBody"] },
    },
  );
});
```

- [ ] **Step 2: Run the eval to verify it fails**

Run: `EVAL_ITERATIONS=1 pnpm evals skills/jira-workflow -t "commentBody"`
Expected: FAIL — prose lacks `commentBody`.

- [ ] **Step 3: Add the rule**

Under `## Update issues` in `skills/jira-workflow/SKILL.md`, add:

```markdown
Pass comment text to `addOrEditJiraIssueComment` in `commentBody`, not
`body`.
```

- [ ] **Step 4: Run the eval to verify it passes**

Run: `pnpm evals skills/jira-workflow -t "commentBody"`
Expected: PASS, one case, three iterations.

- [ ] **Step 5: Run the unit gate**

Run: `pnpm check`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/jira-workflow/SKILL.md skills/jira-workflow/tests/evals.test.ts
git commit -m "fix(jira-workflow): name commentBody input for comments"
```

---

### Task 3: Bump the version and regenerate the catalog

**Files:**

- Modify: `.kimi-plugin/plugin.json:3`
- Modify: `package.json:3`
- Modify: `skills/index.json`

**Interfaces:**

- Consumes: the skill edit from Task 2.
- Produces: catalog version `26.12.5`.

- [ ] **Step 1: Bump the version**

Set `26.12.4` to `26.12.5` in `.kimi-plugin/plugin.json` and `package.json`.

- [ ] **Step 2: Regenerate and check the catalog**

Run: `pnpm skills:catalog && pnpm skills:check`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add .kimi-plugin/plugin.json package.json skills/index.json
git commit -m "chore: bump version to 26.12.5"
```
