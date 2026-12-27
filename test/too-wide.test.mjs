// The guard must check one project, never the folders around it. Found on 27 Dec 2026 in a real Claude Code session:
// `vercel --cwd /nonexistent-folder` made it read the whole disk.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "lb-wide-")));
const home = path.join(base, "users", "me");
const app = path.join(home, "code", "app");
const other = path.join(home, "code", "other");
fs.mkdirSync(path.join(home, "tmp"), { recursive: true });
fs.cpSync(path.join(ROOT, "samples", "clean"), app, { recursive: true });
fs.cpSync(path.join(ROOT, "samples", "leaky"), other, { recursive: true });
test.after(() => fs.rmSync(base, { recursive: true, force: true }));

const guard = (command, cwd) => {
  const tmp = path.join(home, "tmp");
  const r = spawnSync(process.execPath, [path.join(ROOT, "hooks", "launch-blockers", "guard.mjs")], { input: JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd }), encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home, TMPDIR: tmp, TEMP: tmp, TMP: tmp } });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  return { decision: o.hookSpecificOutput?.permissionDecision ?? "none", text: JSON.stringify(o) };
};
const q = (p) => `'${p}'`;

test("a missing folder elsewhere: the project you're in is checked, nothing above it", () => {
  for (const c of [`vercel --prod --cwd ${q(path.join(base, "nope", "x"))}`, `vercel --prod --cwd ${q(path.join(home, "code", "typo"))}`, "vercel --prod --cwd /nonexistent-folder", "cd ../typo; vercel --prod", "cd web; vercel --prod"]) {
    const g = guard(c, app);
    assert.equal(g.decision, "none", `${c}: ${g.text.slice(0, 300)}`);
    assert.match(g.text, /CLEAR/, c);
  }
});
test("the home folder, anything above it, and the disk itself are never read: the user is asked", () => {
  for (const d of [home, path.dirname(home), path.parse(home).root]) {
    const g = guard("vercel --prod", d);
    assert.equal(g.decision, "ask", d);
    assert.match(g.text, /not a project's own folder/);
    assert.doesNotMatch(g.text, /Fix: /, "no findings from other projects");
  }
  assert.equal(guard(`vercel --prod --cwd ${q(home)}`, app).decision, "ask");
});
test("a real folder elsewhere is still checked", () => {
  assert.equal(guard(`vercel --prod --cwd ${q(other)}`, app).decision, "deny");
  assert.equal(guard("cd ../other && vercel --prod", app).decision, "deny");
});
