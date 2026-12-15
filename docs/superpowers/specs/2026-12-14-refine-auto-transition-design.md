<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Refine Auto-Transition Design

## Intent

Refine today ends in `Open`. The move to `To Do` is manual. The board signal:
`Open` = spec incomplete, `To Do` = spec done, not started. Make refine move
the issue.

After XTC-146, `implement` reads the plan, not Jira children. This move is
board hygiene, not an unblock.

## Change

`skills/refine/SKILL.md` step 4 today:

> Stop when all outstanding questions have been answered. Leave the issue in
> `tracker.statuses.refining`. Do not infer the next phase.

Replace it with:

> Stop when all outstanding questions have been answered. Move the issue to
> `tracker.statuses.ready`. Use the `jira-workflow` move rule. Do not infer
> the next phase.

Rules:

- The change adds one transition call per ticket.
- Step 2 owns captured → refining. Step 4 owns refining → ready.
- Open questions leave the issue in `refining`.

## Non-goals

- No new status or transition.
- No change to step 2.
- No change to the pause path.
- No breakdown in `refining`.

## Acceptance

- Step 4 moves the issue to `tracker.statuses.ready` when all questions are
  answered. Move through the `jira-workflow` move rule.
- `pnpm evals skills/refine` passes.
- Commit this spec under `docs/superpowers/specs/` when work starts.

Decision record: XTC-121 comment 10078, 2026-12-03.

Open questions: none.
