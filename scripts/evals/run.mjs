// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// The pnpm evals entrypoint. Promptfoo anchors relative paths to the
// first --config and runs every config's extensions across all
// configs, so each skill config gets its own serial eval. The
// isolation root is shared across those runs and removed on the way
// out.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const repoRoot = join(import.meta.dirname, "..", "..");

const configPath = (name) => join("skills", name, "tests", "promptfooconfig.yaml");

function knownSkills() {
  return readdirSync(join(repoRoot, "skills"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(join(repoRoot, configPath(name))))
    .sort();
}

export function resolveArgs(argv) {
  const valid = knownSkills();
  const names = [];
  const flags = [];
  let flagsStarted = false;
  for (const arg of argv) {
    if (flagsStarted || arg.startsWith("--")) {
      flagsStarted = true;
      flags.push(arg);
    } else {
      names.push(arg);
    }
  }
  const unknown = names.filter((name) => !valid.includes(name));
  if (unknown.length > 0) {
    const quoted = unknown.join(", ");
    const validList = valid.join(", ");
    throw new Error(`unknown skill${unknown.length === 1 ? "" : "s"}: ${quoted}; valid: ${validList}`);
  }
  return { configs: (names.length === 0 ? valid : names).map(configPath), flags };
}

export function main() {
  const { configs, flags } = resolveArgs(process.argv.slice(2));
  const root = mkdtempSync(join(tmpdir(), "opencode-evals-XXXXXXXX"));
  process.on("exit", () => rmSync(root, { recursive: true, force: true }));
  process.on("SIGINT", () => process.exit(130));
  process.on("SIGTERM", () => process.exit(143));

  process.env.EVAL_ISOLATION_ROOT = root;
  process.env.PATH = [join(repoRoot, "scripts", "evals", "bin"), process.env.PATH ?? ""].join(":");

  const promptfoo = join(repoRoot, "node_modules", ".bin", "promptfoo");
  for (const config of configs) {
    const result = spawnSync(promptfoo, ["eval", "-c", config, ...flags], { stdio: "inherit" });
    if (result.status !== 0) {
      const skill = config.split("/")[1];
      console.error(`evals failed for ${skill}`);
      process.exit(result.status ?? 1);
    }
  }
}

if (process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main();
}
