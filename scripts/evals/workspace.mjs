// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// The promptfoo extension hook. Each test runs in its own workspace:
// skills without tests directories, the project .opencode config, and
// the fixture entries layered on top. Repo cases build a git sandbox;
// stubs live outside the workspace on PATH, under a tools directory.
// Ports the copy and overlay logic from the retired eval-sandbox.ts.
//
// Promptfoo runs this for every hook name and treats a truthy return
// as a context replacement: beforeEach may return { test }, while
// every other hook must return undefined so the context stays whole.

import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";

import { initSandboxRepo } from "./repo.mjs";
import { writeGhDenyStub, writeGhStub, writeGhbStub } from "./stubs.mjs";

const repoRoot = join(import.meta.dirname, "..", "..");
const skillsDir = join(repoRoot, "skills");
const registered = [];

function copyWorkspace(dir, fixture) {
  cpSync(skillsDir, join(dir, "skills"), {
    recursive: true,
    filter: (source) => !relative(skillsDir, source).split(sep).includes("tests"),
  });
  cpSync(join(repoRoot, ".opencode"), join(dir, ".opencode"), { recursive: true });
  if (fixture === undefined) return;
  const fixturePath = join(repoRoot, fixture);
  if (!existsSync(fixturePath)) throw new Error(`fixture not found: ${fixturePath}`);
  for (const entry of readdirSync(fixturePath)) {
    cpSync(join(fixturePath, entry), join(dir, entry), { recursive: true });
  }
}

function writeStubs(tools, { repo, ghb, ghChecks }) {
  if (repo) {
    writeGhStub(tools, ghChecks);
    writeGhbStub(tools, ghb);
  } else {
    writeGhDenyStub(tools);
  }
}

export function extensionHook(hookName, context) {
  if (hookName === "afterAll") {
    for (const dir of registered.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
    return undefined;
  }
  if (hookName !== "beforeEach") return undefined;

  const test = context?.test ?? {};
  const metadata = test.metadata ?? {};
  const dir = mkdtempSync(join(tmpdir(), "work-"));
  const tools = mkdtempSync(join(tmpdir(), "tools-"));
  registered.push(dir, tools);

  copyWorkspace(dir, metadata.fixture);
  if (metadata.repo === true) initSandboxRepo(dir);
  writeStubs(tools, {
    repo: metadata.repo === true,
    ghb: metadata.ghb ?? "missing",
    ghChecks: metadata.ghChecks ?? "pending",
  });
  process.env.EVAL_TOOLS_DIR = tools;

  return { test: { ...test, options: { ...test.options, working_dir: dir } } };
}
