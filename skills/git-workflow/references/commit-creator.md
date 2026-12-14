<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
-->

# Commit Creator

## Instructions

- Use for PR titles and commit messages
- Follow the conventional commit format
  - review `git-conventional-commits.yaml` values in `convention.commitTypes` for the available `<type>`s
- The git subject line becomes the PR title
- You MUST follow the exact template

## Rules

- Output plain text only — no Markdown headings (`##`), bold, fenced code
  blocks, or checkboxes (`- [x]`). The body is reused verbatim as the
  squash-merge commit message.
- First line MUST be a valid Conventional Commit subject.
- First line: aim for ≤ 50 characters, hard limit ≤ 72.
- Use a specific scope when possible.
- Use directional verbs that reflect what happened in the diff (e.g. add, remove,
  update, refactor, fix) rather than neutral nouns.
- Write the prose body impersonally, in the imperative. Do not use second
  person ("you") or first person ("I"): the body outlives this conversation, so
  a reader years later cannot tell who "you" or "I" referred to. State the
  problem and the change as standing facts. Name people only in trailers
  (`Assisted-by:`, `Reported-by:`, `Suggested-by:`), where the reference is
  unambiguous — never in the prose.
- Body (MANDATORY): explain WHAT changed with bullets, and add WHY when the
  motivation is not obvious from the diff (see "Grounding the Why").
  - Use bullet points explaining the main changes
  - Each bullet must describe one complete logical change
  - Do not split a single idea across multiple bullets
  - Wrap lines to ≤ 75 chars
  - Order the body: the grounded why first (when present), then the `-`
    bullets

## Grounding the Why

The "why" captures motivation the diff cannot show. It is valuable, but it MUST
come from a real source — never invented to fill the field. Take it, in order
of preference, from:

1. The issue or ticket the change closes — summarize the real why in one line
   and link the issue (`Closes #123`) for the full detail; do not restate a
   guessed rationale.
2. The design doc or plan the change implements — cite its path.
3. The reason the user gave in the request or conversation.
4. The review comment, bug report, or failing test that triggered the change.

If none of these gives you the motivation, do not guess and do not ask.
Omit the why and state only the what. A fabricated rationale in permanent
history is worse than no rationale.

Keep the message self-contained: source the why from the list above, but
render it as a standing problem statement — write "the parser dropped trailing
commas," not "you noticed the parser dropped commas."

## Template

```text
<type>(<scope>): <summary>

<body>
```

## AI Attribution

Add an Assisted-by trailer at the end of the commit message body (after the
description, before any footer markers like `BREAKING CHANGE:`):

```text
Assisted-by: <AI_NAME>:<MODEL_VERSION> [TOOL1] [TOOL2]
```

`MODEL_VERSION` is the model that authored the work — read it from the
active session, not from an eval default or a neighboring tool. If the
session switched models mid-task, attribute each commit to its author.
Optional `[TOOL1] [TOOL2]` list specialized analysis tools (e.g., `coccinelle`,
`sparse`). Do not list basic tools like `git`, `gcc`, or editors.

Examples:

```text
Assisted-by: Kimi:kimi-code-cli
Assisted-by: Claude:claude-3-opus coccinelle sparse
```

**Do not add `Signed-off-by` trailers.** Only humans can certify the Developer
Certificate of Origin.
