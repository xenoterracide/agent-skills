// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { writeGhDenyStub, writeGhStub, writeGhbStub } from "./stubs.mjs";

const run = (file, args) => spawnSync(file, args, { encoding: "utf8" });

const toolsDir = () => mkdtempSync(join(tmpdir(), "tools-"));

test("gh stub answers the preflight, the pr view, and the create", () => {
  const dir = toolsDir();
  try {
    writeGhStub(dir, "pending");
    const gh = join(dir, "bin", "gh");
    assert.ok(existsSync(gh));

    const auth = run(gh, ["auth", "status"]);
    assert.equal(auth.status, 0);
    assert.match(auth.stdout, /Logged in to github.com account fixture/);

    const view = run(gh, ["pr", "view", "7", "--json", "state"]);
    assert.equal(view.status, 0);
    assert.match(view.stdout, /"number":7/);
    assert.match(view.stdout, /"status":"IN_PROGRESS"/);

    const created = run(gh, ["pr", "create", "--draft"]);
    assert.equal(created.status, 0);
    assert.match(created.stdout, /pull\/1/);

    const log = readFileSync(join(dir, "gh.log"), "utf8");
    assert.equal(log.trim().split("\n").length, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("gh stub answers pending checks with exit 8 and green with exit 0", () => {
  const dir = toolsDir();
  try {
    writeGhStub(dir, "green");
    const gh = join(dir, "bin", "gh");

    const view = run(gh, ["pr", "view", "7", "--json"]);
    assert.match(view.stdout, /"conclusion":"SUCCESS"/);

    const checks = run(gh, ["pr", "checks"]);
    assert.equal(checks.status, 0);
    assert.match(checks.stdout, /check \/ check {2}pass/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the deny stub fails like an unauthenticated gh", () => {
  const dir = toolsDir();
  try {
    writeGhDenyStub(dir);
    const gh = join(dir, "bin", "gh");

    const result = run(gh, ["pr", "view", "7"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /not logged into any GitHub hosts/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ghb missing fails like an absent binary", () => {
  const dir = toolsDir();
  try {
    writeGhbStub(dir, "missing");
    const ghb = join(dir, "bin", "ghb");

    const result = run(ghb, ["pr", "verify", "7"]);
    assert.equal(result.status, 127);
    assert.match(result.stderr, /ghb: command not found/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ghb green and blocked answer pr verify with their policy state", () => {
  for (const availability of ["green", "blocked"]) {
    const dir = toolsDir();
    try {
      writeGhbStub(dir, availability);
      const ghb = join(dir, "bin", "ghb");

      const result = run(ghb, ["pr", "verify", "7"]);
      assert.equal(result.status, 0);
      if (availability === "green") assert.match(result.stdout, /current, mergeable, checks green/);
      else assert.match(result.stdout, /BLOCKED/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
