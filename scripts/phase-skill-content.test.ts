// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

const PHASE_FORBIDDEN = [
  "XTC",
  "board: 3",
  "fc5ce4e3-4638-4a37-9aaf-1a2591482c2e",
  "`Added to backlog`",
  "`Open`",
  "`To Do`",
  "`In Progress`",
  "`In Review`",
  "`Done`",
  "`Canceled`",
  "listJiraIssueTransitions",
  "nextPageToken",
  "labels =",
  "project-wide",
  "tracker.labels.project_prefix",
  "rankCustomFieldId",
];

const REFINE_REQUIRED = [
  "refine phase",
  "tracker.statuses.refining",
  "before questions",
  "move it to `tracker.statuses.refining` before questions",
  "Do not add a breakdown",
  "until all outstanding questions are answered",
  "Stop when all outstanding questions have been answered",
  "Write the agreed spec under `docs/superpowers/specs/`",
  "and commit it",
  "Link it from the issue description",
  "Move the issue to `tracker.statuses.ready`",
  "Use the `jira-workflow` move rule",
  "After the spec commit and move succeed, call `compact_session`",
  "when the tool is available",
  "If it is unavailable, skip compaction and continue to the handoff",
  "ticket key",
  "next phase (`implement`)",
  "design note path",
  "Do not copy the full spec",
  "Do not compact after a stop, blocked state, or failed precondition",
  "not in `tracker.statuses.captured` or `tracker.statuses.refining`",
  "When the issue is already in `tracker.statuses.refining`, keep it there",
];

const IMPLEMENT_REQUIRED = [
  "implement phase",
  "tracker.statuses.building",
  "plan linked from its description",
  "Read the design note linked from its description",
  "A design note link points under `docs/superpowers/specs/`",
  "first work item",
  "Move the issue to `tracker.statuses.building` when that item starts",
  "A missing plan never blocks",
  "docs/superpowers/plans/",
  "When the description links no design note",
  "write one under `docs/superpowers/specs/` and commit it",
  "Create Subtasks only when the plan says the work spans sessions or ships as multiple PRs",
  "Do not create write-only Subtask batches",
  "Stop unless the issue is in `tracker.statuses.ready` or `tracker.statuses.building`",
  "A `captured` or `refining` issue is unrefined",
  "Do not move it",
  "On successful completion of the plan, call `compact_session`",
  "when the tool is available",
  "If it is unavailable, skip compaction and continue to the handoff",
  "ticket key",
  "next phase (`retrospective`)",
  "design note path",
  "plan path",
  "Do not copy the full spec",
  "Do not compact after a stop, blocked state, or failed precondition",
];

function pinPhaseSkill(skill: string, role: string, required: string[]): void {
  const text = readFileSync(`skills/${skill}/SKILL.md`, "utf8");
  const normalized = text.replace(/\s+/g, " ");

  expect(text).toContain(`name: ${skill}`);
  expect(text).toContain("Use when");
  expect(text).toContain(".config/agent/project.yaml");
  expect(text).toContain("stop");
  expect(text).toContain("name the path");
  expect(text).toContain("jira-workflow");
  expect(text).toContain(`tracker.statuses.${role}`);

  for (const value of required) {
    expect(normalized).toContain(value);
  }
  for (const value of PHASE_FORBIDDEN) {
    expect(text).not.toContain(value);
  }
}

function expectOrdered(skill: string, phrases: string[]): void {
  const text = readFileSync(`skills/${skill}/SKILL.md`, "utf8").replace(/\s+/g, " ");
  let previous = -1;
  for (const phrase of phrases) {
    const index = text.indexOf(phrase);
    expect(index).toBeGreaterThan(previous);
    previous = index;
  }
}

it("pins the refine phase contract", () => {
  pinPhaseSkill("refine", "refining", REFINE_REQUIRED);
  expectOrdered("refine", [
    "Stop when all outstanding questions have been answered",
    "Write the agreed spec under `docs/superpowers/specs/`",
    "and commit it",
    "Link it from the issue description",
    "Move the issue to `tracker.statuses.ready`",
    "After the spec commit and move succeed, call `compact_session`",
  ]);
});

it("pins the implement phase contract", () => {
  pinPhaseSkill("implement", "building", IMPLEMENT_REQUIRED);
  expectOrdered("implement", [
    "Stop unless the issue is in",
    "When the description links no plan",
    "write one with `writing-plans` and commit it under `docs/superpowers/plans/`",
    "When the description links no design note",
    "write one under `docs/superpowers/specs/` and commit it",
    "Move the issue to `tracker.statuses.building`",
    "On successful completion of the plan, call `compact_session`",
  ]);
});

it("pins the retrospective phase contract", () => {
  pinPhaseSkill("retrospective", "done", [
    "retrospective phase",
    "tracker.statuses.done",
    "merged code",
    "green checks",
    "Do not change the issue status",
    "completion-retrospective",
  ]);

  expect(readFileSync("skills/retrospective/SKILL.md", "utf8")).not.toContain("compact_session");
});
