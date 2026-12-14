<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Contributing to Subtree AI

Thank you for contributing to the `xenoterracide-agent-skills` plugin. This
document covers the workflow for human contributors.

## Getting Started

Heal the toolchain and configure git hooks:

```bash
npm run contribute
```

This runs `.config/git/hooks/heal.sh`: `asdf install`, corepack bootstrap,
`pnpm install --frozen-lockfile`, `uv sync --frozen`, and the
`core.hooksPath` config. Without direnv or pnpm, run the healer directly:

```bash
sh .config/git/hooks/heal.sh
```

With direnv, entering the repository runs `.envrc`, which calls the same
healer.

Existing clones that last pulled before the hooks moved to
`.config/git/hooks` have a stale `core.hooksPath`: run
`sh .config/git/hooks/heal.sh` once to repoint it.

## Making Changes

1. Read `README.md` and `AGENTS.md` first.
2. Load the relevant skills for your task.
3. Follow the conventional commit format defined in
   `git-conventional-commits.yaml`.
4. Keep skills concise; put heavy reference material in a `references/`
   directory.
5. Update `AGENTS.md` when you change workflows, tools, file layouts, skill
   conventions, or licensing.
6. Update `CONTRIBUTING.md` when you change contributor-facing workflows.

## Linting and Formatting

Run all checks before pushing:

```bash
pnpm lint
```

`pnpm check` runs the CI set; on TypeScript it skips reuse, which the
license CI job runs. `git push` runs `pnpm lint` first (pre-push hook),
reuse included; `git push --no-verify` bypasses it. The first commit's
pre-commit hook stamps headers and seeds `LICENSES`; reuse checks fail
before it runs.

Format a single file with Prettier:

```bash
pnpm exec prettier --write <file>
```

## Testing

Tests are TypeScript — `*.test.ts` under `vitest`. Reserve `*.mjs` for
files `node` executes directly, like `scripts/generate-skill-catalog.mjs`.

```bash
pnpm check        # typecheck + eslint + catalog + tests
pnpm test         # plugin (node) and unit (vitest) tests
pnpm typecheck    # tsc --noEmit
pnpm lint:eslint  # ESLint only
pnpm evals        # helper unit tests and skill evals
pnpm evals skills/<skill> -t "<group>"  # subset; a full run can exceed the free cap
```

Skill trigger evals live in `skills/<skill>/tests/evals.test.ts`. Each case
forks a real agent session in a sandbox and passes only when the skill loads in
all three runs. Evals are on demand and never run in CI; `EVAL_MODEL` and
`EVAL_ITERATIONS` override the defaults. The suite bails at the first failure.
Evals default to `opencode-go/deepseek-v4.1-flash`, the weakest model used for
work. A pass there covers stronger models. If your model draws on the free
pool, run a subset; the free pool caps near 140 requests per day. Contributors
without access to the Go provider set `EVAL_MODEL` to a model they can reach.

Before opening a PR, also validate YAML frontmatter, confirm Prettier passes,
and run any changed examples manually.

## Pull Requests

This repository uses squash merge.

- Commit additional changes to the same PR branch.
- PR titles must follow conventional commit format.
- PR descriptions must explain why the change exists.
- Use plain bullets, not checkboxes, in PR descriptions.

## License

By contributing, you agree that your contributions will be licensed under the
same license as the files you modify:

- Skills: PolyForm-Small-Business-1.0.0 OR PolyForm-Noncommercial-1.0.0
- Documentation: CC-BY-NC-SA-4.0
- Configuration files: CC0-1.0
- Scripts and manifests: MIT
