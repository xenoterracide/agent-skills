<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Preload Core Skills in Session Bootstrap Design

## Intent

The session bootstrap tells the first model call to load
`using-xenoterracide-agent-skills`. That skill then tells it to load `hemingway`.
Each load costs a skill-tool round trip before the agent answers or asks a
question. Put both skill bodies in the bootstrap instead. The rules sit in the
first user message. Both skills stay registered for later manual loads and child
sessions.

## Why

- The context hook already prepends the bootstrap to the first user message.
  `setup` cannot inject session text.
- Inlining saves two skill-tool round trips and guarantees the rules load. KV
  cache is close to a wash: tool results enter the prefix before the first
  question and get cached too.
- The two `SKILL.md` bodies total about 1,200 words (~1,600 tokens) per session.
  This reverses the 2026-11-05 hemingway decision that rejected unconditional
  injection at 100–300 tokens per session.
- Child sessions skip the bootstrap. Other skills and `/review` name
  `hemingway`.

## Approaches

| Approach          | Cost                  | Trade-off                                               |
| ----------------- | --------------------- | ------------------------------------------------------- |
| Both bodies       | ~1,600 tokens/session | Facets stay lazy reads                                  |
| Bodies and facets | ~2,400 tokens/session | Adds ~800 tokens for prose rules in prose-free sessions |
| `using-*` only    | ~1,400 tokens/session | Restores one round trip before prose                    |

Picked both bodies. It removes both startup round trips at the lowest fixed
cost.

## Decisions

- Inline only the `SKILL.md` bodies of `using-xenoterracide-agent-skills` and
  `hemingway`. Keep `hemingway/references/prose.md` and `code.md` as lazy reads.
- Keep both skills registered under their existing IDs.
- Put both bodies inside the existing `<EXTREMELY_IMPORTANT>` bootstrap wrapper.
  Keep `BOOTSTRAP_MARKER` for deduplication.
- Replace the "invoke `using-xenoterracide-agent-skills`" instruction with a
  notice that both skills are preloaded and must not be invoked again in this
  session.
- Change the `using-*` Writing Style line to "If `hemingway` is not already
  loaded, invoke it now." A manual skill load still works. The inlined copy does
  not trigger a duplicate load.
- Change `hemingway`'s "Invoke this skill" line to "Apply this skill" so the
  inlined copy does not contradict the preload notice.
- Read the skill bodies through the same parser as skill registration. Resolve
  the effective registry on the first context hook through `ctx.skill.list()`.
  OpenCode applies skill transforms after `setup`. Preload the effective
  registry content when an existing skill ID wins. Fall back to bundled files
  only when registration or listing is unavailable.
- A missing, malformed, or empty preloaded skill warns and omits its body. The
  rest of the bootstrap still injects. The plugin never throws into OpenCode.
- Keep the git alias block and install offer in the bootstrap before the closing
  wrapper.

## Tests

`scripts/opencode-plugin.test.mjs` asserts:

- the bootstrap contains the body text of both skills inside the wrapper;
- the bootstrap does not tell the agent to invoke either skill;
- both skills remain registered with their existing IDs;
- an existing skill ID wins and its content is what preloads;
- deferred skill transforms applied after `setup` still preload both bodies;
- missing or malformed registry skills warn and omit only their body;
- unavailable, failing, or unrecognized skill listing falls back to bundled
  files and warns;
- existing marker, child-session, and `sessionInit: false` behavior holds;
- a missing, malformed, or empty bundled preloaded skill warns without
  breaking the bootstrap.

## Verification

- `pnpm test:opencode` passes.
- `pnpm check` passes.

## Files

- `index.js`
- `scripts/opencode-plugin.test.mjs`
- `skills/using-xenoterracide-agent-skills/SKILL.md`
- `skills/hemingway/SKILL.md`
- `README.md`
- `AGENTS.md`
- `.kimi-plugin/plugin.json`, `package.json`, and `skills/index.json` if the
  maintainer approves a version bump
