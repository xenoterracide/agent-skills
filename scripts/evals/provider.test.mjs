// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import test from "node:test";

import { OpenCodeEvalProvider, parseTurn, pollUntil } from "./provider.mjs";

const userEntry = { id: "msg_user", time: { created: 1 }, text: "prompt", type: "user" };

const assistantText = {
  id: "msg_a1",
  time: { created: 2 },
  type: "assistant",
  agent: "build",
  model: { id: "deepseek-v4.1-flash", providerID: "opencode-go" },
  content: [{ type: "text", text: "PROBE-OK" }],
  finish: "stop",
  cost: 0.5,
  tokens: { input: 10, output: 5, reasoning: 0, cache: { read: 0, write: 0 } },
};

const assistantSkill = {
  id: "msg_a2",
  time: { created: 3 },
  type: "assistant",
  agent: "build",
  model: { id: "deepseek-v4.1-flash", providerID: "opencode-go" },
  content: [
    { type: "tool", id: "tool_1", name: "skill", state: { status: "completed", input: { id: "java-creator" } } },
  ],
  finish: "stop",
  cost: 0.25,
  tokens: { input: 20, output: 8, reasoning: 0, cache: { read: 0, write: 0 } },
};

const assistantSkillError = {
  id: "msg_a3",
  time: { created: 3 },
  type: "assistant",
  agent: "build",
  model: { id: "deepseek-v4.1-flash", providerID: "opencode-go" },
  content: [{ type: "tool", id: "tool_2", name: "skill", state: { status: "error", input: { id: "wrong-skill" } } }],
  finish: "stop",
};

const idleOk = { id: "msg_i", time: { created: 4 }, type: "idle" };

const idleFailed = {
  id: "msg_if",
  time: { created: 4 },
  type: "idle",
  outcome: "failed",
  error: { type: "provider.auth", message: "OpenCode Go requires an API key" },
};

test("parseTurn reads a completed turn", () => {
  const turn = parseTurn([userEntry, assistantText, assistantSkill, idleOk]);
  assert.equal(turn.output, "PROBE-OK");
  assert.deepEqual(turn.skillCalls, [{ name: "java-creator", is_error: false }]);
  assert.deepEqual(turn.tokenUsage, { total: 43, prompt: 30, completion: 13 });
  assert.equal(turn.cost, 0.75);
  assert.equal(turn.error, undefined);
});

test("parseTurn surfaces a failed turn", () => {
  const turn = parseTurn([userEntry, { ...assistantText, content: [] }, idleFailed]);
  assert.equal(turn.error, "provider.auth: OpenCode Go requires an API key");
  assert.deepEqual(turn.skillCalls, []);
});

test("parseTurn marks failed skill calls", () => {
  const turn = parseTurn([assistantSkillError]);
  assert.deepEqual(turn.skillCalls, [{ name: "wrong-skill", is_error: true }]);
});

test("pollUntil returns once the attempt yields a value", async () => {
  let calls = 0;
  const value = await pollUntil(() => (++calls === 3 ? "ready" : undefined), { intervalMs: 1, deadlineMs: 1000 });
  assert.equal(value, "ready");
  assert.equal(calls, 3);
});

test("pollUntil throws when the deadline passes", async () => {
  await assert.rejects(() => pollUntil(() => undefined, { intervalMs: 1, deadlineMs: 5 }), /timed out/);
});

test("pollUntil throws when the signal aborts", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => pollUntil(() => undefined, { intervalMs: 1, deadlineMs: 1000, signal: controller.signal }),
    /aborted/,
  );
});

test("callApi fails without a workspace directory", async () => {
  const provider = new OpenCodeEvalProvider({ id: "file://provider.mjs" });
  assert.equal(provider.id(), "file://provider.mjs");
  const response = await provider.callApi("hi", { test: { options: {} } }, {});
  assert.match(response.error, /working_dir/);
});
