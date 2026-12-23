// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// Runs while the host environment is intact: the host credential store
// and model catalog are reachable only through the host XDG paths. The
// live opencode credential crosses into the isolated data directory —
// the database entry first, the auth file as a fallback — and is
// written under the eval provider id as well, because config-pinned
// providers attach credentials by matching id. The isolated config
// carries the plugin block, the permission denies, and the provider
// block pinned from the host catalog, which keeps the eval on the
// gateway the host credential authenticates against. Skills load
// through the workspace's own config, which the extension hook copies.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const repoRoot = join(import.meta.dirname, "..", "..", "..");
const root = process.argv[2];
const providerID = process.env.EVAL_PROVIDER_ID ?? "opencode-go";

if (root === undefined) {
  console.error("usage: prepare-isolated-home.mjs <isolation-root>");
  process.exit(1);
}

const hostDataHome = process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share");
const hostCacheHome = process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache");
const hostDbPath = join(hostDataHome, "opencode", "opencode.db");
const hostAuthPath = join(hostDataHome, "opencode", "auth.json");
const hostCatalogPath = join(hostCacheHome, "opencode", "models.json");

function liveCredential() {
  let db;
  try {
    db = new DatabaseSync(hostDbPath, { readOnly: true });
  } catch {
    return undefined;
  }
  try {
    const row = db
      .prepare(
        "SELECT value FROM credential" +
          " WHERE integration_id = 'opencode' AND active = 1" +
          " ORDER BY time_updated DESC LIMIT 1",
      )
      .get();
    if (row === undefined) return undefined;
    const credential = JSON.parse(row.value);
    return typeof credential === "object" && credential !== null ? credential : undefined;
  } catch {
    // A schema change or a corrupt row falls back to auth.json. The
    // parse error message can embed the row value; never let it out.
    return undefined;
  } finally {
    db.close();
  }
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

const credential = liveCredential() ?? readJson(hostAuthPath)?.opencode;
if (credential === undefined) {
  console.error(`no opencode credential in host store: ${hostDbPath}, ${hostAuthPath}`);
  process.exit(1);
}

const providerBlock = readJson(hostCatalogPath)?.[providerID];
if (providerBlock === undefined) {
  console.error(`no ${providerID} block in host model catalog ${hostCatalogPath}`);
  process.exit(1);
}

for (const dir of ["home", "cache/opencode", "state", "data/opencode", "config/opencode", "config/gh"]) {
  mkdirSync(join(root, dir), { recursive: true });
}

const isolatedAuth = `${JSON.stringify({ opencode: credential, [providerID]: credential }, null, 2)}\n`;
writeFileSync(join(root, "data", "opencode", "auth.json"), isolatedAuth);

// OpenCode 2 allows every tool by default, so only the fails matter:
// question must fail fast rather than wait for a reply, and .env reads
// must not hang on the default ask rule.
const permissions = [
  { action: "question", resource: "*", effect: "deny" },
  { action: "read", resource: "*.env", effect: "deny" },
  { action: "read", resource: "*.env.*", effect: "deny" },
];

const config = {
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
  permissions,
  providers: { [providerID]: providerBlock },
};
writeFileSync(join(root, "config", "opencode", "opencode.json"), `${JSON.stringify(config, null, 2)}\n`);
