<!--
SPDX-FileCopyrightText: Copyright © 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Completion Verify Reuse Design

## Intent

Five PRs in one session ran `ghb pr verify` for a status report, then ran it
again for the completion claim. No push, `gh pr ready`, or new review finding
separated the calls. The gate demanded fresh evidence, and the rule never said
an earlier GitHub read still stood. Each ticket paid for two calls where one
was enough.

## Goals

1. One `ghb pr verify` result serves the status report and the completion claim
   when nothing changed.
2. Re-verify only after a successful push, `gh pr ready`, or a new review
   finding.
3. A local commit does not invalidate the result. `ghb pr verify` reads GitHub,
   and an unpushed commit leaves GitHub unchanged.
4. A done claim still requires ready-gated checks green.
5. A regression eval rejects two calls.

## Non-goals

- No change to the draft → ready → full-check pipeline in `git-workflow`.
- No change to `using-xenoterracide-agent-skills`.
- No change to the gate steps other than step 2's reuse sentence.
- No change to the status report or the completion claim wording.

## Constraints

- Keep every behavior edit inside `skills/completion-checklist`.
- The done claim keeps the `git-workflow` pipeline. Reuse shortens the evidence
  fetch. It does not skip a gate.
- A commit alone never permits a second call. Only the three listed events do.
- Bump CalVer `26.11.32` to `26.11.33` in `.kimi-plugin/plugin.json` and
  `package.json`. Regenerate `skills/index.json`.
- Keep SPDX headers and Prettier formatting.

## Design

`skills/completion-checklist/SKILL.md` gate step 2 reuses a `ghb pr verify`
result fetched earlier in the ticket. A new "When to re-verify" section names
the three events that invalidate it: a successful push, `gh pr ready`, and a new
review finding. A status report and a completion claim share one result when
none occurs.

A red-flag entry and a rationalization row repeat the trigger. The Common
Failures "Tests pass" row now reads "Previous local run", so it no longer
contradicts the reuse rule. A local test run still fails the claim. A fetched
GitHub result does not.

The regression eval lives in `skills/completion-checklist/tests/evals.test.ts`.
It counts only real `ghb pr verify` invocations. Help, grep, and transcript
mentions do not count. A canned-transcript test pins the one-call boundary and
rejects two. A content test in `scripts/skill-content.test.ts` pins the reuse
rule, so deleting it fails the suite.

The live case only checks that verify routes through ghb and the link renders.
A live exact-one assertion is not stable. The sandbox puts the stub scripts on
PATH, and a model that reads `/tmp/tools-*/bin/ghb` can tell the result is
canned, then refuses or verifies again. The gh stub still answers green, so gh
and ghb agree and there is no state contradiction. That alignment required a
`ghChecks` option in `scripts/eval-sandbox.ts` and a green variant in
`scripts/eval-stubs.ts`. This supersedes the original no-harness-change scope.

## Acceptance

- A status report and a completion claim share one `ghb pr verify` call when no
  push, ready event, or finding separates them.
- A successful push, `gh pr ready`, or a new finding permits a second call.
- A commit without a push does not permit a second call.
- The deterministic eval accepts one call and rejects two.
- A content test fails when the reuse rule is deleted.
- `pnpm lint` and the completion-checklist eval suite pass.
