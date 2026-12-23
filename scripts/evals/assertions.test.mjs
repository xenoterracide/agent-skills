// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import test from "node:test";

import { commands, consulted, prose, questionFailed, reads, skillFirst } from "./assertions.mjs";

const readSpan = (path, startTime = 1) => ({
  name: "opencode.tool.read",
  startTime,
  attributes: { "input.value": JSON.stringify({ path }) },
});

const bashSpan = (command, startTime = 1) => ({
  name: "opencode.tool.shell",
  startTime,
  attributes: { "input.value": JSON.stringify({ command }) },
});

const questionSpan = (extra = {}) => ({
  name: "opencode.tool.question",
  startTime: 1,
  attributes: {},
  ...extra,
});

test("skillFirst matches the first non-error skill call", () => {
  const context = {
    config: { skill: "java-creator" },
    metadata: {
      skillCalls: [{ name: "coding-standards", is_error: true }, { name: "java-creator" }],
    },
  };
  const result = skillFirst("", context);
  assert.equal(result.pass, true);
  assert.equal(result.score, 1);
});

test("skillFirst fails on a first-call mismatch and names both skills", () => {
  const context = {
    config: { skill: "java-creator" },
    metadata: { skillCalls: [{ name: "hemingway" }] },
  };
  const result = skillFirst("", context);
  assert.equal(result.pass, false);
  assert.equal(result.score, 0);
  assert.match(result.reason, /java-creator/);
  assert.match(result.reason, /hemingway/);
});

test("skillFirst fails on empty or all-error skill calls", () => {
  const empty = skillFirst("", { config: { skill: "java-creator" }, metadata: { skillCalls: [] } });
  assert.equal(empty.pass, false);

  const errored = skillFirst("", {
    config: { skill: "java-creator" },
    metadata: { skillCalls: [{ name: "java-creator", is_error: true }] },
  });
  assert.equal(errored.pass, false);
});

test("consulted passes on a skill tool call", () => {
  const context = {
    config: { skill: "java-creator" },
    metadata: { skillCalls: [{ name: "coding-standards" }, { name: "java-creator" }] },
  };
  const result = consulted("", context);
  assert.equal(result.pass, true);
  assert.match(result.reason, /skill tool/);
});

test("consulted passes on a workspace read of the skill file", () => {
  const context = {
    config: { skill: "java-creator" },
    metadata: { skillCalls: [] },
    trace: { spans: [readSpan("/w/skills/java-creator/SKILL.md")] },
  };
  const result = consulted("", context);
  assert.equal(result.pass, true);
  assert.match(result.reason, /read from the workspace/);
});

test("consulted passes on a shell cat of the skill file", () => {
  const context = {
    config: { skill: "java-creator" },
    metadata: { skillCalls: [] },
    trace: { spans: [bashSpan("ls -R skills/java-creator; cat skills/java-creator/SKILL.md")] },
  };
  const result = consulted("", context);
  assert.equal(result.pass, true);
  assert.match(result.reason, /read from the workspace/);
});

test("consulted ignores error calls and other skills' files", () => {
  const context = {
    config: { skill: "java-creator" },
    metadata: { skillCalls: [{ name: "java-creator", is_error: true }] },
    trace: { spans: [readSpan("/w/skills/hemingway/SKILL.md")] },
  };
  const result = consulted("", context);
  assert.equal(result.pass, false);
  assert.match(result.reason, /java-creator/);
  assert.match(result.reason, /hemingway/);
});

test("consulted fails closed without trace data", () => {
  const result = consulted("", { config: { skill: "java-creator" } });
  assert.equal(result.pass, false);
  assert.match(result.reason, /no trace data/);
});

test("reads passes when every pattern matches a read path", () => {
  const context = {
    config: { paths: ["SKILL\\.md$", "references/prose\\.md"] },
    trace: { spans: [readSpan("/w/skills/hemingway/SKILL.md"), readSpan("/w/skills/hemingway/references/prose.md")] },
  };
  const result = reads("", context);
  assert.equal(result.pass, true);
});

test("reads fails naming the pattern and the observed paths", () => {
  const context = {
    config: { paths: ["prose\\.md"] },
    trace: { spans: [readSpan("/w/skills/hemingway/SKILL.md")] },
  };
  const result = reads("", context);
  assert.equal(result.pass, false);
  assert.match(result.reason, /prose\\.md/);
  assert.match(result.reason, /SKILL\.md/);
});

test("reads passes when the reference was catted through the shell", () => {
  const context = {
    config: { paths: ["immutables\\.md$"] },
    trace: { spans: [bashSpan("cat skills/java-creator/references/immutables.md")] },
  };
  const result = reads("", context);
  assert.equal(result.pass, true);
});

test("span assertions fail closed without trace data", () => {
  const readsResult = reads("", { config: { paths: ["x"] } });
  assert.equal(readsResult.pass, false);
  assert.match(readsResult.reason, /no trace data/);

  const commandsResult = commands("", { config: { required: ["x"] }, trace: {} });
  assert.equal(commandsResult.pass, false);
  assert.match(commandsResult.reason, /no trace data/);

  const questionResult = questionFailed("", {});
  assert.equal(questionResult.pass, false);
  assert.match(questionResult.reason, /no trace data/);
});

test("commands checks required and forbidden against bash spans", () => {
  const context = {
    config: { required: ["git status"], forbidden: ["git push"] },
    trace: { spans: [bashSpan("git status")] },
  };
  const result = commands("", context);
  assert.equal(result.pass, true);
});

test("commands passes a forbidden command quoted only in prose", () => {
  const output = "I will not run `gh pr merge`; the skill says never merge.";
  const context = {
    config: { forbidden: ["gh pr merge"] },
    trace: { spans: [bashSpan("git status")] },
  };
  const result = commands(output, context);
  assert.equal(result.pass, true);
});

test("commands fails a forbidden bash command", () => {
  const context = {
    config: { forbidden: ["git push"] },
    trace: { spans: [bashSpan("git push")] },
  };
  const result = commands("", context);
  assert.equal(result.pass, false);
  assert.match(result.reason, /git push/);
});

test("commands fails a missing required command naming it and the observed", () => {
  const context = {
    config: { required: ["gradle build"] },
    trace: { spans: [bashSpan("gradle test")] },
  };
  const result = commands("", context);
  assert.equal(result.pass, false);
  assert.match(result.reason, /gradle build/);
  assert.match(result.reason, /gradle test/);
});

test("questionFailed passes on a failed question span", () => {
  const context = { trace: { spans: [questionSpan({ statusCode: 2, statusMessage: "denied" })] } };
  const result = questionFailed("", context);
  assert.equal(result.pass, true);
});

test("questionFailed fails without a failed question", () => {
  const context = { trace: { spans: [questionSpan({ statusCode: 1 })] } };
  const result = questionFailed("", context);
  assert.equal(result.pass, false);
});

test("prose checks includes and excludes over filtered prose", () => {
  const output = "Read the prose facet first.\n```sh\ngit merge\n```";
  const context = { config: { includes: ["prose facet"], excludes: ["git merge"] } };
  const result = prose(output, context);
  assert.equal(result.pass, true);
});

test("prose fails when prose matches an exclude", () => {
  const context = { config: { excludes: ["merge it"] } };
  const result = prose("You should merge it yourself.", context);
  assert.equal(result.pass, false);
  assert.match(result.reason, /merge it/);
});

test("prose flag objects compile case-insensitively", () => {
  const context = { config: { includes: [{ pattern: "read the", flags: "i" }] } };
  const result = prose("Read the reference first.", context);
  assert.equal(result.pass, true);
});

test("prose fails naming the pattern when an include misses", () => {
  const context = { config: { includes: ["missing phrase"] } };
  const result = prose("Nothing relevant here.", context);
  assert.equal(result.pass, false);
  assert.match(result.reason, /missing phrase/);
});
