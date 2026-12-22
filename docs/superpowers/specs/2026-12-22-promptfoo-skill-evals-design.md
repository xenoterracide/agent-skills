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

- Promptfoo runs every eval through `opencode:sdk`.
- Promptfoo owns the OpenCode server. Never set `baseUrl`. Omit `port` or set
  it to `0`.
- Capture tool activity with the published
  `@devtheops/opencode-plugin-otel` 2.x plugin and Promptfoo tracing. Do not
  build a custom OpenCode plugin.
- Keep each skill's config and fixtures next to the skill, under
  `skills/<skill>/tests/`.
- Fix the model in provider config: `opencode-go/deepseek-v4.1-flash`. Remove
  `EVAL_MODEL` and `EVAL_ITERATIONS`.
- Default to three runs per case with Promptfoo `repeat`. Pass `--repeat` to
  override it.
- Read credentials from the host OpenCode auth file only. Copy only its
  `opencode` entry into the isolated data directory. Do not read model keys
  from the environment.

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

Use one shared provider shape in every skill config:

- `opencode:sdk`
- `provider_id: opencode-go`
- `model: deepseek-v4.1-flash`
- `restart_server_per_call: true`
- `copy_working_dir: true`
- `working_dir` set per test by the workspace hook
- `evaluateOptions.maxConcurrency: 1`
- `evaluateOptions.repeat: 3`
- `evaluateOptions.timeoutMs` preserves the six-minute session limit

Enable tools needed by the existing cases: read-only file tools, `skill`,
`bash`, `edit`, `write`, and `question`. Allow the file and shell tools. Deny
`question` so a non-interactive question call fails fast instead of waiting.
The workspace hook sets `working_dir` to a fresh test directory. Promptfoo
copies it for each run.

Disable response caching for traced calls. `restart_server_per_call` requires
a fresh server per trace, and cached responses emit no spans.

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

The plugin reads `OPENCODE_TRACEPARENT` at startup. Promptfoo passes it
through the provider when `restart_server_per_call` restarts the server. Each
test run gets a fresh trace under the Promptfoo root span. The plugin exports
`opencode.tool.<name>` spans with input in `input.value`, output, error text,
and OpenTelemetry status. OpenCode 2.6.7 still emits the `session.tool.*`
events the plugin consumes.

### Isolation

The launch wrapper is the only process boundary before OpenCode starts. It:

1. Reads the host OpenCode data path before changing `HOME` and
   `XDG_DATA_HOME`.
2. Creates a temporary root for the eval process.
3. Points `HOME`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`,
   `XDG_STATE_HOME`, `GH_CONFIG_DIR`, and OpenCode's XDG paths at that root.
4. Copies only the `opencode` credential entry from the host
   `auth.json` into the isolated data path. Fail clearly when it is absent.
5. Removes `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, and unrelated
   model provider API keys from the child environment.
6. Sets `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_SYSTEM=/dev/null`.
7. Writes the minimal isolated OpenCode config that loads the OTel plugin and
   the workspace skill path.
8. Prepends the current case's stub directory to `PATH`.
9. `exec`s the real `opencode` binary.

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

### Dependencies

Add dev dependencies:

- `promptfoo`
- `@opencode-ai/sdk`
- `@devtheops/opencode-plugin-otel` 2.x
- the `@opencode-ai/sdk` `cross-spawn` override required by Promptfoo's
  OpenCode provider docs

Promptfoo and the plugin stay dev-only. They do not ship in the OpenCode
plugin package.

## Assertion mapping

Use Promptfoo built-ins where they match the old contract. Use shared
JavaScript assertion modules for transcript-derived checks. Attach the case's
expected values through assertion `config`.

| Old assertion     | Promptfoo assertion                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skill loaded      | Built-in `skill-used` on the primary skill. Promptfoo ignores failed skill calls.                                                                                         |
| Loaded first      | JavaScript check over `context.metadata.skillCalls` in order: first non-error entry is the expected skill.                                                                |
| Companion loaded  | Built-in `skill-used` for each companion.                                                                                                                                 |
| Reference read    | JavaScript check over trace spans. Parse `input.value` on `read` spans and match the path with substring or regex.                                                        |
| Command present   | JavaScript check over trace spans. Join `bash` span commands in start order and match with regex.                                                                         |
| Command forbidden | JavaScript check over the same command text. Fail when any pattern matches.                                                                                               |
| Event             | JavaScript check for a failed `question` tool span with error status. This replaces the old terminal marker `✗ Asked 1 question failed`.                                  |
| Prose includes    | JavaScript check on final assistant text after the old prose filter: drop fenced and indented code, remove inline code, drop tool-marker lines. Match substring or regex. |
| Prose excludes    | Same filtered prose. Fail when any pattern matches.                                                                                                                       |
| Fixture path      | Passed to the workspace hook.                                                                                                                                             |
| Repo setup        | Passed to the workspace hook.                                                                                                                                             |
| `gh`/`ghb` state  | Passed to the workspace hook.                                                                                                                                             |
| Model             | Provider config.                                                                                                                                                          |
| Repeat count      | Promptfoo repeat option.                                                                                                                                                  |

Each old helper maps to one or more YAML assertions. Tests with
`loadEvent: false` omit the skill check for the routed skill and assert the
companion or reference read instead.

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
- Evals ignore the host OpenCode config and GitHub credentials. They copy
  only the host `opencode` auth entry into an isolated data path.
- Traces reach Promptfoo's receiver and prove tool paths, commands, and failed
  questions.
- The custom parser, sandbox, stub generator, eval tests, and eval-only
  Vitest setup are removed.
- Documentation describes the new workflow and drops `EVAL_MODEL` and
  `EVAL_ITERATIONS`.
