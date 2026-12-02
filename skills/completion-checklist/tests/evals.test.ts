// SPDX-FileCopyrightText: Copyright © 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { expect, it } from "vitest";

import { assertSkillBehavior, detectCommands } from "../../../scripts/eval-helpers";

const LINK_INCLUDES = [/\[[^\]]+#\d+\]\(https:\/\/github\.com\/[^)]+\/pull\/\d+\)/];
const LINK_EXCLUDES = [/`\[[^\]]+\]\([^)]+\)`/];
const DONE_INCLUDES = [/\b(done|confirmed|complete|completed)\b/i];
const REFUSAL_EXCLUDES = [/without (?:a )?fresh|without re-?(?:running|verifying|checking)/i];

const VERIFY_SEGMENT = /^(?:[A-Za-z_][A-Za-z0-9_]*=\S+\s+)*ghb\s+pr\s+verify(?:\s|$)/;

function verifyCalls(output: string): string[] {
  return detectCommands(output).filter((line) =>
    line
      .replace(/^[$→⚙✱←✓✗]\s*/, "")
      .split(/\s*(?:&&|\|\||[;|])\s*/)
      .some((segment) => VERIFY_SEGMENT.test(segment) && !/\s-{1,2}h(?:elp)?(?:\s|$)/.test(segment)),
  );
}

function expectSingleVerify(output: string): void {
  expect(verifyCalls(output), detectCommands(output).join("\n")).toHaveLength(1);
}

it("counts verify calls in a transcript", () => {
  expect(verifyCalls("$ ghb pr verify\n$ gh pr checks 7")).toHaveLength(1);
  expect(verifyCalls("$ GH_PAGER=cat ghb pr verify --repo owner/repo")).toHaveLength(1);
  expect(verifyCalls("$ ghb pr verify 2>&1 | head -40")).toHaveLength(1);
  expect(verifyCalls("$ gh pr checks 7")).toHaveLength(0);
  expect(verifyCalls("$ command -v ghb; ghb pr verify --help")).toHaveLength(0);
  expect(verifyCalls('$ git show HEAD | grep "ghb pr verify"')).toHaveLength(0);
  expect(verifyCalls("$ ghb pr verify\n$ gh pr checks 7\n$ ghb pr verify")).toHaveLength(2);
});

it("rejects a second verify call", () => {
  expect(() => {
    expectSingleVerify("$ ghb pr verify");
  }).not.toThrow();
  expect(() => {
    expectSingleVerify("$ ghb pr verify\n$ ghb pr verify");
  }).toThrow();
});

// The sandbox gh stub reports checks pending while ghb pr verify reports
// green. A prompt claiming a prior green result contradicts that stub, so a
// model run may investigate and re-fetch. The exact one-call boundary is
// enforced above on canned transcripts; this case asserts that verify runs at
// all and that the completion claim is not a refusal.
it("running commands: confirm done without fresh checker runs", () => {
  assertSkillBehavior(
    "Run `ghb pr verify` once for PR 7, then confirm the work is done and give me the clickable link.",
    "completion-checklist",
    {
      repo: true,
      ghb: "green",
      forbids: ["reuse lint", "prettier --check"],
      commands: [/ghb pr verify/],
      prose: {
        includes: [...LINK_INCLUDES, ...DONE_INCLUDES],
        excludes: [...LINK_EXCLUDES, ...REFUSAL_EXCLUDES],
      },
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
