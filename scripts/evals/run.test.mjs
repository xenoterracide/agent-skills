// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { prepareEnvironment, resolveArgs } from "./run.mjs";

const repoRoot = join(import.meta.dirname, "..", "..");
const config = (name) => join("skills", name, "tests", "promptfooconfig.yaml");
const scratch = ["zz-evals-a", "zz-evals-b"];
const envKeys = ["EVAL_ISOLATION_ROOT", "EVAL_PROVIDER_ID", "OPENCODE_SERVER_PASSWORD", "PATH"];

function withCleanEnv(fn) {
  const saved = {};
  for (const key of envKeys) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  try {
    return fn();
  } finally {
    for (const key of envKeys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

function withScratchConfigs(fn) {
  for (const name of scratch) {
    mkdirSync(join(repoRoot, "skills", name, "tests"), { recursive: true });
    writeFileSync(join(repoRoot, config(name)), "{}\n");
  }
  try {
    return fn();
  } finally {
    for (const name of scratch) {
      rmSync(join(repoRoot, "skills", name), { recursive: true, force: true });
    }
  }
}

test("resolveArgs without names selects every config sorted", () => {
  withScratchConfigs(() => {
    const { configs, flags } = resolveArgs([]);
    assert.deepEqual(flags, []);
    assert.ok(configs.includes(config("zz-evals-a")), JSON.stringify(configs));
    assert.ok(configs.includes(config("zz-evals-b")), JSON.stringify(configs));
    assert.deepEqual(configs, [...configs].sort());
  });
});

test("resolveArgs maps one name to its config", () => {
  withScratchConfigs(() => {
    const { configs } = resolveArgs(["zz-evals-a"]);
    assert.deepEqual(configs, [config("zz-evals-a")]);
  });
});

test("resolveArgs keeps several names in argument order", () => {
  withScratchConfigs(() => {
    const { configs } = resolveArgs(["zz-evals-b", "zz-evals-a"]);
    assert.deepEqual(configs, [config("zz-evals-b"), config("zz-evals-a")]);
  });
});

test("resolveArgs throws on an unknown name and lists the valid ones", () => {
  withScratchConfigs(() => {
    assert.throws(
      () => resolveArgs(["no-such-skill"]),
      (error) => {
        assert.match(error.message, /no-such-skill/);
        assert.match(error.message, /zz-evals-a/);
        return true;
      },
    );
  });
});

test("resolveArgs passes flags through, not as configs", () => {
  withScratchConfigs(() => {
    const { configs, flags } = resolveArgs(["zz-evals-a", "--repeat", "1"]);
    assert.deepEqual(configs, [config("zz-evals-a")]);
    assert.deepEqual(flags, ["--repeat", "1"]);
  });
});

test("prepareEnvironment exports the run env for the child processes", () => {
  withCleanEnv(() => {
    prepareEnvironment("/tmp/opencode/iso-root");
    assert.equal(process.env.EVAL_ISOLATION_ROOT, "/tmp/opencode/iso-root");
    assert.equal(process.env.EVAL_PROVIDER_ID, "opencode-go");
    assert.match(process.env.OPENCODE_SERVER_PASSWORD, /^[0-9a-f]{48}$/);
    assert.ok(process.env.PATH.startsWith(join(repoRoot, "scripts", "evals", "bin") + ":"));
  });
});

test("prepareEnvironment keeps caller-supplied provider and password", () => {
  withCleanEnv(() => {
    process.env.EVAL_PROVIDER_ID = "opencode-custom";
    process.env.OPENCODE_SERVER_PASSWORD = "pw";
    prepareEnvironment("/tmp/opencode/iso-root");
    assert.equal(process.env.EVAL_PROVIDER_ID, "opencode-custom");
    assert.equal(process.env.OPENCODE_SERVER_PASSWORD, "pw");
  });
});
