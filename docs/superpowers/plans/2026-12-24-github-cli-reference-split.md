<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# GitHub CLI Reference Split Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move github's gh CLI fallback into `references/gh-cli.md` and make the MCP route the spelled-out primary.

**Architecture:** One new reference carries every gh invocation; SKILL.md keeps the routing, the review anchoring semantics, and the MCP route. Two eval cases gate retrieval on both routes.

**Tech Stack:** Markdown skills, vitest eval harness (`assertSkillBehavior`).

**Spec:** `docs/superpowers/specs/2026-12-24-github-cli-reference-split-design.md`

## Global Constraints

- Skill Markdown license: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0, SPDX HTML comment at the end of the file.
- Eval test license: GPL-3.0-or-later, SPDX at the top.
- github frontmatter and description unchanged.
- Eval case names share the phrase "routes the inline review".
- Version bump asks the maintainer before the PR updates (repo rule).

## Review Focus

- MCP-less session never opens the reference — pinned by the `reads` assertion in Task 2's first case.
- MCP route left vague — pinned by the tool-name prose assertions in Task 2's second case.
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
- [ ] Commit both, push, open the draft PR, notify the human.

### Task 2: RED evals

**Files:**

- Create: `skills/github/tests/evals.test.ts`

**Interfaces:**

- Consumes: `assertSkillBehavior` from `../../../scripts/eval-helpers`.
- Produces: the two prompts Task 3 must turn green.

- [ ] Write the two cases below, verbatim assertions.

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

// The gate: the MCP route names its tools. The one-liner that preceded the
// split named none.
it("routes the inline review through mcp tools", () => {
  assertSkillBehavior(
    "According to the github skill, how do you post a review with inline " + "comments when MCP tools are available?",
    "github",
    {
      prose: { includes: [/pull_request_review_write/, /add_comment_to_pending_review/] },
    },
  );
});
```

- [ ] Run `EVAL_ITERATIONS=1 pnpm exec vitest run skills/github -t "routes the inline review" --reporter=verbose 2>&1 | tee /tmp/opencode/evals-red.log`. Expected: both cases FAIL — the first on `expected a Read matching /gh-cli\.md/`, the second on the tool-name prose.
- [ ] If the second case passes at RED, the model guessed the tool names; add `/submit_pending/` to its includes and rerun.

### Task 3: GREEN split

**Files:**

- Create: `skills/github/references/gh-cli.md`
- Modify: `skills/github/SKILL.md`
- Test: `skills/github/tests/evals.test.ts`

**Interfaces:**

- Consumes: Task 2's prompts and assertions.
- Produces: `references/gh-cli.md` (the single home for gh invocations); SKILL.md routing per the spec's Decisions.

- [ ] Create `references/gh-cli.md`: title "gh CLI", the `GH_PAGER=cat` note, the head-SHA read, the review POST heredoc, the bot-dedup query, both GraphQL queries — copied verbatim from the current SKILL.md — plus the SPDX PolyForm block at the end.
- [ ] Rewrite SKILL.md per the spec: Tool Priority with the pointer line, Why MCP Over CLI, the review procedure with anchoring semantics, the MCP route naming `pull_request_review_write` create → `add_comment_to_pending_review` → submit_pending, the bot-dedup rule with the MCP listing. Frontmatter and description untouched. SPDX block stays at the end.
- [ ] Run the full iterations: `pnpm evals skills/github --reporter=verbose 2>&1 | tee /tmp/opencode/evals-green.log` (background; the run forks `opencode run` per case per iteration). Expected: both cases PASS.
- [ ] Dispatch the skill-reviewer subagent with `skills/docs-creator/references/skill-reviewer-template.md` against the changed skill; fix findings; rerun the evals if any wording moved.
- [ ] Commit evals + split together, push.

### Task 4: Version, catalog, ship

**Files:**

- Modify: `.kimi-plugin/plugin.json`, `package.json`, `skills/index.json` (generated)

**Interfaces:**

- Consumes: the finished split from Task 3.

- [ ] Ask the maintainer whether to bump the CalVer version; if yes, run the calver skill for the micro bump.
- [ ] Bump `.kimi-plugin/plugin.json` and `package.json` to the same version.
- [ ] Run `pnpm skills:catalog` to regenerate `skills/index.json`.
- [ ] Commit, push, settle checks with `ghb pr verify`, mark the PR ready with `gh pr ready`, settle the full set, notify the human with the PR link.
