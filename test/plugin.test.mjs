import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build, PLUGIN_COMMAND } from "../scripts/plugin.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const pkg = JSON.parse(read(ROOT, "package.json"));

test("plugin: manifest matches package.json, and its paths exist", () => {
  const m = JSON.parse(read(ROOT, ".claude-plugin", "plugin.json"));
  assert.equal(m.name, "launch-blockers");
  assert.equal(m.version, pkg.version, "run npm run plugin after a version bump");
  assert.equal(m.license, pkg.license);
  assert.ok(fs.existsSync(path.join(ROOT, m.skills, "launch-blockers", "SKILL.md")));
  for (const f of [".claude-plugin", "hooks", "rules", "skills"]) assert.ok(pkg.files.includes(f), `package.json files has ${f}`);
});

test("plugin: hooks/ is what scripts/plugin.mjs builds from src/ (run npm run plugin after editing src/)", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "lb-plugin-"));
  build(out);
  assert.equal(read(ROOT, "hooks", "hooks.json"), read(out, "hooks", "hooks.json"));
  const hooks = JSON.parse(read(ROOT, "hooks", "hooks.json")).hooks.PreToolUse;
  assert.equal(hooks.length, 1);
  assert.equal(hooks[0].matcher, "Bash|PowerShell|mcp__.*");
  assert.equal(hooks[0].hooks[0].command, PLUGIN_COMMAND);
  assert.match(PLUGIN_COMMAND, /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/launch-blockers\/guard\.mjs" \|\| \{ .* exit 2; \}$/);
  // scan.mjs is greenlitlab's file; it's compared only when the installed greenlitlab is the one it was copied from.
  for (const f of ["guard.mjs", "classify.mjs", "check.mjs", "check-files.mjs", "run-check.mjs", "ai-bill.mjs", "VERSION"]) assert.equal(read(ROOT, "hooks", "launch-blockers", f), read(out, "hooks", "launch-blockers", f), f);
  assert.match(read(ROOT, "hooks", "launch-blockers", "scan.mjs"), /export function codeScan/);
  fs.rmSync(out, { recursive: true });
});

test("plugin: the guard's copies of the scan exist and match their sources (greenlitlab's scan.mjs and scan-files.mjs, our check-files.mjs)", () => {
  const lf = (t) => t.replace(/\r\n/g, "\n"); // a Windows checkout may differ only in line endings
  const hook = (f) => path.join(ROOT, "hooks", "launch-blockers", f);
  const greenlit = path.join(path.dirname(createRequire(import.meta.url).resolve("greenlitlab/package.json")), "src");
  for (const f of ["scan.mjs", "scan-files.mjs", "check-files.mjs", "check.mjs"]) assert.ok(fs.existsSync(hook(f)), `hooks/launch-blockers/${f} exists`);
  assert.equal(lf(read(hook("check-files.mjs"))), lf(read(ROOT, "src", "check-files.mjs")), "check-files.mjs: run npm run plugin");
  for (const f of ["scan.mjs", "scan-files.mjs"]) assert.equal(lf(read(hook(f))), lf(read(greenlit, f)), `${f} is the installed greenlitlab's: run npm install, then npm run plugin`);
  // The AI toolchain checks are crumplelab's file, copied whole.
  const crumple = path.join(path.dirname(createRequire(import.meta.url).resolve("crumplelab/package.json")), "src");
  assert.equal(lf(read(hook("toolchain.mjs"))), lf(read(crumple, "toolchain.mjs")), "toolchain.mjs is the installed crumplelab's: run npm install, then npm run plugin");
  assert.match(read(hook("check-files.mjs")), /from "\.\/toolchain\.mjs"/);
  assert.match(read(hook("check.mjs")), /from "\.\/toolchain\.mjs"/);
  // The guard's scan imports only what sits next to it.
  assert.match(read(hook("scan.mjs")), /from "\.\/scan-files\.mjs"/);
  assert.match(read(hook("check-files.mjs")), /from "\.\/scan-files\.mjs"/);
});

test("plugin: the guard runs from a copy with no node_modules anywhere above it, and refuses a leaky deploy", () => {
  const plug = fs.mkdtempSync(path.join(os.tmpdir(), "lb-plugroot-"));
  fs.cpSync(path.join(ROOT, "hooks"), path.join(plug, "hooks"), { recursive: true });
  const app = fs.mkdtempSync(path.join(os.tmpdir(), "lb-app-"));
  fs.cpSync(path.join(ROOT, "samples", "leaky"), app, { recursive: true });
  const r = spawnSync("node", [path.join(plug, "hooks", "launch-blockers", "guard.mjs")], {
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "vercel --prod" }, cwd: app }),
    encoding: "utf8",
    cwd: plug,
  });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o.hookSpecificOutput.permissionDecision, "deny", r.stdout);
  assert.match(o.hookSpecificOutput.permissionDecisionReason, new RegExp(`launch-blockers|BLOCKED`));
  fs.rmSync(plug, { recursive: true });
  fs.rmSync(app, { recursive: true });
});
