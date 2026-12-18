<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Phase Handoff Compaction Design

## Intent

Compact the session at the end of `refine` and `implement`. The next phase
starts from a summary instead of full history. Retrospective starts after the
implement phase compacts the session. Reload the preloaded core skill bodies
after compaction.

## Why

Long sessions resend their full prefix on every model request. The global
`compaction.buffer: 800000` setting caps the context window. Phase boundaries
need their own compaction trigger.

Measured on November 2026 usage:

- 605 `glm-5.3` sessions, `$574`
- top 10 sessions: 56% of spend
- requests above a 200k prefix: 52% of spend
- capping the prefix at 200k: about `$94/month`, 16%

## Decisions

- Add a plugin tool, `compact_session`. It takes no input, calls
  `ctx.session.compact({ sessionID: context.sessionID })`, and reports that
  compaction is queued. A failed call returns an error result without crashing
  the plugin.
- Register `compact_session` beside `install_git_aliases` while `sessionInit`
  is not false. `sessionInit: false` registers no tools or hook and reads no
  preloaded skills.
- `refine` calls `compact_session` only when the tool is available, after all
  questions are answered, the agreed spec is committed under
  `docs/superpowers/specs/` and linked from the issue description, and the
  issue moves to `tracker.statuses.ready`.
- `implement` calls `compact_session` only when the tool is available, on
  successful completion of the plan. Do not compact after a stop, blocked
  state, or failed precondition. When the tool is unavailable, such as under
  `sessionInit: false`, manual installs, or runtimes that do not register it,
  skip compaction and continue to the handoff.
- During implementation, write the design note under `docs/superpowers/specs/`
  when the description links none and the plan under `docs/superpowers/plans/`
  when the description links none. Commit both and link them from the
  description. Name their paths in the phase handoff. A missing plan never
  blocks.
- `retrospective` does not call `compact_session`.
- The phase handoff names the ticket key, next phase, and any design note or
  plan path. Jira holds the spec. The compaction summary preserves those
  identifiers instead of duplicating the full spec.
- After a root-session compaction, the bootstrap includes both preloaded skill
  bodies again: `using-xenoterracide-agent-skills` and `hemingway`. Treat a
  compaction checkpoint as a fresh bootstrap target. A marker inside compacted
  history must not suppress reload.
- A compaction checkpoint renders as a user message whose first text part
  begins with `<conversation-checkpoint>`. Ignore markers inside checkpoint
  text when looking for an existing bootstrap. A marker outside checkpoint
  text, including a bootstrap injected into the checkpoint message on the same
  event, still deduplicates.
- Keep normal marker deduplication on sessions without a new compaction.
- Keep both skills registered under their existing IDs. Child sessions skip the
  bootstrap. A missing, malformed, or empty preloaded skill warns and omits
  only that body. The bootstrap never throws.
- Keep the git alias block and install offer behavior unchanged.
- Bump the CalVer version in `.kimi-plugin/plugin.json` and `package.json`, and
  regenerate `skills/index.json`, after maintainer approval.

## Tests

`scripts/opencode-plugin.test.mjs` asserts:

- `compact_session` queues compaction for the current session and confirms it;
- a failed compaction reports an error without crashing the plugin;
- `sessionInit: false` registers no tools or hook and reads no preloaded skills;
- a checkpoint message containing the bootstrap marker reloads both preloaded
  skill bodies;
- calling the hook again on the same checkpoint event does not duplicate the
  bootstrap;
- existing marker, child-session, missing or malformed skill, and bootstrap
  tests still pass.

`scripts/phase-skill-content.test.ts` asserts:

- `refine` commits the spec before moving to ready, calls `compact_session` on
  success, and ends with the handoff;
- `implement` writes and commits the design note and plan when needed, calls
  `compact_session` on success, and ends with the handoff;
- `retrospective` does not call `compact_session`.

## Verification

- `pnpm test:opencode` passes.
- `pnpm test` and targeted static tests pass.
- `pnpm evals skills/refine`, `pnpm evals skills/implement`, and
  `pnpm evals skills/retrospective` pass when run.
- The cost effect is measured against a month of usage.

## Files

- `index.js`
- `scripts/opencode-plugin.test.mjs`
- `scripts/phase-skill-content.test.ts`
- `skills/refine/SKILL.md`
- `skills/implement/SKILL.md`
- `README.md`
- `AGENTS.md`
- `.kimi-plugin/plugin.json`, `package.json`, and `skills/index.json` if the
  maintainer approves a version bump
