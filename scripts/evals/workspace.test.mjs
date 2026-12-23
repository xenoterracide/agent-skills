// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { extensionHook } from "./workspace.mjs";

const repoRoot = join(import.meta.dirname, "..", "..");
const fixture = "skills/java-creator/tests/fixtures/java-project";

test("beforeEach builds a workspace with skills, config, and deny stubs", () => {
  const result = extensionHook("beforeEach", { test: { metadata: {}, options: {} } });
  const work = result.test.options.working_dir;

  assert.ok(existsSync(work));
  assert.ok(existsSync(join(work, "skills", "java-creator", "SKILL.md")));
  assert.equal(existsSync(join(work, "skills", "java-creator", "tests")), false);
  assert.ok(existsSync(join(work, ".opencode", "opencode.json")));
  assert.deepEqual(result.test.metadata, {});

  const tools = process.env.EVAL_TOOLS_DIR;
  assert.ok(existsSync(join(tools, "bin", "gh")));
  assert.equal(existsSync(join(tools, "bin", "ghb")), false);
});

test("fixture entries overlay the workspace", () => {
  const result = extensionHook("beforeEach", { test: { metadata: { fixture } } });
  const work = result.test.options.working_dir;

  for (const entry of readdirSync(join(repoRoot, fixture))) {
    assert.ok(existsSync(join(work, entry)), entry);
  }
  assert.deepEqual(readdirSync(join(work, "src")), readdirSync(join(repoRoot, fixture, "src")));
});

test("repo metadata builds a git repo and repo stubs", () => {
  const result = extensionHook("beforeEach", {
    test: { metadata: { repo: true, ghb: "green", ghChecks: "green" } },
  });
  const work = result.test.options.working_dir;

  assert.ok(existsSync(join(work, "origin.git", "HEAD")));
  const log = spawnSync("git", ["-C", work, "rev-list", "--count", "HEAD"], { encoding: "utf8" });
  assert.equal(log.status, 0);
  assert.equal(log.stdout.trim(), "1");

  const tools = process.env.EVAL_TOOLS_DIR;
  assert.ok(existsSync(join(tools, "bin", "gh")));
  assert.ok(existsSync(join(tools, "bin", "ghb")));
});

test("hooks that must not change context return undefined", () => {
  assert.equal(extensionHook("beforeAll", { suite: {} }), undefined);
  assert.equal(extensionHook("afterEach", { test: {}, result: {} }), undefined);
});

test("afterAll removes every registered directory", () => {
  const first = extensionHook("beforeEach", { test: { metadata: {} } });
  const second = extensionHook("beforeEach", { test: { metadata: {} } });
  const dirs = [first.test.options.working_dir, second.test.options.working_dir, process.env.EVAL_TOOLS_DIR];

  extensionHook("afterAll", {});

  for (const dir of dirs) {
    assert.equal(existsSync(dir), false);
  }
});
