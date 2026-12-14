---
name: running-commands
description: |
  Use when a command's output will be long or repetitive: build and
  test logs, watch or poll loops, git commits through hooks. Also use for
  CI status checks, when a command runs outside the session's directory or
  uses `git -C`. Also use before running formatters, license annotators,
  linters, checkers, or test suites — pre-commit hooks, pre-push hooks, and
  CI own them; the agent runs only its own targeted tests and the one command
  a failure names.
license: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
metadata:
  copyright: Caleb Cushing
---

# Running Commands

Every command has one owner: a hook, CI, or the agent. Run only your own
commands, in the right directory, and run them quietly.

## Ownership

| Owner      | Commands                                    | Runs when | Evidence        |
| ---------- | ------------------------------------------- | --------- | --------------- |
| Pre-commit | prettier --write, shfmt, reuse annotate     | commit    | hook exit code  |
| Pre-push   | per-file checkers: shellcheck, eslint-class | push      | hook exit code  |
| CI         | full-repo checkers, typecheck, full suites  | push      | `ghb pr verify` |
| Agent      | targeted tests; the command a failure names | dev loop  | command output  |

## Command rules

1. Never run another row's commands standalone. Not before pushing, not
   before claiming done.
2. Run targeted tests: the test being written, the suite touched — a vitest
   path, `gradle --tests`, `mvn -Dtest`. Not the full suite.
3. On hook or CI failure: run the tool on the named file — the checker to
   see it, the fixer to fix it — then retry the git command. This is the
   one standalone path for a fixer: lint-staged missed what the check
   caught.
4. Run what's yours quietly: redirect long output to a mktemp file in the
   harness temp dir, tail on failure. Full patterns — per-tool flags,
   commit output, background waits — live in `references/quiet.md`; read
   it before composing a command with long output.
5. The rules bind the agent's initiative, not the user's word. A named
   command from the user overrides — run it once, say the hook would have.
   Goal phrasing ("clean up the formatting") is not an order; route it
   through the owner: commit, and the hook formats.
6. Set the working directory on the call: `workdir` where the harness has
   it, `cd <dir> &&` otherwise. Do not repeat an absolute path in every
   command. A `cd` inside a command lasts for that call only.
7. Pin git with `git -C <path>` when the session touches more than one
   checkout. A session inside its repository needs no `-C`.

<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
-->
