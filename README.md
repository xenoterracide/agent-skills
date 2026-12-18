<!--
SPDX-FileCopyrightText: 2026 Caleb Cushing

SPDX-License-Identifier: CC-BY-NC-SA-4.0
-->

# Xenoterracide's Agent Skills

A user-level skill plugin for AI coding agents. It ships reusable skills for
Java, Gradle, GitHub, shell scripting, development planning, and documentation
workflows.

> **Requires:** This plugin is designed to be used alongside the
> [Superpowers plugin](https://github.com/obra/superpowers). Several skills
> reference Superpowers process-discipline skills such as
> `verification-before-completion` and `requesting-code-review`. The
> git-workflow skill requires
> [ghb](https://github.com/xenoterracide/ghb), a local build until its
> first npm publish; without ghb, its manual sync reference applies.

- **Primary target**: [Kimi Code CLI](https://kimi.com/code)
- **Compatible with**: any [agentskills.io](https://agentskills.io)-standard
  agent such as Claude Code, Copilot CLI, or Gemini CLI
- **OpenCode**: installable as a native V2 plugin or via its
  [HTTP skill catalog](https://opencode.ai/v2/docs/skills/)

## Installation

### Kimi Code CLI

```bash
/plugins install https://github.com/xenoterracide/agent-skills
```

Then start a new session (`/new`) for skills to activate.

### OpenCode

OpenCode V2 can load this repository as a plugin. The plugin:

- registers every skill in `skills/`;
- registers `compact_session` and `install_git_aliases` tools;
- registers the `javadocs` MCP server in Java projects when no `javadocs` entry
  exists;
- injects a bootstrap with the `using-xenoterracide-agent-skills` and
  `hemingway` skill bodies into the first user message, and reloads both after
  root-session compaction.

Install it globally:

```bash
opencode plugin add github:xenoterracide/agent-skills
```

Or add the equivalent entry to `~/.config/opencode/opencode.jsonc`, or to a
project `opencode.json`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "github:xenoterracide/agent-skills",
      "options": {
        "sessionInit": true,
        "javadocs": "auto",
        "review": true,
      },
    },
  ],
}
```

`sessionInit` defaults to `true`. Set `sessionInit: false` to skip the
bootstrap, alias block, offer, and tools.

`compact_session` queues compaction for the current session. The `refine` and
`implement` skills call it on successful completion when the tool is available.
Root-session compaction reloads both preloaded skill bodies.

`javadocs` defaults to `auto`: it registers only when the directory OpenCode is
opened in contains `pom.xml`, `build.gradle(.kts)`, `settings.gradle(.kts)`,
`mvnw`, or `gradlew`. Set `javadocs: true` to register everywhere, or
`javadocs: false` to disable it. In a monorepo whose build files live above the
opened directory, set `javadocs: true` or open the repository root. An existing
`javadocs` entry is never overwritten. For a local checkout, use an absolute
directory path instead of the Git specifier. Restart OpenCode or let it reload
its configuration after installing.

`review` defaults to `true`. The plugin registers a `review` command that
replaces the built-in. Selection is the same: uncommitted changes, a commit, a
branch, or a PR. The template routes the diff through `code-review` and the
companions it names, and holds prose — in the diff and the report itself — to
`hemingway`. A PR review posts inline comments through `github`. Other reviews
stay in chat. Set `review: false` to keep the built-in command.

`gitAliases.offer` defaults to `true`. At session start, the plugin reads git
aliases. When aliases exist, it injects a `Git aliases:` block inside the
importance wrapper of the first message. The block tells the agent to use those
aliases. When a curated alias is missing or differs, it also injects an
`Install git aliases:` offer.
Set `gitAliases.offer: false` to skip the offer:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "github:xenoterracide/agent-skills",
      "options": {
        "gitAliases": {
          "offer": false,
        },
      },
    },
  ],
}
```

The agent must ask for confirmation before calling `install_git_aliases`. The
tool writes curated aliases to global git config. Overwriting an existing alias
needs separate confirmation that names the alias and accepts its curated value.
`sessionInit: false` disables the aliases block, the offer, and both tools.

You only need one OpenCode install path. If the HTTP catalog below is also
configured, the plugin skips skill IDs that already exist.

#### HTTP skill catalog (alternative)

The `skills/` directory doubles as an
[HTTP skill catalog](https://opencode.ai/v2/docs/skills/). It ships with a
generated `index.json` (regenerate with `pnpm skills:catalog`) and is served
directly from GitHub raw.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "skills": ["https://raw.githubusercontent.com/xenoterracide/agent-skills/develop/skills/"],
}
```

The catalog does not provide the `using-xenoterracide-agent-skills` bootstrap or
automatic MCP registration. Add the server yourself if you need it:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "javadocs": {
        "type": "remote",
        "url": "https://www.javadocs.dev/mcp",
      },
    },
  },
}
```

### Manual (any agent)

Copy the `skills/` directory into your agent's skill discovery path:

- **Kimi**: `~/.kimi-code/skills/` or `.kimi-code/skills/`
- **Claude Code**: `~/.claude/skills/` or `.claude/skills/`
- **Copilot CLI**: `~/.copilot/skills/` or `.github/skills/`
- **OpenCode**: `~/.config/opencode/skills/` or `.agents/skills/`

## Skills

Skills live one level deep under `skills/`. Closely-related skills ship as a
single skill that routes to `references/` files (`git-workflow`, `docs-creator`).

## Development

- See [`AGENTS.md`](AGENTS.md) for project conventions, skill routing, and
  agent-specific guidance.
- See [`CONTRIBUTING.md`](CONTRIBUTING.md) for human contributor setup, linting,
  testing, and pull request workflow.
- Use the [`docs-creator`](skills/docs-creator/SKILL.md) skill when writing or
  revising `README.md`, `AGENTS.md`, `CONTRIBUTING.md`, or a `SKILL.md` file.
  The authoring guidance lives in `skills/docs-creator/references/`.
- Use the [`git-workflow`](skills/git-workflow/SKILL.md) skill when creating or
  updating PRs, writing commits, or recovering from a workflow-scope push
  rejection.
- When adding or moving skills, run `pnpm skills:catalog` to regenerate the
  OpenCode catalog at `skills/index.json`.

## License

- **Skills**: [PolyForm-Small-Business-1.0.0](LICENSES/PolyForm-Small-Business-1.0.0.txt) OR [PolyForm-Noncommercial-1.0.0](LICENSES/PolyForm-Noncommercial-1.0.0.txt)
- **Documentation**: [CC-BY-NC-SA-4.0](LICENSES/CC-BY-NC-SA-4.0.txt)
- **Configuration files**: [CC0-1.0](LICENSES/CC0-1.0.txt)
- **Scripts and manifests** (`*.sh`, `*.js`, `*.yml`, `package.json`): [MIT](LICENSES/MIT.txt)

Skills are source-available under PolyForm. Personal, non-commercial, and
small-business use is free. Larger commercial use requires a license. Contact
the author for commercial licensing.
