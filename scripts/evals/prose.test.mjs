// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import test from "node:test";

import { detectProse, stripAnsi } from "./prose.mjs";

test("stripAnsi removes SGR escapes", () => {
  assert.equal(stripAnsi("\u001b[31mred\u001b[0m plain"), "red plain");
});

test("detectProse drops fenced code", () => {
  const output = "before\n```js\nconst x = 1\n```\nafter";
  assert.equal(detectProse(output), "before\nafter");
});

test("a longer fence closes a shorter one", () => {
  const output = "```\ncode\n````\ndone";
  assert.equal(detectProse(output), "done");
});

test("detectProse drops indented code", () => {
  const output = "prose\n    indented\n\ttabbed\nmore";
  assert.equal(detectProse(output), "prose\nmore");
});

test("detectProse strips inline code", () => {
  assert.equal(detectProse("use `foo` now"), "use now");
});

test("detectProse drops tool-marker lines", () => {
  const output = "$ git status\n→ Read file\nanswer";
  assert.equal(detectProse(output), "answer");
});

test("detectProse drops blank lines and collapses spaces", () => {
  assert.equal(detectProse("a   b\n\nc  d"), "a b\nc d");
});
