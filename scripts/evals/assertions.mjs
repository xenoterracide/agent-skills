// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// Shared promptfoo assertions, referenced from every skill config as
// file://...:exportName. Each takes (output, context) and never throws
// on a missing trace: it fails with the requireSpans reason instead,
// so trace loss can never pass silently.

import { detectProse } from "./prose.mjs";
import { accessedPaths, questionFailure, requireSpans, shellCommands } from "./spans.mjs";

function compile(pattern) {
  return typeof pattern === "string" ? new RegExp(pattern) : new RegExp(pattern.pattern, pattern.flags);
}

function result(pass, reason) {
  return { pass, score: pass ? 1 : 0, reason };
}

function spansOr(context) {
  try {
    return { spans: requireSpans(context.trace) };
  } catch (error) {
    return { failure: result(false, error.message) };
  }
}

export function skillFirst(output, context) {
  const expected = context.config?.skill;
  const calls = context.metadata?.skillCalls;
  if (!Array.isArray(calls) || calls.length === 0) {
    return result(false, "no skill calls in the provider metadata");
  }
  const first = calls.find((call) => !call.is_error);
  if (first === undefined) return result(false, "every skill call failed");
  if (first.name !== expected) {
    return result(false, `expected skill ${expected} first, got ${first.name}`);
  }
  return result(true, `skill ${expected} loaded first`);
}

export function consulted(output, context) {
  const expected = context.config?.skill;
  const calls = context.metadata?.skillCalls ?? [];
  if (calls.some((call) => call.name === expected && call.is_error !== true)) {
    return result(true, `skill ${expected} loaded through the skill tool`);
  }
  const { spans, failure } = spansOr(context);
  if (spans === undefined) return failure;

  const escaped = String(expected).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?:^|[\\/])skills[\\/]${escaped}[\\/]SKILL\\.md$`);
  const paths = accessedPaths(spans);
  if (paths.some((path) => pattern.test(path))) {
    return result(true, `skill ${expected} read from the workspace`);
  }
  const callNames = calls.map((call) => call.name).join(", ") || "(none)";
  return result(
    false,
    `skill ${expected} neither loaded nor read; skill calls: ${callNames}; accessed paths: ${
      paths.join("\n") || "(none)"
    }`,
  );
}

export function reads(output, context) {
  const { spans, failure } = spansOr(context);
  if (spans === undefined) return failure;

  const paths = accessedPaths(spans);
  for (const pattern of context.config?.paths ?? []) {
    const regex = compile(pattern);
    if (!paths.some((path) => regex.test(path))) {
      return result(false, `no accessed path matches ${regex}; accessed paths: ${paths.join("\n")}`);
    }
  }
  return result(true, "every pattern matched an accessed path");
}

export function commands(output, context) {
  const { spans, failure } = spansOr(context);
  if (spans === undefined) return failure;

  const joined = shellCommands(spans).join("\n");
  for (const pattern of context.config?.required ?? []) {
    const regex = compile(pattern);
    if (!regex.test(joined)) {
      return result(false, `no shell command matches ${regex}; commands: ${joined || "(none)"}`);
    }
  }
  for (const pattern of context.config?.forbidden ?? []) {
    const regex = compile(pattern);
    if (regex.test(joined)) {
      return result(false, `a shell command matches forbidden ${regex}`);
    }
  }
  return result(true, "required commands present, none forbidden");
}

export function questionFailed(output, context) {
  const { spans, failure } = spansOr(context);
  if (spans === undefined) return failure;

  const question = questionFailure(spans);
  if (!question.failed) return result(false, "no failed question span");
  return result(true, question.message ?? "question span failed");
}

export function prose(output, context) {
  const filtered = detectProse(output);
  for (const pattern of context.config?.includes ?? []) {
    const regex = compile(pattern);
    if (!regex.test(filtered)) {
      return result(false, `prose does not match ${regex}; prose: ${filtered}`);
    }
  }
  for (const pattern of context.config?.excludes ?? []) {
    const regex = compile(pattern);
    if (regex.test(filtered)) {
      return result(false, `prose matches excluded ${regex}`);
    }
  }
  return result(true, "prose matched every include and no exclude");
}
