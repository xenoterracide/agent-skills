---
name: github
description: |
  Use when interacting with GitHub repositories, issues, pull requests, review
  comments, or GraphQL operations.
---

# GitHub Skill

This skill covers **GitHub platform tools and APIs** — MCP tools, the `gh` CLI,
and GraphQL queries. It is GitHub-specific; for commit/push/PR workflow
mechanics (which are platform-agnostic), use the `git-workflow` skill instead.

## Tool Priority

1. **Prefer MCP tools** - Use GitHub MCP tools when available (e.g., `pull_request_read`, `issue_write`)
2. **No MCP tools?** Read `references/gh-cli.md` before running any gh command. The reference also carries the GraphQL queries REST does not cover.

## Why MCP Over CLI

- More reliable structured responses (no parsing shell output)
- Built-in authentication handling
- Safer (no shell injection risks)
- Better error messages

## Create a PR Review with Inline Comments

One review carries every anchored finding. The anchoring rules bind both
routes; MCP comments take the same `path`, `line`, and `side`.

With MCP tools:

1. `pull_request_review_write`, method `create`: a pending review. Pass
   `commitID`, the head SHA; `pull_request_read` returns it. Omit `event` —
   providing it submits the review at once. Omit `body` — a pending create
   drops it.
2. `add_comment_to_pending_review`: one call per finding — `subjectType:
"LINE"`, `path`, `line`, `side`, `body`.
3. `pull_request_review_write`, method `submit_pending`, with `event` and
   `body`. `event` is `REQUEST_CHANGES` or `COMMENT`; never approve. `body`
   carries findings not on the diff, under "Not on the diff".

Without MCP tools, `references/gh-cli.md` holds the commands: the head-SHA
read, the review POST, the bot-dedup query.

- `side` picks the file: `RIGHT` for an added or unchanged line, `LEFT` for a
  deletion.
- `line` counts the file `side` picks. `RIGHT` counts the file at the reviewed
  commit; `LEFT` counts the base file.
- A multi-line range starts at `start_line` — `startLine` in MCP — and needs
  `start_side` (`startSide` in MCP), matching the side. Omitting it returns 422.
- A line outside the diff returns 422. CLI: the whole POST fails — remove the
  comment, move its text to `body` under `Not on the diff`, repost. MCP: the
  failed call adds nothing — move only its text to the submission `body`,
  then submit; earlier comments stay pending.
- Skip a finding the bot already posted at the same path and line. List prior
  comments with `pull_request_read`, method `get_review_comments`.

<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
-->
