<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Completion Retrospective Open-Issue Query Design

## Intent

`completion-retrospective` step 4 reads open issues in one Jira call.

## Why

Step 4 says to read open issues in `tracker.project`. Agents query the full
project, receive a truncated page, then query again with an open-status filter.
The extra query costs tokens and steps on every retrospective.

The skill is shared, so the change affects all retrospectives.

## Decisions

- Change `skills/completion-retrospective/SKILL.md` step 4 to query open issues
  with one JQL statement:
  `project = <tracker.project> AND statusCategory != Done ORDER BY key ASC`.
- `statusCategory != Done` excludes the configured done and dropped statuses in
  one query. It names no tracker status.
- Keep the duplicate check and the rule that treats statuses other than
  `tracker.statuses.done` and `tracker.statuses.dropped` as open.
- Add a content test in `scripts/skill-retrospective-content.test.ts` that
  requires the `statusCategory != Done` filter in step 4.
- Change the XTC-106 label from `project:base-template` to
  `project:agent-skills`.

## Non-goals

- No change to `jira-workflow`.
- No new Jira status, field, or query mode.
- No change to other skills.
- No per-repository retrospective behavior.

## Verification

- `scripts/skill-retrospective-content.test.ts` pins the filtered query.
- `pnpm check` passes.
