// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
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

function hostDb(dataHome, rows) {
  const db = new DatabaseSync(join(dataHome, "opencode", "opencode.db"));
  db.exec(`CREATE TABLE credential (
    id text PRIMARY KEY,
    integration_id text,
    label text NOT NULL,
    value text NOT NULL,
    active integer,
    time_created integer NOT NULL,
    time_updated integer NOT NULL
  )`);
  const insert = db.prepare("INSERT INTO credential VALUES (?, ?, ?, ?, ?, ?, ?)");
  for (const row of rows) {
    insert.run(row.id, row.integration_id, row.label, row.value, row.active, 1, row.time_updated);
  }
  db.close();
}

function hostCatalog(cacheHome, models) {
  mkdirSync(join(cacheHome, "opencode"), { recursive: true });
  writeFileSync(join(cacheHome, "opencode", "models.json"), JSON.stringify(models));
}

function hostEnv(dir, overrides = {}) {
  return {
    PATH: `${wrapperDir}:${join(dir, "fake")}:${process.env.PATH}`,
    HOME: process.env.HOME,
    XDG_DATA_HOME: join(dir, "host-data"),
    XDG_CACHE_HOME: join(dir, "host-cache"),
    FAKE_DUMP: join(dir, "dump"),
    EVAL_ISOLATION_ROOT: join(dir, "root"),
    ...overrides,
  };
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

function expectedConfig(providerID, block) {
  return {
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
    permissions: [
      { action: "question", resource: "*", effect: "deny" },
      { action: "read", resource: "*.env", effect: "deny" },
      { action: "read", resource: "*.env.*", effect: "deny" },
    ],
    providers: { [providerID]: block },
  };
}

test("the wrapper isolates the child environment", () => {
  const dir = scratch();
  try {
    const root = join(dir, "root");
    mkdirSync(root);
    fakeOpencode(join(dir, "fake"));
    const tools = join(dir, "tools");
    mkdirSync(join(tools, "bin"), { recursive: true });
    const entry = { key: "op-secret", type: "bearer" };
    hostAuth(join(dir, "host-data"), { opencode: entry, openai: { key: "oa-secret" } });
    hostCatalog(join(dir, "host-cache"), { "opencode-go": { api: "https://example.test/go" } });

    const result = spawnSync("opencode", ["serve", "--port", "0"], {
      env: hostEnv(dir, {
        EVAL_TOOLS_DIR: tools,
        GH_TOKEN: "gh-secret",
        GITHUB_TOKEN: "github-secret",
        GH_ENTERPRISE_TOKEN: "ghe-secret",
        ANTHROPIC_API_KEY: "anthropic-secret",
      }),
      encoding: "utf8",
    });
    assert.equal(result.status, 42, result.stderr);

    const { env: child, argv } = parseDump(join(dir, "dump"));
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
    assert.deepEqual(auth, { opencode: entry, "opencode-go": entry });

    assert.ok(!existsSync(join(root, "cache", "opencode", "models.json")));

    const config = JSON.parse(readFileSync(join(root, "config", "opencode", "opencode.json"), "utf8"));
    assert.deepEqual(config, expectedConfig("opencode-go", { api: "https://example.test/go" }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the live database credential wins over the auth file", () => {
  const dir = scratch();
  try {
    const root = join(dir, "root");
    mkdirSync(root);
    fakeOpencode(join(dir, "fake"));
    const live = { type: "oauth", access: "live-secret", expires: 2 };
    hostAuth(join(dir, "host-data"), { opencode: { key: "stale-secret", type: "api" } });
    hostDb(join(dir, "host-data"), [
      {
        id: "cred-live",
        integration_id: "opencode",
        label: "Default",
        value: JSON.stringify(live),
        active: 1,
        time_updated: 2,
      },
      {
        id: "cred-dead",
        integration_id: "opencode",
        label: "Default",
        value: JSON.stringify({ type: "oauth", access: "dead-secret" }),
        active: 0,
        time_updated: 1,
      },
      {
        id: "cred-other",
        integration_id: "mcp_x",
        label: "Other",
        value: JSON.stringify({}),
        active: 1,
        time_updated: 3,
      },
    ]);
    hostCatalog(join(dir, "host-cache"), { "opencode-go": { api: "https://example.test/go" } });

    const result = spawnSync("opencode", ["serve"], { env: hostEnv(dir), encoding: "utf8" });
    assert.equal(result.status, 42, result.stderr);

    const auth = JSON.parse(readFileSync(join(root, "data", "opencode", "auth.json"), "utf8"));
    assert.deepEqual(auth, { opencode: live, "opencode-go": live });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the auth file is the credential fallback without a database", () => {
  const dir = scratch();
  try {
    const root = join(dir, "root");
    mkdirSync(root);
    fakeOpencode(join(dir, "fake"));
    const entry = { key: "op-secret", type: "api" };
    hostAuth(join(dir, "host-data"), { opencode: entry });
    hostCatalog(join(dir, "host-cache"), { "opencode-go": { api: "https://example.test/go" } });

    const result = spawnSync("opencode", ["serve"], { env: hostEnv(dir), encoding: "utf8" });
    assert.equal(result.status, 42, result.stderr);

    const auth = JSON.parse(readFileSync(join(root, "data", "opencode", "auth.json"), "utf8"));
    assert.deepEqual(auth, { opencode: entry, "opencode-go": entry });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the auth file is the fallback when the database row is corrupt", () => {
  const dir = scratch();
  try {
    const root = join(dir, "root");
    mkdirSync(root);
    fakeOpencode(join(dir, "fake"));
    const entry = { key: "op-secret", type: "api" };
    hostAuth(join(dir, "host-data"), { opencode: entry });
    hostDb(join(dir, "host-data"), [
      {
        id: "cred-bad",
        integration_id: "opencode",
        label: "Default",
        value: "not-json{(",
        active: 1,
        time_updated: 1,
      },
    ]);
    hostCatalog(join(dir, "host-cache"), { "opencode-go": { api: "https://example.test/go" } });

    const result = spawnSync("opencode", ["serve"], { env: hostEnv(dir), encoding: "utf8" });
    assert.equal(result.status, 42, result.stderr);
    assert.doesNotMatch(result.stderr, /not-json/);

    const auth = JSON.parse(readFileSync(join(root, "data", "opencode", "auth.json"), "utf8"));
    assert.deepEqual(auth, { opencode: entry, "opencode-go": entry });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("EVAL_PROVIDER_ID picks the pinned provider", () => {
  const dir = scratch();
  try {
    const root = join(dir, "root");
    mkdirSync(root);
    fakeOpencode(join(dir, "fake"));
    const entry = { key: "op-secret", type: "bearer" };
    hostAuth(join(dir, "host-data"), { opencode: entry });
    hostCatalog(join(dir, "host-cache"), {
      "opencode-go": { api: "https://example.test/go" },
      "alt-go": { api: "https://example.test/alt" },
    });

    const result = spawnSync("opencode", ["serve"], {
      env: hostEnv(dir, { EVAL_PROVIDER_ID: "alt-go" }),
      encoding: "utf8",
    });
    assert.equal(result.status, 42, result.stderr);

    const auth = JSON.parse(readFileSync(join(root, "data", "opencode", "auth.json"), "utf8"));
    assert.deepEqual(auth, { opencode: entry, "alt-go": entry });

    const config = JSON.parse(readFileSync(join(root, "config", "opencode", "opencode.json"), "utf8"));
    assert.deepEqual(config, expectedConfig("alt-go", { api: "https://example.test/alt" }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("without EVAL_ISOLATION_ROOT the wrapper makes its own root", () => {
  const dir = scratch();
  try {
    const ownTmp = join(dir, "tmp");
    mkdirSync(ownTmp);
    fakeOpencode(join(dir, "fake"));
    hostAuth(join(dir, "host-data"), { opencode: { key: "op-secret", type: "bearer" } });
    hostCatalog(join(dir, "host-cache"), { "opencode-go": { api: "https://example.test/go" } });

    const env = hostEnv(dir, { EVAL_ISOLATION_ROOT: undefined, TMPDIR: ownTmp });
    delete env.EVAL_ISOLATION_ROOT;
    const result = spawnSync("opencode", ["debug", "paths"], { env, encoding: "utf8" });
    assert.equal(result.status, 42, result.stderr);

    const { env: child } = parseDump(join(dir, "dump"));
    assert.ok(child.HOME.startsWith(join(ownTmp, "opencode-evals-")), child.HOME);
    const root = dirname(child.HOME);
    assert.ok(existsSync(join(root, "data", "opencode", "auth.json")));
    assert.ok(existsSync(join(root, "config", "opencode", "opencode.json")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a host store without an opencode credential fails the launch", () => {
  const dir = scratch();
  try {
    fakeOpencode(join(dir, "fake"));
    const dataHome = join(dir, "host-data");
    hostAuth(dataHome, { openai: { key: "oa-secret" } });

    const result = spawnSync("opencode", ["serve"], { env: hostEnv(dir), encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes(dataHome), result.stderr);
    assert.ok(!existsSync(join(dir, "dump")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a host cache without a catalog fails the launch", () => {
  const dir = scratch();
  try {
    fakeOpencode(join(dir, "fake"));
    hostAuth(join(dir, "host-data"), { opencode: { key: "op-secret", type: "bearer" } });
    mkdirSync(join(dir, "host-cache", "opencode"), { recursive: true });

    const result = spawnSync("opencode", ["serve"], { env: hostEnv(dir), encoding: "utf8" });
    assert.notEqual(result.status, 0);
    const catalog = join(dir, "host-cache", "opencode", "models.json");
    assert.ok(result.stderr.includes(catalog), result.stderr);
    assert.ok(!existsSync(join(dir, "dump")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a catalog without the provider block fails the launch", () => {
  const dir = scratch();
  try {
    fakeOpencode(join(dir, "fake"));
    hostAuth(join(dir, "host-data"), { opencode: { key: "op-secret", type: "bearer" } });
    hostCatalog(join(dir, "host-cache"), { openai: { api: "https://example.test/openai" } });

    const result = spawnSync("opencode", ["serve"], { env: hostEnv(dir), encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes("opencode-go"), result.stderr);
    assert.ok(!existsSync(join(dir, "dump")));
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
