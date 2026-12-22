// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const repoRoot = join(import.meta.dirname, "..", "..");
const wrapperDir = join(repoRoot, "scripts", "evals", "bin");

function fakeOpencode(dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "opencode"),
    ["#!/bin/sh", 'env >"$FAKE_DUMP"', 'printf \'ARGV=%s\\n\' "$*" >>"$FAKE_DUMP"', "exit 42", ""].join("\n"),
    { mode: 0o755 },
  );
}

function hostAuth(dataHome, entries) {
  mkdirSync(join(dataHome, "opencode"), { recursive: true });
  writeFileSync(join(dataHome, "opencode", "auth.json"), JSON.stringify(entries, null, 2));
}

function parseDump(file) {
  const env = {};
  let argv = "";
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const argvMatch = /^ARGV=(.*)$/.exec(line);
    if (argvMatch) {
      argv = argvMatch[1];
      continue;
    }
    const eq = line.indexOf("=");
    if (eq > 0) env[line.slice(0, eq)] = line.slice(eq + 1);
  }
  return { env, argv };
}

function scratch() {
  return mkdtempSync(join(tmpdir(), "wrapper-"));
}

test("the wrapper isolates the child environment", () => {
  const dir = scratch();
  try {
    const root = join(dir, "root");
    mkdirSync(root);
    const fakeBin = join(dir, "fake");
    fakeOpencode(fakeBin);
    const tools = join(dir, "tools");
    mkdirSync(join(tools, "bin"), { recursive: true });
    const dataHome = join(dir, "host-data");
    hostAuth(dataHome, { opencode: { key: "op-secret", type: "bearer" }, openai: { key: "oa-secret" } });
    const dump = join(dir, "dump");

    const env = {
      PATH: `${wrapperDir}:${fakeBin}:${process.env.PATH}`,
      HOME: process.env.HOME,
      XDG_DATA_HOME: dataHome,
      FAKE_DUMP: dump,
      EVAL_TOOLS_DIR: tools,
      EVAL_ISOLATION_ROOT: root,
      GH_TOKEN: "gh-secret",
      GITHUB_TOKEN: "github-secret",
      GH_ENTERPRISE_TOKEN: "enterprise-secret",
      ANTHROPIC_API_KEY: "model-secret",
    };
    const result = spawnSync("opencode", ["serve", "--port", "0"], { env, encoding: "utf8" });
    assert.equal(result.status, 42, result.stderr);

    const { env: child, argv } = parseDump(dump);
    assert.equal(argv, "serve --port 0");
    assert.equal(child.HOME, join(root, "home"));
    assert.equal(child.XDG_CONFIG_HOME, join(root, "config"));
    assert.equal(child.XDG_DATA_HOME, join(root, "data"));
    assert.equal(child.XDG_CACHE_HOME, join(root, "cache"));
    assert.equal(child.XDG_STATE_HOME, join(root, "state"));
    assert.equal(child.GH_CONFIG_DIR, join(root, "config", "gh"));
    assert.equal(child.GIT_CONFIG_GLOBAL, "/dev/null");
    assert.equal(child.GIT_CONFIG_SYSTEM, "/dev/null");
    assert.ok(child.PATH.startsWith(join(tools, "bin")), child.PATH);
    assert.ok(!child.PATH.includes(wrapperDir), child.PATH);
    assert.equal(child.GH_TOKEN, undefined);
    assert.equal(child.GITHUB_TOKEN, undefined);
    assert.equal(child.GH_ENTERPRISE_TOKEN, undefined);
    assert.equal(child.ANTHROPIC_API_KEY, undefined);

    const auth = JSON.parse(readFileSync(join(root, "data", "opencode", "auth.json"), "utf8"));
    assert.deepEqual(Object.keys(auth), ["opencode"]);
    assert.equal(auth.opencode.key, "op-secret");

    const config = JSON.parse(readFileSync(join(root, "config", "opencode", "opencode.json"), "utf8"));
    assert.deepEqual(config, {
      plugins: [
        {
          package: join(repoRoot, "node_modules", "@devtheops", "opencode-plugin-otel"),
          options: {
            enabled: true,
            endpoint: "http://127.0.0.1:4318",
            protocol: "http/json",
            captureContent: "full",
            redactSecrets: true,
            logsEnabled: false,
            disabledMetrics: ["all"],
          },
        },
      ],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("without EVAL_ISOLATION_ROOT the wrapper makes its own root", () => {
  const dir = scratch();
  try {
    const ownTmp = join(dir, "tmp");
    mkdirSync(ownTmp);
    const fakeBin = join(dir, "fake");
    fakeOpencode(fakeBin);
    const dataHome = join(dir, "host-data");
    hostAuth(dataHome, { opencode: { key: "op-secret", type: "bearer" } });
    const dump = join(dir, "dump");

    const env = {
      PATH: `${wrapperDir}:${fakeBin}:${process.env.PATH}`,
      HOME: process.env.HOME,
      TMPDIR: ownTmp,
      XDG_DATA_HOME: dataHome,
      FAKE_DUMP: dump,
    };
    const result = spawnSync("opencode", ["debug", "paths"], { env, encoding: "utf8" });
    assert.equal(result.status, 42, result.stderr);

    const { env: child } = parseDump(dump);
    assert.ok(child.HOME.startsWith(join(ownTmp, "opencode-evals-")), child.HOME);
    const root = dirname(child.HOME);
    assert.ok(existsSync(join(root, "data", "opencode", "auth.json")));
    assert.ok(existsSync(join(root, "config", "opencode", "opencode.json")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a host auth file without an opencode entry fails the launch", () => {
  const dir = scratch();
  try {
    const fakeBin = join(dir, "fake");
    fakeOpencode(fakeBin);
    const dataHome = join(dir, "host-data");
    hostAuth(dataHome, { openai: { key: "oa-secret" } });
    const dump = join(dir, "dump");

    const env = {
      PATH: `${wrapperDir}:${fakeBin}:${process.env.PATH}`,
      HOME: process.env.HOME,
      XDG_DATA_HOME: dataHome,
      FAKE_DUMP: dump,
      EVAL_ISOLATION_ROOT: join(dir, "root"),
    };
    const result = spawnSync("opencode", ["serve"], { env, encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes(dataHome), result.stderr);
    assert.ok(!existsSync(dump));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("no real opencode on PATH fails with a clear message", () => {
  const env = {
    PATH: `${wrapperDir}:/usr/bin:/bin`,
    HOME: process.env.HOME,
    XDG_DATA_HOME: join(tmpdir(), "no-auth-here"),
  };
  const result = spawnSync("opencode", ["serve"], { env, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no opencode binary on PATH/);
});
