// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// Reads tool activity from the promptfoo trace. Every helper fails
// closed: a missing trace throws, so an assertion can never pass on
// spans the receiver never delivered.

const TOOL_PREFIX = "opencode.tool.";

export function requireSpans(trace) {
  const spans = trace?.spans;
  if (!Array.isArray(spans) || spans.length === 0) throw new Error("no trace data");
  return spans;
}

export function toolSpans(spans, tool) {
  return spans.filter((span) => span.name === `${TOOL_PREFIX}${tool}`).sort((a, b) => a.startTime - b.startTime);
}

export function spanInput(span) {
  const raw = span.attributes?.["input.value"];
  if (typeof raw !== "string") return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function readPaths(spans) {
  return toolSpans(spans, "read")
    .map((span) => spanInput(span).path)
    .filter((path) => typeof path === "string");
}

export function shellCommands(spans) {
  return toolSpans(spans, "shell")
    .map((span) => spanInput(span).command)
    .filter((command) => typeof command === "string");
}

// The model reaches file content through the read tool or through shell
// commands. Both put the bytes in context, so both count as access.
export function accessedPaths(spans) {
  const tokens = shellCommands(spans)
    .join("\n")
    .split(/[\s;&|()<>'"]+/)
    .filter(Boolean);
  return [...readPaths(spans), ...tokens];
}

export function questionFailure(spans) {
  const failed = toolSpans(spans, "question").find(
    (span) => span.statusCode === 2 || typeof span.statusMessage === "string",
  );
  return failed === undefined ? { failed: false } : { failed: true, message: failed.statusMessage };
}
