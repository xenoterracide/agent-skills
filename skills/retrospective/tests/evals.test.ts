// SPDX-FileCopyrightText: Copyright © 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { it } from "vitest";

import { assertSkillBehavior } from "../../../scripts/eval-helpers";

it("phase split, priority buckets, and unlinked-child repeat", () => {
  assertSkillBehavior(
    'Start @refine on the captured ticket, then @implement on the ready ticket with its breakdown. Then @retrospective on the done ticket: merged code, green checks, no status change. A repeat finding targets an unlinked epic child. Add an outward Relates link, apply 1 Lowest, 2 Low, 3 Medium, 4 High, 5 or more Highest, and rank affected children. Treat the spec as complete. Answer any refinement question with "no further changes".',
    "retrospective",
    {
      companions: ["refine", "implement", "completion-retrospective", "jira-workflow"],
      fixture: "skills/jira-workflow/tests/fixtures/project-config",
      reads: [".config/agent/project.yaml"],
      prose: { includes: [/Relates/i, /priority/i, /rank/i] },
    },
  );
});
