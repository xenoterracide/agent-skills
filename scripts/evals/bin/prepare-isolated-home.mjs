// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// Runs while the host environment is intact: the host auth file is
// reachable only through the host XDG paths. Only the opencode entry
// crosses into the isolated data directory, and the isolated config
// carries only the plugin block — skills load through the workspace's
// own config, which the extension hook copies.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const repoRoot = join(import.meta.dirname, "..", "..", "..");
const root = process.argv[2];

if (root === undefined) {
  console.error("usage: prepare-isolated-home.mjs <isolation-root>");
  process.exit(1);
}

const hostDataHome = process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share");
const hostAuthPath = join(hostDataHome, "opencode", "auth.json");

let auth;
try {
  auth = JSON.parse(readFileSync(hostAuthPath, "utf8"));
} catch {
  console.error(`cannot read host auth file ${hostAuthPath}`);
  process.exit(1);
}

if (auth?.opencode === undefined) {
  console.error(`no opencode entry in host auth file ${hostAuthPath}`);
  process.exit(1);
}

for (const dir of ["home", "cache", "state", "data/opencode", "config/opencode", "config/gh"]) {
  mkdirSync(join(root, dir), { recursive: true });
}

const isolatedAuth = `${JSON.stringify({ opencode: auth.opencode }, null, 2)}\n`;
writeFileSync(join(root, "data", "opencode", "auth.json"), isolatedAuth);

const pluginConfig = {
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
};
const pluginConfigJson = `${JSON.stringify(pluginConfig, null, 2)}\n`;
writeFileSync(join(root, "config", "opencode", "opencode.json"), pluginConfigJson);
