// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { chmodSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { HOOKS_PATH, asdfWhereFails, readLog, runHeal, withFixture } from "./heal-helpers";

const skipsToolsWithoutMarkers = (): void => {
  withFixture({}, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "git")).toBe(HOOKS_PATH);
    for (const tool of ["asdf", "pnpm", "uv", "npm", "corepack"]) {
      expect(readLog(fixture, tool), `${tool} must not run`).toBeUndefined();
    }
  });
};

const installsToolVersions = (): void => {
  withFixture({ markers: [".tool-versions"] }, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "asdf")).toBe("install\ncurrent");
  });
};

const enablesCorepackWithoutNpm = (): void => {
  withFixture({ markers: ["package.json"] }, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "corepack")).toMatch(/enable --install-directory/);
    expect(readLog(fixture, "npm")).toBeUndefined();
  });
};

const installsCorepackThroughNpm = (): void => {
  withFixture(
    { tools: ["asdf", "pnpm", "uv", "npm", "git"], markers: ["package.json", ".tool-versions"] },
    (fixture) => {
      const result = runHeal(fixture);
      expect(result.status).toBe(0);
      expect(readLog(fixture, "npm")).toBe("install --global corepack");
      expect(readLog(fixture, "asdf")).toMatch(/reshim nodejs/);
    },
  );
};

const installsPnpmFrozen = (): void => {
  withFixture({ markers: ["package.json", "pnpm-lock.yaml"] }, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "pnpm")).toBe("install --frozen-lockfile --reporter=silent");
    expect(readLog(fixture, "uv")).toBeUndefined();
  });
};

const installsPnpmUnfrozen = (): void => {
  withFixture({ markers: ["package.json"] }, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "pnpm")).toBe("install --reporter=silent");
  });
};

const skipsPnpmWithoutPackageJson = (): void => {
  withFixture({ markers: ["pnpm-lock.yaml"] }, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "pnpm")).toBeUndefined();
  });
};

const syncsUvFrozen = (): void => {
  withFixture({ markers: ["pyproject.toml", "uv.lock"] }, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "uv")).toBe("sync --frozen --quiet");
    expect(readLog(fixture, "pnpm")).toBeUndefined();
  });
};

const syncsUvUnfrozen = (): void => {
  withFixture({ markers: ["pyproject.toml"] }, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "uv")).toBe("sync --quiet");
  });
};

describe("marker gating", () => {
  it("no markers: only the hooksPath config runs", skipsToolsWithoutMarkers);
  it("asdf install runs when .tool-versions exists", installsToolVersions);
  it("corepack present: enable runs, npm never called", enablesCorepackWithoutNpm);
  it("corepack absent: npm installs it and asdf reshims", installsCorepackThroughNpm);
  it("pnpm install gated by package.json, frozen by the lockfile", installsPnpmFrozen);
  it("package.json without a lockfile installs unfrozen", installsPnpmUnfrozen);
  it("a lockfile without package.json does not install", skipsPnpmWithoutPackageJson);
  it("uv sync gated by pyproject.toml, frozen by uv.lock", syncsUvFrozen);
  it("pyproject.toml without uv.lock syncs unfrozen", syncsUvUnfrozen);
});

const warnsWhenAsdfMissing = (): void => {
  withFixture(
    { tools: ["pnpm", "uv", "npm", "corepack", "git"], markers: [".tool-versions", "package.json", "pnpm-lock.yaml"] },
    (fixture) => {
      const result = runHeal(fixture);
      expect(result.status).toBe(0);
      expect(result.stderr.toString()).toMatch(/asdf/);
      expect(readLog(fixture, "pnpm")).toBe("install --frozen-lockfile --reporter=silent");
    },
  );
};

const healsPastAFailedStep = (): void => {
  withFixture(
    { failing: { pnpm: "1" }, markers: ["package.json", "pnpm-lock.yaml", "pyproject.toml", "uv.lock"] },
    (fixture) => {
      const result = runHeal(fixture);
      expect(result.status).toBe(0);
      expect(result.stderr.toString()).toMatch(/pnpm/);
      expect(readLog(fixture, "uv")).toBe("sync --frozen --quiet");
      expect(readLog(fixture, "git")).toBe(HOOKS_PATH);
    },
  );
};

describe("failure tolerance", () => {
  it("a missing asdf warns and the rest still heals", warnsWhenAsdfMissing);
  it("a failed step does not stop the rest", healsPastAFailedStep);
});

const checksEachPinWithWhere = (): void => {
  withFixture({ files: { ".tool-versions": "nodejs 22.20.0\njava system\n" } }, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "asdf")).toBe("install\ncurrent\nwhere nodejs 22.20.0");
  });
};

const retriesUnmetPinsOnce = (): void => {
  withFixture({ files: { ".tool-versions": "nodejs 22.20.0\n" }, shims: { asdf: asdfWhereFails } }, (fixture) => {
    const result = runHeal(fixture);
    expect(result.status).toBe(0);
    expect(readLog(fixture, "asdf")).toBe(
      "install\ncurrent\nwhere nodejs 22.20.0\nplugin update --all\ninstall\ncurrent\nwhere nodejs 22.20.0",
    );
    const stderr = result.stderr.toString();
    expect(stderr).toMatch(/unmet pin in \.tool-versions;/);
    expect(stderr).toMatch(/unmet pin in \.tool-versions \(retry\);/);
  });
};

describe("pin verification", () => {
  it("asdf where checks every non-system pin", checksEachPinWithWhere);
  it("an unmet pin refreshes plugins and retries install once", retriesUnmetPinsOnce);
});

const writesARunLog = (): void => {
  withFixture({ files: { ".tool-versions": "nodejs 22.20.0\n" } }, (fixture) => {
    const result = runHeal(fixture, { withFlock: true });
    expect(result.status).toBe(0);
    const state = join(fixture.root, "state", "heal");
    const entries = readdirSync(state);
    expect(entries).toContain("lock");
    const names = entries.filter((name) => name.endsWith(".log"));
    expect(names).toHaveLength(1);
    for (const name of names) {
      expect(name).toMatch(/^heal-\d{8}T\d{6}Z-\d+\.log$/);
      const log = readFileSync(join(state, name), "utf8");
      expect(log).toContain("heal run ");
      expect(log).toContain(fixture.root);
      expect(log).toContain("== asdf install");
      expect(log).toContain("== asdf current");
    }
  });
};

const keepsTheNewestTenLogs = (): void => {
  withFixture({ files: { ".tool-versions": "nodejs 22.20.0\n" } }, (fixture) => {
    const state = join(fixture.root, "state", "heal");
    mkdirSync(state, { recursive: true });
    for (let i = 0; i < 11; i++) {
      writeFileSync(join(state, `heal-20260101T0000${String(i).padStart(2, "0")}Z-1.log`), "old\n");
    }
    const result = runHeal(fixture, { withFlock: true });
    expect(result.status).toBe(0);
    const names = readdirSync(state).filter((name) => name.endsWith(".log"));
    expect(names).toHaveLength(10);
    expect(names).not.toContain("heal-20260101T000000Z-1.log");
    expect(names).not.toContain("heal-20260101T000001Z-1.log");
    expect(names).toContain("heal-20260101T000002Z-1.log");
  });
};

const warnsWhenLogDirUnwritable = (): void => {
  withFixture({ failing: { pnpm: "1" }, markers: ["package.json"] }, (fixture) => {
    const state = join(fixture.root, "state");
    mkdirSync(state);
    chmodSync(state, 0o555);
    try {
      const result = runHeal(fixture, { withFlock: true });
      expect(result.status).toBe(0);
      expect(result.stderr.toString()).toMatch(/pnpm install failed; log: \/dev\/null/);
    } finally {
      chmodSync(state, 0o755);
    }
  });
};

describe("run logs", () => {
  it("each run writes a log with its steps", writesARunLog);
  it("pruning keeps the newest ten logs", keepsTheNewestTenLogs);
  it("an unwritable log dir warns with the /dev/null path", warnsWhenLogDirUnwritable);
});
