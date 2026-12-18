---
name: refine
description: |
  Use when the user names the refine phase or asks to refine a Jira issue.
  Use when refinement questions follow a tracker move.
---

# Refine

Read `.config/agent/project.yaml` before tracker work. When it is missing,
stop and name the path. Use `jira-workflow` for issue reads, moves, and
comments.

This skill owns the `refine phase` and the `tracker.statuses.refining` role.

## Required Companion Skills

- **`jira-workflow`** — issue reads, moves, and comments
- **`hemingway`** — refinement questions and design notes are prose

## Procedure

1. Read `.config/agent/project.yaml`. Read the named issue. Stop and name the
   current status when the issue is not in `tracker.statuses.captured` or
   `tracker.statuses.refining`.
2. When the issue is in `tracker.statuses.captured`, move it to
   `tracker.statuses.refining` before questions. When the issue is already in
   `tracker.statuses.refining`, keep it there. Use the `jira-workflow` move
   rule. Do not cache the status.
3. Ask refinement questions until all outstanding questions are answered. Put
   the agreed spec in the issue description. Do not add a breakdown while the
   issue is in `tracker.statuses.refining`.
4. Stop when all outstanding questions have been answered. Write the agreed
   spec under `docs/superpowers/specs/` and commit it. Link it from the issue
   description. Move the issue to `tracker.statuses.ready`. Use the
   `jira-workflow` move rule.
5. After the spec commit and move succeed, call `compact_session` when the tool
   is available. If it is unavailable, skip compaction and continue to the
   handoff. End with the handoff: ticket key, next phase (`implement`), and
   design note path. Do not copy the full spec. Do not compact after a stop,
   blocked state, or failed precondition. Do not invoke the next phase; the
   caller names it.

## Non-goals

- No new status or transition.
- No breakdown in `tracker.statuses.refining`.
- No Jira field, tool, or transition rules copied from `jira-workflow`.

<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
-->
