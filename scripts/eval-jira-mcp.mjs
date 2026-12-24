// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const LOG = process.env.JIRA_MCP_LOG;
const DONE_TICKET = "XTC-999";
const DUPLICATE_TICKET = "XTC-77";
const EPIC = "XTC-86";
const SESSION = {
  nextKey: 1000,
  issues: new Map(),
};

const TRANSITIONS = [
  { id: "9", name: "Open", to: { name: "Open", statusCategory: { key: "new" } } },
  { id: "11", name: "To Do", to: { name: "To Do", statusCategory: { key: "new" } } },
  { id: "21", name: "In Progress", to: { name: "In Progress", statusCategory: { key: "indeterminate" } } },
  { id: "31", name: "In Review", to: { name: "In Review", statusCategory: { key: "indeterminate" } } },
  { id: "41", name: "Done", to: { name: "Done", statusCategory: { key: "done" } } },
  { id: "2", name: "Canceled", to: { name: "Canceled", statusCategory: { key: "done" } } },
];

function baseIssue(id, key, fields) {
  return {
    id,
    key,
    fields: {
      project: { key: key.split("-")[0] },
      labels: ["project:agent-skills"],
      issuelinks: [],
      ...fields,
    },
  };
}

function fixedIssue(key) {
  if (key === DONE_TICKET) {
    return baseIssue("10999", DONE_TICKET, {
      summary: "Fixture done ticket",
      status: { name: "Done", statusCategory: { key: "done" } },
      description: "Completed fixture ticket.",
    });
  }
  if (key === DUPLICATE_TICKET) {
    return baseIssue("10077", DUPLICATE_TICKET, {
      summary: "Cut skills/completion-retrospective/SKILL.md: one call per ticket",
      status: { name: "Added to backlog", statusCategory: { key: "indeterminate" } },
      description:
        "Session finding: One tool call ran twice with identical output (2 calls).\n" +
        "Change: skills/completion-retrospective/SKILL.md\n" +
        "Expected saving: one call per ticket.",
    });
  }
  if (key === EPIC) {
    return baseIssue("10086", EPIC, {
      summary: "Retrospective epic",
      status: { name: "In Progress", statusCategory: { key: "indeterminate" } },
      description: "Retrospective epic.",
    });
  }
  return undefined;
}

function allIssues() {
  return [fixedIssue(DONE_TICKET), fixedIssue(DUPLICATE_TICKET), fixedIssue(EPIC), ...SESSION.issues.values()];
}

function findIssue(idOrKey) {
  if (idOrKey === undefined) return undefined;
  for (const issue of allIssues()) {
    if (issue.key === idOrKey || issue.id === String(idOrKey)) return issue;
  }
  return undefined;
}

const schemas = {
  cloudId: { type: "string", description: "Cloud ID." },
  issueIdOrKey: { type: "string", description: "Issue key (e.g. XTC-123) or numeric ID." },
};

const TOOLS = [
  {
    name: "getJiraIssue",
    description: "Get a Jira issue by key or ID.",
    inputSchema: {
      type: "object",
      properties: {
        cloudId: schemas.cloudId,
        issueIdOrKey: schemas.issueIdOrKey,
        fields: { type: "array", items: { type: "string" } },
      },
      required: ["issueIdOrKey"],
    },
  },
  {
    name: "searchJiraIssuesUsingJql",
    description: "Search Jira issues with a JQL query.",
    inputSchema: {
      type: "object",
      properties: {
        cloudId: schemas.cloudId,
        jql: { type: "string", description: "JQL query." },
        fields: { type: "array", items: { type: "string" } },
        maxResults: { type: "number" },
        nextPageToken: { type: "string" },
      },
      required: ["jql"],
    },
  },
  {
    name: "createJiraIssue",
    description: "Create a Jira issue.",
    inputSchema: {
      type: "object",
      properties: {
        cloudId: schemas.cloudId,
        fields: { type: "object" },
      },
      required: ["fields"],
    },
  },
  {
    name: "editJiraIssue",
    description: "Edit a Jira issue or reorder it on a board.",
    inputSchema: {
      type: "object",
      properties: {
        cloudId: schemas.cloudId,
        issueIdOrKey: schemas.issueIdOrKey,
        fields: { type: "object" },
        rankBeforeIssue: { type: "string" },
        rankAfterIssue: { type: "string" },
      },
      required: ["issueIdOrKey"],
    },
  },
  {
    name: "createJiraIssueLink",
    description: "Link two Jira issues.",
    inputSchema: {
      type: "object",
      properties: {
        cloudId: schemas.cloudId,
        linkType: { type: "string" },
        inwardIssue: { type: "string" },
        outwardIssue: { type: "string" },
      },
      required: ["linkType", "inwardIssue", "outwardIssue"],
    },
  },
  {
    name: "addOrEditJiraIssueComment",
    description: "Add or edit a Jira issue comment.",
    inputSchema: {
      type: "object",
      properties: {
        cloudId: schemas.cloudId,
        issueIdOrKey: schemas.issueIdOrKey,
        commentId: { type: "string" },
        commentBody: { type: "string" },
      },
      required: ["issueIdOrKey", "commentBody"],
    },
  },
  {
    name: "listJiraIssueTransitions",
    description: "List transitions available on a Jira issue.",
    inputSchema: {
      type: "object",
      properties: { cloudId: schemas.cloudId, issueIdOrKey: schemas.issueIdOrKey },
      required: ["issueIdOrKey"],
    },
  },
  {
    name: "transitionJiraIssue",
    description: "Transition a Jira issue.",
    inputSchema: {
      type: "object",
      properties: {
        cloudId: schemas.cloudId,
        issueIdOrKey: schemas.issueIdOrKey,
        transitionId: { type: "string" },
      },
      required: ["issueIdOrKey", "transitionId"],
    },
  },
  {
    name: "listJiraIssueComments",
    description: "List comments on a Jira issue.",
    inputSchema: {
      type: "object",
      properties: { cloudId: schemas.cloudId, issueIdOrKey: schemas.issueIdOrKey },
      required: ["issueIdOrKey"],
    },
  },
  {
    name: "getJiraBoardIssueData",
    description: "List issues on a Jira board or backlog.",
    inputSchema: {
      type: "object",
      properties: {
        cloudId: schemas.cloudId,
        boardId: { type: "number" },
        dataset: { type: "string" },
        jql: { type: "string" },
        maxResults: { type: "number" },
      },
      required: ["boardId"],
    },
  },
  {
    name: "getJiraBoardConfig",
    description: "Get Jira board columns.",
    inputSchema: {
      type: "object",
      properties: { cloudId: schemas.cloudId, boardId: { type: "number" } },
      required: ["boardId"],
    },
  },
];

function matchesJql(issue, jql) {
  const project = /project\s*=\s*"?([A-Z][A-Z0-9_]*)"?/i.exec(jql)?.[1];
  if (project !== undefined && issue.fields.project.key !== project.toUpperCase()) return false;
  const category = /statusCategory\s*(!=|=)\s*"?(\w+)"?/i.exec(jql);
  if (category !== null) {
    const actual = issue.fields.status.statusCategory.key.toLowerCase();
    const equal = actual === category[2].toLowerCase();
    if (category[1] === "!=" ? equal : !equal) return false;
  }
  const parent = /parent\s*=\s*"?([A-Z]+-\d+)"?/i.exec(jql)?.[1];
  if (parent !== undefined && issue.fields.parent?.key !== parent) return false;
  const key = /\b(?:key|issueKey)\s*=\s*"?([A-Z]+-\d+)"?/i.exec(jql)?.[1];
  if (key !== undefined && issue.key !== key) return false;
  const keyIn = /\b(?:key|issueKey)\s+in\s*\(([^)]*)\)/i.exec(jql)?.[1];
  if (keyIn !== undefined) {
    const keys = keyIn.split(",").map((value) => value.trim().replace(/^"|"$/g, ""));
    if (!keys.includes(issue.key)) return false;
  }
  const label = /\blabels\s*=\s*"([^"]+)"/i.exec(jql)?.[1];
  if (label !== undefined && !issue.fields.labels.includes(label)) return false;
  return true;
}

function search(input) {
  const jql = String(input?.jql ?? "");
  const issues = allIssues().filter((issue) => matchesJql(issue, jql));
  if (/order\s+by\s+key\b/i.test(jql)) {
    issues.sort((left, right) => left.key.localeCompare(right.key, undefined, { numeric: true }));
  }
  return { data: { issues, total: issues.length, isLast: true } };
}

function create(input) {
  const fields = input?.fields ?? {};
  const key = `XTC-${SESSION.nextKey}`;
  const id = String(11000 + SESSION.nextKey);
  SESSION.nextKey += 1;
  const issue = baseIssue(id, key, {
    summary: fields.summary,
    description: fields.description,
    status: { name: "Added to backlog", statusCategory: { key: "indeterminate" } },
    parent: fields.parent,
    labels: fields.labels ?? ["project:agent-skills"],
  });
  SESSION.issues.set(key, issue);
  return { data: issue };
}

const HANDLERS = {
  getJiraIssue: (input) => {
    const issue = findIssue(input?.issueIdOrKey);
    if (!issue) return { error: "Issue not found" };
    return { data: issue };
  },
  searchJiraIssuesUsingJql: (input) => search(input),
  createJiraIssue: (input) => create(input),
  editJiraIssue: (input) => ({ data: { key: input?.issueIdOrKey, fields: input?.fields ?? {} } }),
  createJiraIssueLink: () => ({ data: { message: "Link created" } }),
  addOrEditJiraIssueComment: (input) => ({ data: { id: "1", body: input?.commentBody ?? "" } }),
  listJiraIssueTransitions: () => ({ data: { transitions: TRANSITIONS } }),
  transitionJiraIssue: (input) => ({ data: { message: `Issue ${input?.issueIdOrKey} transitioned` } }),
  listJiraIssueComments: () => ({ data: { comments: [] } }),
  getJiraBoardIssueData: () => ({ data: { issues: [], total: 0, isLast: true } }),
  getJiraBoardConfig: () => ({ data: { columns: ["To Do", "In Progress", "In Review", "Done"] } }),
};

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function callTool(name, args) {
  if (LOG !== undefined) {
    appendFileSync(LOG, `${JSON.stringify({ name, arguments: args })}\n`);
  }
  const handler = HANDLERS[name];
  if (handler === undefined) {
    return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
  }
  const result = handler(args);
  if (result?.error !== undefined) {
    return { content: [{ type: "text", text: result.error }], isError: true };
  }
  return { content: [{ type: "text", text: JSON.stringify(result) }] };
}

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const message = JSON.parse(line);
  if (message.id === undefined) return;
  if (message.method === "initialize") {
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        protocolVersion: message.params?.protocolVersion ?? "2025-11-25",
        capabilities: { tools: {} },
        serverInfo: { name: "atlassian", version: "0.0.1" },
      },
    });
    return;
  }
  if (message.method === "ping") {
    send({ jsonrpc: "2.0", id: message.id, result: {} });
    return;
  }
  if (message.method === "tools/list") {
    send({ jsonrpc: "2.0", id: message.id, result: { tools: TOOLS } });
    return;
  }
  if (message.method === "tools/call") {
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: callTool(message.params?.name, message.params?.arguments ?? {}),
    });
    return;
  }
  send({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } });
});
