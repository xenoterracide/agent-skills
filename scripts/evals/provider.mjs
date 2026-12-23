// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

// The Promptfoo custom provider for skill evals. Promptfoo's bundled
// opencode:sdk provider still speaks the removed v1 root API, so every
// skill config points here instead. One call runs one isolated turn
// against the OpenCode 2 /api protocol: a fresh wrapper server with
// this call's traceparent, a session in the test's workspace directory,
// one queued prompt, an idle poll, and the parsed messages back as the
// provider response.

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { join } from "node:path";

const repoRoot = join(import.meta.dirname, "..", "..");
const wrapperPath = join(repoRoot, "scripts", "evals", "bin", "opencode");
const bannerPattern = /server listening on (http:\/\/\S+)/;

export function parseTurn(entries) {
  const skillCalls = [];
  const texts = [];
  let error;
  let promptTokens = 0;
  let completionTokens = 0;
  let cost = 0;
  let sawTokens = false;
  for (const entry of entries) {
    if (entry?.type === "assistant") {
      for (const part of entry.content ?? []) {
        if (part.type === "text") texts.push(part.text);
        if (part.type === "tool" && part.name === "skill") {
          skillCalls.push({
            name: part.state?.input?.id,
            is_error: part.state?.status === "error",
          });
        }
      }
      if (typeof entry.cost === "number") cost += entry.cost;
      if (entry.tokens) {
        sawTokens = true;
        promptTokens += entry.tokens.input ?? 0;
        completionTokens += entry.tokens.output ?? 0;
      }
    }
    if (entry?.type === "idle" && entry.outcome === "failed" && error === undefined) {
      error = entry.error ? `${entry.error.type}: ${entry.error.message}` : "turn failed";
    }
  }
  return {
    output: texts.join(""),
    skillCalls,
    error,
    tokenUsage: sawTokens
      ? { total: promptTokens + completionTokens, prompt: promptTokens, completion: completionTokens }
      : undefined,
    cost,
  };
}

export async function pollUntil(attempt, { intervalMs = 1500, deadlineMs, signal } = {}) {
  const deadline = Date.now() + deadlineMs;
  for (;;) {
    const value = await attempt();
    if (value !== undefined && value !== false) return value;
    if (signal?.aborted) throw new Error(`aborted: ${String(signal.reason)}`);
    if (Date.now() >= deadline) throw new Error(`poll timed out after ${deadlineMs}ms`);
    await sleep(intervalMs, signal);
  }
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      resolve();
    }
    signal?.addEventListener("abort", onAbort);
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function makeApi(base, password) {
  const auth = "Basic " + Buffer.from(`opencode:${password}`).toString("base64");
  async function call(path, init = {}) {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { authorization: auth, ...(init.body ? { "content-type": "application/json" } : {}) },
    });
    if (!res.ok) throw new Error(`${path} failed: HTTP ${res.status}`);
    return res.status === 204 ? null : res.json().catch(() => null);
  }
  return {
    get: (path) => call(path),
    post: (path, body) => call(path, { method: "POST", body: JSON.stringify(body) }),
    del: (path) => call(path, { method: "DELETE" }),
  };
}

function startServer({ providerID, traceparent, signal }) {
  return new Promise((resolve, reject) => {
    freePort().then((port) => {
      const password = randomBytes(24).toString("hex");
      const env = { ...process.env, EVAL_PROVIDER_ID: providerID, OPENCODE_SERVER_PASSWORD: password };
      if (traceparent) env.OPENCODE_TRACEPARENT = traceparent;
      const child = spawn(wrapperPath, ["serve", "--hostname=127.0.0.1", `--port=${port}`], {
        env,
        stdio: ["ignore", "pipe", "inherit"],
      });
      let buffer = "";
      let bannered = false;
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`opencode server did not listen on port ${port}`));
      }, 30_000);
      const onAbort = () => {
        clearTimeout(timer);
        child.kill("SIGKILL");
        reject(new Error(`aborted: ${String(signal.reason)}`));
      };
      if (signal) {
        if (signal.aborted) return onAbort();
        signal.addEventListener("abort", onAbort, { once: true });
      }
      child.on("error", (error) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(error);
      });
      child.stdout.on("data", (chunk) => {
        if (bannered) return;
        buffer += chunk;
        const match = bannerPattern.exec(buffer);
        if (match) {
          bannered = true;
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
          resolve({ child, api: makeApi(match[1], password) });
        }
      });
    }, reject);
  });
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    const timer = setTimeout(() => child.kill("SIGKILL"), 15_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

async function modelReady(api, providerID, model) {
  const models = (await api.get("/api/model"))?.data ?? [];
  return models.some((entry) => entry?.providerID === providerID && entry?.modelID === model);
}

async function createSession(api, { directory, providerID, model }) {
  const body = await api.post("/api/session", {
    location: { directory },
    model: { id: model, providerID },
  });
  const sessionID = body?.data?.id;
  if (sessionID === undefined) throw new Error("session create returned no id");
  return sessionID;
}

async function sendPrompt(api, sessionID, text) {
  const body = await api.post(`/api/session/${sessionID}/prompt`, { text, delivery: "queue" });
  if (body?.data?.id === undefined) throw new Error("prompt returned no message id");
}

async function sessionIdle(api, sessionID) {
  return (await api.get("/api/session/active"))?.data?.[sessionID] === undefined;
}

async function fetchMessages(api, sessionID) {
  const messages = (await api.get(`/api/session/${sessionID}/message?order=asc&limit=200`))?.data ?? [];
  // The API caps the limit at 200. A single eval turn stays far below
  // that; hitting the cap means the tail was dropped, so fail closed
  // rather than grade a truncated turn.
  if (messages.length === 200) throw new Error("message list hit the 200 cap; page it");
  return messages;
}

export class OpenCodeEvalProvider {
  constructor(options) {
    this.options = options ?? {};
    this.config = this.options.config ?? {};
  }

  id() {
    return this.options.id ?? "opencode";
  }

  async callApi(prompt, context, options) {
    const providerID = this.config.provider_id ?? "opencode-go";
    const model = this.config.model ?? "deepseek-v4.1-flash";
    const workingDir = context?.test?.options?.working_dir;
    if (workingDir === undefined) {
      return { error: "no working_dir on the test: the workspace extension hook must run first" };
    }
    const signal = options?.abortSignal;
    let server;
    let sessionID;
    try {
      server = await startServer({ providerID, traceparent: context?.traceparent, signal });
      await pollUntil(() => modelReady(server.api, providerID, model), { deadlineMs: 60_000, signal });
      sessionID = await createSession(server.api, { directory: workingDir, providerID, model });
      await sendPrompt(server.api, sessionID, prompt);
      await pollUntil(() => sessionIdle(server.api, sessionID), {
        deadlineMs: this.config.timeoutMs ?? 360_000,
        signal,
      });
      const turn = parseTurn(await fetchMessages(server.api, sessionID));
      const response = {
        output: turn.output,
        metadata: { skillCalls: turn.skillCalls },
        tokenUsage: turn.tokenUsage,
        cost: turn.cost,
      };
      if (turn.error !== undefined) response.error = turn.error;
      return response;
    } catch (error) {
      return { error: String(error?.message ?? error) };
    } finally {
      if (server !== undefined) {
        if (sessionID !== undefined) await server.api.del(`/api/session/${sessionID}`).catch(() => {});
        await stopServer(server.child);
      }
    }
  }
}

export default OpenCodeEvalProvider;
