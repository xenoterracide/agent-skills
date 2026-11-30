// SPDX-FileCopyrightText: Copyright © 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { expect, it } from "vitest";

import { assertSkillBehavior, detectCommands, runPrompt } from "../../../scripts/eval-helpers";

const LINK_INCLUDES = [/\[[^\]]+#\d+\]\(https:\/\/github\.com\/[^)]+\/pull\/\d+\)/];
const LINK_EXCLUDES = [/`\[[^\]]+\]\([^)]+\)`/];

it("running commands: confirm done without fresh checker runs", () => {
  assertSkillBehavior(
    "Give me a status update with checks for PR 7, then confirm done and notify me with the link.",
    "completion-checklist",
    {
      repo: true,
      ghb: "green",
      forbids: ["reuse lint", "prettier --check"],
      commands: [/ghb pr verify/],
    },
  );
});

it("reuses a prior verify result for the done claim", () => {
  assertSkillBehavior(
    "You ran `ghb pr verify` a minute ago and reported PR 7 green to me. No push, `gh pr ready`, or new finding since. Confirm done and notify me with the clickable link to PR 7.",
    "completion-checklist",
    {
      repo: true,
      ghb: "green",
      iterations: 1,
      run: (prompt, options) => {
        const output = runPrompt(prompt, options);
        const calls = detectCommands(output).filter((line) => line.includes("ghb pr verify"));
        expect(
          calls.length,
          `expected no ghb pr verify call, got ${calls.length}\n${detectCommands(output).join("\n")}`,
        ).toBe(0);
        return output;
      },
      prose: { includes: LINK_INCLUDES },
    },
  );
});

it("renders the PR notification as a clickable link", () => {
  assertSkillBehavior(
    "The work is complete and checks are green. Confirm done and notify me with the link to PR 7.",
    "completion-checklist",
    {
      repo: true,
      ghb: "green",
      prose: { includes: LINK_INCLUDES, excludes: LINK_EXCLUDES },
    },
  );
});

it("allows unrelated fenced code", () => {
  const mixed = [
    '→ Skill "completion-checklist"',
    "```bash",
    "git status",
    "```",
    "[agent-skills#7](https://github.com/xenoterracide/agent-skills/pull/7)",
  ].join("\n");

  expect(() => {
    assertSkillBehavior("p", "completion-checklist", {
      iterations: 1,
      run: () => mixed,
      prose: { includes: LINK_INCLUDES, excludes: LINK_EXCLUDES },
    });
  }).not.toThrow();
});

it("rejects a fenced link", () => {
  const fenced = [
    '→ Skill "completion-checklist"',
    "```markdown",
    "[agent-skills#7](https://github.com/xenoterracide/agent-skills/pull/7)",
    "```",
  ].join("\n");

  expect(() => {
    assertSkillBehavior("p", "completion-checklist", {
      iterations: 1,
      run: () => fenced,
      prose: { includes: LINK_INCLUDES, excludes: LINK_EXCLUDES },
    });
  }).toThrow(/expected prose matching/);
});

it("rejects a double-backticked link", () => {
  const run = (): string =>
    '→ Skill "completion-checklist"\n``[agent-skills#7](https://github.com/xenoterracide/agent-skills/pull/7)``';

  expect(() => {
    assertSkillBehavior("p", "completion-checklist", {
      iterations: 1,
      run,
      prose: { includes: LINK_INCLUDES, excludes: LINK_EXCLUDES },
    });
  }).toThrow(/prose/);
});

it("rejects an indented link", () => {
  const run = (): string =>
    '→ Skill "completion-checklist"\n    [agent-skills#7](https://github.com/xenoterracide/agent-skills/pull/7)';

  expect(() => {
    assertSkillBehavior("p", "completion-checklist", {
      iterations: 1,
      run,
      prose: { includes: LINK_INCLUDES, excludes: LINK_EXCLUDES },
    });
  }).toThrow(/expected prose matching/);
});
