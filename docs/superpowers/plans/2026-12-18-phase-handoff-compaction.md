<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Phase Handoff Compaction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Compact root sessions at the successful end of `refine` and `implement`, reload the preloaded core skill bodies after compaction, and document the handoff.

**Architecture:** Register a no-input `compact_session` promise tool beside the existing install tool. Change the context hook marker scan to ignore markers inside compaction checkpoint text while keeping deduplication for the injected bootstrap. Update the phase skills and static contracts.

**Tech Stack:** Node.js test runner, Vitest, OpenCode V2 plugin entrypoint

**Spec:** `docs/superpowers/specs/2026-12-18-phase-handoff-compaction-design.md`

## Global Constraints

- `compact_session` takes no input and calls `ctx.session.compact({ sessionID: context.sessionID })`.
- A failed compaction returns an error result without crashing the plugin.
- Compact only at successful `refine` and `implement` completion. Never compact after `retrospective`, a stop, a blocked state, or a failed precondition.
- A root-session compaction reloads both preloaded skill bodies even when compacted history contains the marker.
- Keep both skills registered under their existing IDs.
- Child sessions skip the bootstrap. `sessionInit: false` registers no tool or hook and reads no preloaded skills.
- Missing, malformed, or empty preloaded skills warn and omit only that body.
- Keep git alias and install offer behavior unchanged.
- Ask the maintainer before bumping the version in `.kimi-plugin/plugin.json` and `package.json` and regenerating `skills/index.json`.

## Review Focus

- Missing session context or a rejected `ctx.session.compact` call: the tool returns an error result and later plugin calls still work.
- Compaction checkpoint text contains the bootstrap marker: the bootstrap still injects both preloaded bodies.
- The hook runs again on the same checkpoint event: the injected bootstrap is not duplicated.
- Normal sessions without a checkpoint still skip when the marker exists.
- A child-session checkpoint still skips the bootstrap.

---

### Task 1: Add the `compact_session` tool

**Files:**

- Modify: `index.js`
- Test: `scripts/opencode-plugin.test.mjs`

**Interfaces:**

- Consumes: existing `ctx.tool.transform` registration pattern in `registerInstallTool`.
- Produces: `compact_session` tool with an empty object input schema and an `execute(input, context)` that calls `ctx.session.compact({ sessionID: context.sessionID })` and returns `{ content }`.

- [ ] **Step 1: Write failing tests**

Add a `sessionCompact` option to `createContext` that records calls in `compactCalls` and returns `{ status: "queued" }` by default. Add tests:

```js
test("compact_session queues compaction for the current session", async () => {
  const { ctx, getTool, compactCalls } = createContext();
  await plugin.setup(ctx);
  const tool = getTool("compact_session");

  assert.ok(tool);
  assert.deepEqual(tool.input, {
    type: "object",
    properties: {},
    additionalProperties: false,
  });
  const result = await tool.execute({}, { sessionID: "ses_1" });

  assert.deepEqual(compactCalls, [{ sessionID: "ses_1" }]);
  assert.match(result.content, /compaction queued/i);
});

test("compact_session reports a failure without crashing the plugin", async () => {
  const { ctx, getTool } = createContext({
    sessionCompact: async () => {
      throw new Error("compaction failed");
    },
  });
  await plugin.setup(ctx);
  const tool = getTool("compact_session");

  await assert.rejects(() => tool.execute({}, { sessionID: "ses_1" }), /compaction failed/);
  assert.ok(getTool("install_git_aliases"));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test --test-name-pattern="compact_session" scripts/opencode-plugin.test.mjs`

Expected: FAIL because the tool is not registered.

- [ ] **Step 3: Implement `compact_session` registration**

In `index.js`:

- Add `const COMPACT_SESSION_TOOL = "compact_session";`.
- Add `executeCompactSession(ctx, context)` that validates `ctx.session.compact` and `context.sessionID`, awaits `ctx.session.compact({ sessionID: context.sessionID })`, and returns `{ content: "Compaction queued for this session." }`.
- Add `registerCompactTool(ctx)` using the same `ctx.tool.transform` guard, existing-tool check, and warn-on-error pattern as `registerInstallTool`.
- In `setup`, inside `if (options.sessionInit !== false)`, call `await registerCompactTool(ctx);` beside `registerInstallTool`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test scripts/opencode-plugin.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.js scripts/opencode-plugin.test.mjs
git commit -m "feat(plugin): add compact_session tool"
```

### Task 2: Reload preloaded skills after compaction

**Files:**

- Modify: `index.js:476-518`
- Test: `scripts/opencode-plugin.test.mjs`

**Interfaces:**

- Consumes: `BOOTSTRAP_MARKER`, `buildSessionBootstrap`, `registerSessionInit`.
- Produces: marker detection that ignores text parts beginning with `<conversation-checkpoint>` while counting markers in other parts.

- [ ] **Step 1: Write failing tests**

Add:

```js
test("reloads preloaded skills after a compaction checkpoint", async () => {
  const { ctx, getContextHook } = createContext();
  await plugin.setup(ctx);
  const checkpoint = [
    "<conversation-checkpoint>",
    "The following is a summary and serialized record of earlier conversation.",
    "",
    `<summary>Earlier bootstrap: ${BOOTSTRAP_MARKER}</summary>`,
    "</conversation-checkpoint>",
  ].join("\n");
  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: checkpoint }] }],
  };

  await getContextHook()(event);

  const bootstrap = event.messages[0].content[0].text;
  assert.ok(bootstrap.includes("The following skills are preloaded for this session. Do not invoke them again."));
  for (const id of PRELOADED_SKILL_IDS) {
    assert.ok(bootstrap.includes(`<preloaded_skill id="${id}">`));
    assert.ok(bootstrap.includes(skillBody(id)));
  }
  assert.equal(event.messages[0].content[1].text, checkpoint);
});

test("does not duplicate the bootstrap on a checkpoint event", async () => {
  const { ctx, getContextHook } = createContext();
  await plugin.setup(ctx);
  const checkpoint = `<conversation-checkpoint>\n<summary>${BOOTSTRAP_MARKER}</summary>\n</conversation-checkpoint>`;
  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: checkpoint }] }],
  };

  await getContextHook()(event);
  await getContextHook()(event);

  assert.equal(event.messages[0].content.length, 2);
  assert.equal(event.messages[0].content.filter((part) => part.text.includes("<EXTREMELY_IMPORTANT>")).length, 1);
});
```

Import `BOOTSTRAP_MARKER` from `../index.js`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test --test-name-pattern="checkpoint" scripts/opencode-plugin.test.mjs`

Expected: FAIL because the checkpoint marker suppresses the bootstrap.

- [ ] **Step 3: Implement checkpoint-aware marker detection**

In `index.js`, add helpers that normalize message content to text parts and treat a text part beginning with `<conversation-checkpoint>` as checkpoint content. Replace the inline marker scan in `registerSessionInit` with the helper so checkpoint parts do not count as bootstrap markers.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test scripts/opencode-plugin.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.js scripts/opencode-plugin.test.mjs
git commit -m "feat(plugin): reload preloaded skills after compaction"
```

### Task 3: Update phase skill contracts and docs

**Files:**

- Modify: `skills/refine/SKILL.md`
- Modify: `skills/implement/SKILL.md`
- Modify: `scripts/phase-skill-content.test.ts`
- Modify: `scripts/skill-content.test.ts` if wording changes
- Modify: `README.md`
- Modify: `AGENTS.md`

**Interfaces:**

- Consumes: `compact_session` tool from Task 1 and post-compaction reload from Task 2.
- Produces: refine and implement phase instructions that commit the spec and plan, call `compact_session` on success, and end with a handoff.

- [ ] **Step 1: Write failing static tests**

In `scripts/phase-skill-content.test.ts`, add required phrases to the phase contracts and assert ordering:

```ts
// refine
("Write the agreed spec under `docs/superpowers/specs/`",
  "commit it",
  "compact_session",
  "ticket key",
  "next phase (`implement`)",
  "design note path",
  "Do not compact after a stop or failed precondition");
```

Pin `spec commit < move < compact_session`. For `implement`, add:

```ts
("Read the design note linked from its description",
  "When the description links no design note",
  "docs/superpowers/specs/",
  "compact_session",
  "ticket key",
  "next phase (`retrospective`)",
  "design note path",
  "plan path",
  "Do not compact after a stop, blocked state, or failed precondition");
```

Pin `plan commit < compact_session` and assert `skills/retrospective/SKILL.md` does not contain `compact_session`.

- [ ] **Step 2: Run static tests to verify they fail**

Run: `pnpm exec vitest run scripts/phase-skill-content.test.ts`

Expected: FAIL on the new skill requirements.

- [ ] **Step 3: Update the skills and docs**

Update `skills/refine/SKILL.md` step 4 to write, commit, and link the agreed spec under `docs/superpowers/specs/`, then move to `tracker.statuses.ready`. Add step 5 to call `compact_session` after success and end with the handoff naming the ticket key, `implement`, and the design note path.

Update `skills/implement/SKILL.md` step 1 to read the linked design note. Add a step to write, commit, and link a design note when none is linked. Add a final step to call `compact_session` on successful completion and end with the handoff naming the ticket key, `retrospective`, the design note path, and the plan path.

Update `README.md` and `AGENTS.md` to describe `compact_session` and post-compaction reload.

- [ ] **Step 4: Run static tests to verify they pass**

Run: `pnpm exec vitest run scripts/phase-skill-content.test.ts scripts/skill-content.test.ts`

Expected: PASS.

- [ ] **Step 5: Ask the maintainer about the version bump**

Ask whether to bump the CalVer version in `.kimi-plugin/plugin.json` and `package.json` and regenerate `skills/index.json` before opening the PR. Apply the answer.

- [ ] **Step 6: Commit**

```bash
git add skills/refine/SKILL.md skills/implement/SKILL.md scripts/phase-skill-content.test.ts scripts/skill-content.test.ts README.md AGENTS.md docs/superpowers/specs/2026-12-18-phase-handoff-compaction-design.md docs/superpowers/plans/2026-12-18-phase-handoff-compaction.md
git commit -m "feat(skills): compact sessions at phase handoffs"
```
