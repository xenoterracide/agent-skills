<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Review Command Inline PR Comments Design

## Intent

`/review` must post a pull request review as inline comments. The template's
"Post nothing to GitHub" rule blocks the `code-review` skill's PR posting rule.
The user confirmed the no-post rule was original text and should be dropped.

## Goals

1. Remove the no-post rule from `commands/review.txt`.
2. Require `github` before posting a PR review.
3. Post PR reviews through `code-review` and `github` with inline comments.
4. Keep non-PR reviews in chat.
5. Keep the never-approve rule.

## Non-goals

- No changes to `code-review` or `github` skill rules.
- No review API mechanics copied into the template.
- No changes to diff selection.

## Approaches

- **Defer to existing skills — chosen.** `code-review` owns the posting rule.
  `github` owns the review API mechanics. The template removes its conflict
  and mandates both skills.
- **Duplicate API mechanics in the template — rejected.** Copies drift from
  the `github` skill.

## Decisions

- `commands/review.txt`: drop "Report in chat. Post nothing to GitHub."
  Mandate `github` before PR review posting. State that PR reviews post one
  review with inline comments and non-PR reviews stay in chat.
- `README.md`: replace "The report stays in chat; the command posts nothing to
  GitHub." with inline PR comment behavior.
- `AGENTS.md`: name inline PR review comments in the OpenCode Plugin
  paragraph.
- `scripts/opencode-plugin.test.mjs`: drop the old pin. Pin `github`, inline
  comments, and absence of the no-post rule.

## Tests

- `scripts/opencode-plugin.test.mjs`: template includes `github` and
  `inline comments`; template excludes `Post nothing to GitHub.`

## Files

- `commands/review.txt`
- `README.md`
- `AGENTS.md`
- `scripts/opencode-plugin.test.mjs`
- `docs/superpowers/plans/2026-12-15-review-post-inline-comments.md`
