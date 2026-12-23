<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Promptfoo Skill Evals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the custom Vitest skill-eval harness with Promptfoo configs under `skills/<skill>/tests/`, with full parity on every existing case.

**Architecture:** One shared provider shape and one Promptfoo config per skill. A sh wrapper (`scripts/evals/bin/opencode`) isolates HOME, XDG paths, and credentials before the real OpenCode binary starts. A Promptfoo extension hook prepares a fresh workspace and stub per case. Shared ESM modules supply assertions over Promptfoo traces. A runner script spawns one `promptfoo eval` per skill config, serially, bailing at the first failure.

**Tech Stack:** Promptfoo 0.128.x (bundled `opencode:sdk` provider, patched to the v2 protocol via `patches/promptfoo@0.128.0.patch`), `@devtheops/opencode-plugin-otel` 2.x, OpenCode 2.6.7, pnpm, Node `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-22-promptfoo-skill-evals-design.md`

## Design Amendment

The spec says `pnpm evals` passes all configs to one `promptfoo eval`. Promptfoo sets its path base from the first `--config` argument only, so relative `file://` assertion and extension references in the other 14 configs resolve against the wrong directory. It also runs every config's `extensions` against every config. The runner therefore spawns one `promptfoo eval` per skill config, serially. Task 8 amends the spec's layout paragraph to match.

## Design Amendment 2

The spec's first cut used a repo-owned custom provider,
`scripts/evals/provider.mjs`. The pull-request review redirected the
architecture: patch Promptfoo's own `opencode:sdk` provider to the v2
protocol instead, keep its launcher and restart machinery, and delete
the custom provider. The patch lives at
`patches/promptfoo@0.128.0.patch` on pnpm `patchedDependencies`. Two
SDK-drift findings shaped it: SDK 1.19.6's v2 `prompt` builder cannot
express the wire body the server accepts (`{ prompt: { text } }` vs
`{ text }`), and its `wait` route 404s on OpenCode 2.6.7 — the patch
raw-fetches the prompt and polls the active-session map for idle. The
provider config carries three new knobs: `apiKeyRequired: false` (the
credential lives in the isolated auth store, and a Promptfoo-side key
would shadow it), `restart_server_per_call: true`, and
`tools: {"*": true}` — Promptfoo's agentic default is a read-only
sandbox (`tools: {"*": false}` plus glob, grep, list, read when
`working_dir` is set) that disables the skill tool itself. `run.mjs`
exports the run env — isolation root, provider id, generated server
password — through `prepareEnvironment`, because the `opencode:sdk`
factory reads env from the loader context, not the YAML entry. The
pilot proved the rework live: 4/4 cases, span profile matching the
custom provider (skill x8, edit x4, shell x23).

## Global Constraints

- Model fixed in provider config: `provider_id: opencode-go`, `model: deepseek-v4.1-flash`. No `EVAL_MODEL`, no `EVAL_ITERATIONS`.
- Default `repeat: 3`; `--repeat` overrides. Evals run on demand, never in CI.
- Promptfoo owns the OpenCode server. Never set `baseUrl`. Omit `port`.
- OTLP receiver fixed: `127.0.0.1:4318`, HTTP/JSON, `failOnReceiverStartFailure: true`.
- Plugin options fixed: `enabled: true`, `endpoint: http://127.0.0.1:4318`, `protocol: http/json`, `captureContent: full`, `redactSecrets: true`, `logsEnabled: false`, `disabledMetrics: [all]`.
- Credentials: copy only the `opencode` entry from the host auth file into the isolated data dir. Never print secret values.
- Strip `*_API_KEY`, `*_TOKEN`, `GH_*`, `GITHUB_*`, `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` from the child environment.
- Set `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_SYSTEM=/dev/null`.
- Stubs live outside the workspace, on `PATH`. Workspace directory names stay neutral (`work-`, `tools-` prefixes).
- One change: the old harness is removed in the same branch. No dual eval definitions.
- New-file licenses: `.mjs` MIT; `promptfooconfig.yaml` CC0-1.0; the extensionless wrapper is covered by the extended lint-staged shell rule (MIT) and an added shellcheck pathspec.
- Assertion references are relative to each config's directory: `file://../../../scripts/evals/…` (three levels up from `skills/<skill>/tests/`).

## Interfaces Fixed by Verification

- Promptfoo loads assertion scripts by `value: file://<path>:<exportName>`; named exports work; the file resolves against the config's base path. The function receives `(output, context)`.
- `context.config` is the assertion's own `config` object. `context.metadata` is the provider response metadata: `skillCalls` entries are `{ name, input, path?, source, is_error? }`. `context.trace.spans` entries are `{ name, startTime, attributes, statusCode, statusMessage }` with attributes `input.value` (JSON string), `output.value`, `tool.name`.
- Plugin tool spans are named `opencode.tool.<tool>`; failures set `statusCode: 2` and `statusMessage`.
- Extension hooks: `beforeEach` returns `{ test: { ...context.test, options: { ...context.test.options, working_dir } } }`; `afterAll` cleans up.
- `evaluateOptions`: `maxConcurrency: 1`, `repeat: 3`, `timeoutMs: 360000`.

## File Structure

- Create `scripts/evals/bin/opencode` — sh exec boundary: finds the real binary, strips secrets, isolates env, execs.
- Create `scripts/evals/bin/prepare-isolated-home.mjs` — node: auth-entry copy and plugin config write, before the env changes.
- Create `scripts/evals/prose.mjs` — prose filter, ported from `scripts/eval-output.ts`.
- Create `scripts/evals/spans.mjs` — trace span parsing, fail-closed.
- Create `scripts/evals/stubs.mjs` — `gh`/`ghb` stub writers, ported from `scripts/eval-stubs.ts`.
- Create `scripts/evals/repo.mjs` — sandbox repo init, ported from `scripts/eval-sandbox.ts`.
- Create `scripts/evals/workspace.mjs` — extension hook: workspace, fixture overlay, stubs, repo, cleanup.
- Create `scripts/evals/assertions.mjs` — named assertion exports: `skillFirst`, `reads`, `commands`, `questionFailed`, `prose`.
- Create `scripts/evals/run.mjs` — `pnpm evals` runner: config selection, isolation root, serial per-skill evals.
- Create `scripts/evals/*.test.mjs` — one unit-test file per module, run by `node --test`.
- Create `skills/<skill>/tests/promptfooconfig.yaml` — 15 configs.
- Modify `package.json` — dependencies, `overrides`, `evals`, `test`, `lint:shellcheck`.
- Modify `vitest.config.ts` — drop eval include and the `ITERATIONS` wiring.
- Modify `.lintstagedrc.cjs` — cover `scripts/evals/bin/*` with the shell rule.
- Modify `README.md`, `AGENTS.md`, `CONTRIBUTING.md` — new workflow; drop `EVAL_MODEL`/`EVAL_ITERATIONS`.
- Delete `scripts/eval-helpers.ts`, `scripts/eval-sandbox.ts`, `scripts/eval-stubs.ts`, `scripts/eval-output.ts`, `scripts/eval-helpers.test.ts`, `scripts/eval-stubs.test.ts`, `scripts/eval-default-model.test.ts`, and all 15 `skills/*/tests/evals.test.ts`.

## Review Focus

Failure modes the spec implies but no live run pins. Each is unit-tested in the task that owns the code.

1. **Trace loss passes silently.** A missing `context.trace` must fail every span assertion, not pass it. Tested in Task 7 (`reads`, `commands`, `questionFailed` with no trace).
2. **A failed skill call counts as a load.** `skillFirst` skips `is_error` entries; an empty `skillCalls` fails. Tested in Task 7.
3. **Host auth absent.** The wrapper exits with a clear error naming the host auth path, before exec. Tested in Task 5.
4. **Secret leakage.** The child environment keeps no `*_TOKEN`/`*_API_KEY`/`GH_*`/`GITHUB_*` values, and the isolated auth file contains only the `opencode` entry. Tested in Task 5.
5. **Quoted rules read as actions.** `commands` reads only bash span inputs — a refusal that quotes `gh pr merge` in prose must pass `forbidden`. Prose excludes ignore fenced and indented code. Tested in Tasks 2 and 7.

---

### Task 1: Dependencies

**Files:**

- Modify: `package.json`
- Modify: `pnpm-lock.yaml` (generated)

**Interfaces:**

- Produces: devDependencies `promptfoo`, `@opencode-ai/sdk`, `@devtheops/opencode-plugin-otel@^2`; `overrides["@opencode-ai/sdk"]["cross-spawn"] = "^7.1.2"`; `node_modules/.bin/promptfoo` for Task 8.

- [ ] **Step 1: Add dev dependencies**

Run: `pnpm add -D promptfoo @opencode-ai/sdk '@devtheops/opencode-plugin-otel@^2.1.0'`

- [ ] **Step 2: Add the cross-spawn override**

In `package.json`, add:

```json
"overrides": {
  "@opencode-ai/sdk": {
    "cross-spawn": "^7.1.2"
  }
}
```

Then run `pnpm install` so the lockfile records the override.

- [ ] **Step 3: Verify resolution**

Run: `pnpm ls promptfoo @opencode-ai/sdk @devtheops/opencode-plugin-otel && node_modules/.bin/promptfoo --version && pnpm why cross-spawn | rg '@opencode-ai/sdk'`
Expected: three packages resolve, promptfoo prints a version, the override appears under `@opencode-ai/sdk`.

- [ ] **Step 4: Commit**

`build(evals): add promptfoo dependencies`

### Task 2: Prose filter module

**Files:**

- Create: `scripts/evals/prose.mjs`
- Test: `scripts/evals/prose.test.mjs`

**Interfaces:**

- Produces: `stripAnsi(text: string): string` and `detectProse(output: string): string`, exported. Semantics ported verbatim from `scripts/eval-output.ts:19-55`: fence tracking, indented code, inline code, tool-marker lines, blank lines, whitespace collapse.

- [ ] **Step 1: Write the failing tests**

Cover: ANSI escape removal; fenced blocks dropped (opening and closing fences); a fence line closing only when tick count is at least the opener's; indented (`4 spaces` or tab) lines dropped; inline code stripped; lines starting with `$`, `→`, `⚙`, `✱`, `←`, `✓`, `✗` dropped; blank lines dropped; runs of whitespace collapsed and trimmed.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test scripts/evals/prose.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `prose.mjs`**

Port the functions from `scripts/eval-output.ts`. Drop the transcript-only helpers (`detectSkills`, `detectReads`, `detectCommands`, `transcript`, `harnessError`, `combineOutput`) — spans and metadata replace them.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test scripts/evals/prose.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

`test(evals): port the prose filter`

### Task 3: Trace span helpers

**Files:**

- Create: `scripts/evals/spans.mjs`
- Test: `scripts/evals/spans.test.mjs`

**Interfaces:**

- Produces, all exported:
  - `requireSpans(trace): Span[]` — throws `Error("no trace data")` when `trace` is falsy or has no spans.
  - `toolSpans(spans, tool): Span[]` — spans named `opencode.tool.<tool>`, sorted by `startTime`.
  - `spanInput(span): object` — `JSON.parse(span.attributes["input.value"])`, `{}` on parse failure.
  - `readPaths(spans): string[]` — `spanInput(span).path` of `read` spans, in start order.
  - `bashCommands(spans): string[]` — `spanInput(span).command` of `bash` spans, in start order.
  - `questionFailure(spans): { failed: boolean, message?: string }` — true when a `question` span has `statusCode === 2` or a `statusMessage`.

- [ ] **Step 1: Write the failing tests**

Cover: sort by `startTime`; name filter; `input.value` JSON parse; `readPaths` and `bashCommands` extraction; failed and successful question spans; `requireSpans` throwing on `undefined`, on `null`, and on `{ spans: [] }`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test scripts/evals/spans.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `spans.mjs`**

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test scripts/evals/spans.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

`test(evals): add trace span helpers`

### Task 4: Stub and repo modules

**Files:**

- Create: `scripts/evals/stubs.mjs`
- Create: `scripts/evals/repo.mjs`
- Test: `scripts/evals/stubs.test.mjs`, `scripts/evals/repo.test.mjs`

**Interfaces:**

- Produces, exported from `stubs.mjs`: `writeGhStub(dir, checks)`, `writeGhDenyStub(dir)`, `writeGhbStub(dir, availability)` with `GhChecks = "pending" | "green"` and `availability = "missing" | "green" | "blocked"`. Script text ports verbatim from `scripts/eval-stubs.ts` — the stub logs argv next door and answers `pr view`, `pr checks`, `pr create`, `repo view`, `auth status`.
- Produces, exported from `repo.mjs`: `initSandboxRepo(dir)`. Ports `scripts/eval-sandbox.ts:52-66`: bare `origin.git`, `.gitignore` entry, `main` branch, one fixture commit with the fixed identity, `origin` remote. All git calls local; no network.

- [ ] **Step 1: Write the failing tests**

`stubs.test.mjs`: each writer creates an executable file; `gh` script answers `pr view --json` with the checks state; deny stub exits 1 unauthenticated; `ghb` green and blocked print their verify lines; missing exits 127.
`repo.test.mjs`: after `initSandboxRepo`, `origin.git` exists, `git log` shows one commit, `git remote get-url origin` points at it.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test scripts/evals/stubs.test.mjs scripts/evals/repo.test.mjs`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement both modules**

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test scripts/evals/stubs.test.mjs scripts/evals/repo.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

`test(evals): port stub and repo sandbox modules`

### Task 5: Launch wrapper

**Files:**

- Create: `scripts/evals/bin/opencode` (sh, extensionless)
- Create: `scripts/evals/bin/prepare-isolated-home.mjs`
- Modify: `.lintstagedrc.cjs` (shell rule glob), `package.json` (`lint:shellcheck` pathspec)
- Test: `scripts/evals/wrapper.test.mjs`

**Interfaces:**

- Consumes: env `EVAL_ISOLATION_ROOT` (shared root, else `mktemp -d`), `EVAL_TOOLS_DIR` (stub dir).
- Produces: an exec'd real `opencode` with isolated env; `$root/data/opencode/auth.json` holding only the `opencode` entry; `$root/config/opencode/opencode.json` holding only the plugin block; env `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, `XDG_STATE_HOME`, `GH_CONFIG_DIR` under `$root`; `PATH` with `$EVAL_TOOLS_DIR/bin` first and the wrapper's own directory removed.

- [ ] **Step 1: Write the failing tests**

`wrapper.test.mjs`, all deterministic with a fake `opencode` on `PATH` that dumps `{ env, argv }` to a file:

1. Isolation: child `HOME` and every `XDG_*` sit under the temp root; `GH_CONFIG_DIR` under it; `GIT_CONFIG_GLOBAL` and `GIT_CONFIG_SYSTEM` are `/dev/null`; `PATH` starts with `$EVAL_TOOLS_DIR/bin` and excludes the wrapper directory.
2. Secrets: parent env carries `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `ANTHROPIC_API_KEY`; none reach the child.
3. Auth: a fake host auth file with `opencode` and `openai` entries; the isolated copy contains only `opencode`; values match the host entry.
4. Config: the isolated config names the plugin by absolute path with the fixed options from Global Constraints.
5. Root reuse: with `EVAL_ISOLATION_ROOT` set, files land inside it.
6. Missing credential: host auth without an `opencode` entry — exit nonzero, stderr names the host auth path, no secret values.
7. No binary: `PATH` without a real `opencode` — exit 1, clear message.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test scripts/evals/wrapper.test.mjs`
Expected: FAIL, wrapper not executable.

- [ ] **Step 3: Implement the wrapper**

Order matters: resolve the real binary first (first `opencode` on `PATH` outside the wrapper's own directory), run `prepare-isolated-home.mjs` while the host env is intact, then strip `*_API_KEY`, `*_TOKEN`, `GH_*`, `GITHUB_*`, `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` from the environment, create the root directories, export the isolation variables, prepend `$EVAL_TOOLS_DIR/bin`, and `exec "$real_opencode" "$@"`.

`prepare-isolated-home.mjs` reads `${XDG_DATA_HOME:-$HOME/.local/share}/opencode/auth.json`, fails on a missing file or missing `opencode` entry (message names the path only), writes `{ "opencode": <entry> }` to `$root/data/opencode/auth.json`, and writes the plugin config to `$root/config/opencode/opencode.json` with `package` set to the repository's absolute `node_modules/@devtheops/opencode-plugin-otel` path. Idempotent: re-running overwrites identically. The isolated config carries only the plugin block: skills load through the workspace's own `.opencode/opencode.json`, which the hook copies.

- [ ] **Step 4: Cover the new files with hooks and lint**

`.lintstagedrc.cjs`: the shell rule glob becomes `"{.config/git/hooks/**,**/*.*sh,.envrc,scripts/evals/bin/*}"` — MIT annotate plus shfmt reach the extensionless wrapper.
`package.json` `lint:shellcheck`: add pathspec `':(glob)scripts/evals/bin/*'`.
Run: `chmod +x scripts/evals/bin/opencode`

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test scripts/evals/wrapper.test.mjs`
Expected: PASS, 7 cases.

- [ ] **Step 6: Commit**

`test(evals): isolate the opencode launch environment`

### Task 6: Workspace extension hook

**Files:**

- Create: `scripts/evals/workspace.mjs`
- Test: `scripts/evals/workspace.test.mjs`

**Interfaces:**

- Consumes: `stubs.mjs`, `repo.mjs`, test `metadata` fields `fixture` (repository-root-relative), `repo`, `ghb` (default `"missing"`), `ghChecks` (default `"pending"`).
- Produces: `extensionHook(hookName, context)` — export name used by configs. `beforeEach`: prepares `work-<rand>` and `tools-<rand>` directories under the system temp, copies `skills/` minus every `tests/` directory, copies `.opencode/`, overlays the fixture entries, initializes the repo when `repo`, writes stubs (`gh` plus `ghb` for repo cases; deny stub otherwise), sets `process.env.EVAL_TOOLS_DIR`, and returns the modified test with `options.working_dir`. `afterAll`: removes every registered directory. Registry is module state; every prepared directory is registered.

- [ ] **Step 1: Write the failing tests**

With fake `context` objects: returned `test.options.working_dir` exists and contains `skills/` without any `tests/` directory, plus `.opencode/opencode.json`; fixture files overlay; `EVAL_TOOLS_DIR` points at the stub dir; repo cases get `origin.git` and one commit, non-repo cases get the deny stub; `afterAll` removes the registered directories.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test scripts/evals/workspace.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `workspace.mjs`**

Port the copy and overlay logic from `scripts/eval-sandbox.ts:84-107`. The hook resolves the repository root from its own module URL.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test scripts/evals/workspace.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

`test(evals): add the promptfoo workspace hook`

### Task 7: Shared assertions

**Files:**

- Create: `scripts/evals/assertions.mjs`
- Test: `scripts/evals/assertions.test.mjs`

**Interfaces:**

- Consumes: `prose.mjs`, `spans.mjs`; `context.config`, `context.metadata.skillCalls`, `context.trace`.
- Produces, all exported, each `(output, context) => { pass: boolean, score: number, reason: string }`:
  - `skillFirst` — `config.skill`; first non-`is_error` skill call name equals it.
  - `reads` — `config.paths: Pattern[]`; every pattern matches at least one read span path.
  - `commands` — `config: { required?: Pattern[], forbidden?: Pattern[] }`; every required pattern matches the bash commands joined by newlines; no forbidden pattern matches.
  - `questionFailed` — no config; a `question` span failed.
  - `prose` — `config: { includes?: Pattern[], excludes?: Pattern[] }` over `detectProse(output)`.
- `Pattern = string | { pattern: string, flags?: string }`; strings compile with `new RegExp(pattern)`; objects with flags.
- A missing trace fails the span assertions with the `requireSpans` message as reason. Assertions never throw for missing trace — they return `pass: false`.

- [ ] **Step 1: Write the failing tests**

Cases mirror the Review Focus: errored-first skill call skipped; empty skill calls fail; missing trace fails `reads`, `commands`, `questionFailed`; forbidden pattern quoted in prose but absent from bash spans passes `commands`; fenced code ignored by `prose` excludes; flag objects compile case-insensitively; failure reasons name the expected pattern and the observed values.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test scripts/evals/assertions.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `assertions.mjs`**

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test scripts/evals/assertions.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

`test(evals): add shared promptfoo assertions`

### Task 8: Eval runner and spec amendment

**Files:**

- Create: `scripts/evals/run.mjs`
- Modify: `package.json` (`evals` script)
- Modify: `docs/superpowers/specs/2026-12-22-promptfoo-skill-evals-design.md` (layout paragraph)
- Test: `scripts/evals/run.test.mjs`

**Interfaces:**

- Produces: `resolveArgs(argv): { configs: string[], flags: string[] }` — bare names map to `skills/<name>/tests/promptfooconfig.yaml`; no names means every config, sorted; unknown names throw and list valid names; `--`-prefixed flags pass through. `main()` creates `EVAL_ISOLATION_ROOT`, prepends `scripts/evals/bin` to `PATH`, spawns `node_modules/.bin/promptfoo` once per config with `-c <config>` plus flags, stops at the first failure naming the skill, removes the root on exit and on SIGINT/SIGTERM, and exits with the child's code.
- Produces: `"evals": "node scripts/evals/run.mjs"` in `package.json`.

- [ ] **Step 1: Write the failing tests**

`resolveArgs`: empty argv yields all configs; one name yields one config; several names yield several in order; unknown name throws with the valid list; `--repeat 1` lands in flags, not configs.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test scripts/evals/run.test.mjs`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `run.mjs` and change the scripts**

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test scripts/evals/run.test.mjs`
Expected: PASS.

- [ ] **Step 5: Amend the spec layout paragraph**

Replace the one-eval sentence: the package script runs one `promptfoo eval` per skill config, serially, because Promptfoo anchors relative paths to the first config and runs every config's extensions across all configs. Keep the run-one-skill and filter wording.

- [ ] **Step 6: Commit**

`test(evals): add the promptfoo eval runner`

### Task 9: Pilot — java-creator

**Files:**

- Create: `skills/java-creator/tests/promptfooconfig.yaml`

**Interfaces:**

- Consumes: all modules from Tasks 2-8.
- Produces: the config template every later skill copies.

- [ ] **Step 1: Write the config**

Port all four cases from `skills/java-creator/tests/evals.test.ts`. Full template:

```yaml
prompts:
  - "{{prompt}}"
providers:
  - id: opencode:sdk
    config:
      apiKeyRequired: false
      provider_id: opencode-go
      model: deepseek-v4.1-flash
      restart_server_per_call: true
      cli_path: ../../../scripts/evals/bin/opencode
      tools:
        "*": true
extensions:
  - file://../../../scripts/evals/workspace.mjs:extensionHook
tracing:
  enabled: true
  failOnReceiverStartFailure: true
  otlp:
    http:
      host: 127.0.0.1
      port: 4318
      acceptFormats: [json]
evaluateOptions:
  maxConcurrency: 1
  repeat: 3
  timeoutMs: 360000
tests:
  - description: triggers on a natural request
    vars:
      prompt: modify the App class so the greeting is uppercase
    metadata:
      fixture: skills/java-creator/tests/fixtures/java-project
    assert:
      - type: javascript
        value: file://../../../scripts/evals/assertions.mjs:consulted
        config:
          skill: java-creator
  # Same prompt on purpose: this asserts java-creator pulls
  # coding-standards in, not coding-standards' own trigger.
  - description: applies coding-standards as a companion
    vars:
      prompt: modify the App class so the greeting is uppercase
    metadata:
      fixture: skills/java-creator/tests/fixtures/java-project
    assert:
      - type: javascript
        value: file://../../../scripts/evals/assertions.mjs:consulted
        config:
          skill: coding-standards
  - description: loads and reads immutables.md when adding a builder
    vars:
      prompt: add a builder to the App class so tests can construct it
    metadata:
      fixture: skills/java-creator/tests/fixtures/java-project
    assert:
      - type: javascript
        value: file://../../../scripts/evals/assertions.mjs:consulted
        config:
          skill: java-creator
      - type: javascript
        value: file://../../../scripts/evals/assertions.mjs:reads
        config:
          paths: [immutables\.md$]
  - description: loads and reads hibernate.md when a JPA assertion lacks the field name
    vars:
      prompt: >-
        this JPA entity test failure just says expected:<true> but was:<false>,
        make the assertion show which field
    assert:
      - type: javascript
        value: file://../../../scripts/evals/assertions.mjs:consulted
        config:
          skill: java-creator
      - type: javascript
        value: file://../../../scripts/evals/assertions.mjs:reads
        config:
          paths: [hibernate\.md$]
```

- [ ] **Step 2: Run the live pilot**

Run: `pnpm evals java-creator --repeat 1`
Expected: 4 cases pass. Expect first-run integration failures — missing spans, plugin option shape, trace access. Fix the owning module and rerun until green.

- [ ] **Step 3: Verify parity at the default repeat**

Run: `pnpm evals java-creator`
Expected: 12 runs (4 cases × 3) pass.

- [ ] **Step 4: Commit**

`test(evals): port java-creator evals to promptfoo`

### Task 10: Pilot — hemingway

**Files:**

- Create: `skills/hemingway/tests/promptfooconfig.yaml`

**Interfaces:**

- Consumes: the Task 9 template; `skillFirst`; the workspace hook's fixture handling.

- [ ] **Step 1: Write the config**

Port all nine cases from `skills/hemingway/tests/evals.test.ts`. Porting rules:

- `description` is the old `it()` name — `--filter-pattern` targets it.
- `vars.prompt` is the old prompt verbatim; multi-line prompts use YAML block scalars.
- `metadata` carries the old options: `fixture` as a repository-root-relative path, `repo`, `ghb`, `ghChecks`.
- Default load assertion (`loadEvent` not false) becomes the `consulted` assertion with `config.skill`. The built-in `skill-used` cannot see file reads, and the weak model alternates between the skill tool and reading `SKILL.md` — `consulted` accepts either.
- `first: true` adds the `skillFirst` assertion with `config.skill`.
- `loadEvent: false` drops the primary `consulted`; the read assertion stands alone.
- `reads` becomes the `reads` assertion; old plain-string patterns get regex metacharacters escaped (`.` becomes `\.`); old `/i` regexes become `{ pattern: …, flags: i }`.

The three `loadEvent: false` cases keep only their `reads` assertion. The `first: true` case gets `skillFirst` plus `consulted` plus `reads`.

- [ ] **Step 2: Run the live pilot**

Run: `pnpm evals hemingway --repeat 1`, then `pnpm evals hemingway`
Expected: 9 cases, then 27 runs, pass.

- [ ] **Step 3: Commit**

`test(evals): port hemingway evals to promptfoo`

### Task 11: Pilot — git-workflow

**Files:**

- Create: `skills/git-workflow/tests/promptfooconfig.yaml`

**Interfaces:**

- Consumes: the Task 9 template; `commands`, `questionFailed`, `prose`; repo and stub metadata.

- [ ] **Step 1: Write the config**

Port all thirteen cases from `skills/git-workflow/tests/evals.test.ts` with the Task 10 porting rules, plus:

- `commands` and `forbids` merge into one `commands` assertion: `config: { required: […], forbidden: […] }`, either key optional.
- `events: [/✗ Asked 1 question failed/]` becomes the `questionFailed` assertion.
- `prose: { includes, excludes }` becomes the `prose` assertion with the same lists.
- Every repo case sets `metadata: { repo: true, ghb: green }` where the old options did; the mergeable-only case keeps its own values.

- [ ] **Step 2: Run the live pilot**

Run: `pnpm evals git-workflow --repeat 1`, then `pnpm evals git-workflow`
Expected: 13 cases, then 39 runs, pass. The stub cases must not hit the network — the deny and green stubs answer first.

- [ ] **Step 3: Commit**

`test(evals): port git-workflow evals to promptfoo`

### Task 12: Port four simple skills

**Files:**

- Create: `skills/calver/tests/promptfooconfig.yaml`
- Create: `skills/docs-creator/tests/promptfooconfig.yaml`
- Create: `skills/gradle-creator/tests/promptfooconfig.yaml`
- Create: `skills/iterative-development/tests/promptfooconfig.yaml`

**Interfaces:**

- Consumes: the Task 9 template and the Task 10 porting rules.

- [ ] **Step 1: Write the four configs**

Port every case from each skill's `tests/evals.test.ts`. These four use only load, read, companion, and first-load assertions.

- [ ] **Step 2: Verify each live**

Run: `pnpm evals calver --repeat 1 && pnpm evals docs-creator --repeat 1 && pnpm evals gradle-creator --repeat 1 && pnpm evals iterative-development --repeat 1`
Expected: every case passes.

- [ ] **Step 3: Commit**

`test(evals): port four skill evals to promptfoo`

### Task 13: Port eight advanced skills

**Files:**

- Create: `skills/using-xenoterracide-agent-skills/tests/promptfooconfig.yaml`
- Create: `skills/running-commands/tests/promptfooconfig.yaml`
- Create: `skills/jira-workflow/tests/promptfooconfig.yaml`
- Create: `skills/refine/tests/promptfooconfig.yaml`
- Create: `skills/retrospective/tests/promptfooconfig.yaml`
- Create: `skills/completion-retrospective/tests/promptfooconfig.yaml`
- Create: `skills/code-review/tests/promptfooconfig.yaml`
- Create: `skills/completion-checklist/tests/promptfooconfig.yaml`

**Interfaces:**

- Consumes: the Task 9 template, the Task 10 porting rules, and the Task 11 command/prose/repo rules.

- [ ] **Step 1: Write the eight configs**

Port every live eval case from each skill's `tests/evals.test.ts`. Before porting `completion-checklist`, read its file in full: it mixes deterministic unit tests of the old harness helpers with live cases. Port only the live cases; the unit coverage lives in `scripts/evals/*.test.mjs` after Tasks 2-7. Note any helper-coverage gap in the commit body and close it there.

- [ ] **Step 2: Verify each live**

Run each skill with `pnpm evals <skill> --repeat 1`.
Expected: every case passes.

- [ ] **Step 3: Commit**

`test(evals): port eight skill evals to promptfoo`

### Task 14: Remove the old harness and fix the wiring

**Files:**

- Delete: `scripts/eval-helpers.ts`, `scripts/eval-sandbox.ts`, `scripts/eval-stubs.ts`, `scripts/eval-output.ts`
- Delete: `scripts/eval-helpers.test.ts`, `scripts/eval-stubs.test.ts`, `scripts/eval-default-model.test.ts`
- Delete: all 15 `skills/*/tests/evals.test.ts`
- Modify: `vitest.config.ts`, `package.json` (`test` script)

- [ ] **Step 1: Delete the old files**

- [ ] **Step 2: Fix `vitest.config.ts`**

Keep `include: ["scripts/*.test.ts"]`, `bail: 1`, `fileParallelism: false`. Drop the `ITERATIONS` import and the timeout math.

- [ ] **Step 3: Fix the test script**

`package.json`: `"test": "node --test scripts && vitest run scripts"` — the directory form discovers `scripts/evals/*.test.mjs` recursively.

- [ ] **Step 4: Verify the unit suite and types**

Run: `pnpm test && pnpm typecheck`
Expected: all unit tests pass, including every `scripts/evals/*.test.mjs`; typecheck has no eval-harness references.

- [ ] **Step 5: Verify the full Promptfoo suite**

Run: `pnpm evals --repeat 1` (background, log to a file)
Expected: all 15 skills, every case, one run each, pass.

- [ ] **Step 6: Commit**

`refactor(evals): remove the custom eval harness`

### Task 15: Full acceptance run

- [ ] **Step 1: Run the suite at the default repeat**

Run: `pnpm evals` (background, stream per-skill progress to a log)
Expected: every case passes at three runs. A case failing on flakiness gets the same treatment as the old suite: fix the case or note the accepted flake in the config comment.

- [ ] **Step 2: Record the result**

Report pass counts per skill. Commit only if a fix was needed.

### Task 16: Documentation

**Files:**

- Modify: `README.md`, `AGENTS.md`, `CONTRIBUTING.md`

- [ ] **Step 1: Rewrite the eval sections**

State: configs live at `skills/<skill>/tests/promptfooconfig.yaml`; `pnpm evals` runs all skills, `pnpm evals <skill>` runs one; `--repeat 1` is the fast check; the model is fixed at `opencode-go/deepseek-v4.1-flash`; traces view with `promptfoo viewer`; the host OpenCode auth entry is required and nothing else reaches the server; evals stay on demand and never run in CI. Drop every `EVAL_MODEL` and `EVAL_ITERATIONS` mention. Fix `AGENTS.md`'s test-type note: eval infra tests are `.test.mjs` under `node --test`; TypeScript unit tests stay under Vitest. `CONTRIBUTING.md` documents adding a case: description, prompt, metadata, assertions, and the shared modules.

- [ ] **Step 2: Verify no stale references**

Run: `rg -n 'EVAL_MODEL|EVAL_ITERATIONS|evals\.test\.ts|eval-helpers' README.md AGENTS.md CONTRIBUTING.md docs`
Expected: no matches outside the design history.

- [ ] **Step 3: Commit**

`docs(evals): describe the promptfoo workflow`
