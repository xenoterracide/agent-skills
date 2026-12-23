<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# GHB PR Arguments Design

## Intent

Document the supported argument forms for `ghb pr verify` and `ghb pr sync` in
`skills/git-workflow`.

## Why

`ghb pr verify <PR>` accepts a PR selector but no `--repo` flag. `ghb pr sync`
takes no PR selector and syncs the current branch. Agents guessed
`ghb pr verify 322 --repo ...` and `ghb pr sync 658`, which failed on unsupported
arguments.

## Decisions

- State both constraints in `skills/git-workflow/SKILL.md` and
  `skills/git-workflow/references/pull-request.md`.
- Pin the constraints with eval cases in `skills/git-workflow/tests/evals.test.ts`
  that forbid `--repo` on `ghb pr verify` and a PR selector on `ghb pr sync`.
- Leave `ghb` unchanged.

## Non-goals

- No `--repo` flag for `ghb pr verify`.
- No PR selector for `ghb pr sync`.
- No change to other skills.

## Verification

- `pnpm check` passes.
- Targeted git-workflow eval cases pass.
- Manual review: both git-workflow files hold the two constraints.
