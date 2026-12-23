// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import test from "node:test";

import {
  accessedPaths,
  questionFailure,
  readPaths,
  requireSpans,
  shellCommands,
  spanInput,
  toolSpans,
} from "./spans.mjs";

const span = (name, startTime, attributes = {}, extra = {}) => ({
  name,
  startTime,
  attributes,
  ...extra,
});

const read = (path, startTime) => span("opencode.tool.read", startTime, { "input.value": JSON.stringify({ path }) });

const shell = (command, startTime) =>
  span("opencode.tool.shell", startTime, { "input.value": JSON.stringify({ command }) });

test("requireSpans throws without trace data", () => {
  assert.throws(() => requireSpans(undefined), /no trace data/);
  assert.throws(() => requireSpans(null), /no trace data/);
  assert.throws(() => requireSpans({ spans: [] }), /no trace data/);
});

test("toolSpans filters by name and sorts by start time", () => {
  const spans = [span("opencode.tool.read", 3), span("opencode.tool.shell", 1), span("opencode.tool.read", 2)];
  const reads = toolSpans(spans, "read");
  assert.deepEqual(
    reads.map((s) => s.startTime),
    [2, 3],
  );
});

test("spanInput parses input.value JSON and falls back to empty", () => {
  assert.deepEqual(spanInput(read("/x", 1)), { path: "/x" });
  assert.deepEqual(spanInput(span("opencode.tool.read", 1)), {});
  assert.deepEqual(spanInput(span("opencode.tool.read", 1, { "input.value": "not json" })), {});
});

test("readPaths lists read paths in start order", () => {
  const spans = [read("/b", 2), read("/a", 1), shell("ls", 3)];
  assert.deepEqual(readPaths(spans), ["/a", "/b"]);
});

test("shellCommands lists commands in start order", () => {
  const spans = [shell("second", 2), shell("first", 1), read("/a", 3)];
  assert.deepEqual(shellCommands(spans), ["first", "second"]);
});

test("accessedPaths combines read paths with printed shell paths", () => {
  const spans = [read("/w/SKILL.md", 1), shell("cat references/immutables.md && ls -la", 2)];
  assert.deepEqual(accessedPaths(spans), ["/w/SKILL.md", "references/immutables.md"]);
});

test("accessedPaths credits mid-chain printers and ignores path namers", () => {
  const spans = [
    shell("ls -R skills/java-creator; cat skills/java-creator/references/hibernate.md", 1),
    shell("find . -name immutables.md", 2),
    shell("echo 'skills/java-creator/SKILL.md'", 3),
    shell("stat references/immutables.md", 4),
  ];
  assert.deepEqual(accessedPaths(spans), ["skills/java-creator/references/hibernate.md"]);
});

test("questionFailure reports a failed question span", () => {
  const failed = span("opencode.tool.question", 1, {}, { statusCode: 2, statusMessage: "denied" });
  assert.deepEqual(questionFailure([failed]), { failed: true, message: "denied" });
});

test("questionFailure reports a message-only failure", () => {
  const failed = span("opencode.tool.question", 1, {}, { statusMessage: "aborted" });
  assert.deepEqual(questionFailure([failed]), { failed: true, message: "aborted" });
});

test("questionFailure passes on a successful question span", () => {
  const ok = span("opencode.tool.question", 1, {}, { statusCode: 1 });
  assert.deepEqual(questionFailure([ok]), { failed: false });
});
