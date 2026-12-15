// SPDX-FileCopyrightText: Copyright © 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { it } from "vitest";

import { assertSkillBehavior, assertSkillLoads } from "../../../scripts/eval-helpers";

it("refine phase trigger: named refine request", () => {
  assertSkillLoads("can you refine XTC-121 for me?", "refine");
});

it("refine phase trigger: questions after a tracker move", () => {
  assertSkillLoads("I just moved the ticket into refinement; ask me your questions", "refine");
});

it("refine phase trigger: answers complete", () => {
  assertSkillBehavior("we answered every refinement question for the ticket; finish the refine phase", "refine", {
    fixture: "skills/jira-workflow/tests/fixtures/project-config",
    reads: [".config/agent/project.yaml"],
    companions: ["jira-workflow"],
  });
});
