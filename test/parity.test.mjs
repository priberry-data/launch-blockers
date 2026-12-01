// check(folder) and checkFiles(files in memory) must give the same answer. Every audit scan case and every sample
// project is checked both ways; the in-memory side gets every file the way a hosted check receives a repository
// (test/tree.mjs), not what check's own folder reader picks.
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { check, checkFiles } from "../src/check.mjs";
import { cases } from "./cases/scan-cases.mjs";
import { readTree } from "./tree.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function same(dir, label) {
  const folder = check(dir);
  const { files, opts } = readTree(dir);
  assert.deepStrictEqual(checkFiles(files, { ...opts, dir }), folder, `${label}: the in-memory check differs from the folder check`);
  return folder;
}

test("parity: every audit scan case gives the same answer from the folder and from memory", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "lb-parity-"));
  let n = 0;
  for (const [name, c] of Object.entries(cases)) {
    const dir = path.join(base, name);
    for (const [f, body] of Object.entries(c.files)) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), body);
    }
    if (c.symlink) {
      fs.mkdirSync(path.dirname(path.join(dir, c.symlink[1])), { recursive: true });
      try {
        fs.symlinkSync(c.symlink[0], path.join(dir, c.symlink[1]), "dir");
      } catch {
        continue; // no symlink rights (Windows): nothing to compare
      }
    }
    if (c.git) {
      execFileSync("git", ["init", "-q", dir]);
      if (c.git.length) execFileSync("git", ["-C", dir, "add", "-f", ...c.git]);
    }
    const target = c.scanSub ? path.join(dir, c.scanSub) : dir;
    fs.mkdirSync(target, { recursive: true });
    same(target, name);
    n++;
  }
  fs.rmSync(base, { recursive: true });
  assert.ok(n >= 100, `only ${n} cases were compared`);
});

test("parity: the sample projects give the same answer from the folder and from memory", () => {
  const samples = fs.readdirSync(path.join(ROOT, "samples"));
  assert.ok(samples.length >= 4);
  for (const s of samples) same(path.join(ROOT, "samples", s), s);
});

test("checkFiles: a hosted map with no .env values; the ignore file is read from the map", () => {
  const files = new Map([
    ["package.json", "{}"],
    [".env", null],
    ["supabase/migrations/1.sql", "create table public.notes (id uuid, owner uuid);\n"],
  ]);
  const r = checkFiles(files, { tracked: [".env", "package.json", "supabase/migrations/1.sql"] });
  assert.equal(r.status, "BLOCKED");
  assert.ok(r.blocking.some((f) => f.id === "scan:no-rls:notes"));
  assert.ok(r.other.some((f) => f.id === "scan:env-review"), "a tracked .env without values is shown, and doesn't block");
  assert.ok(r.notChecked.some((n) => n.pattern === "live-db-differs"));
  files.set(".launch-blockers-ignore", "scan:no-rls:notes   RLS turned on in the dashboard, checked by hand\n");
  const ok = checkFiles(files, { tracked: [".env"] });
  assert.equal(ok.status, "CLEAR");
  assert.equal(ok.ignored[0].id, "scan:no-rls:notes");
});

test("checkFiles: a plain object works like a Map; a check that reaches a limit is NOT CHECKED, never CLEAR", () => {
  const files = { "package.json": '{"dependencies":{"@supabase/supabase-js":"2"}}', "package-lock.json": null, "supabase\\migrations\\001.sql": "create table public.notes (id int);\n", "supabase/migrations/002.sql": "alter table public.notes enable row level security;\n" };
  const whole = checkFiles(files, { tracked: Object.keys(files) });
  assert.equal(whole.status, "CLEAR");
  assert.deepStrictEqual(checkFiles(new Map(Object.entries(files)), { tracked: Object.keys(files) }), whole);
  const cut = checkFiles(files, { tracked: Object.keys(files), maxBytes: 10 });
  assert.equal(cut.status, "NOT CHECKED");
  assert.match(cut.reason, /stopped early \(10 bytes read\)/);
  assert.equal(checkFiles(files, { maxFindings: 0 }).status, "CLEAR", "nothing found, so no limit reached");
  const bad = checkFiles({ "a.sql": 42 });
  assert.equal(bad.status, "NOT CHECKED");
  assert.match(bad.reason, /"a\.sql"/);
});
