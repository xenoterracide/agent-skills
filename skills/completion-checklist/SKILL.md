---
name: completion-checklist
description: |
  Use when finishing any task, wrapping up work, reporting results, giving a
  status update, or about to claim a task, implementation, fix, or test result
  is complete, done, fixed, passing, ready, or working. Invoke before saying
  "done", "complete", "fixed", "passing", "ready", "works", or reporting that
  something is finished.
license: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
metadata:
  copyright: Caleb Cushing
---

# Completion Checklist

**Invoke this skill BEFORE every completion claim.** No exceptions. Not for
small changes. Not for "obvious" fixes. Not when the task is already verified.
Not when tired. Not when the user asked for a quick report.

Claiming work is complete without verification and review is dishonesty, not
efficiency.

## The Gate

Before saying "done", "complete", "fixed", "passing", "ready", or "works":

1. **Identify** the command or status that proves the claim.
2. **Fetch** the evidence. Invoke `running-commands`, then capture hook exit
   codes, `ghb pr verify` output, or the output from the agent's own targeted
   run. Reuse a `ghb pr verify` result fetched earlier in this ticket. Never
   fetch a fresh full re-run.
3. **Read** the evidence, check exit codes, count failures.
4. **Review** the diff for duplicate license headers, stale comments,
   formatting problems, unrelated changes, or obvious bugs.
5. **Request review** — invoke `requesting-code-review` and dispatch a reviewer
   subagent. Fix Critical issues immediately. Fix Important issues before
   claiming completion.
6. **Verify** the evidence and review feedback confirm the claim.
7. **Only then** make the claim — with evidence.

Skip any step = lying, not verifying.

## Done is a pipeline

Done is not a moment. It is a pipeline:

plan work complete → draft checks through `ghb pr verify` → review the diff →
PR marked ready with `gh pr ready` → full checks through `ghb pr verify` →
notify with a clickable PR link on every outcome.

Fill in the repository, owner, and PR number. Emit the rendered link inline.
No backticks. No code fence. Example:

```markdown
[repo#NNN](https://github.com/owner/repo/pull/NNN)
```

Mid-task status reports cite the latest fetched status. The done claim requires
the ready-gated checks green.

## Evidence, not re-runs

`verification-before-completion` demands fresh full runs of linters, builds,
and tests before every claim. That demand does not apply here. This checklist
fetches evidence — hook exit codes, CI status, and targeted runs — and does not
re-run what hooks or CI already own.

## When to re-verify

`ghb pr verify` reads GitHub. A local commit leaves GitHub unchanged. Re-run it
only after:

- a successful push;
- `gh pr ready`;
- a new review finding.

A status report and a completion claim share one result when none of these
events occurs.

## Red Flags — STOP

- "Should work now"
- "Looks correct"
- "I'm confident"
- "Just this once"
- "It's a small change"
- "It's already verified"
- "The user just wants a quick report"
- Re-running `ghb pr verify` with no push, `gh pr ready`, or new finding
- About to say "done" without running verification
- About to say "done" without reviewing the diff
- About to say "done" without requesting review

## Rationalizations That Fail

| Excuse                              | Reality                                              |
| ----------------------------------- | ---------------------------------------------------- |
| "It's already verified"             | Verification without review is incomplete.           |
| "It's a simple change"              | Simple changes ship obvious bugs.                    |
| "The user asked for a quick report" | Accuracy matters more than speed.                    |
| "I ran it earlier"                  | Re-verify after a push, `gh pr ready`, or a finding. |
| "No code changed"                   | Metadata, docs, and configs break too.               |

## Common Failures

| Claim                   | Requires                                             | Not sufficient                    |
| ----------------------- | ---------------------------------------------------- | --------------------------------- |
| Tests pass              | Touched-suite output or CI green                     | Previous local run, "should pass" |
| Linter clean            | Pre-push exit or CI                                  | Partial check                     |
| License headers correct | Pre-commit exit (annotate) or CI                     | Looks right                       |
| Bug fixed               | Original symptom passes (agent's own run, unchanged) | Code changed                      |

This is non-negotiable.

<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
-->
