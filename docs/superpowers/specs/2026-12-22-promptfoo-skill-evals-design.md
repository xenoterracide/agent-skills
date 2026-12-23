<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Promptfoo Skill Evals Design

## Intent

Replace the custom skill eval harness with Promptfoo. Keep the prompt
regression suite deterministic, isolated, and on demand. Remove custom
transcript parsing, sandboxing, and eval-only Vitest wiring.

## Decisions

- Every skill config uses Promptfoo's own `opencode:sdk` provider,
  patched to OpenCode 2's `/api` protocol through
  `patches/promptfoo@0.128.0.patch` (pnpm `patchedDependencies`). The
  repository's custom provider is deleted; the patch is the only
  delta against upstream and is small enough to contribute back.
- The run env rides process env from `scripts/evals/run.mjs`, not YAML
  `env:`. The `opencode:sdk` factory takes env from the loader context,
  which ignores the provider entry's `env` map. `run.mjs` exports the
  isolation root, the provider id, and a generated
  `OPENCODE_SERVER_PASSWORD`.
- `apiKeyRequired: false` in provider config — Promptfoo's eval
  preflight reads this knob when it demands an API key. The credential
  lives in the isolated OpenCode auth store; a Promptfoo-side
  `OPENCODE_API_KEY` would shadow the gateway auth.
- `tools: {"*": true}` in provider config. Promptfoo's agentic default
  is a read-only sandbox — `tools: {"*": false}` plus glob, grep,
  list, read whenever `working_dir` is set — which disables the skill
  tool and every edit path. Safety stays with the isolated config's
  permission denies.
- The provider owns the OpenCode server. Never set `baseUrl`. Let the
  server pick its port and parse it from the startup banner.
- Capture tool activity with the published
  `@devtheops/opencode-plugin-otel` 2.x plugin and Promptfoo tracing. Do not
  build a custom OpenCode plugin.
- Keep each skill's config and fixtures next to the skill, under
  `skills/<skill>/tests/`.
- Fix the model in provider config: `opencode-go/deepseek-v4.1-flash`. Remove
  `EVAL_MODEL` and `EVAL_ITERATIONS`.
- Default to three runs per case with Promptfoo `repeat`. Pass `--repeat` to
  override it.
- Read the live credential from the host OpenCode store — the credential
  database first, the auth file as the fallback — and write it into the
  isolated data directory under both `opencode` and the eval provider id.
  Do not read model keys from the environment.
- Pin the provider block from the host model catalog into the isolated
  config. The server's own catalog fetch no longer matches the host
  credentials.

## Architecture

### Promptfoo layout

Each skill with eval cases owns:

- `skills/<skill>/tests/promptfooconfig.yaml` — prompt, provider, test cases,
  assertions, and tracing config.
- `skills/<skill>/tests/fixtures/` — fixtures for that skill, unchanged.
- Shared setup and assertion modules under `scripts/evals/`.
- A check-in launch wrapper at `scripts/evals/bin/opencode`, prepended to
  `PATH` by the eval command.

The package script runs one Promptfoo evaluation per skill config,
serially, through `scripts/evals/run.mjs`: Promptfoo anchors relative
paths to the first `--config` and runs every config's extensions
across all configs, so a single shared invocation would misresolve the
other configs' references.

```bash
node scripts/evals/run.mjs
```

Run one skill by naming its config. Filter cases with Promptfoo's
`--filter-pattern` option.

### Provider and runtime

Promptfoo 0.128 ships an `opencode:sdk` provider, but it speaks the v1
root API (`POST /session`, `POST /session/{id}/message`), which OpenCode 2
removed. SDK 1.19.6's v2 client is itself out of sync with the server:
its `prompt` builder cannot express the wire body, and its `wait` route
404s. `patches/promptfoo@0.128.0.patch` routes the provider through the
v2 protocol and works around both:

```yaml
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
```

Each `callApi` runs one isolated turn:

1. Promptfoo's launcher spawns the wrapper server — `cli_path`, or the
   wrapper never shadows the host binary — with the run env and the
   call's `context.traceparent` as `OPENCODE_TRACEPARENT`, then waits
   for the `server listening on <url>` banner.
2. Waits for the model to appear in `GET /api/model`; the catalog
   self-populates a few seconds after server start, and a prompt before
   then fails with `provider.no-route`.
3. Creates a session with `POST /api/session` through the SDK, passing
   `location.directory` from the hook's `working_dir` and the configured
   model. V2 wraps every response in a `data` envelope; the patch
   unwraps it before reading ids.
4. Sends `POST /api/session/{id}/prompt` with `{ text, delivery:
"queue" }` as a raw fetch with the server auth. The SDK's v2 builder
   would send `{ prompt: { text } }`, which the server rejects.
5. Polls `GET /api/session/active` until the session is absent — the
   SDK's `wait` route 404s on 2.6.7 — then reads
   `GET /api/session/{id}/message` through the SDK. The session is fresh, so every
   message belongs to this turn. Assistant entries yield the output
   text, token usage, cost, and the `skill` tool calls for the provider
   metadata. The read fails closed if it ever hits the API's
   200-message cap instead of grading a truncated turn.
6. Deletes the session and stops the server.

`evaluateOptions.maxConcurrency: 1`, `repeat: 3`, and `timeoutMs`
preserving the six-minute session limit stay in every config.
`restart_server_per_call: true` restarts the server per call, so every
test gets a fresh trace and no response cache applies.

The workspace hook sets `working_dir` to a fresh test directory; the
provider passes it as the session's `location.directory`.

### Tracing

Enable Promptfoo's built-in OTLP HTTP receiver:

```yaml
tracing:
  enabled: true
  failOnReceiverStartFailure: true
  otlp:
    http:
      host: 127.0.0.1
      port: 4318
      acceptFormats: [json]
```

Fix the port so the OpenCode plugin can target it without learning a random
port. Fail the eval when the receiver cannot start.

The launch wrapper writes an isolated OpenCode config. It loads
`@devtheops/opencode-plugin-otel` from the repository's `node_modules` by
absolute path and sets:

- `enabled: true`
- `endpoint: http://127.0.0.1:4318`
- `protocol: http/json`
- `captureContent: full`
- `redactSecrets: true`
- `logsEnabled: false`
- `disabledMetrics: [all]`

The plugin reads `OPENCODE_TRACEPARENT` at startup. The patched
provider's server env carries the call's `context.traceparent`, and
`restart_server_per_call: true` starts a server per turn. Each test run
gets a fresh trace under the Promptfoo
root span. The plugin exports `opencode.tool.<name>` spans with input in
`input.value`, output, error text, and OpenTelemetry status. OpenCode
2.6.7 still emits the `session.tool.*` events the plugin consumes.

### Permissions

OpenCode 2 defaults to allowing every tool, so the isolated config only
needs the denies. The launch wrapper writes them next to the OTel plugin
block:

- `question` denied, so a non-interactive question call fails fast
  instead of waiting for a reply that never comes.
- `.env` and `.env.*` reads denied, so the default ask rule for them
  cannot hang a headless turn.

The file, shell, and skill tools ride the default allow policy; the
former provider-level allow list added nothing on OpenCode 2.

### Isolation

The launch wrapper is the only process boundary before OpenCode starts. It:

1. Reads the host OpenCode data path before changing `HOME` and
   `XDG_DATA_HOME`.
2. Creates a temporary root for the eval process.
3. Points `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`,
   `XDG_STATE_HOME`, `GH_CONFIG_DIR`, and OpenCode's XDG paths at that root.
4. Reads the live `opencode` credential from the host credential
   database — OpenCode 2 stores device-flow OAuth credentials in
   `opencode.db`, and `auth.json` may hold only a stale API key — with
   `auth.json` as the fallback. Writes it into the isolated data path
   under both `opencode` and the eval provider id, because config-pinned
   providers attach credentials by matching id. Fail clearly when
   neither store has one.
5. Pins the provider block from the host model catalog into the
   isolated config, so the server serves the gateway the host
   credential authenticates against instead of refetching a catalog
   whose provider names no longer match. Fail clearly when the catalog
   or the block is absent.
6. Removes `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, and unrelated
   model provider API keys from the child environment.
7. Sets `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_SYSTEM=/dev/null`.
8. Writes the minimal isolated OpenCode config that loads the OTel plugin
   and the permission denies.
9. Prepends the current case's stub directory to `PATH`.
10. `exec`s the real `opencode` binary.

Preserve Promptfoo-owned values such as `OPENCODE_CONFIG_CONTENT`,
`OPENCODE_TRACEPARENT`, and the wrapper's own eval settings. Never log
credentials.

No host OpenCode config, plugin bootstrap, GitHub auth, or git credential
helper reaches the server.

### Workspaces and fixtures

A Promptfoo extension hook prepares one base workspace per test:

1. Copies `skills/` without each `tests/` directory.
2. Copies `.opencode/`.
3. Overlays the case's fixture, when present.
4. Initializes a local git repository with a bare `origin` next door when the
   case requests `repo: true`. Use fixed local author identity and commit the
   fixture. No remote is reachable.
5. Copies the case's `gh` and `ghb` stub scripts from checked-in fixtures to a
   tools directory outside the workspace. The stubs log argv and answer with
   the `ghb` state (`missing`, `green`, `blocked`) and `ghChecks` state
   (`pending`, `green`). Serve stub `gh` for repo cases; deny auth for
   non-repo cases.
6. Sets `test.options.working_dir` to the workspace.

Promptfoo copies the base workspace for each run. Repeated runs then start
from the same fixture and git state. The extension hook sets the current stub
directory for the wrapper through the serialized eval process. Tests run
serially, so cases cannot see each other's stub path. Clean up prepared
directories after the eval.

Keep stubs next door, not inside the workspace. A model that reads `bin/gh`
can tell it is in a fixture and refuse the task. Keep the workspace directory
name neutral.

### Model and repeat

The provider fixes the model. Contributors who need another model change the
shared provider block. No environment variable selects the model.

`evaluateOptions.repeat: 3` makes every case run three times. A case passes
only when every run passes. `--repeat 1` gives a fast wording check.
Promptfoo's `--filter-pattern` selects named cases.

### Porting notes

Behaviors the pilot does not exercise but later ports will meet:

- Output is the final assistant message only, not the joined turn text
  the old harness graded. A `prose` assertion grades the final message.
  Revisit before porting a case whose expected prose appears only in a
  mid-turn progress note.
- `skillFirst` reads provider metadata, which the native provider
  derives from the final assistant message — a skill tool that fires
  early in the turn is invisible to it. Fix or retire it before
  porting; the pilot uses the span-based `consulted` instead.
- The busy-wait deadline reads the provider config's `timeoutMs`
  (default 360000). It is separate from `evaluateOptions.timeoutMs`,
  which bounds the whole call.
- Remote sessions are fenced: with `baseUrl` the patched provider
  throws, because the raw-fetch transport needs a server it owns. No
  repository config sets `baseUrl`.

### Dependencies

Add dev dependencies:

- `promptfoo`
- `patches/promptfoo@0.128.0.patch` — applied through pnpm
  `patchedDependencies` in `pnpm-workspace.yaml`; regenerate with
  `pnpm patch-commit` after editing
- `@opencode-ai/sdk` — no repo source imports it; Promptfoo peers on
  it, and the isolated pnpm tree needs the direct devDep to satisfy
  that peer
- `@devtheops/opencode-plugin-otel` 2.x
- the `@opencode-ai/sdk` `cross-spawn` override required by Promptfoo's
  OpenCode provider docs

Promptfoo and the plugin stay dev-only. They do not ship in the OpenCode
plugin package.

## Assertion mapping

Use Promptfoo built-ins where they match the old contract. Use shared
JavaScript assertion modules for transcript-derived checks. Attach the case's
expected values through assertion `config`.

| Old assertion     | Promptfoo assertion                                                                                                                                                                                                                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skill loaded      | JavaScript `consulted` on the primary skill: a non-error `skill` tool call, or a read span or printer shell segment touching `skills/<skill>/SKILL.md`. On OpenCode 2 the weak model alternates between the tool and reading the skill file — both put the skill content in context — and a tool-only check failed half the pilot runs. |
| Loaded first      | JavaScript check over `context.metadata.skillCalls` in order: first non-error entry is the expected skill.                                                                                                                                                                                                                              |
| Companion loaded  | JavaScript `consulted` for each companion.                                                                                                                                                                                                                                                                                              |
| Reference read    | JavaScript check over trace spans: a `read` span on the path, or a shell command segment that prints it. The weak model alternates between the read tool and `cat`, and both failed a tool-only check in the pilot.                                                                                                                     |
| Command present   | JavaScript check over trace spans. Join `shell` span commands in start order and match with regex. OpenCode 2 renamed the bash tool `shell`.                                                                                                                                                                                            |
| Command forbidden | JavaScript check over the same command text. Fail when any pattern matches.                                                                                                                                                                                                                                                             |
| Event             | JavaScript check for a failed `question` tool span with error status. This replaces the old terminal marker `✗ Asked 1 question failed`.                                                                                                                                                                                                |
| Prose includes    | JavaScript check on final assistant text after the old prose filter: drop fenced and indented code, remove inline code, drop tool-marker lines. Match substring or regex.                                                                                                                                                               |
| Prose excludes    | Same filtered prose. Fail when any pattern matches.                                                                                                                                                                                                                                                                                     |
| Fixture path      | Passed to the workspace hook.                                                                                                                                                                                                                                                                                                           |
| Repo setup        | Passed to the workspace hook.                                                                                                                                                                                                                                                                                                           |
| `gh`/`ghb` state  | Passed to the workspace hook.                                                                                                                                                                                                                                                                                                           |
| Model             | Provider config.                                                                                                                                                                                                                                                                                                                        |
| Repeat count      | Promptfoo repeat option.                                                                                                                                                                                                                                                                                                                |

Each old helper maps to one or more YAML assertions. Tests with
`loadEvent: false` omit the skill check for the routed skill and assert the
companion or reference read instead.

The `skill` tool call is the preferred consult: it names the skill in the
provider metadata, which `skill-used` and `consulted` both read. The file-read
fallback exists because the bundled `skill-used` cannot see reads. A fully
blind run — no tool call and no read — fails every skill assertion, and the
pilot measured it at one run in eight; rerun the eval when one appears.

## Migration

1. Add Promptfoo, the OpenCode SDK, the OTel plugin, the wrapper, workspace
   hook, and assertion modules.
2. Pilot `java-creator`, `git-workflow`, and `hemingway`. Prove every pilot
   case and assertion type reaches parity.
3. Port every remaining eval case to its skill's
   `promptfooconfig.yaml`.
4. Remove `scripts/eval-helpers.ts`, `scripts/eval-sandbox.ts`,
   `scripts/eval-stubs.ts`, `scripts/eval-output.ts`, their tests, and every
   `skills/*/tests/evals.test.ts`.
5. Remove eval-only settings from `vitest.config.ts`. Keep Vitest for ordinary
   script unit tests.
6. Change `package.json` so `pnpm evals` runs Promptfoo with the wrapper on
   `PATH`. Keep ordinary tests and lint on their current commands.
7. Update `README.md`, `AGENTS.md`, and `CONTRIBUTING.md`: config location,
   commands, model, repeat override, trace viewing, host auth requirement, and
   the on-demand rule.

Do the migration in one change. Do not keep both eval definitions.

## Risks and mitigations

- **Patch drift.** The patch tracks Promptfoo 0.128's bundled provider.
  A Promptfoo upgrade can restructure the dist file; pnpm then fails
  the install loudly instead of shipping an unpatched provider. The
  SDK/server spec drift the patch works around — the prompt body and
  the missing `wait` route — is worth contributing upstream.
- **OTel plugin drift.** The plugin targets OpenCode 2.x and depends on the
  `session.tool.*` event shape. Pin the plugin version. The pilot validates
  span names and input fields against the installed OpenCode CLI. A missing
  span fails assertions rather than passing an empty check.
- **Port collision.** The OTLP receiver uses fixed port 4318. Set
  `failOnReceiverStartFailure` and stop with a clear error when the port is
  busy.
- **Credential leakage.** The wrapper copies one auth entry into an isolated
  data directory and strips tool tokens. Host config never reaches the child.
- **Trace ordering.** Sort spans by start time and commands by span start time
  before matching sequences. Assertions fail when required spans are absent.
- **Question hangs.** Deny the `question` permission so the tool fails fast
  instead of blocking the eval.
- **Host wandering.** The shell tool runs without a filesystem sandbox, and a
  confused model may search outside the workspace. A consult counts only
  through the skill tool, a read span, or a shell segment that prints the
  file — naming a path does not pass — but wandering still burns tokens and
  time. Keep prompts and fixtures concrete enough that the model does not
  need to go looking.
- **Stub detection.** Keep stubs outside the workspace. Use neutral workspace
  names under the system temp directory.
- **Cost.** Evals remain on demand and never run in CI. Repeat count defaults
  to three. Contributors can run one skill or filter cases.

## Acceptance criteria

- `pnpm evals` runs every existing eval case through Promptfoo.
- Every old assertion type has a Promptfoo equivalent, including first-load
  order, question failure, prose exclusions, repo setup, and stub states.
- Each assertion fails when its expected behavior breaks.
- Promptfoo starts its own OpenCode server with no `baseUrl`.
- The custom provider is gone. Promptfoo's own `opencode:sdk`, patched
  to the v2 protocol, drives every eval, and the patch applies cleanly
  on install.
- Evals ignore the host OpenCode config and GitHub credentials. They copy
  only the host `opencode` auth entry into an isolated data path.
- Traces reach Promptfoo's receiver and prove tool paths, commands, and failed
  questions.
- The custom parser, sandbox, stub generator, eval tests, and eval-only
  Vitest setup are removed.
- Documentation describes the new workflow and drops `EVAL_MODEL` and
  `EVAL_ITERATIONS`.
