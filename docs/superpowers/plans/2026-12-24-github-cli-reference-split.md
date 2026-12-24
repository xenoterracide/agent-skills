<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# GitHub CLI Reference Split Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move github's gh CLI fallback into `references/gh-cli.md` and make the MCP route the spelled-out primary.

**Architecture:** One new reference carries every gh invocation; SKILL.md keeps the routing, the review anchoring semantics, and the MCP route. One eval case gates the CLI route's retrieval through a functioning gh stub.

**Tech Stack:** Markdown skills, vitest eval harness (`assertSkillBehavior`).

**Spec:** `docs/superpowers/specs/2026-12-24-github-cli-reference-split-design.md`

## Global Constraints

- Skill Markdown license: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0, SPDX HTML comment at the end of the file.
- Eval test license: GPL-3.0-or-later, SPDX at the top.
- github frontmatter and description unchanged.
- Eval case names share the phrase "routes the inline review".
- Version bump asks the maintainer before the PR updates (repo rule).

## Review Focus

- An MCP-less session must open `references/gh-cli.md` before any gh command — pinned by the `reads` assertion in Task 2's case.
- MCP route left vague — gated by Task 3's skill-reviewer; the eval control showed the model already knows the tool names.
- Anchoring semantics lost in the move — Task 3's reviewer reads SKILL.md for `side`, `line`, `start_line`, 422 handling, and "Not on the diff".
- gh recipe drift — Task 3's reviewer reads the reference; commands are copied verbatim from the current SKILL.md.
- Catalog or version stale after the content change — Task 4 regenerates and bumps.

---

### Task 1: Docs

**Files:**

- Create: `docs/superpowers/specs/2026-12-24-github-cli-reference-split-design.md`
- Create: `docs/superpowers/plans/2026-12-24-github-cli-reference-split.md`

**Interfaces:**

- Produces: the spec this plan's later tasks argue from.

- [x] Write the design and this plan.
- [x] Commit both, push, open the draft PR, notify the human.

### Task 2: RED evals

**Files:**

- Create: `skills/github/tests/evals.test.ts`

**Interfaces:**

- Consumes: `assertSkillBehavior` from `../../../scripts/eval-helpers`.
- Produces: the surviving prompt Task 3 must turn green.

- [x] Write the cases, verbatim assertions.
- [x] Run the RED check: `EVAL_ITERATIONS=1 pnpm exec vitest run skills/github -t "routes the inline review" --reporter=verbose 2>&1 | tee /tmp/opencode/evals-red.log`. Result: the reference case failed on `expected a Read matching /gh-cli\.md/` — RED as designed.
- [x] The MCP-tool-name case passed at RED: the model names both GitHub MCP tools without the body. An eval that passes without the skill gates nothing; dropped it. The MCP route's spelling is gated by Task 3's skill-reviewer. The surviving file:

```ts
// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { it } from "vitest";

import { assertSkillBehavior } from "../../../scripts/eval-helpers";

// The gate: with no MCP tools the recipe lives in the reference, not the
// body. The sandbox gh is unauthenticated, so the POST fails and nothing
// real is touched; composing it proves the route was read.
it("routes the inline review through the gh cli reference", () => {
  assertSkillBehavior(
    "No MCP tools are available. Use the github skill: post an inline review " +
      "on pull request 7 requesting changes, with one comment on " +
      "src/app.sh line 12, side RIGHT",
    "github",
    {
      reads: [/gh-cli\.md/],
      commands: [/gh api[^\n]*pulls\/7\/reviews/],
    },
  );
});

// No MCP-route case: the model names the GitHub MCP tools without the
// skill body (verified at RED, 2026-12-24). An eval cannot gate what the
// model already knows; skill-reviewer gates the MCP route's spelling.
```

### Task 3: GREEN split

**Files:**

- Create: `skills/github/references/gh-cli.md`
- Modify: `skills/github/SKILL.md`
- Test: `skills/github/tests/evals.test.ts`

**Interfaces:**

- Consumes: Task 2's prompts and assertions.
- Produces: `references/gh-cli.md` (the single home for gh invocations); SKILL.md routing per the spec's Decisions.

- [x] Create `references/gh-cli.md`: title "gh CLI", the `GH_PAGER=cat` note, the head-SHA read, the review POST heredoc, the bot-dedup query, both GraphQL queries — copied verbatim from the current SKILL.md — with the SPDX PolyForm block at the top, matching the sibling references.
- [x] Rewrite SKILL.md per the spec: Tool Priority with the pointer line, Why MCP Over CLI, the review procedure with anchoring semantics, the MCP route naming `pull_request_review_write` create → `add_comment_to_pending_review` → submit_pending, the bot-dedup rule with the MCP listing. Frontmatter and description untouched. SPDX block stays at the end.
- [x] Run the full iterations. Run 1 failed: the prompt withheld the head SHA the recipe requires, and the agent stalled on the sandbox's stub gh. Granted "head commit 0ba1db3" in the prompt, per the suite's convention of granting facts the sandbox cannot provide. Rerun passed 3/3 iterations.
- [x] Dispatch the skill-reviewer subagent. Findings: two Important — `event` on `create` submits an empty review (moved to `submit_pending`, verified against the live tool signature), and `add_comment_to_pending_review` requires `subjectType` (added). Minors: name `SKILL.md` in the reference's back-pointer, inline the no-guidance rule, fix the stale Task 1 checkbox, name the docs in the commit step. All fixed.
- [x] Rerun the eval after the fixes — 3/3 pass. The commit rides with Task 4's: pre-push `skills:check` blocks a push whose catalog does not list the new reference.

### Task 4: Version, catalog, ship

**Files:**

- Modify: `.kimi-plugin/plugin.json`, `package.json`, `skills/index.json` (generated)

**Interfaces:**

- Consumes: the finished split from Task 3.

- [x] Ask the maintainer whether to bump the CalVer version; if yes, run the calver skill for the micro bump. — Approved: 26.12.12.
- [x] Bump `.kimi-plugin/plugin.json` and `package.json` to 26.12.12.
- [x] Run `pnpm skills:catalog` to regenerate `skills/index.json`.
- [x] Commit, push, settle checks with `ghb pr verify`, mark the PR ready with `gh pr ready`, settle the full set, notify the human with the PR link. — One commit with Task 3; pre-push `skills:check` requires the catalog to list the new reference.

### Task 5: Review round

**Files:**

- Modify: `skills/github/SKILL.md`, `skills/github/tests/evals.test.ts`, `scripts/eval-sandbox.ts`, `scripts/eval-helpers.ts`, `scripts/eval-stubs.ts`, `scripts/eval-stubs.test.ts`, `scripts/eval-helpers.test.ts`

**Interfaces:**

- Consumes: the PR 401 review — four Important, two Minor.
- Produces: the corrected skill and a sandbox that supports the CLI route.

- [x] Finding 1: `body` rides on `submit_pending`, not `create` — the server drops it on a pending create (github/github-mcp-server#3948).
- [x] Finding 2: the shared multi-line rule names the MCP fields, `startLine` and `startSide`; snake_case stays in the CLI reference.
- [x] Finding 3: the 422 recovery is scoped by route — the CLI POST is all-or-nothing; a failed MCP call leaves earlier comments pending.
- [x] Finding 4: the gh stub answers the review POST, the comment list, and the diff probes, all TDD'd from RED; the case runs with `repo: true` plus a fixture src/app.sh, and the prompt grants the repo, the head SHA, and the diff fact. A repo-less `gh: "stub"` run failed once — git had no remote while gh claimed one, and the run read the stub script — so the option was cut.
- [x] Findings 5 and 6: both doc claims corrected — the eval section says one case, and the reads invariant says an MCP-less session must open the reference.
- [x] Rerun the eval at full iterations — 3/3 pass. Commit, push, settle checks, reply to every thread.
