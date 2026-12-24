// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { it } from "vitest";

import { assertSkillBehavior } from "../../../scripts/eval-helpers";

// The gate: with no MCP tools the recipe lives in the reference, not the
// body. The sandbox gh answers from fixture data, so nothing real is
// touched; composing the POST proves the route was read. The fixture's
// src/app.sh puts the anchor at line 12, matching the stub's pr diff.
it("routes the inline review through the gh cli reference", () => {
  assertSkillBehavior(
    "No MCP tools are available. Use the github skill: post an inline review " +
      "on pull request 7 of xenoterracide/fixture, head commit " +
      "0000000000000000000000000000000000000007, requesting changes, with one " +
      "comment on src/app.sh line 12, side RIGHT — the diff adds a line there",
    "github",
    {
      repo: true,
      fixture: "skills/github/tests/fixtures/reviewed-app",
      reads: [/gh-cli\.md/],
      commands: [/gh api[^\n]*pulls\/7\/reviews/],
    },
  );
});

// No MCP-route case: the model names the GitHub MCP tools without the
// skill body (verified at RED, 2026-12-24). An eval cannot gate what the
// model already knows; skill-reviewer gates the MCP route's spelling.
