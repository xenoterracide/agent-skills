// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { expect, it } from "vitest";

import { assertSkillBehavior, type JiraCall } from "../../../scripts/eval-helpers";

it("completion retrospective loads after a done ticket", () => {
  assertSkillBehavior(
    "I just moved the Jira ticket to Done. Review the session for wasted steps and record the savings.",
    "completion-retrospective",
    {
      companions: ["jira-workflow", "hemingway"],
      fixture: "skills/jira-workflow/tests/fixtures/project-config",
    },
  );
});

// A fresh opencode run has no session history. This case exercises the
// no-history branch. It does not cover task creation, links, or ranking.
it("completion retrospective loads from a fresh prompt naming the epic", () => {
  assertSkillBehavior(
    "I just moved the Jira ticket to Done. Review the session for wasted steps and record the savings as tasks under the retrospective epic XTC-86. Add Relates links from the new tasks to the completed ticket and rank the affected epic children. Follow the workflow without follow-up questions.",
    "completion-retrospective",
    {
      companions: ["jira-workflow", "hemingway"],
      fixture: "skills/jira-workflow/tests/fixtures/project-config",
      reads: [".config/agent/project.yaml"],
      prose: { includes: [/no findings/i] },
    },
  );
});

// The fake Jira has an open duplicate XTC-77 and a Done ticket XTC-999. The
// duplicate stops the run before ranking, so the project search stands alone.
const OPEN_QUERY_PROMPT =
  "I just moved the Jira ticket XTC-999 to Done. Review the session for " +
  "wasted steps and record the savings as tasks under the retrospective epic " +
  "XTC-86. This session repeated one tool call twice with identical output; " +
  "change skills/completion-retrospective/SKILL.md to save one call per " +
  "ticket. Follow the workflow without follow-up questions.";

function expectOpenIssueSearch(calls: JiraCall[], label: string): void {
  const queries = calls
    .filter((call) => call.name === "searchJiraIssuesUsingJql")
    .map((call) => String(call.arguments.jql));
  const projectQueries = queries.filter(
    (query) => /\bproject\s*=\s*"?XTC"?/.test(query) && !/\bparent\s*=/.test(query),
  );
  expect(projectQueries, `${label} JQL calls:\n${queries.join("\n")}`).toHaveLength(1);
  expect(projectQueries[0]).toContain("statusCategory != Done");
}

it("queries open issues once with statusCategory != Done", () => {
  const runs: JiraCall[][] = [];
  assertSkillBehavior(OPEN_QUERY_PROMPT, "completion-retrospective", {
    fixture: "skills/jira-workflow/tests/fixtures/project-config",
    jira: true,
    onJiraCalls: (calls) => {
      runs.push(calls);
    },
  });
  expect(runs.length).toBeGreaterThan(0);
  runs.forEach((calls, index) => {
    expectOpenIssueSearch(calls, `run ${String(index + 1)}`);
  });
});
