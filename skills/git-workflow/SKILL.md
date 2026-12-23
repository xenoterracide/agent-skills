---
name: git-workflow
description: |
  Use when creating, opening, updating, or submitting a pull request; when
  asked to merge one or about its approval prompt; when files are created,
  modified, or deleted; when addressing PR review comments or feedback; when
  writing a commit message,
  PR title, or PR description; and when a git push is rejected citing
  `.github/workflows` or a missing `workflow` token scope. Read the matching
  file in `references/` for the detailed procedure before doing the work.
---

# Git Workflow

Routes to the detailed procedures for the pull-request, commit, and push
lifecycle. This skill applies whenever files are created, modified, or deleted.

Read the reference that matches the task before starting:

| Task                                                     | Read                                    |
| -------------------------------------------------------- | --------------------------------------- |
| Create, open, update, or review a PR; files changed      | `references/pull-request.md`            |
| Merge an approved PR                                     | `references/pull-request.md`            |
| Write a commit message, PR title, or PR description      | `references/commit-creator.md`          |
| Push rejected for `workflow` scope (`.github/workflows`) | `references/workflow-push-rejection.md` |
| Sync a branch without ghb                                | `references/manual-sync.md`             |

## Prerequisites

`gh` and `ghb` are required tools, installed and on `PATH`. `ghb pr sync`
keeps a branch current; `ghb pr verify <PR>` settles checks. `ghb pr sync`
takes no PR selector; it syncs the current branch. `ghb pr verify <PR>` takes
no `--repo` flag. Run both from the target repository. Without ghb, read
`references/manual-sync.md` for the guarded manual sequence.

## Required Companion Skills

Load `running-commands` when running this workflow's commands — commits
through hooks and checks waits both produce repetitive output.

Apply `hemingway`'s rules before submitting prose: commit messages, PR
titles and bodies, and reference edits must pass.

## Shared rules

These apply to every git workflow activity in this repository:

- **Merge only on explicit approval.** Never merge the PR on your own
  initiative. Show `[repo#NNN](url)`, then wait for the approval prompt's
  `Approved, merge` choice. An instruction from before the human read the PR
  is not approval. Approval comes from that choice, or that exact choice in
  text when no question tool exists; see `references/pull-request.md`.
  Only then merge, by any route: `gh pr merge`,
  the MCP `merge_pull_request` tool, the GraphQL `mergePullRequest` mutation,
  or the REST merge endpoint.
- **Merge direction matters.** `git merge origin/HEAD` into the topic
  branch is safe, routine sync. "merge develop", "pull", and "merge origin"
  mean the sync. When unclear, ask.
- **Never force push.** `--force` and `--force-with-lease` are blocked by
  repository rules and are unnecessary with squash merge. If a push is
  rejected, create a new commit instead.
- **Squash merge.** This repository squash-merges PRs, so branch history is
  cleaned on merge. Prefer `git merge origin/HEAD` over `git rebase` when
  syncing, and commit to the same branch for updates rather than creating new
  branches.
- **Verify checks before returning.** Run `ghb pr verify <PR>` on the draft,
  review the diff with `git diff` or `gh pr diff`, mark the PR ready with
  `gh pr ready`, then run `ghb pr verify <PR>` again. Do not run `gh pr ready`
  before the diff review. Fix failures at any step. Notify the human with
  `[repo#NNN](url)` — see `pull-request.md`, `Draft, Ready, and Checks`.

<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
-->
