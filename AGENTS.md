<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Subtree AI - AI Agent Skills Repository

Reusable AI coding agent skills for Java, Gradle, GitHub, shell scripting,
development planning, and documentation workflows. This repository is published
as the user-level skill plugin `xenoterracide-agent-skills`, and its `skills/`
directory doubles as an OpenCode-compatible HTTP skill catalog.

- **Repository**: https://github.com/xenoterracide/agent-skills
- **License for skills**: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
- **License for documentation**: CC-BY-NC-SA-4.0
- **License for configuration files**: CC0-1.0
- **License for scripts and manifests**: MIT

> **Agent Note:** This repo is the plugin source for
> `xenoterracide-agent-skills` — not the Superpowers plugin, not an installed
> plugin directory. Make all skill and plugin changes in this repository, then
> reinstall.

## Source of Truth

<<<<<<< before updating
| For                                  | See                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| Install, update, usage, contribution | `README.md` (read this first)                                                          |
| Kimi plugin manifest, skill layout   | `.kimi-plugin/plugin.json`                                                             |
| OpenCode plugin entrypoint           | `index.js`                                                                             |
| OpenCode project config              | `.opencode/opencode.json`                                                              |
| OpenCode skill catalog               | `skills/index.json`                                                                    |
| Skills directory                     | `skills/`                                                                              |
| Node version                         | `.tool-versions`                                                                       |
| Scripts and Node dependencies        | `package.json`, `pnpm-lock.yaml`                                                       |
| Python dependencies                  | `pyproject.toml`, `uv.lock`                                                            |
| Conventional commit types            | `git-conventional-commits.yaml`                                                        |
| Pre-commit rules (license + format)  | `.lintstagedrc.cjs`                                                                    |
| Toolchain healing                    | `.config/git/hooks/heal.sh`                                                            |
| Renovate config                      | `.github/renovate.json5`                                                               |
| Template source, copier answers      | [base-template](https://github.com/xenoterracide/base-template), `.copier-answers.yml` |

## Build and Test

Run setup once with:

```bash
npm run contribute
```

With direnv, entering the repository runs `.envrc`, which installs pinned
tools, dependencies, and the git hooks.

### Lint and Format

```bash
pnpm lint                         # eslint, prettier, shellcheck, reuse, catalog
pnpm lint:prettier                # Prettier check with cache
pnpm lint:shellcheck              # ShellCheck on shell files
pnpm lint:reuse                   # REUSE compliance alone; lint also runs it
pnpm exec prettier --write <file> # Format a single file
```

### Test

Tests are TypeScript — `*.test.ts` under `vitest`. Reserve `*.mjs` for
files `node` executes directly, like `scripts/generate-skill-catalog.mjs`.

```bash
pnpm check                        # typecheck + eslint + catalog + tests
pnpm test                         # Plugin tests (node) + unit tests (vitest)
pnpm test:opencode                # Plugin tests only
node --test scripts/*.test.mjs    # Same tests without pnpm
pnpm typecheck                    # tsc --noEmit
pnpm lint:eslint                  # ESLint only
```

### Skill Evals

`skills/*/tests/evals.test.ts` asserts that realistic prompts auto-load the
skill. Each case forks `opencode run` in a temp copy of `skills/` and
`.opencode/` with an isolated `XDG_CONFIG_HOME`; the skill must load in all
three runs. Cases may also assert reference reads or forbid commands via
`assertSkillBehavior`.

```bash
pnpm evals                        # unit tests + every skill case
pnpm evals skills/java-creator    # one skill
```

Run a subset of cases with vitest's `-t` name filter. Preview the selection
first — `vitest list` costs no tokens:

```bash
pnpm exec vitest list skills/hemingway -t "companion"
# free-pool fallback example
EVAL_MODEL=opencode/deepseek-v4.1-flash-free pnpm evals skills/hemingway -t "companion"
```

Name new cases so a group shares a distinctive phrase, so one `-t` filter
selects it. `EVAL_ITERATIONS=1` runs one iteration per case for cheap
wording checks before full verification.

Evals are on demand and never run in CI. `EVAL_MODEL` and `EVAL_ITERATIONS`
override the defaults. The default model is `opencode-go/deepseek-v4.1-flash`,
the weakest model used for work. A pass there covers stronger work models. The
suite bails at the first failure. If your model draws on the free pool, run a
subset with `-t`; the free pool caps near 140 requests per day, less than a full
run needs. Contributors without access to the Go provider set `EVAL_MODEL` to a
model they can reach.

The default reporter prints nothing until the suite ends, so a long run looks
stuck and a killed run leaves no trace. Stream per-test progress instead:

```bash
pnpm exec vitest run --reporter=verbose 2>&1 | tee /tmp/opencode/evals.log
```

A full run takes an hour or more; use a background shell and read the log. A
failure quoting `Policy budget exceeded` or `Free usage limit reached` means
the provider quota ran dry — wait for the reset, run a smaller subset, or
switch to another provider.

### Git Hooks

Hooks live in `.config/git/hooks`.

- **pre-commit**: Runs `lint-staged` — prettier, shfmt, and license
  annotation on changed files.
- **commit-msg**: Validates conventional commit messages against
  `git-conventional-commits.yaml`.
- **post-checkout / post-merge**: Run `heal.sh` when pins or lockfiles
  changed between revisions.
- **pre-push**: Runs `pnpm lint`; `git push --no-verify` bypasses it.

All hooks exit early when the `CI` environment variable is set.

### Dependencies

The repository uses pnpm. Its isolated `node_modules` keeps undeclared
dependencies unresolvable while the typechecker reads the tree.

If `pnpm` vanishes after a Node version change, use the `version-managers`
skill (`references/corepack-troubleshooting.md`) before anything else.

### OpenCode Plugin

`index.js` is the OpenCode V2 plugin entrypoint, referenced by `main` in
`package.json`. It registers every `skills/*/SKILL.md`, registers the `javadocs`
MCP server in locations with Java build markers when absent, and injects a
one-time `using-xenoterracide-agent-skills` bootstrap. It also registers a
`review` command that replaces the built-in with one mandating `code-review`
routing, `hemingway` prose checks, and inline PR review comments;
`review: false` keeps the built-in. It has no runtime dependencies and must
never throw into OpenCode. Behavior is covered by
`scripts/opencode-plugin.test.mjs`.

`.opencode/opencode.json` exposes `./skills` for contributors. It deliberately
does not pin a default model, so each user's own default applies; the free and
paid model pools have separate limits. It also does not load the plugin — the
maintainer's global configuration already does; loading it twice would register
every skill twice.

## Code Style

### EditorConfig

The `.editorconfig` file lives at the repository root.

### Prettier

See `.prettierrc.yaml` for the full config.

### Licensing by File Type

`.lintstagedrc.cjs` is the source of truth for license headers. Use this table
when creating new files:

| File type                              | License                                                       | Formatter        |
| -------------------------------------- | ------------------------------------------------------------- | ---------------- |
| `*.ts`, `*.java`                       | GPL-3.0-or-later                                              | Prettier         |
| `*.js`, `*.cjs`, `*.mjs`, `*.yml`      | MIT                                                           | Prettier         |
| `package.json`                         | MIT                                                           | Prettier         |
| `*.json` (non-package)                 | CC0-1.0                                                       | Prettier         |
| `*.md`, `*.adoc`                       | CC-BY-NC-SA-4.0                                               | Prettier         |
| `skills/**/*.md`, `skills/**/*.adoc`   | PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0 | Prettier         |
| `*.xml`, `*.yaml`, `*.toml`, `*.json5` | CC0-1.0                                                       | Prettier         |
| `*.*sh`, `.config/git/hooks/*`         | MIT (shfmt style)                                             | shfmt + Prettier |
| `*.properties`                         | CC0-1.0                                                       | Prettier         |
| dotfiles (`.gitignore`, etc.)          | CC0-1.0                                                       | Prettier         |

> The pre-commit hook does not annotate Markdown. Add the SPDX block to skill
> Markdown by hand: an HTML comment at the end of the file, after the content.
> Skill files use `PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0`;
> other Markdown uses CC-BY-NC-SA-4.0. Keep license and copyright out of skill
> frontmatter. The `SPDX-FileCopyrightText` value carries the year and name
> only, with no `Copyright` word or symbol:
> `SPDX-FileCopyrightText: 2026 Caleb Cushing`.

## Maintenance

- Update this file when you change workflows it describes.
- Update `CONTRIBUTING.md` when you change contributor-facing workflows or
  commands.
- Versions follow CalVer `YY.M.MICRO`. When modifying skills or plugin
  behavior, ask the user whether to bump the version in `.kimi-plugin/plugin.json`
  and `package.json` before creating or updating the PR.
- After adding, removing, or moving skills, regenerate the OpenCode catalog with
  `pnpm skills:catalog` so `skills/index.json` stays in sync (kept in check by
  `pnpm skills:check` as part of `pnpm lint`). The catalog version is read from
  `.kimi-plugin/plugin.json`; bump it when skill contents change so OpenCode
  refreshes cached copies.
- Run `pnpm test:opencode` when changing the plugin. The entrypoint is
  intentionally dependency-free so Git and local-directory installs work.
- Keep `.opencode/opencode.json` limited to `./skills`.
- Pull template changes by hand with `uvx copier update --trust`. Keep both
  sides when a conflict appears. Never accept one whole side.

## Worktrees

Feature work happens in a git worktree, never directly on `develop`. Prefer
the harness's native worktree tool; it places worktrees outside the repo. A
project-local `.worktrees/` is the fallback location and is ignored by
`.gitignore` — an unignored worktree directory commits the whole tree.
Worktree branches appear in normal `git branch` output, marked `+`.

Working-directory rules, including the session move into a new worktree, live
in `using-xenoterracide-agent-skills`.

## Security Considerations

- **CI detection**: Git hooks exit early when `CI` is set.
- **Lockfile integrity**: Use `pnpm install --frozen-lockfile` and `uv sync --frozen`.
- **No force push**: Repository rules block force pushes.
- **Confirmed merges only**: Agents never merge the PR on their own
  initiative, by any route. Require the `Approved, merge` choice in the
  approval prompt. Without a question tool, require that exact choice in text.
  An earlier instruction is not confirmation. Syncing a topic branch with
  `ghb pr sync` is safe routine sync.
- **No secrets**: This repository contains no credentials or private
  configuration.
=======
- Template: `copier.yaml` in [xenoterracide/base-template](https://github.com/xenoterracide/base-template)
- Answers: `.copier-answers.yml` in this repo
- Agent project config: `.config/agent/project.yaml` — tracker facts for agent workflows.
- Design decisions: `docs/superpowers/specs/` — read
  `2026-11-05-update-contract-design.md` before resolving `.rej` conflicts.
- Updates: `uvx copier update --trust` refreshes from template
- Hooks heal the toolchain: `.envrc`, `contribute`, and the post hooks call
  `.config/git/hooks/heal.sh`. A failed heal never breaks a checkout.
>>>>>>> after updating

## License

- **Skills**: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
- **Documentation**: CC-BY-NC-SA-4.0
- **Configuration files**: CC0-1.0
- **Scripts and manifests**: MIT
