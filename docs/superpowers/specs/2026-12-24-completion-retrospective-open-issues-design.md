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
- Step 4 replaces the generic `jira-workflow` project read and forbids running
  that query. `jira-workflow` stays unchanged.
- Keep the duplicate check. The query and the prose define open issues by the
  Done status category.
- Add a content test in `scripts/skill-retrospective-content.test.ts` that
  requires the Done-category prose, the replacement statement, and the
  `statusCategory != Done` filter.
- Add a behavior eval in `skills/completion-retrospective/tests/evals.test.ts`
  that observes the Jira search calls through a fake Atlassian MCP server.
- Change the XTC-106 label from `project:base-template` to
  `project:agent-skills`.

## Non-goals

- No change to `jira-workflow`.
- No new Jira status, field, or query mode.
- No change to other skills.
- No per-repository retrospective behavior.

## Verification

- `scripts/skill-retrospective-content.test.ts` pins the filtered query, the
  replacement statement, and the Done-category prose.
- `skills/completion-retrospective/tests/evals.test.ts` observes one project JQL
  query with `statusCategory != Done` on each run.
- Reverting step 4 to the old text fails the behavior eval: a run makes two
  unfiltered project JQL calls.
- The behavior eval passes at full iterations with the new text.
- `pnpm check` passes.
