<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Completion Retrospective Open-Issue Query Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Query open issues in one JQL call in `completion-retrospective` step 4.

**Architecture:** Update step 4 of `skills/completion-retrospective/SKILL.md` to pass one `statusCategory != Done` JQL query. Pin step 4 with one content test in `scripts/skill-retrospective-content.test.ts` and a behavior eval in `skills/completion-retrospective/tests/evals.test.ts` that observes Jira calls through a fake Atlassian MCP server.

**Tech Stack:** Markdown skill, Vitest, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-24-completion-retrospective-open-issues-design.md`

## Global Constraints

- Change `skills/completion-retrospective/SKILL.md` step 4 and its tests. Do not
  change `jira-workflow` or other skills.
- Use JQL
  `project = <tracker.project> AND statusCategory != Done ORDER BY key ASC`.
- Name no tracker status in the JQL.
- Keep the duplicate check. The query and the prose both define open issues by
  the Done status category.
- Markdown prose follows `hemingway`.

## Review Focus

- A later edit drops the filter and reintroduces the unfiltered query. Pin: the
  content test requires the exact JQL in step 4.
- A later edit wraps a status name such as `Done` in backticks. Pin: the
  forbidden list rejects backticked status names.
- A later edit moves the query out of step 4 or drops the duplicate rule. Pin:
  the step 4 slice requires the query, and the existing required strings stay.

---

### Task 1: Query open issues with one JQL statement

**Files:**

- Modify: `skills/completion-retrospective/SKILL.md:42-45`
- Test: `scripts/skill-retrospective-content.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: a passing `queries open issues with one JQL statement` test.

- [x] **Step 1: Write the failing test**

Append to `scripts/skill-retrospective-content.test.ts`:

```ts
it("queries open issues with one JQL statement", () => {
  const text = readFileSync("skills/completion-retrospective/SKILL.md", "utf8");
  const start = text.indexOf("\n4. ");
  const end = text.indexOf("\n5. ");

  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const stepFour = text.slice(start, end);
  expect(stepFour).toContain("with one JQL statement");
  expect(stepFour).toContain("project = <tracker.project> AND statusCategory != Done ORDER BY key ASC");
  expect(stepFour).toContain("Treat issues whose status category is not Done as open");
  expect(stepFour).not.toContain("tracker.statuses.dropped");
});
```

- [x] **Step 2: Run the test to verify it fails**

Run: `pnpm exec vitest run scripts/skill-retrospective-content.test.ts -t "queries open issues"`
Expected: FAIL — step 4 lacks the JQL statement.

- [x] **Step 3: Add the JQL statement to step 4**

Replace lines 42-45 of `skills/completion-retrospective/SKILL.md` with:

```markdown
4. Read open issues in `tracker.project` with one JQL statement:
   `project = <tracker.project> AND statusCategory != Done ORDER BY key ASC`.
   Treat issues whose status category is not Done as open. Treat a finding as a
   duplicate when an open issue names the same target and the same change,
   whatever the wording or count.
```

- [x] **Step 4: Run the test to verify it passes**

Run: `pnpm exec vitest run scripts/skill-retrospective-content.test.ts -t "queries open issues"`
Expected: PASS.

- [x] **Step 5: Run the check gate**

Run: `pnpm check`
Expected: PASS.

- [x] **Step 6: Commit**

```bash
git add skills/completion-retrospective/SKILL.md scripts/skill-retrospective-content.test.ts
git commit -m "fix(skills): query open issues in one retrospective call"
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
- Produces: catalog version `26.12.12`.

- [x] **Step 1: Bump the version**

Set `26.12.11` to `26.12.12` in `.kimi-plugin/plugin.json` and
`package.json`.

- [x] **Step 2: Regenerate and check the catalog**

Run: `pnpm skills:catalog && pnpm skills:check`
Expected: PASS with version `26.12.12`.

- [x] **Step 3: Run the check gate**

Run: `pnpm check`
Expected: PASS.

- [x] **Step 4: Commit**

```bash
git add .kimi-plugin/plugin.json package.json skills/index.json
git commit -m "chore: bump version to 26.12.12"
```

---

### Task 3: Apply the PR review round

**Files:**

- Modify: `skills/completion-retrospective/SKILL.md`
- Modify: `skills/completion-retrospective/tests/evals.test.ts`
- Modify: `scripts/skill-retrospective-content.test.ts`
- Modify: `scripts/eval-stubs.ts`, `scripts/eval-sandbox.ts`, `scripts/eval-helpers.ts`
- Add: `scripts/eval-jira-mcp.mjs`
- Modify: `scripts/eval-stubs.test.ts`, `scripts/eval-helpers.test.ts`

**Interfaces:**

- Consumes: PR #402 review — the prose and JQL disagree on "open"; the content
  test does not observe agent behavior.
- Produces: aligned Done-category prose and a fake Atlassian MCP server whose
  call log the behavior eval checks.

- [x] Align step 4 prose with `statusCategory != Done`; the content test pins
      the phrase and rejects the old status-name list.
- [x] Add the fake Atlassian MCP server, register it in the isolated OpenCode
      config, and read its call log in `runPrompt`.
- [x] Add the behavior eval that asserts one project JQL query with
      `statusCategory != Done` per run.
- [x] Cover the stub and observer with unit tests.
- [x] Run the behavior eval RED against the old skill text (fails on two
      unfiltered project JQL calls), then GREEN at full iterations (3 runs pass).
- [x] Commit, push, settle checks, reply to both review threads.

---

### Task 4: Apply the second PR review round

**Files:**

- Modify: `skills/completion-retrospective/SKILL.md`
- Modify: `scripts/skill-retrospective-content.test.ts`
- Modify: `.kimi-plugin/plugin.json`, `package.json`, `skills/index.json`
- Modify: `docs/superpowers/specs/2026-12-24-completion-retrospective-open-issues-design.md`

**Interfaces:**

- Consumes: PR #402 review — step 4 conflicts with the generic `jira-workflow`
  project read; merging develop `#401` dropped the catalog version diff.
- Produces: step 4 that replaces the generic read, and catalog version
  `26.12.13`.

- [x] State that step 4 replaces the `jira-workflow` project read and forbids
      running the generic project query. Pin the statement in the content test.
- [x] Bump the version from `26.12.12` to `26.12.13` and regenerate the catalog.
- [x] Run the behavior eval at full iterations (6 runs pass across two full
      runs).
- [x] Commit, push, settle checks, reply to the review thread.
