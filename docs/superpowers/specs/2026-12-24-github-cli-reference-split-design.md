<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# GitHub CLI Reference Split Design

## Intent

github's SKILL.md carries the whole gh CLI route — the review POST recipe,
the bot-dedup query, the GraphQL fallback — that serves only sessions
without MCP tools. Move it to one reference file so the skill body serves
the route it prefers.

## Why

- The github MCP server was registered on 2026-12-15. Sessions with it never
  run the CLI route but pay ~70 of 124 lines for it on every load.
- The repo splits this way: git-workflow and docs-creator route to
  `references/`; java-creator split tool-specific topics the same way
  (2026-11-03).
- One home for the CLI route. The planned ghb `gh` passthrough and gh's
  agent-hint opt-out (cli/cli#15113) each rewrite it once, not per section.

## Goals

- gh CLI invocations live in `skills/github/references/gh-cli.md`.
- SKILL.md keeps the routing, the review anchoring semantics, and a
  spelled-out MCP route — today one vague line.
- Triggers unchanged: description and frontmatter untouched.

## Non-goals

- using-xenoterracide's four-line startup fallback stays inline; it is under
  the 50-line inline bar.
- No `ghb gh` routing yet — ghb has not shipped it. The reference is where
  it lands.

## Approaches

1. Keep inline; MCP sessions keep paying the dead weight.
2. Delete the CLI route; sessions without MCP lose the recipe.
3. Split by procedure: one reference per task.
4. Split by route: one reference for every gh invocation. (picked)

Picked 4: the route is the condition. Sessions without MCP need all of it
at once; sessions with MCP need none of it. One file matches the condition.

## Decisions

- New file: `skills/github/references/gh-cli.md`, title "gh CLI", SPDX
  PolyForm block at the top, matching the sibling references.
- It takes: `GH_PAGER=cat`, the head-SHA read, the review POST heredoc, the
  bot-dedup query, both GraphQL queries.
- SKILL.md keeps: Tool Priority with the pointer "No MCP tools? Read
  `references/gh-cli.md` before running any gh command", Why MCP Over CLI,
  the review procedure and anchoring semantics, and the MCP route spelled
  out: `pull_request_review_write` method `create`, then
  `add_comment_to_pending_review` per finding, then
  `pull_request_review_write` method `submit_pending`.
- The MCP route carries `body` on `submit_pending`, not `create`: the
  server drops `body` on a pending create and rejects adding it later
  (github/github-mcp-server#3948). `commitID` rides on `create`.
- The anchoring semantics stay in SKILL.md because both routes bind them:
  MCP review comments take the same `path`, `line`, `side`, and the MCP
  server's own docs do not teach them.
- The bot-dedup rule stays in SKILL.md. The gh query moves; MCP lists prior
  comments through `pull_request_read` method `get_review_comments`.
- New eval cases share the phrase "routes the inline review" so one `-t`
  filter selects the group.

## Testing

- RED first. `skills/github/tests/evals.test.ts`, run against current
  SKILL.md:
  - "routes the inline review through the gh cli reference" — failed as
    designed: no reference exists to read.
  - "routes the inline review through mcp tools" — dropped: it passed at
    RED because the model names the GitHub MCP tools without the body. An
    eval that passes without the skill gates nothing.
- GREEN after the split: the surviving case passes at full iterations.
- `skill-reviewer` on the finished skill, gating the MCP route's spelling.
- The sandbox supports the CLI route: the gh stub answers the review POST,
  the comment list, and the diff probes; `repo: true` plus a fixture put a
  matching src/app.sh in the workdir; the prompt grants the repo, the head
  SHA, and the diff fact. A repo-less `gh: "stub"` option was tried and cut:
  git had no remote while gh claimed one, and the run read the stub script.

## Verification

- `pnpm evals skills/github` passes.
- `pnpm skills:catalog` regenerates `skills/index.json`; pre-push lint
  covers prettier, reuse, and the catalog check.

## Left to the builder

- None. All decisions are settled above.

## Future work

- Draft PR #398 migrates evals to promptfoo; these cases carry over as
  prompt plus assertions.
- The ghb `gh` passthrough, when ghb ships it, routes the reference's
  commands through ghb and cuts gh's agent-hint noise (cli/cli#15113).
