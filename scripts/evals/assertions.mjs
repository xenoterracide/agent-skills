// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// Shared promptfoo assertions, referenced from every skill config as
// file://...:exportName. Each takes (output, context) and never throws
// on a missing trace: it fails with the requireSpans reason instead,
// so trace loss can never pass silently.

import { detectProse } from "./prose.mjs";
import { bashCommands, questionFailure, readPaths, requireSpans } from "./spans.mjs";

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

export function reads(output, context) {
  const { spans, failure } = spansOr(context);
  if (spans === undefined) return failure;

  const paths = readPaths(spans);
  for (const pattern of context.config?.paths ?? []) {
    const regex = compile(pattern);
    if (!paths.some((path) => regex.test(path))) {
      return result(false, `no read path matches ${regex}; read paths: ${paths.join("\n")}`);
    }
  }
  return result(true, "every pattern matched a read path");
}

export function commands(output, context) {
  const { spans, failure } = spansOr(context);
  if (spans === undefined) return failure;

  const joined = bashCommands(spans).join("\n");
  for (const pattern of context.config?.required ?? []) {
    const regex = compile(pattern);
    if (!regex.test(joined)) {
      return result(false, `no bash command matches ${regex}; commands: ${joined || "(none)"}`);
    }
  }
  for (const pattern of context.config?.forbidden ?? []) {
    const regex = compile(pattern);
    if (regex.test(joined)) {
      return result(false, `a bash command matches forbidden ${regex}`);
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
