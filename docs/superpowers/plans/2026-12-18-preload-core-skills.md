<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Preload Core Skills Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inline the `using-xenoterracide-agent-skills` and `hemingway` skill bodies in the session bootstrap while keeping both registered as normal skills.

**Architecture:** Load the two skill files with the existing parser. Build one preloaded-skills block. Pass it into the context hook bootstrap before the alias block and install offer. Update docs, version, and catalog.

**Tech Stack:** Node.js test runner, OpenCode V2 plugin entrypoint

**Spec:** `docs/superpowers/specs/2026-12-18-preload-core-skills-design.md`

## Global Constraints

- Keep both skills registered under their existing IDs.
- Inline `SKILL.md` bodies only. Keep facets as lazy reads.
- Missing or malformed preloaded skills warn and omit only their body.
- The plugin never throws into OpenCode.
- Version moves to `26.12.7` and `skills/index.json` regenerates.

## Review Focus

- Missing or malformed preloaded skill: warn, omit that body, keep the rest of the bootstrap.
- Existing bootstrap marker: skip the whole injection, including preloaded bodies.
- Child session: inject no preloaded bodies.
- `sessionInit: false`: register no hook and read no preloaded skills.
- Existing skill registration: both IDs remain registered with their content.

---

### Task 1: Preload core skill bodies in the bootstrap

**Files:**

- Modify: `index.js`
- Modify: `skills/using-xenoterracide-agent-skills/SKILL.md:67-68`
- Test: `scripts/opencode-plugin.test.mjs`

**Interfaces:**

- Consumes: `DEFAULT_SKILLS_DIRECTORY`, `parseSkillFile`, `registerSessionInit`, `buildSessionBootstrap`.
- Produces:
  - `PRELOADED_SKILL_IDS`: frozen array `["using-xenoterracide-agent-skills", "hemingway"]`.
  - `loadPreloadedSkills(skillsDirectory = DEFAULT_SKILLS_DIRECTORY) -> Array<{ id, name, description, path, content }>`.
  - `buildPreloadedSkillsBlock(skills = []) -> string`.
  - `registerSessionInit(ctx, aliases, { offer = true, preloaded = "" } = {})`.

- [ ] **Step 1: Write failing tests**

In `scripts/opencode-plugin.test.mjs`, add imports `buildPreloadedSkillsBlock`, `loadPreloadedSkills`, `parseSkillFile`, and `PRELOADED_SKILL_IDS`. Add a helper:

```js
function skillBody(id) {
  const path = join(DEFAULT_SKILLS_DIRECTORY, id, "SKILL.md");
  return parseSkillFile(path, readFileSync(path, "utf8")).content.trim();
}
```

Replace `"injects the using-xenoterracide-agent-skills bootstrap once"` with:

```js
test("preloads core skill bodies once in the bootstrap", async () => {
  const { ctx, getContextHook } = createContext();
  await plugin.setup(ctx);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);
  await getContextHook()(event);

  const text = event.messages[0].content[0].text;
  assert.ok(text.includes("The following skills are preloaded for this session. Do not invoke them again."));
  for (const id of PRELOADED_SKILL_IDS) {
    assert.ok(text.includes(`<preloaded_skill id="${id}">`));
    assert.ok(text.includes(skillBody(id)));
  }
  assert.equal(text.includes("At the start of this session, before taking any other action, invoke"), false);
  assert.equal(
    event.messages[0].content.filter((part) =>
      part.text.includes("xenoterracide-agent-skills/using-xenoterracide-agent-skills"),
    ).length,
    1,
  );
});
```

In `"skips the bootstrap when the marker already exists"` and
`"does not look up the session when the marker already exists"`, also assert
`event.messages[0].content[0].text.includes("<preloaded_skill")` is `false`.

Update `"keeps injected blocks inside the importance wrapper"` to assert
`open < bootstrap.indexOf('<preloaded_skill id="using-xenoterracide-agent-skills">') < aliases < offer < close`.

Add:

```js
test("loads only readable preloaded skills and warns on bad files", () => {
  const directory = mkdtempSync(join(tmpdir(), "agent-skills-preload-"));
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    mkdirSync(join(directory, "using-xenoterracide-agent-skills"));
    writeFileSync(join(directory, "using-xenoterracide-agent-skills", "SKILL.md"), "no frontmatter\n");
    mkdirSync(join(directory, "hemingway"));
    writeFileSync(join(directory, "hemingway", "SKILL.md"), "---\nname: hemingway\ndescription: Style\n---\nBody\n");

    const skills = loadPreloadedSkills(directory);
    assert.deepEqual(
      skills.map((skill) => skill.id),
      ["hemingway"],
    );
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("builds an empty preloaded block when no skills load", () => {
  assert.equal(buildPreloadedSkillsBlock([]), "");
});
```

In `"does not read git aliases or register the session hook when sessionInit is false"`,
add a `loadPreloadedSkills` check? No. Keep the existing alias and hook checks.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test --test-name-pattern="preload|preloaded" scripts/opencode-plugin.test.mjs`

Expected: FAIL on missing exports and preload notice.

- [ ] **Step 3: Implement bootstrap preload**

In `index.js`:

```js
export const PRELOADED_SKILL_IDS = Object.freeze(["using-xenoterracide-agent-skills", "hemingway"]);

export function loadPreloadedSkills(skillsDirectory = DEFAULT_SKILLS_DIRECTORY) {
  const loaded = [];
  for (const id of PRELOADED_SKILL_IDS) {
    const skillPath = join(skillsDirectory, id, "SKILL.md");
    try {
      const skill = parseSkillFile(skillPath, readFileSync(skillPath, "utf8"));
      if (skill) loaded.push(skill);
      else warn(`skipping malformed preloaded skill: ${skillPath}`);
    } catch (error) {
      warn(`skipping unreadable preloaded skill: ${skillPath}`, error);
    }
  }
  return loaded;
}

export function buildPreloadedSkillsBlock(skills = []) {
  const loaded = skills.filter((skill) => typeof skill?.content === "string" && skill.content.trim().length > 0);
  if (loaded.length === 0) return "";
  return [
    "The following skills are preloaded for this session. Do not invoke them again.",
    ...loaded.flatMap((skill) => [`<preloaded_skill id="${skill.id}">`, skill.content.trim(), "</preloaded_skill>"]),
  ].join("\n");
}
```

Change `buildSessionBootstrap` to remove the old invocation sentence:

```js
export function buildSessionBootstrap(blocks = []) {
  return [
    "<EXTREMELY_IMPORTANT>",
    BOOTSTRAP_MARKER,
    ...blocks.filter((block) => typeof block === "string" && block.length > 0),
    "</EXTREMELY_IMPORTANT>",
  ].join("\n");
}
```

Change `registerSessionInit` signature and block order:

```js
export async function registerSessionInit(ctx, aliases, { offer = true, preloaded = "" } = {}) {
  // ...
  const blocks = [preloaded, aliasBlock];
  // ...
}
```

In `setup`, inside the `options.sessionInit !== false` branch, load the
preloaded block before `registerSessionInit`:

```js
let preloaded = "";
try {
  preloaded = buildPreloadedSkillsBlock(loadPreloadedSkills());
} catch (error) {
  warn("failed to load preloaded skills", error);
}
await registerSessionInit(ctx, aliases, {
  offer: options.gitAliases?.offer !== false,
  preloaded,
});
```

In `skills/using-xenoterracide-agent-skills/SKILL.md`, replace:

```text
Invoke `hemingway` now. Read the prose facet before the first prose you
```

with:

```text
If `hemingway` is not already loaded, invoke it now. Read the prose facet before the first prose you
```

Keep the line wrapping within Prettier's output.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test scripts/opencode-plugin.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.js scripts/opencode-plugin.test.mjs skills/using-xenoterracide-agent-skills/SKILL.md docs/superpowers/specs/2026-12-18-preload-core-skills-design.md docs/superpowers/plans/2026-12-18-preload-core-skills.md
git commit -m "feat(plugin): preload core skills in session bootstrap"
```

### Task 2: Document preloading, bump version, and regenerate catalog

**Files:**

- Modify: `README.md:39-45`
- Modify: `AGENTS.md:150-157`
- Modify: `.kimi-plugin/plugin.json:3`
- Modify: `package.json:3`
- Regenerate: `skills/index.json`

**Interfaces:**

- Consumes: Task 1 bootstrap behavior.
- Produces: version `26.12.7` in both manifests and catalog.

- [ ] **Step 1: Update docs and version**

In `README.md`, replace the plugin bullet:

```text
- injects a one-time `using-xenoterracide-agent-skills` bootstrap into the first
  user message.
```

with:

```text
- injects a one-time bootstrap with the `using-xenoterracide-agent-skills` and
  `hemingway` skill bodies into the first user message.
```

In `AGENTS.md`, replace:

```text
one-time `using-xenoterracide-agent-skills` bootstrap. It also registers a
```

with:

```text
one-time bootstrap with the `using-xenoterracide-agent-skills` and `hemingway`
skill bodies. It also registers a
```

Set version `26.12.7` in `.kimi-plugin/plugin.json` and `package.json`.

- [ ] **Step 2: Regenerate the catalog**

Run: `pnpm skills:catalog`

Expected: `skills/index.json` updates the version and using skill content.

- [ ] **Step 3: Run checks**

Run: `pnpm test:opencode && pnpm check`

Expected: PASS. `pnpm check` includes catalog validation.

- [ ] **Step 4: Commit**

```bash
git add README.md AGENTS.md .kimi-plugin/plugin.json package.json skills/index.json
git commit -m "docs(plugin): document preloaded core skills and bump version"
```
