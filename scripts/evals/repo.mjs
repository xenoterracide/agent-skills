// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// Ports initSandboxRepo from the retired scripts/eval-sandbox.ts. Git
// cannot track a nested .git directory, so repo cases build the
// repository at eval time. The origin is bare and local: pushes
// succeed, nothing outside the workspace is reachable.

import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export function initSandboxRepo(dir) {
  const git = (...args) => {
    const result = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
    }
  };
  const origin = join(dir, "origin.git");
  writeFileSync(join(dir, ".gitignore"), "origin.git/\n");
  git("init", "-q", "--bare", origin);
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("-c", "user.name=skill evals", "-c", "user.email=skill-evals@example.invalid", "commit", "-qm", "fixture");
  git("remote", "add", "origin", origin);
}
