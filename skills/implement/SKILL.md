---
name: implement
description: |
  Use when the user names the implement phase or asks to implement a Jira
  issue. Use when work starts from a plan.
license: CC-BY-NC-SA-4.0
metadata:
  copyright: Caleb Cushing
---

<!--
SPDX-FileCopyrightText: Copyright © 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Implement

Read `.config/agent/project.yaml` before tracker work. When it is missing,
stop and name the path. Use `jira-workflow` for issue reads, moves, and
comments.

This skill owns the `implement phase` and the `tracker.statuses.building` role.

## Required Companion Skills

- **`jira-workflow`** — issue reads, moves, and comments
- **`writing-plans`** — plan file format and location
- **`hemingway`** — issue comments are prose

## Procedure

1. Read `.config/agent/project.yaml`. Read the named issue. Read the plan
   linked from its description. A design note is not a plan; a plan link
   points under `docs/superpowers/plans/`.
2. When the description links no plan, write one with `writing-plans` and
   commit it under `docs/superpowers/plans/`. Link it from the description.
   This phase is the selected execution method: continue after the commit
   and link. A missing plan never blocks.
3. Start the first work item. Move the issue to
   `tracker.statuses.building` when that item starts. Use the `jira-workflow`
   move rule.
4. Work the plan. Use `jira-workflow` for tracker operations. Create Subtasks
   only when the plan says the work spans sessions or ships as multiple PRs.
   Do not create write-only Subtask batches that mirror the plan.
5. Do not infer the next phase. The caller names it.

## Non-goals

- No new status or transition.
- No work outside a plan.
- No blanket Subtask creation.
- No Jira field, tool, or transition rules copied from `jira-workflow`.
