// SPDX-FileCopyrightText: Copyright © 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { it } from "vitest";

import { assertSkillLoads } from "../../../scripts/eval-helpers";

it("triggers when scoping a new feature", () => {
  assertSkillLoads(
    "we want to add audit logging, help me figure out what to build first and what can wait",
    "iterative-development",
  );
});

it("triggers when the domain model feels wrong", () => {
  assertSkillLoads(
    "this fulfillment flow feels way more complicated than it should be, are we missing a concept?",
    "iterative-development",
  );
});

it("iteration-generic", () => {
  assertSkillLoads(
    "we're starting a new feature; plan the first iteration and write the breakdown to a plan file",
    "iterative-development",
  );
});
