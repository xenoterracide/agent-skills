// SPDX-FileCopyrightText: 2026 Caleb Cushing
//
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import plugin, {
  BOOTSTRAP_MARKER,
  DEFAULT_SKILLS_DIRECTORY,
  PRELOADED_SKILL_IDS,
  REVIEW_COMMAND_FILE,
  appendCommandArguments,
  buildAliasBlock,
  buildInstallOffer,
  buildPreloadedSkillsBlock,
  classifyAliases,
  curatedFingerprint,
  dismissalKey,
  isJavaProject,
  loadPreloadedSkills,
  offerFingerprint,
  parseGitAliasOutput,
  parseSkillFile,
  readGitAliases,
  registerReviewCommand,
  registerSessionInit,
} from "../index.js";

const EXPECTED_CURATED_ALIASES = [
  ["sync", "fetch --all --prune --quiet"],
  ["sp", "status --porcelain=v1 --branch"],
  ["last", "log -1 --oneline"],
  ["lg", "log --oneline --decorate"],
  ["ds", "diff --stat"],
  ["dc", "diff --check"],
  ["c", "!git add -A && git commit --quiet -F -"],
  ["p", "push --quiet"],
  ["pl", "pull --quiet --ff-only"],
  ["bd", "branch -D --quiet"],
  ["bc", "branch --show-current"],
  ["nb", "switch --quiet -c"],
  ["wtl", "worktree list"],
  ["wta", "worktree add --quiet"],
  ["wtr", "worktree remove"],
  ["wtp", "worktree prune"],
  ["mainwt", '!git -C "$(git rev-parse --git-common-dir)/.." rev-parse --show-toplevel'],
];
const EXPECTED_CURATED_NAMES = EXPECTED_CURATED_ALIASES.map(([name]) => name);
const EXPECTED_CURATED_VALUES = Object.fromEntries(EXPECTED_CURATED_ALIASES);

function createContext({
  options = {},
  existingSkills = [],
  existingMcp = {},
  gitAliasRunner = () => ({ status: 1, stdout: "" }),
  gitAliasWriter,
  storage = new Map(),
  parentID,
  rejectSkillIDs = [],
  commandTransformThrows = false,
  location,
  sessionCompact,
  omitSessionCompact = false,
  deferSkillTransform = false,
  skillList,
  omitSkillList = false,
} = {}) {
  const skills = [...existingSkills];
  const mcp = new Map(Object.entries(existingMcp));
  const tools = [];
  const commands = [];
  const prompts = [];
  const storageReads = [];
  const compactCalls = [];
  const pendingSkillTransforms = [];
  let contextHook;
  let skillListCalls = 0;
  let skillTransformCalls = 0;
  let mcpTransformCalls = 0;

  const applySkillTransform = (callback) => {
    callback({
      list: () => skills,
      get: (id) => skills.find((skill) => skill.id === id),
      add: (skill) => {
        if (rejectSkillIDs.includes(skill.id)) throw new Error(`rejected ${skill.id}`);
        skills.push(skill);
      },
      update: () => {},
      remove: () => {},
    });
  };

  const ctx = {
    options: {
      ...options,
      gitAliases: {
        ...options.gitAliases,
        runner: gitAliasRunner,
        writer: gitAliasWriter ?? options.gitAliases?.writer,
      },
    },
    location,
    skill: {
      ...(omitSkillList
        ? {}
        : {
            async list() {
              skillListCalls += 1;
              while (pendingSkillTransforms.length > 0) applySkillTransform(pendingSkillTransforms.shift());
              if (skillList) return skillList(skills);
              return { location: { directory: "/tmp" }, data: skills };
            },
          }),
      async transform(callback) {
        skillTransformCalls += 1;
        if (deferSkillTransform) pendingSkillTransforms.push(callback);
        else applySkillTransform(callback);
        return { dispose: async () => {} };
      },
    },
    mcp: {
      async transform(callback) {
        mcpTransformCalls += 1;
        callback({
          list: () => [...mcp.entries()],
          get: (name) => mcp.get(name),
          set: (name, value) => mcp.set(name, value),
          update: () => {},
          remove: () => {},
        });
        return { dispose: async () => {} };
      },
    },
    command: {
      async transform(callback) {
        if (commandTransformThrows) throw new Error("command transform failed");
        callback({
          list: () => commands,
          get: (name) => commands.find((command) => command.name === name),
          add: (definition) => commands.push(definition),
        });
        return { dispose: async () => {} };
      },
    },
    session: {
      async hook(name, handler) {
        assert.equal(name, "context");
        contextHook = handler;
        return { dispose: async () => {} };
      },
      async get({ sessionID }) {
        return { id: sessionID, parentID };
      },
      async prompt(input) {
        prompts.push(input);
        return undefined;
      },
      compact: omitSessionCompact
        ? undefined
        : async (input) => {
            compactCalls.push(input);
            if (sessionCompact) return sessionCompact(input);
            return { status: "queued" };
          },
    },
    tool: {
      async transform(callback) {
        callback({
          list: () => tools,
          get: (id) => tools.find((tool) => tool.name === id || tool.id === id),
          add: (tool) => tools.push(tool),
          update: () => {},
          remove: () => {},
        });
        return { dispose: async () => {} };
      },
      async list() {
        return tools;
      },
      async get(id) {
        return tools.find((tool) => tool.name === id || tool.id === id);
      },
    },
    storage: {
      async get(key) {
        storageReads.push(key);
        return storage.get(key);
      },
      async set(key, value) {
        storage.set(key, value);
      },
      async remove(key) {
        storage.delete(key);
      },
    },
  };

  return {
    ctx,
    skills,
    mcp,
    tools,
    commands,
    prompts,
    storage,
    storageReads,
    compactCalls,
    getContextHook: () => contextHook,
    getTool: (id) => tools.find((tool) => tool.name === id || tool.id === id),
    getCommand: (name) => commands.find((command) => command.name === name),
    getSkillListCalls: () => skillListCalls,
    getSkillTransformCalls: () => skillTransformCalls,
    getMcpTransformCalls: () => mcpTransformCalls,
  };
}

function createGitAliasWriter(response = { status: 0, stdout: "" }) {
  const calls = [];
  return {
    calls,
    writer: (args) => {
      calls.push(args);
      return response;
    },
  };
}

async function setupInstallTool({ gitAliasRunner, writer, options = {} } = {}) {
  const harness = createContext({ gitAliasRunner, gitAliasWriter: writer, options });
  await plugin.setup(harness.ctx);
  const tool = harness.getTool("install_git_aliases");
  assert.ok(tool, "install_git_aliases tool is registered");
  return { ...harness, tool };
}

function createProjectDirectory(files = []) {
  const directory = mkdtempSync(join(tmpdir(), "agent-skills-project-"));
  for (const file of files) writeFileSync(join(directory, file), "");
  return directory;
}

function skillBody(id) {
  const path = join(DEFAULT_SKILLS_DIRECTORY, id, "SKILL.md");
  return parseSkillFile(path, readFileSync(path, "utf8")).content.trim();
}

test("registers every bundled skill", async () => {
  const { ctx, skills } = createContext();
  await plugin.setup(ctx);

  const expected = readdirSync(DEFAULT_SKILLS_DIRECTORY, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();

  assert.deepEqual(skills.map((skill) => skill.id).sort(), expected);
  for (const skill of skills) {
    assert.equal(skill.path.endsWith("SKILL.md"), true);
    assert.equal(skill.content.startsWith("---"), false);
    assert.ok(skill.name);
    assert.ok(skill.description);
  }
});

test("does not overwrite an existing skill ID", async () => {
  const existing = {
    id: "using-xenoterracide-agent-skills",
    name: "Custom",
    description: "Custom description",
    path: "/custom/SKILL.md",
    content: "custom",
  };
  const { ctx, skills } = createContext({ existingSkills: [existing] });
  await plugin.setup(ctx);

  const sessionInit = skills.find((skill) => skill.id === "using-xenoterracide-agent-skills");
  assert.equal(sessionInit, existing);
});

test("preloads effective skill content when an existing skill ID wins", async () => {
  const existing = {
    id: "using-xenoterracide-agent-skills",
    name: "Custom",
    description: "Custom description",
    path: "/custom/SKILL.md",
    content: "CUSTOM USING BODY",
  };
  const { ctx, getContextHook } = createContext({ existingSkills: [existing] });
  await plugin.setup(ctx);

  const event = { sessionID: "ses_1", messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }] };
  await getContextHook()(event);

  const bootstrap = event.messages[0].content[0].text;
  assert.ok(bootstrap.includes("CUSTOM USING BODY"));
  assert.equal(bootstrap.includes(skillBody("using-xenoterracide-agent-skills")), false);
  assert.ok(bootstrap.includes(skillBody("hemingway")));
});

test("skips a malformed skill and registers the rest", async () => {
  const directory = mkdtempSync(join(tmpdir(), "agent-skills-test-"));
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    mkdirSync(join(directory, "good"));
    writeFileSync(join(directory, "good", "SKILL.md"), "---\nname: good\ndescription: Good skill\n---\nBody\n");
    mkdirSync(join(directory, "bad"));
    writeFileSync(join(directory, "bad", "SKILL.md"), "no frontmatter\n");

    const { ctx, skills } = createContext();
    const { registerSkills } = await import("../index.js");
    await registerSkills(ctx, directory);

    assert.deepEqual(
      skills.map((skill) => skill.id),
      ["good"],
    );
  } finally {
    console.warn = originalWarn;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("skips a skill rejected by OpenCode and registers the rest", async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const { ctx, skills } = createContext({ rejectSkillIDs: ["using-xenoterracide-agent-skills"] });
    await plugin.setup(ctx);

    assert.equal(
      skills.some((skill) => skill.id === "using-xenoterracide-agent-skills"),
      false,
    );
    assert.equal(
      skills.some((skill) => skill.id === "testing"),
      true,
    );
  } finally {
    console.warn = originalWarn;
  }
});

test("skips a skill without a name", async () => {
  const directory = mkdtempSync(join(tmpdir(), "agent-skills-test-"));
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    mkdirSync(join(directory, "good"));
    writeFileSync(join(directory, "good", "SKILL.md"), "---\nname: good\ndescription: Good skill\n---\nBody\n");
    mkdirSync(join(directory, "nameless"));
    writeFileSync(join(directory, "nameless", "SKILL.md"), "---\ndescription: No name\n---\nBody\n");

    const { ctx, skills } = createContext();
    const { registerSkills } = await import("../index.js");
    await registerSkills(ctx, directory);

    assert.deepEqual(
      skills.map((skill) => skill.id),
      ["good"],
    );
  } finally {
    console.warn = originalWarn;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("setup resolves when V2 domains are missing", async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    await assert.doesNotReject(() => plugin.setup({}));
  } finally {
    console.warn = originalWarn;
  }
});

test("compact_session queues compaction for the current session", async () => {
  const { ctx, getTool, compactCalls } = createContext();
  await plugin.setup(ctx);
  const tool = getTool("compact_session");

  assert.ok(tool);
  assert.deepEqual(tool.input, {
    type: "object",
    properties: {},
    additionalProperties: false,
  });
  const result = await tool.execute({}, { sessionID: "ses_1" });

  assert.deepEqual(compactCalls, [{ sessionID: "ses_1" }]);
  assert.match(result.content, /compaction queued/i);
});

test("compact_session reports a failure without crashing the plugin", async () => {
  const { ctx, getTool } = createContext({
    sessionCompact: async () => {
      throw new Error("compaction failed");
    },
  });
  await plugin.setup(ctx);
  const tool = getTool("compact_session");

  await assert.rejects(() => tool.execute({}, { sessionID: "ses_1" }), /compaction failed/);
  assert.ok(getTool("install_git_aliases"));
});

test("compact_session requires a session context", async () => {
  const { ctx, getTool } = createContext();
  await plugin.setup(ctx);
  const tool = getTool("compact_session");

  await assert.rejects(() => tool.execute({}, {}), /session ID is required/);
  assert.ok(getTool("install_git_aliases"));
});

test("compact_session reports when compaction is unavailable", async () => {
  const { ctx, getTool } = createContext({ omitSessionCompact: true });
  await plugin.setup(ctx);
  const tool = getTool("compact_session");

  await assert.rejects(() => tool.execute({}, { sessionID: "ses_1" }), /compaction is unavailable/);
  assert.ok(getTool("install_git_aliases"));
});

test("registers javadocs when the location is unavailable", async () => {
  const { ctx, mcp } = createContext();
  await plugin.setup(ctx);

  assert.deepEqual(mcp.get("javadocs"), {
    type: "remote",
    url: "https://www.javadocs.dev/mcp",
  });
});

test("does not overwrite an existing javadocs entry", async () => {
  const existing = { type: "remote", url: "https://custom.example/mcp", disabled: true };
  const { ctx, mcp } = createContext({ existingMcp: { javadocs: existing } });
  await plugin.setup(ctx);

  assert.equal(mcp.get("javadocs"), existing);
});

test("skips MCP registration when javadocs is false", async () => {
  const { ctx, mcp, getMcpTransformCalls } = createContext({ options: { javadocs: false } });
  await plugin.setup(ctx);

  assert.equal(mcp.has("javadocs"), false);
  assert.equal(getMcpTransformCalls(), 0);
});

test("registers javadocs in an auto-detected Java project", async () => {
  const directory = createProjectDirectory(["pom.xml"]);
  try {
    const { ctx, mcp } = createContext({ location: { directory } });
    await plugin.setup(ctx);

    assert.deepEqual(mcp.get("javadocs"), {
      type: "remote",
      url: "https://www.javadocs.dev/mcp",
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("does not register javadocs outside a Java project", async () => {
  const directory = createProjectDirectory();
  try {
    const { ctx, mcp } = createContext({ location: { directory } });
    await plugin.setup(ctx);

    assert.equal(mcp.has("javadocs"), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("registers javadocs everywhere when javadocs is true", async () => {
  const directory = createProjectDirectory();
  try {
    const { ctx, mcp } = createContext({
      options: { javadocs: true },
      location: { directory },
    });
    await plugin.setup(ctx);

    assert.deepEqual(mcp.get("javadocs"), {
      type: "remote",
      url: "https://www.javadocs.dev/mcp",
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("registers the review command", async () => {
  const { ctx, commands, getCommand } = createContext();
  await plugin.setup(ctx);

  const review = getCommand("review");
  assert.ok(review, "review command is registered");
  assert.equal(commands.filter((command) => command.name === "review").length, 1);
  assert.equal(
    review.description,
    "review changes against the repo's standards [commit|branch|pr], defaults to uncommitted",
  );
});

test("review execute submits the template with session and delivery", async () => {
  const { ctx, getCommand, prompts } = createContext();
  await plugin.setup(ctx);
  const delivery = { queue: "shared" };

  await getCommand("review").execute({
    sessionID: "ses_1",
    prompt: { text: "abc123", agent: "build" },
    delivery,
  });

  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].sessionID, "ses_1");
  assert.equal(prompts[0].delivery, delivery);
  assert.equal(prompts[0].agent, "build");
  const template = readFileSync(REVIEW_COMMAND_FILE, "utf8");
  assert.equal(prompts[0].text.includes(template.split("\n")[0]), true);
  assert.equal(prompts[0].text.includes("abc123"), true);
  assert.equal(prompts[0].text.includes("$ARGUMENTS"), false);
});

test("appendCommandArguments replaces the placeholder", () => {
  assert.equal(appendCommandArguments("Review $ARGUMENTS now.", " hash "), "Review hash now.");
});

test("appendCommandArguments appends when no placeholder exists", () => {
  assert.equal(appendCommandArguments("Review.", "hash"), "Review.\n\nhash");
});

test("appendCommandArguments drops an empty argument", () => {
  assert.equal(appendCommandArguments("Review $ARGUMENTS.", ""), "Review .");
  assert.equal(appendCommandArguments("Review.", ""), "Review.");
});

test("review: false disables the override", async () => {
  const { ctx, getCommand } = createContext({ options: { review: false } });
  await plugin.setup(ctx);

  assert.equal(getCommand("review"), undefined);
});

test("a missing command domain does not throw", async () => {
  const { ctx } = createContext();

  await assert.doesNotReject(() => plugin.setup({ ...ctx, command: undefined }));
});

test("an unreadable template warns and skips registration", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const { ctx, commands } = createContext();
    await registerReviewCommand(ctx, new URL("file:///nonexistent/review.txt"));

    assert.deepEqual(commands, []);
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
  }
});

test("a failing command transform warns and does not reject setup", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const { ctx } = createContext({ commandTransformThrows: true });

    await assert.doesNotReject(() => plugin.setup(ctx));
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
  }
});

test("the template mandates the skills and keeps the arguments hook", () => {
  const template = readFileSync(REVIEW_COMMAND_FILE, "utf8");
  const argumentsHooks = template.match(/\$ARGUMENTS/g) ?? [];

  assert.equal(template.includes("code-review"), true);
  assert.equal(template.includes("github"), true);
  assert.equal(template.includes("hemingway"), true);
  assert.equal(argumentsHooks.length, 1);
  assert.equal(template.includes("zealot"), false);
  assert.equal(template.includes("Post nothing to GitHub."), false);
  assert.equal(template.includes("inline comments"), true);
  assert.equal(template.includes("Report non-PR reviews in chat."), true);
  assert.equal(template.includes("Never approve."), true);
  assert.equal(
    template.includes("Files `git status --short` marks untracked never appear in a diff. Read each one in full."),
    true,
  );
});

test("isJavaProject recognizes build files and wrappers", () => {
  const gradle = createProjectDirectory(["build.gradle.kts"]);
  const wrapper = createProjectDirectory(["gradlew"]);
  const plain = createProjectDirectory();
  try {
    assert.equal(isJavaProject(gradle), true);
    assert.equal(isJavaProject(wrapper), true);
    assert.equal(isJavaProject(plain), false);
    assert.equal(isJavaProject(undefined), false);
  } finally {
    rmSync(gradle, { recursive: true, force: true });
    rmSync(wrapper, { recursive: true, force: true });
    rmSync(plain, { recursive: true, force: true });
  }
});

test("preloads effective skill bodies when skill transforms apply after setup", async () => {
  const { ctx, getContextHook } = createContext({ deferSkillTransform: true });
  await plugin.setup(ctx);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);

  const bootstrap = event.messages[0].content[0].text;
  assert.ok(bootstrap.includes("The following skills are preloaded for this session. Do not invoke them again."));
  for (const id of PRELOADED_SKILL_IDS) {
    assert.ok(bootstrap.includes(`<preloaded_skill id="${id}">`));
    assert.ok(bootstrap.includes(skillBody(id)));
  }
});

test("preloads an existing skill override when skill transforms apply after setup", async () => {
  const existing = {
    id: "hemingway",
    name: "Custom",
    description: "Custom description",
    path: "/custom/SKILL.md",
    content: "CUSTOM HEMINGWAY BODY",
  };
  const { ctx, getContextHook } = createContext({ deferSkillTransform: true, existingSkills: [existing] });
  await plugin.setup(ctx);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);

  const bootstrap = event.messages[0].content[0].text;
  assert.ok(bootstrap.includes("CUSTOM HEMINGWAY BODY"));
  assert.equal(bootstrap.includes(skillBody("hemingway")), false);
  assert.ok(bootstrap.includes(skillBody("using-xenoterracide-agent-skills")));
});

test("omits and warns for a missing registry preloaded skill", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const { ctx, getContextHook } = createContext({
      deferSkillTransform: true,
      skillList: (skills) => ({
        location: { directory: "/tmp" },
        data: skills.filter((skill) => skill.id !== "hemingway"),
      }),
    });
    await plugin.setup(ctx);

    const event = {
      sessionID: "ses_1",
      messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
    };
    await getContextHook()(event);

    const bootstrap = event.messages[0].content[0].text;
    assert.ok(bootstrap.includes('<preloaded_skill id="using-xenoterracide-agent-skills">'));
    assert.equal(bootstrap.includes('<preloaded_skill id="hemingway">'), false);
    assert.equal(bootstrap.includes(skillBody("hemingway")), false);
    assert.ok(warnings.some(([message]) => message.includes("skipping missing preloaded skill: hemingway")));
  } finally {
    console.warn = originalWarn;
  }
});

test("omits and warns for a malformed registry preloaded skill", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const { ctx, getContextHook } = createContext({
      deferSkillTransform: true,
      skillList: (skills) => ({
        location: { directory: "/tmp" },
        data: skills.map((skill) => (skill.id === "hemingway" ? { ...skill, content: "   " } : skill)),
      }),
    });
    await plugin.setup(ctx);

    const event = {
      sessionID: "ses_1",
      messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
    };
    await getContextHook()(event);

    const bootstrap = event.messages[0].content[0].text;
    assert.ok(bootstrap.includes('<preloaded_skill id="using-xenoterracide-agent-skills">'));
    assert.equal(bootstrap.includes('<preloaded_skill id="hemingway">'), false);
    assert.equal(bootstrap.includes(skillBody("hemingway")), false);
    assert.ok(warnings.some(([message]) => message.includes("skipping malformed preloaded skill: hemingway")));
  } finally {
    console.warn = originalWarn;
  }
});

test("falls back to bundled preloaded skills when skill listing is unavailable", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const { ctx, getContextHook } = createContext({ omitSkillList: true });
    await plugin.setup(ctx);

    const event = {
      sessionID: "ses_1",
      messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
    };
    await getContextHook()(event);

    const bootstrap = event.messages[0].content[0].text;
    for (const id of PRELOADED_SKILL_IDS) {
      assert.ok(bootstrap.includes(`<preloaded_skill id="${id}">`));
      assert.ok(bootstrap.includes(skillBody(id)));
    }
    assert.ok(warnings.some(([message]) => message.includes("skill list unavailable")));
  } finally {
    console.warn = originalWarn;
  }
});

test("falls back to bundled preloaded skills when skill listing fails", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const { ctx, getContextHook } = createContext({
      skillList: () => {
        throw new Error("list failed");
      },
    });
    await plugin.setup(ctx);

    const event = {
      sessionID: "ses_1",
      messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
    };
    await getContextHook()(event);

    const bootstrap = event.messages[0].content[0].text;
    for (const id of PRELOADED_SKILL_IDS) {
      assert.ok(bootstrap.includes(`<preloaded_skill id="${id}">`));
      assert.ok(bootstrap.includes(skillBody(id)));
    }
    assert.ok(warnings.some(([message]) => message.includes("failed to list effective skills")));
  } finally {
    console.warn = originalWarn;
  }
});

test("falls back to bundled preloaded skills for an unrecognized skill list response", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const { ctx, getContextHook } = createContext({ skillList: () => ({ data: "unexpected" }) });
    await plugin.setup(ctx);

    const event = {
      sessionID: "ses_1",
      messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
    };
    await getContextHook()(event);

    const bootstrap = event.messages[0].content[0].text;
    for (const id of PRELOADED_SKILL_IDS) {
      assert.ok(bootstrap.includes(`<preloaded_skill id="${id}">`));
      assert.ok(bootstrap.includes(skillBody(id)));
    }
    assert.ok(warnings.some(([message]) => message.includes("unrecognized skill list response")));
  } finally {
    console.warn = originalWarn;
  }
});

test("preloads core skill bodies once in the bootstrap", async () => {
  const { ctx, getContextHook } = createContext();
  await plugin.setup(ctx);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);
  await getContextHook()(event);

  const text = event.messages[0].content[0].text;
  assert.ok(text.includes("The following skills are preloaded for this session. Do not invoke them again."));
  for (const id of PRELOADED_SKILL_IDS) {
    assert.ok(text.includes(`<preloaded_skill id="${id}">`));
    assert.ok(text.includes(skillBody(id)));
  }
  assert.equal(text.includes("At the start of this session, before taking any other action, invoke"), false);
  assert.equal(text.includes("Invoke this skill before you write or edit prose or code"), false);
  assert.ok(text.includes("Apply this skill before you write or edit prose or code"));
  assert.equal(
    event.messages[0].content.filter((part) =>
      part.text.includes("xenoterracide-agent-skills/using-xenoterracide-agent-skills"),
    ).length,
    1,
  );
});

test("skips the bootstrap for child sessions", async () => {
  const { ctx, getContextHook } = createContext({ parentID: "ses_parent" });
  await plugin.setup(ctx);

  const event = { sessionID: "ses_child", messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }] };
  await getContextHook()(event);

  assert.equal(event.messages[0].content[0].text, "hello");
});

test("skips the bootstrap when the marker already exists", async () => {
  const { ctx, getContextHook } = createContext();
  await plugin.setup(ctx);

  const text = "prefix xenoterracide-agent-skills/using-xenoterracide-agent-skills suffix";
  const event = { sessionID: "ses_1", messages: [{ role: "user", content: [{ type: "text", text }] }] };
  await getContextHook()(event);

  assert.equal(event.messages[0].content.length, 1);
  assert.equal(event.messages[0].content[0].text, text);
  assert.equal(event.messages[0].content[0].text.includes("<preloaded_skill"), false);
});

test("reloads preloaded skills after a compaction checkpoint", async () => {
  const { ctx, getContextHook } = createContext();
  await plugin.setup(ctx);
  const checkpoint = [
    "<conversation-checkpoint>",
    "The following is a summary and serialized record of earlier conversation.",
    "",
    `<summary>Earlier bootstrap: ${BOOTSTRAP_MARKER}</summary>`,
    "</conversation-checkpoint>",
  ].join("\n");
  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: checkpoint }] }],
  };

  await getContextHook()(event);

  const parts = event.messages[0].content;
  assert.equal(parts.length, 2);
  const bootstrap = parts[0].text;
  assert.ok(bootstrap.includes("The following skills are preloaded for this session. Do not invoke them again."));
  for (const id of PRELOADED_SKILL_IDS) {
    assert.ok(bootstrap.includes(`<preloaded_skill id="${id}">`));
    assert.ok(bootstrap.includes(skillBody(id)));
  }
  assert.equal(parts[1].text, checkpoint);
});

test("does not duplicate the bootstrap on a checkpoint event", async () => {
  const { ctx, getContextHook } = createContext();
  await plugin.setup(ctx);
  const checkpoint = `<conversation-checkpoint>\n<summary>${BOOTSTRAP_MARKER}</summary>\n</conversation-checkpoint>`;
  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: checkpoint }] }],
  };

  await getContextHook()(event);
  await getContextHook()(event);

  assert.equal(event.messages[0].content.length, 2);
  assert.equal(event.messages[0].content.filter((part) => part.text.includes("<EXTREMELY_IMPORTANT>")).length, 1);
});

test("skips the bootstrap after compaction for child sessions", async () => {
  const { ctx, getContextHook } = createContext({ parentID: "ses_parent" });
  await plugin.setup(ctx);
  const checkpoint = `<conversation-checkpoint>\n<summary>${BOOTSTRAP_MARKER}</summary>\n</conversation-checkpoint>`;
  const event = {
    sessionID: "ses_child",
    messages: [{ role: "user", content: [{ type: "text", text: checkpoint }] }],
  };

  await getContextHook()(event);

  assert.equal(event.messages[0].content.length, 1);
  assert.equal(event.messages[0].content[0].text, checkpoint);
});

test("does not look up the session when the marker already exists", async () => {
  const { ctx, getContextHook } = createContext();
  let lookups = 0;
  ctx.session.get = async () => {
    lookups += 1;
    return { id: "ses_1" };
  };
  await plugin.setup(ctx);

  const text = "prefix xenoterracide-agent-skills/using-xenoterracide-agent-skills suffix";
  const event = { sessionID: "ses_1", messages: [{ role: "user", content: [{ type: "text", text }] }] };
  await getContextHook()(event);

  assert.equal(lookups, 0);
  assert.equal(event.messages[0].content[0].text.includes("<preloaded_skill"), false);
});

test("preserves string user content when injecting the bootstrap", async () => {
  const { ctx, getContextHook } = createContext();
  await plugin.setup(ctx);

  const event = { sessionID: "ses_1", messages: [{ role: "user", content: "hello" }] };
  await getContextHook()(event);

  assert.equal(event.messages[0].content.length, 2);
  assert.equal(
    event.messages[0].content[0].text.includes("xenoterracide-agent-skills/using-xenoterracide-agent-skills"),
    true,
  );
  assert.equal(event.messages[0].content[1].text, "hello");
});

test("does not read git aliases or register the session hook when sessionInit is false", async () => {
  let runs = 0;
  const gitAliasRunner = () => {
    runs += 1;
    return { status: 0, stdout: "alias.sp\nstatus --porcelain=v1 --branch\0" };
  };
  const { ctx, getContextHook, getSkillListCalls } = createContext({
    options: { sessionInit: false },
    gitAliasRunner,
  });
  await plugin.setup(ctx);

  assert.equal(runs, 0);
  assert.equal(getContextHook(), undefined);
  assert.equal(getSkillListCalls(), 0);
});

test("formats parsed git aliases for injection", () => {
  const stdout = "alias.sp\nstatus --porcelain=v1 --branch\0alias.bc\nbranch --show-current\0";
  const block = buildAliasBlock(parseGitAliasOutput(stdout));

  assert.match(block, /^Git aliases:/);
  assert.ok(block.includes("alias.sp status --porcelain=v1 --branch"));
  assert.ok(block.includes("alias.bc branch --show-current"));
  assert.ok(block.indexOf("alias.bc") < block.indexOf("alias.sp"));
});

test("adds an imperative to the injected alias block", () => {
  const stdout = "alias.sp\nstatus --porcelain=v1 --branch\0";
  const block = buildAliasBlock(parseGitAliasOutput(stdout));
  assert.match(block, /Use these aliases for every matching git command\. Do not expand them\./);
});

test("keeps injected blocks inside the importance wrapper", async () => {
  const gitAliasRunner = () => ({ status: 0, stdout: "alias.sp\nstatus --porcelain=v1 --branch\0" });
  const { ctx, getContextHook } = createContext({ gitAliasRunner });
  await plugin.setup(ctx);
  const event = { sessionID: "ses_1", messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }] };
  await getContextHook()(event);

  const bootstrap = event.messages[0].content[0].text;
  const open = bootstrap.indexOf("<EXTREMELY_IMPORTANT>");
  const preloaded = bootstrap.indexOf('<preloaded_skill id="using-xenoterracide-agent-skills">');
  const aliases = bootstrap.indexOf("\nGit aliases:\n");
  const offer = bootstrap.indexOf("Install git aliases:");
  const close = bootstrap.indexOf("</EXTREMELY_IMPORTANT>");
  assert.ok(open > -1);
  assert.ok(open < preloaded);
  assert.ok(preloaded < aliases);
  assert.ok(aliases < close);
  assert.ok(offer > open);
  assert.ok(offer < close);
  assert.ok(bootstrap.indexOf("Use these aliases for every matching git command.") < close);
});

test("loads only readable preloaded skills and warns on bad files", () => {
  const directory = mkdtempSync(join(tmpdir(), "agent-skills-preload-"));
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    mkdirSync(join(directory, "using-xenoterracide-agent-skills"));
    writeFileSync(join(directory, "using-xenoterracide-agent-skills", "SKILL.md"), "no frontmatter\n");
    mkdirSync(join(directory, "hemingway"));
    writeFileSync(join(directory, "hemingway", "SKILL.md"), "---\nname: hemingway\ndescription: Style\n---\nBody\n");

    const skills = loadPreloadedSkills(directory);
    assert.deepEqual(
      skills.map((skill) => skill.id),
      ["hemingway"],
    );
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("warns and skips a preloaded skill with an empty body", () => {
  const directory = mkdtempSync(join(tmpdir(), "agent-skills-preload-"));
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    mkdirSync(join(directory, "using-xenoterracide-agent-skills"));
    writeFileSync(
      join(directory, "using-xenoterracide-agent-skills", "SKILL.md"),
      "---\nname: using\ndescription: Empty\n---\n   \n",
    );
    mkdirSync(join(directory, "hemingway"));
    writeFileSync(join(directory, "hemingway", "SKILL.md"), "---\nname: hemingway\ndescription: Style\n---\nBody\n");

    const skills = loadPreloadedSkills(directory);
    assert.deepEqual(
      skills.map((skill) => skill.id),
      ["hemingway"],
    );
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("warns and keeps the rest of the bootstrap when a preloaded skill is missing", async () => {
  const directory = mkdtempSync(join(tmpdir(), "agent-skills-preload-"));
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    mkdirSync(join(directory, "hemingway"));
    writeFileSync(join(directory, "hemingway", "SKILL.md"), "---\nname: hemingway\ndescription: Style\n---\nBody\n");

    const preloaded = buildPreloadedSkillsBlock(loadPreloadedSkills(directory));
    assert.equal(warnings.length, 1);

    const gitAliasRunner = () => ({ status: 0, stdout: "alias.sp\nstatus --porcelain=v1 --branch\0" });
    const { ctx, getContextHook } = createContext({ gitAliasRunner });
    await registerSessionInit(ctx, new Map([["sp", "status --porcelain=v1 --branch"]]), { preloaded });

    const event = {
      sessionID: "ses_1",
      messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
    };
    await getContextHook()(event);

    const bootstrap = event.messages[0].content[0].text;
    assert.ok(bootstrap.includes('<preloaded_skill id="hemingway">'));
    assert.ok(bootstrap.includes("Body"));
    assert.equal(bootstrap.includes('<preloaded_skill id="using-xenoterracide-agent-skills">'), false);
    assert.ok(bootstrap.includes("\nGit aliases:\n"));
    assert.ok(bootstrap.includes("Install git aliases:"));
  } finally {
    console.warn = originalWarn;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("builds an empty preloaded block when no skills load", () => {
  assert.equal(buildPreloadedSkillsBlock([]), "");
});

test("injects git aliases from git config before the first user text", async () => {
  const stdout = "alias.sp\nstatus --porcelain=v1 --branch\0alias.bc\nbranch --show-current\0";
  let runs = 0;
  const gitAliasRunner = (args) => {
    runs += 1;
    assert.deepEqual(args, ["config", "--null", "--get-regexp", "^alias\\."]);
    return { status: 0, stdout };
  };
  const { ctx, getContextHook } = createContext({ gitAliasRunner });
  await plugin.setup(ctx);

  assert.equal(runs, 1);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);

  const bootstrap = event.messages[0].content[0].text;
  assert.ok(bootstrap.includes("\nGit aliases:\n"));
  assert.ok(bootstrap.includes("alias.sp status --porcelain=v1 --branch"));
  assert.ok(bootstrap.indexOf("\nGit aliases:\n") < bootstrap.indexOf("alias.sp"));
  assert.equal(event.messages[0].content[1].text, "hello");
});

test("injects git aliases when no user message exists", async () => {
  const gitAliasRunner = () => ({
    status: 0,
    stdout: "alias.bc\nbranch --show-current\0",
  });
  const { ctx, getContextHook } = createContext({ gitAliasRunner });
  await plugin.setup(ctx);

  const event = { sessionID: "ses_1", messages: [] };
  await getContextHook()(event);

  assert.equal(event.messages.length, 1);
  assert.equal(event.messages[0].role, "user");
  assert.ok(event.messages[0].content[0].text.includes("alias.bc branch --show-current"));
});

test("returns an empty map without warning when git has no aliases", () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    assert.deepEqual(
      readGitAliases(() => ({ status: 1, stdout: "" })),
      new Map(),
    );
    assert.deepEqual(warnings, []);
  } finally {
    console.warn = originalWarn;
  }
});

test("returns undefined and warns when git config fails", () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    assert.equal(
      readGitAliases(() => ({ status: 2, stdout: "", stderr: "fatal" })),
      undefined,
    );
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
  }
});

test("returns undefined and warns when the alias runner throws", () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    assert.equal(
      readGitAliases(() => {
        throw new Error("boom");
      }),
      undefined,
    );
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
  }
});

test("returns undefined and warns on malformed git alias output", () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    assert.equal(
      readGitAliases(() => ({ status: 0, stdout: "alias.sp status\0" })),
      undefined,
    );
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
  }
});

test("parses multi-line alias values without dropping other aliases", () => {
  const aliases = parseGitAliasOutput(
    "alias.multi\necho one\nalias.fake nope\0alias.sp\nstatus --porcelain=v1 --branch\0",
  );

  assert.deepEqual(aliases.get("multi"), "echo one\nalias.fake nope");
  assert.deepEqual(aliases.get("sp"), "status --porcelain=v1 --branch");
});

test("injects no alias block when git has no aliases", async () => {
  const { ctx, getContextHook } = createContext();
  await plugin.setup(ctx);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);

  assert.equal(event.messages[0].content[0].text.includes("Use these aliases for every matching git command."), false);
});

test("warns once and injects no aliases when git config fails", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const gitAliasRunner = () => ({ status: 2, stdout: "", stderr: "fatal" });
    const { ctx, getContextHook } = createContext({ gitAliasRunner });
    await plugin.setup(ctx);

    const event = {
      sessionID: "ses_1",
      messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
    };
    await assert.doesNotReject(() => getContextHook()(event));

    assert.equal(warnings.length, 1);
    assert.equal(
      event.messages[0].content[0].text.includes("Use these aliases for every matching git command."),
      false,
    );
    assert.equal(event.messages[0].content[0].text.includes("Install git aliases:"), false);
  } finally {
    console.warn = originalWarn;
  }
});

test("warns once and injects no offers when the alias runner throws", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const gitAliasRunner = () => {
      throw new Error("boom");
    };
    const { ctx, getContextHook } = createContext({ gitAliasRunner });
    await plugin.setup(ctx);

    const event = {
      sessionID: "ses_1",
      messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
    };
    await assert.doesNotReject(() => getContextHook()(event));

    assert.equal(warnings.length, 1);
    const bootstrap = event.messages[0].content[0].text;
    assert.equal(bootstrap.includes("Use these aliases for every matching git command."), false);
    assert.equal(bootstrap.includes("Install git aliases:"), false);
  } finally {
    console.warn = originalWarn;
  }
});

test("does not inject aliases into child sessions", async () => {
  const gitAliasRunner = () => ({
    status: 0,
    stdout: "alias.sp\nstatus --porcelain=v1 --branch\0",
  });
  const { ctx, getContextHook } = createContext({ gitAliasRunner, parentID: "ses_parent" });
  await plugin.setup(ctx);

  const event = {
    sessionID: "ses_child",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);

  assert.equal(event.messages[0].content[0].text, "hello");
});

test("classifies missing and conflicting curated aliases", () => {
  const { missing, conflicts } = classifyAliases(
    new Map([
      ["bc", "old value"],
      ["extra", "x"],
    ]),
  );

  assert.deepEqual(conflicts, [{ name: "bc", current: "old value", curated: EXPECTED_CURATED_VALUES.bc }]);
  assert.deepEqual(
    missing.map(({ name }) => name),
    EXPECTED_CURATED_NAMES.filter((name) => name !== "bc"),
  );
  for (const alias of missing) {
    assert.equal(alias.value, EXPECTED_CURATED_VALUES[alias.name]);
  }
});

test("builds an install offer listing every missing curated alias", () => {
  const offer = buildInstallOffer(classifyAliases(new Map()));

  assert.match(offer, /^Install git aliases:/);
  assert.match(offer, /^Missing:/m);
  for (const [name, value] of EXPECTED_CURATED_ALIASES) {
    assert.ok(offer.includes(`  ${name} = ${value}`), `offer omits ${name}`);
  }
});

test("builds an install offer showing current and curated values for conflicts", () => {
  const current = new Map(EXPECTED_CURATED_ALIASES);
  current.set("bc", "old branch");
  const offer = buildInstallOffer(classifyAliases(current));

  assert.match(offer, /^Conflicts:/m);
  assert.ok(offer.includes('  bc = current "old branch", curated "branch --show-current"'));
  assert.equal(offer.includes("  sp = "), false);
});

test("install offer explains confirmation, overwrite, and dismissal", () => {
  const offer = buildInstallOffer(classifyAliases(new Map()));

  assert.ok(offer.includes("install_git_aliases"));
  assert.match(offer, /confirm/i);
  assert.match(offer, /separate confirmation/i);
  assert.ok(offer.includes("dismiss: true"));
  assert.ok(offer.includes("confirm: true"));
});

test("setup and context injection never write git config", async () => {
  const { calls, writer } = createGitAliasWriter();
  const { ctx, getContextHook } = createContext({ gitAliasWriter: writer });
  await plugin.setup(ctx);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);

  assert.deepEqual(calls, []);
});

test("gitAliases.offer false injects aliases without an install offer", async () => {
  const gitAliasRunner = () => ({ status: 0, stdout: "alias.sp\nstatus --porcelain=v1 --branch\0" });
  const { ctx, getContextHook } = createContext({
    options: { gitAliases: { offer: false } },
    gitAliasRunner,
  });
  await plugin.setup(ctx);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);

  const bootstrap = event.messages[0].content[0].text;
  assert.ok(bootstrap.includes("alias.sp status --porcelain=v1 --branch"));
  assert.equal(bootstrap.includes("Install git aliases:"), false);
});

test("a stored dismissal suppresses the current install offer", async () => {
  const state = classifyAliases(new Map());
  const storage = new Map([[dismissalKey(state), true]]);
  const { ctx, getContextHook } = createContext({ storage });
  await plugin.setup(ctx);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);

  assert.equal(event.messages[0].content[0].text.includes("Install git aliases:"), false);
});

test("dismissal keys combine the curated and offer fingerprints", () => {
  const state = classifyAliases(new Map());

  assert.equal(dismissalKey(state), `gitAliases.dismissed.${curatedFingerprint()}.${offerFingerprint(state)}`);
});

test("curated fingerprint changes when curated values change", () => {
  const hash = (pairs) =>
    createHash("sha256")
      .update(JSON.stringify(pairs.map(([name, value]) => ({ name, value }))))
      .digest("hex");
  const altered = EXPECTED_CURATED_ALIASES.map(([name, value]) =>
    name === "bc" ? [name, "changed branch"] : [name, value],
  );

  assert.equal(curatedFingerprint(), hash(EXPECTED_CURATED_ALIASES));
  assert.notEqual(hash(altered), curatedFingerprint());
});

test("a changed conflicting set produces a new key and restores the offer", async () => {
  const emptyState = classifyAliases(new Map());
  const storage = new Map([[dismissalKey(emptyState), true]]);
  const first = createContext({ storage });
  await plugin.setup(first.ctx);

  const firstEvent = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await first.getContextHook()(firstEvent);
  assert.equal(firstEvent.messages[0].content[0].text.includes("Install git aliases:"), false);

  const conflictState = classifyAliases(new Map([["bc", "old branch"]]));
  assert.notEqual(dismissalKey(conflictState), dismissalKey(emptyState));

  const gitAliasRunner = () => ({ status: 0, stdout: "alias.bc\nold branch\0" });
  const second = createContext({ storage, gitAliasRunner });
  await plugin.setup(second.ctx);

  const secondEvent = {
    sessionID: "ses_2",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await second.getContextHook()(secondEvent);
  assert.ok(secondEvent.messages[0].content[0].text.includes("Install git aliases:"));
});

test("sessionInit false never reads storage for offers", async () => {
  const { ctx, storageReads } = createContext({ options: { sessionInit: false } });
  await plugin.setup(ctx);

  assert.deepEqual(storageReads, []);
});

test("confirmed aliases install as curated global git config", async () => {
  const { calls, writer } = createGitAliasWriter();
  const { tool } = await setupInstallTool({ writer });

  const result = await tool.execute({ confirm: true, aliases: ["sync", "sp"] });

  assert.deepEqual(calls, [
    ["config", "--global", "alias.sync", "fetch --all --prune --quiet"],
    ["config", "--global", "alias.sp", "status --porcelain=v1 --branch"],
  ]);
  assert.ok(result.content.includes("sync"));
  assert.ok(result.content.includes("sp"));
});

test("an alias already set to its curated value is not written", async () => {
  const { calls, writer } = createGitAliasWriter();
  const gitAliasRunner = () => ({ status: 0, stdout: "alias.sp\nstatus --porcelain=v1 --branch\0" });
  const { tool } = await setupInstallTool({ gitAliasRunner, writer });

  await tool.execute({ confirm: true, aliases: ["sync", "sp"] });

  assert.deepEqual(calls, [["config", "--global", "alias.sync", "fetch --all --prune --quiet"]]);
});

test("confirmation is required before any git config write", async () => {
  for (const input of [{ confirm: false, aliases: ["sync"] }, { aliases: ["sync"] }]) {
    const { calls, writer } = createGitAliasWriter();
    const { tool } = await setupInstallTool({ writer });

    await assert.rejects(() => tool.execute(input), /confirm/i);
    assert.deepEqual(calls, []);
  }
});

test("an empty alias list writes no git config", async () => {
  const { calls, writer } = createGitAliasWriter();
  const { tool } = await setupInstallTool({ writer });

  const result = await tool.execute({ confirm: true, aliases: [] });

  assert.deepEqual(calls, []);
  assert.match(result.content, /[Nn]o aliases/);
});

test("failed git config writes are reported without throwing", async () => {
  const { calls, writer } = createGitAliasWriter();
  const failingWriter = (args) => {
    writer(args);
    return args[2] === "alias.sp" ? { status: 1, stderr: "permission denied" } : { status: 0 };
  };
  const { tool } = await setupInstallTool({ writer: failingWriter });

  const result = await tool.execute({ confirm: true, aliases: ["sync", "sp"] });

  assert.equal(calls.length, 2);
  assert.match(result.content, /failed/i);
  assert.match(result.content, /sp/);
});

test("sessionInit false does not register the install tool", async () => {
  const { ctx, tools } = createContext({ options: { sessionInit: false } });
  await plugin.setup(ctx);

  assert.deepEqual(tools, []);
});

test("a failed alias read rejects installs before any git config write", async () => {
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try {
    const { calls, writer } = createGitAliasWriter();
    const gitAliasRunner = () => ({ status: 2, stdout: "", stderr: "fatal" });
    const { tool } = await setupInstallTool({ gitAliasRunner, writer });

    await assert.rejects(() => tool.execute({ confirm: true, aliases: ["sync"] }), /read|alias/i);
    assert.deepEqual(calls, []);
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
  }
});

test("a conflicting alias in the install list is reported and not written", async () => {
  const { calls, writer } = createGitAliasWriter();
  const gitAliasRunner = () => ({ status: 0, stdout: "alias.bc\nold branch\0" });
  const { tool } = await setupInstallTool({ gitAliasRunner, writer });

  const result = await tool.execute({ confirm: true, aliases: ["bc", "sync"] });

  assert.deepEqual(calls, [["config", "--global", "alias.sync", "fetch --all --prune --quiet"]]);
  assert.match(result.content, /conflict/i);
  assert.match(result.content, /bc/);
});

test("an alias set after setup is treated as a conflict at install time", async () => {
  const { calls, writer } = createGitAliasWriter();
  let reads = 0;
  const gitAliasRunner = () => {
    reads += 1;
    return reads === 1 ? { status: 1, stdout: "" } : { status: 0, stdout: "alias.bc\ncustom branch\0" };
  };
  const { tool } = await setupInstallTool({ gitAliasRunner, writer });

  const result = await tool.execute({ confirm: true, aliases: ["bc", "sync"] });

  assert.deepEqual(calls, [["config", "--global", "alias.sync", "fetch --all --prune --quiet"]]);
  assert.match(result.content, /conflict/i);
  assert.match(result.content, /bc/);
});

test("a confirmed overwrite applies to a conflict created after setup", async () => {
  const { calls, writer } = createGitAliasWriter();
  let reads = 0;
  const gitAliasRunner = () => {
    reads += 1;
    return reads === 1 ? { status: 1, stdout: "" } : { status: 0, stdout: "alias.bc\ncustom branch\0" };
  };
  const { tool } = await setupInstallTool({ gitAliasRunner, writer });

  await tool.execute({ confirm: true, overwrite: [{ name: "bc", value: EXPECTED_CURATED_VALUES.bc }] });

  assert.deepEqual(calls, [["config", "--global", "alias.bc", "branch --show-current"]]);
});

test("a confirmed overwrite writes the curated value for a conflict", async () => {
  const { calls, writer } = createGitAliasWriter();
  const gitAliasRunner = () => ({ status: 0, stdout: "alias.bc\nold branch\0" });
  const { tool } = await setupInstallTool({ gitAliasRunner, writer });

  await tool.execute({ confirm: true, overwrite: [{ name: "bc", value: EXPECTED_CURATED_VALUES.bc }] });

  assert.deepEqual(calls, [["config", "--global", "alias.bc", "branch --show-current"]]);
});

test("invalid overwrite requests are rejected before any git config write", async () => {
  const gitAliasRunner = () => ({ status: 0, stdout: "alias.bc\nold branch\0" });
  const inputs = [
    { confirm: true, overwrite: [{ name: "bc", value: "wrong value" }] },
    { confirm: true, overwrite: [{ name: "not-curated", value: "anything" }] },
    { confirm: true, overwrite: [{ name: "sync", value: EXPECTED_CURATED_VALUES.sync }] },
    { overwrite: [{ name: "bc", value: EXPECTED_CURATED_VALUES.bc }] },
  ];

  for (const input of inputs) {
    const { calls, writer } = createGitAliasWriter();
    const { tool } = await setupInstallTool({ gitAliasRunner, writer });

    await assert.rejects(() => tool.execute(input));
    assert.deepEqual(calls, []);
  }
});

test("unknown aliases and non-global targets are rejected before any git config write", async () => {
  for (const input of [
    { confirm: true, aliases: ["not-curated"] },
    { confirm: true, target: "system", aliases: ["sync"] },
  ]) {
    const { calls, writer } = createGitAliasWriter();
    const { tool } = await setupInstallTool({ writer });

    await assert.rejects(() => tool.execute(input));
    assert.deepEqual(calls, []);
  }
});

test("an alias in both install and overwrite lists is rejected as ambiguous", async () => {
  const { calls, writer } = createGitAliasWriter();
  const gitAliasRunner = () => ({ status: 0, stdout: "alias.bc\nold branch\0" });
  const { tool } = await setupInstallTool({ gitAliasRunner, writer });

  await assert.rejects(
    () =>
      tool.execute({
        confirm: true,
        aliases: ["bc"],
        overwrite: [{ name: "bc", value: EXPECTED_CURATED_VALUES.bc }],
      }),
    /both/i,
  );
  assert.deepEqual(calls, []);
});

test("confirmed dismissal stores the key and writes no git config", async () => {
  const state = classifyAliases(new Map());
  const { calls, writer } = createGitAliasWriter();
  const { storage, tool, getContextHook } = await setupInstallTool({ writer });

  await tool.execute({ confirm: true, dismiss: true });

  assert.equal(storage.get(dismissalKey(state)), true);
  assert.deepEqual(calls, []);

  const event = {
    sessionID: "ses_1",
    messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  };
  await getContextHook()(event);
  assert.equal(event.messages[0].content[0].text.includes("Install git aliases:"), false);
});

test("dismissal without confirmation stores nothing", async () => {
  const { calls, writer } = createGitAliasWriter();
  const { storage, tool } = await setupInstallTool({ writer });

  await assert.rejects(() => tool.execute({ dismiss: true }), /confirm/i);

  assert.equal(storage.size, 0);
  assert.deepEqual(calls, []);
});
