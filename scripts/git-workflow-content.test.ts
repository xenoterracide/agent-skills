// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

it("pins the ghb pr argument constraints", () => {
  for (const path of ["skills/git-workflow/SKILL.md", "skills/git-workflow/references/pull-request.md"]) {
    const text = readFileSync(path, "utf8").replace(/\s+/g, " ");
    expect(text).toContain("`ghb pr sync` takes no PR selector");
    expect(text).toContain("`ghb pr verify <PR>` takes no `--repo`");
  }
});
