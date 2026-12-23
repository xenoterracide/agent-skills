// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// Ports the prose filter from the retired scripts/eval-output.ts. The
// provider output carries no tool markers, but the rules stay: an
// assertion must not match text the model quoted as code.

// eslint-disable-next-line no-control-regex -- ANSI escapes are control characters by definition.
const ANSI = /\x1b\[[0-9;]*m/g;
const FENCE = /^(`{3,})/;
const CODE_LINE = /^(?: {4}|\t)/;
const INLINE_CODE = /`+[^`]*`+/g;
const TOOL_LINE = /^[$→⚙✱←✓✗]/;

export function stripAnsi(text) {
  return text.replace(ANSI, "");
}

function fenceTicks(line) {
  return FENCE.exec(line)?.[1];
}

function proseLine(line) {
  const trimmed = line.trim();

  if (CODE_LINE.test(line) || trimmed.length === 0 || TOOL_LINE.test(trimmed)) return undefined;

  return trimmed.replace(INLINE_CODE, "").replace(/\s+/g, " ").trim();
}

export function detectProse(output) {
  let fence = "";
  const lines = [];

  for (const line of stripAnsi(output).split(/\r?\n/)) {
    const marker = fenceTicks(line.trim());

    if (marker !== undefined) {
      if (fence === "") fence = marker;
      else if (marker.length >= fence.length) fence = "";
      continue;
    }
    if (fence !== "") continue;

    const prose = proseLine(line);
    if (prose !== undefined && prose.length > 0) lines.push(prose);
  }

  return lines.join("\n");
}
