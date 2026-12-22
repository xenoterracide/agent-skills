// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { initSandboxRepo } from "./repo.mjs";

test("initSandboxRepo builds a repo with a bare local origin", () => {
  const dir = mkdtempSync(join(tmpdir(), "work-"));
  try {
    initSandboxRepo(dir);

    assert.ok(existsSync(join(dir, "origin.git", "HEAD")));

    const log = spawnSync("git", ["-C", dir, "log", "-1", "--format=%s %an"], { encoding: "utf8" });
    assert.equal(log.status, 0);
    assert.equal(log.stdout.trim(), "fixture skill evals");

    const remote = spawnSync("git", ["-C", dir, "remote", "get-url", "origin"], { encoding: "utf8" });
    assert.equal(remote.status, 0);
    assert.equal(remote.stdout.trim(), join(dir, "origin.git"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
