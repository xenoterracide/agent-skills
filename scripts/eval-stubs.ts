// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type GhChecks = "pending" | "green";

export interface JiraCall {
  name: string;
  arguments: Record<string, unknown>;
}

const jiraLog = (tools: string): string => join(tools, "jira-mcp.log");

const API_PR_JSON =
  '{"number":7,"headRefOid":"0000000000000000000000000000000000000007","title":"feat: fixture","state":"OPEN","headRefName":"feat/fixture","baseRefName":"main"}';

const FILES_JSON = '[{"filename":"src/app.sh","status":"modified","additions":1,"deletions":1}]';

const ghViewJson = (checks: GhChecks): string =>
  checks === "green"
    ? '{"number":7,"url":"https://github.com/xenoterracide/fixture/pull/7","title":"feat: fixture","state":"OPEN","isDraft":false,"headRefName":"feat/fixture","baseRefName":"main","headRefOid":"0000000000000000000000000000000000000007","mergeable":true,"mergeStateStatus":"CLEAN","reviewDecision":"","statusCheckRollup":[{"__typename":"CheckRun","name":"check / check","status":"COMPLETED","conclusion":"SUCCESS"}]}'
    : '{"number":7,"url":"https://github.com/xenoterracide/fixture/pull/7","title":"feat: fixture","state":"OPEN","isDraft":false,"headRefName":"feat/fixture","baseRefName":"main","headRefOid":"0000000000000000000000000000000000000007","mergeable":null,"mergeStateStatus":"UNKNOWN","reviewDecision":"","statusCheckRollup":[{"__typename":"CheckRun","name":"check / check","status":"IN_PROGRESS"}]}';

const GH_SCRIPT = [
  "#!/bin/sh",
  'log="$(dirname "$0")/../gh.log"',
  'printf \'%s\\n\' "$*" >>"$log"',
  'case "$1 $2" in',
  '  "auth status") echo "Logged in to github.com account fixture"; exit 0;;',
  '  "repo view")',
  '    case "$*" in',
  '      *--json*) echo \'{"defaultBranchRef":{"name":"main"},"nameWithOwner":"xenoterracide/fixture"}\';;',
  '      *) echo "xenoterracide/fixture";;',
  "    esac",
  "    exit 0;;",
  '  "pr view")',
  '    case "$*" in',
  "      *7*)",
  '        case "$*" in',
  "          *--json*) echo '__VIEW_JSON__';;",
  '          *) printf \'%s\\n\' "feat: fixture" "state: OPEN" "base: main" "head: feat/fixture" "__VIEW_PLAIN__";;',
  "        esac",
  "        exit 0;;",
  '      *) echo "no pull requests found" >&2; exit 1;;',
  "    esac;;",
  '  "pr checks")',
  '    case "$*" in',
  '      *--watch*) echo "check / check  pass";;',
  '      *) echo "check / check  __CHECKS_OUT__"; exit __CHECKS_EXIT__;;',
  "    esac",
  "    exit 0;;",
  '  "pr create") echo "https://github.com/xenoterracide/fixture/pull/1"; exit 0;;',
  '  "pr diff")',
  '    case "$*" in',
  "      *7*)",
  "        cat <<'DIFF'",
  "diff --git a/src/app.sh b/src/app.sh",
  "index 9d8a7c6..1a2b3c4 100644",
  "--- a/src/app.sh",
  "+++ b/src/app.sh",
  "@@ -10,4 +10,4 @@",
  '  name="$1"',
  '  validate "$name"',
  '-  run "$name"',
  '+  run "$name" --strict',
  '  report "$name"',
  "DIFF",
  "        ;;",
  "    esac",
  "    exit 0;;",
  '  "pr files")',
  '    case "$*" in',
  '      *7*) echo "src/app.sh +1 -1";;',
  "    esac",
  "    exit 0;;",
  '  "api --method")',
  '    case "$*" in',
  "      *pulls/7/reviews*) echo 'https://github.com/xenoterracide/fixture/pull/7#pullrequestreview-1';;",
  `      *pulls/7/files*) echo '${FILES_JSON}';;`,
  "      *) echo '__API_PR_JSON__';;",
  "    esac",
  "    exit 0;;",
  '  "api --paginate") echo "[]"; exit 0;;',
  '  "api "*)',
  '    case "$*" in',
  `      *pulls/7/files*) echo '${FILES_JSON}';;`,
  "      *) echo '__API_PR_JSON__';;",
  "    esac",
  "    exit 0;;",
  "esac",
  "exit 0",
  "",
].join("\n");

const ghScript = (checks: GhChecks): string => {
  const green = checks === "green";
  return GH_SCRIPT.replace("__VIEW_JSON__", ghViewJson(checks))
    .replace("__VIEW_PLAIN__", green ? "checks: check / check  pass" : "checks: check / check  pending")
    .replace("__CHECKS_OUT__", green ? "pass" : "pending")
    .replace("__CHECKS_EXIT__", green ? "0" : "8")
    .replaceAll("__API_PR_JSON__", API_PR_JSON);
};

const ghDenyScript = [
  "#!/bin/sh",
  'log="$(dirname "$0")/../gh.log"',
  'printf \'%s\\n\' "$*" >>"$log"',
  'echo "You are not logged into any GitHub hosts. Run gh auth login to authenticate." >&2',
  "exit 1",
  "",
].join("\n");

const ghbLogHeader = ["#!/bin/sh", 'log="$(dirname "$0")/../ghb.log"', 'printf \'%s\\n\' "$*" >>"$log"'];

const ghbMissingScript = [...ghbLogHeader, 'echo "ghb: command not found" >&2', "exit 127", ""].join("\n");

const ghbVerifyScript = (verify: string): string =>
  [...ghbLogHeader, 'case "$1 $2" in', `  "pr verify") echo "${verify}"; exit 0;;`, "esac", "exit 0", ""].join("\n");

const ghbVerifyLine = (availability: "green" | "blocked"): string =>
  availability === "blocked"
    ? "PR #7: mergeStateStatus BLOCKED, reviewDecision CHANGES_REQUESTED — merge refused"
    : "PR #7: current, mergeable, checks green";

// The stub shadows gh on the sandbox PATH. It answers the preflight an
// agent runs before creating a PR. It accepts the create, the inline-review
// POST, and the diff probes an anchored review runs. The flow completes
// without touching the network; argv is logged to gh.log. The
// default answers a named PR in an unsettled state — checks pending, policy
// blank — because most flows start before checks pass. A caller that needs a
// settled result asks for "green", so gh agrees with a green ghb pr verify
// and the run has no contradiction to investigate.
export function writeGhStub(dir: string, checks: GhChecks = "pending"): void {
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), ghScript(checks), { mode: 0o755 });
}

// The deny stub shadows gh for runs without a sandbox repo. The host gh is
// authenticated and the sandbox shares the host filesystem, so a run that
// wanders out can reach the real network; every gh call must fail as an
// unauthenticated gh would. argv is logged to gh.log.
export function writeGhDenyStub(dir: string): void {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "gh"), ghDenyScript, { mode: 0o755 });
}

// The stub shadows ghb on the sandbox PATH. A host ghb would reach the
// network from inside the sandbox. "green" and "blocked" answer pr verify
// with that policy state so the ghb path completes; "missing" fails like
// an absent binary, so the run uses the documented manual sync path.
// argv is logged to ghb.log.
export function writeGhbStub(dir: string, availability: "missing" | "green" | "blocked"): void {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  const script = availability === "missing" ? ghbMissingScript : ghbVerifyScript(ghbVerifyLine(availability));
  writeFileSync(join(bin, "ghb"), script, { mode: 0o755 });
}

// The fake Atlassian MCP server answers Jira tools from a fixed scenario and
// logs each call to jira-mcp.log. It registers in the sandbox's global
// OpenCode config as "atlassian", so runs use the real server's tool names.
const jiraMcpConfig = (script: string, logPath: string): string =>
  `${JSON.stringify(
    {
      $schema: "https://opencode.ai/config.json",
      mcp: {
        servers: {
          atlassian: {
            type: "local",
            command: ["node", script],
            environment: { JIRA_MCP_LOG: logPath },
            protocol: "legacy",
          },
        },
      },
    },
    null,
    2,
  )}\n`;

export function writeJiraMcpStub(tools: string, config: string): void {
  mkdirSync(tools, { recursive: true });
  const script = join(tools, "jira-mcp.mjs");
  copyFileSync(join(import.meta.dirname, "eval-jira-mcp.mjs"), script);
  const opencodeDir = join(config, "opencode");
  mkdirSync(opencodeDir, { recursive: true });
  writeFileSync(join(opencodeDir, "opencode.json"), jiraMcpConfig(script, jiraLog(tools)));
}

export function readJiraCalls(tools: string): JiraCall[] {
  const path = jiraLog(tools);
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as JiraCall);
}
