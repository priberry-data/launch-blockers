// The one Priberry Cloud line at the end of `launch-blockers check`: in the human report only, off with
// PRIBERRY_NO_TIPS=1, no colour codes when stdout isn't a terminal, and never in --json or in the exit code.
// The --json bytes are compared with what launch-blockers 0.2.8 printed for the same project (test/cases/check-leaky-0.2.8.json).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN = path.join(ROOT, "bin", "launch-blockers.mjs");
const TIP = "Run this check on every pull request: priberry.com/cloud";

// samples/<name>, copied with LF line endings to a folder outside any git repository, so the result is the same on every OS.
function sample(name) {
  const from = path.join(ROOT, "samples", name);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-tip-"));
  const copy = (rel) => {
    for (const e of fs.readdirSync(path.join(from, rel), { withFileTypes: true })) {
      const r = path.join(rel, e.name);
      if (e.isDirectory()) (fs.mkdirSync(path.join(dir, r), { recursive: true }), copy(r));
      else fs.writeFileSync(path.join(dir, r), fs.readFileSync(path.join(from, r), "utf8").replace(/\r\n/g, "\n"));
    }
  };
  copy("");
  return dir;
}

function run(dir, args = [], env = {}) {
  const e = { ...process.env, ...env };
  delete e.PRIBERRY_NO_TIPS;
  delete e.FORCE_COLOR;
  if ("PRIBERRY_NO_TIPS" in env) e.PRIBERRY_NO_TIPS = env.PRIBERRY_NO_TIPS;
  return spawnSync(process.execPath, [BIN, "check", ".", ...args], { cwd: dir, encoding: "utf8", env: e });
}
const lines = (s) => s.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");

test("cloud line: the human report ends with it, once, with no colour codes when piped", () => {
  for (const [name, status] of [["leaky", 1], ["clean", 0]]) {
    const dir = sample(name);
    const r = run(dir);
    assert.equal(r.status, status, `${name}: exit code`);
    assert.equal(lines(r.stdout).at(-1), TIP, `${name}: the last line is the cloud line`);
    assert.equal(r.stdout.split(TIP).length - 1, 1, `${name}: printed once`);
    assert.ok(!r.stdout.includes("\x1b"), `${name}: no colour codes in a pipe`);
    assert.ok(!r.stderr.includes(TIP), `${name}: never on stderr`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("cloud line: PRIBERRY_NO_TIPS=1 leaves it out and changes nothing else", () => {
  const dir = sample("leaky");
  const on = run(dir);
  const off = run(dir, [], { PRIBERRY_NO_TIPS: "1" });
  assert.ok(on.stdout.includes(TIP), "control: on by default");
  assert.ok(!off.stdout.includes("priberry.com/cloud"));
  assert.deepEqual(lines(off.stdout), lines(on.stdout).slice(0, -1));
  assert.equal(off.status, on.status);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("cloud line: never in --json, whose bytes match launch-blockers 0.2.8 plus the 0.3.0 and 0.5.0 entries, and the exit code is the same", () => {
  const dir = sample("leaky");
  const human = run(dir);
  assert.ok(human.stdout.includes(TIP), "control: on by default");
  const before = fs.readFileSync(path.join(ROOT, "test", "cases", "check-leaky-0.2.8.json"), "utf8").replace(/\r\n/g, "\n");
  for (const env of [{}, { PRIBERRY_NO_TIPS: "1" }]) {
    const json = run(dir, ["--json"], env);
    assert.ok(!json.stdout.includes("priberry.com/cloud") && !json.stderr.includes("priberry.com/cloud"));
    // 0.3.0 added one "not checked" entry (the agent setup in your home folder); everything else is 0.2.8's, byte for byte.
    const now = JSON.parse(json.stdout);
    assert.equal(json.stdout.replace(/\r\n/g, "\n"), JSON.stringify(now, null, 2) + "\n");
    assert.equal(now.notChecked.filter((n) => n.pattern === "agent-setup-home").length, 1);
    // 0.5.0 names Rolelock's question, only where there is a supabase folder.
    now.notChecked = now.notChecked.filter((n) => n.pattern !== "agent-setup-home" && n.pattern !== "raise-own-role");
    // Greenlit 0.6.5, 0.6.9 and 0.6.10 each added a sentence to the prompt for a table without Row Level Security.
    // Greenlit 0.6.11 changed the order for a leaked key, and who may call the function that holds it.
    const reworded = [["make a new one for your backend, then revoke this one straight away. What uses it stops until the change below is published.", "revoke it and make a new one."], [" (or, if visitors need it without signing in, limits how often it can be called)", ""]];
    // 0.7.5 rewrote the prompt for a table about people that everyone can read.
    const open = now.blocking.find((f) => f.id === "lb:public-read:messages");
    assert.match(open.prompt, /drops every policy that lets everyone read it.*fill it in for the rows that already exist.*contact form, keep that working/);
    open.prompt = JSON.parse(before).blocking.find((f) => f.id === open.id).prompt;
    const text = JSON.stringify(now, null, 2) + "\n";
    for (const [is] of reworded) assert.equal(text.split(is).length, 2, is);
    const parts = reworded.reduce((t, [is, was]) => t.replace(is, was), text).replace(" Drop any old policy that lets everyone in.", "").split(" First list the policies the table already has: they start working once Row Level Security is on, so drop each one that lets in more people than it should. Keep any marked RESTRICTIVE: they only tighten access. If a table then answers \\\"permission denied for table\\\", grant it only to the roles that need it, and never grant a private table to anon. Don't let users change a row that holds their own role, plan, credits, balance or payments, or add one that sets them: only the server should write those.");
    assert.equal(parts.length, 2, "the new sentences, once");
    assert.equal(parts.join(""), before, "--json is byte for byte what 0.2.8 printed, apart from the 0.3.0 entry");
    assert.equal(json.status, human.status);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test("cloud line: not in list, rules --print or panic", () => {
  for (const args of [["list"], ["rules", "--print"], ["panic"]]) {
    const r = spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8" });
    assert.ok(!r.stdout.includes("priberry.com/cloud"), args.join(" "));
  }
});
