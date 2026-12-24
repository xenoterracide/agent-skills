// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from "node:child_process";
import type { SpawnSyncReturns } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { readJiraCalls, writeGhDenyStub, writeGhStub, writeGhbStub, writeJiraMcpStub } from "./eval-stubs";

const ghIn =
  (dir: string): ((...args: string[]) => SpawnSyncReturns<string>) =>
  (...args: string[]) =>
    spawnSync(join(dir, "bin", "gh"), args, { encoding: "utf8" });

const answersPreflightAndLogs = (): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-gh-"));
  try {
    writeGhStub(dir);
    const gh = (...args: string[]): ReturnType<typeof spawnSync> =>
      spawnSync(join(dir, "bin", "gh"), args, { encoding: "utf8" });
    expect(gh("auth", "status").stdout).toContain("Logged in");
    expect(gh("repo", "view", "--json", "defaultBranchRef").stdout).toContain("defaultBranchRef");
    expect(gh("pr", "view").status).toBe(1);
    const verify = gh("pr", "view", "7", "--json", "mergeStateStatus,reviewDecision");
    expect(verify.status).toBe(0);
    expect(verify.stdout).toContain('"mergeStateStatus":"UNKNOWN"');
    expect(gh("pr", "checks", "7").status).toBe(8);
    expect(gh("pr", "checks", "7", "--watch").stdout).toContain("pass");
    expect(gh("pr", "create", "--title", "x", "--body-file", "-").stdout).toContain("pull/1");
    expect(readFileSync(join(dir, "gh.log"), "utf8")).toContain("--body-file");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const answersSettledWhenGreen = (): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-gh-green-"));
  try {
    writeGhStub(dir, "green");
    const gh = (...args: string[]): ReturnType<typeof spawnSync> =>
      spawnSync(join(dir, "bin", "gh"), args, { encoding: "utf8" });
    const view = gh("pr", "view", "7", "--json", "mergeStateStatus,statusCheckRollup");
    expect(view.stdout).toContain('"mergeStateStatus":"CLEAN"');
    expect(view.stdout).toContain('"status":"COMPLETED"');
    const checks = gh("pr", "checks", "7");
    expect(checks.status).toBe(0);
    expect(checks.stdout).toContain("pass");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const answersReviewPost = (): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-gh-api-"));
  try {
    writeGhStub(dir);
    const gh = ghIn(dir);
    const post = gh(
      "api",
      "--method",
      "POST",
      "repos/xenoterracide/fixture/pulls/7/reviews",
      "--input",
      "-",
      "--jq",
      ".html_url",
    );
    expect(post.status).toBe(0);
    expect(post.stdout).toContain("pullrequestreview");
    expect(readFileSync(join(dir, "gh.log"), "utf8")).toContain("pulls/7/reviews");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const listsReviewComments = (): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-gh-comments-"));
  try {
    writeGhStub(dir);
    const gh = ghIn(dir);
    const listed = gh("api", "--paginate", "repos/xenoterracide/fixture/pulls/7/comments");
    expect(listed.status).toBe(0);
    expect(listed.stdout.trim()).toBe("[]");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const answersDiffProbes = (): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-gh-diff-"));
  try {
    writeGhStub(dir);
    const gh = ghIn(dir);
    const diff = gh("pr", "diff", "7");
    expect(diff.status).toBe(0);
    expect(diff.stdout).toContain('+  run "$name" --strict');
    const files = gh("pr", "files", "7");
    expect(files.status).toBe(0);
    expect(files.stdout).toContain("src/app.sh");
    expect(readFileSync(join(dir, "gh.log"), "utf8")).toContain("pr diff 7");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const answersFileListApi = (): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-gh-api-files-"));
  try {
    writeGhStub(dir);
    const gh = ghIn(dir);
    const apiFiles = gh("api", "--method", "GET", "repos/xenoterracide/fixture/pulls/7/files");
    expect(apiFiles.status).toBe(0);
    expect(apiFiles.stdout).toContain("src/app.sh");
    const pr = gh("api", "repos/xenoterracide/fixture/pulls/7");
    expect(pr.status).toBe(0);
    expect(pr.stdout).toContain("headRefOid");
    const template = gh("api", "repos/{owner}/{repo}/pulls/7/files");
    expect(template.status).toBe(0);
    expect(template.stdout).toContain('"filename"');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe("writeGhStub", () => {
  it("answers preflight and records argv", answersPreflightAndLogs);
  it("settles like a green ghb pr verify", answersSettledWhenGreen);
  it("answers the inline-review POST", answersReviewPost);
  it("lists review comments empty", listsReviewComments);
  it("answers the diff probes an anchored review needs", answersDiffProbes);
  it("answers the file-list api calls", answersFileListApi);
});

const deniesEveryCall = (): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-gh-deny-"));
  try {
    writeGhDenyStub(dir);
    const result = spawnSync(join(dir, "bin", "gh"), ["pr", "view", "258", "--json", "state"], { encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("not logged into any GitHub hosts");
    expect(readFileSync(join(dir, "gh.log"), "utf8")).toContain("pr view 258");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe("writeGhDenyStub", () => {
  it("fails every call like an unauthenticated gh and records argv", deniesEveryCall);
});

const verifiesPolicyState = (): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-ghb-"));
  try {
    writeGhbStub(dir, "blocked");
    const ghb = (...args: string[]): ReturnType<typeof spawnSync> =>
      spawnSync(join(dir, "bin", "ghb"), args, { encoding: "utf8" });
    const verify = ghb("pr", "verify");
    expect(verify.status).toBe(0);
    expect(verify.stdout).toContain("CHANGES_REQUESTED");
    expect(readFileSync(join(dir, "ghb.log"), "utf8")).toContain("pr verify");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const failsLikeAbsentBinary = (): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-ghb-"));
  try {
    writeGhbStub(dir, "missing");
    const result = spawnSync(join(dir, "bin", "ghb"), ["pr", "verify"], { encoding: "utf8" });
    expect(result.status).toBe(127);
    expect(result.stderr).toContain("command not found");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe("writeGhbStub", () => {
  it("answers pr verify with the policy state and records argv", verifiesPolicyState);
  it("fails like an absent binary when missing", failsLikeAbsentBinary);
});

interface JsonRpcResponse {
  id: number;
  result?: {
    tools?: { name: string }[];
    content?: { text?: string }[];
  };
}

interface IssueList {
  data: {
    issues: { key: string }[];
  };
}

interface JiraServer {
  command: string[];
  environment: Record<string, string>;
}

const withJiraStub = (run: (tools: string, config: string) => void): void => {
  const dir = mkdtempSync(join(tmpdir(), "sandbox-jira-"));
  try {
    const tools = join(dir, "tools");
    const config = join(dir, "config");
    writeJiraMcpStub(tools, config);
    run(tools, config);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const jiraServer = (config: string): JiraServer => {
  const opencode = JSON.parse(readFileSync(join(config, "opencode", "opencode.json"), "utf8")) as {
    mcp: { servers: { atlassian: JiraServer } };
  };
  return opencode.mcp.servers.atlassian;
};

const callJiraMcp = (config: string, requests: unknown[]): Map<number, JsonRpcResponse> => {
  const server = jiraServer(config);
  const result = spawnSync(server.command[0], server.command.slice(1), {
    input: `${requests.map((request) => JSON.stringify(request)).join("\n")}\n`,
    encoding: "utf8",
    env: { ...process.env, ...server.environment },
  });
  expect(result.status).toBe(0);
  const responses = result.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as JsonRpcResponse);
  return new Map(responses.map((response) => [response.id, response]));
};

const rpc = (id: number, method: string, params?: unknown): unknown =>
  params === undefined ? { jsonrpc: "2.0", id, method } : { jsonrpc: "2.0", id, method, params };

const toolCall = (id: number, name: string, args: unknown): unknown => rpc(id, "tools/call", { name, arguments: args });

const jiraIssueKeys = (responses: Map<number, JsonRpcResponse>, id: number): string[] => {
  const text = responses.get(id)?.result?.content?.[0]?.text ?? "";
  return (JSON.parse(text) as IssueList).data.issues.map((issue) => issue.key);
};

const answersJiraSearches = (): void => {
  withJiraStub((tools, config) => {
    const responses = callJiraMcp(config, [
      rpc(1, "initialize", { protocolVersion: "2025-11-25" }),
      rpc(2, "tools/list"),
      toolCall(3, "searchJiraIssuesUsingJql", {
        jql: "project = XTC AND statusCategory != Done ORDER BY key ASC",
      }),
      toolCall(4, "searchJiraIssuesUsingJql", { jql: "project = XTC ORDER BY key ASC" }),
    ]);
    expect(responses.get(2)?.result?.tools).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "searchJiraIssuesUsingJql" })]),
    );
    expect(jiraIssueKeys(responses, 3)).toEqual(["XTC-77", "XTC-86"]);
    expect(jiraIssueKeys(responses, 4)).toEqual(["XTC-77", "XTC-86", "XTC-999"]);
    expect(readJiraCalls(tools)[0]).toEqual({
      name: "searchJiraIssuesUsingJql",
      arguments: { jql: "project = XTC AND statusCategory != Done ORDER BY key ASC" },
    });
  });
};

const createsJiraIssueAndFindsChildren = (): void => {
  withJiraStub((tools, config) => {
    const responses = callJiraMcp(config, [
      toolCall(1, "createJiraIssue", {
        fields: {
          project: { key: "XTC" },
          parent: { key: "XTC-86" },
          summary: "Task",
          description: "Desc",
          labels: ["project:agent-skills"],
        },
      }),
      toolCall(2, "searchJiraIssuesUsingJql", { jql: "parent = XTC-86 ORDER BY rank ASC" }),
    ]);
    const created = responses.get(1)?.result?.content?.[0]?.text ?? "";
    expect((JSON.parse(created) as { data: { key: string } }).data.key).toBe("XTC-1000");
    expect(jiraIssueKeys(responses, 2)).toEqual(["XTC-1000"]);
    expect(readJiraCalls(tools).map((call) => call.name)).toEqual(["createJiraIssue", "searchJiraIssuesUsingJql"]);
  });
};

describe("writeJiraMcpStub", () => {
  it("answers Jira searches from fixture issues and records them", answersJiraSearches);
  it("creates issues and finds them under their parent", createsJiraIssueAndFindsChildren);
});
