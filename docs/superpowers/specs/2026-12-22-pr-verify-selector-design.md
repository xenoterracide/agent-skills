<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# PR Verify Selector Design

## Intent

Every `ghb pr verify` example in `skills/git-workflow/references/pull-request.md`
passes the PR selector.

## Why

Bare `ghb pr verify` resolves the current branch's PR. Run from `develop`, it
fails with "no pull requests found for branch develop". Passing a PR number
works.

## Decisions

- Replace each bare `ghb pr verify` with `ghb pr verify <PR>`.
- Pin the rule with a content test in `scripts/skill-content.test.ts`. The test
  rejects bare `ghb pr verify` in
  `skills/git-workflow/references/pull-request.md`.
- Leave verify examples in other skills unchanged.

## Non-goals

- No change to `ghb`.
- No change to verify examples in other skills.

## Verification

- `pnpm check` passes.
- `skills/git-workflow/references/pull-request.md` holds no bare
  `ghb pr verify`.
