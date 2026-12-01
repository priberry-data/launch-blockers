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
import { check, checkFiles, render, IGNORE_FILE } from "../src/check.mjs";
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

const SUPA = { "package.json": '{"dependencies":{"@supabase/supabase-js":"2"}}', "package-lock.json": null, "supabase/migrations/001.sql": "create table public.notes (id int);\nalter table public.notes enable row level security;\n" };

test("checkFiles: a path that had to be dropped and could hold code, SQL or config is NOT CHECKED", () => {
  assert.equal(checkFiles(SUPA).status, "CLEAR");
  for (const bad of ["a/../b.sql", "supabase/../../x.sql", "/abs/supabase/migrations/002.sql", "C:\\app\\src\\a.ts", "supabase/migrations/002.sql\0", "src/\0a.ts", "../../.env.local"]) {
    const r = checkFiles({ ...SUPA, [bad]: "alter table public.notes disable row level security;\n" });
    if (bad === "../../.env.local") {
      assert.equal(r.status, "CLEAR", "a leading ../ is how a tracked .env above the project is sent");
      continue;
    }
    assert.equal(r.status, "NOT CHECKED", bad);
    assert.match(r.reason, /paths can't be used/, bad);
  }
  // A dropped file that can't change the answer doesn't stop a CLEAR.
  assert.equal(checkFiles({ ...SUPA, "/abs/README.md": "hello", "docs/../logo.png": "x" }).status, "CLEAR");
  // Two names for one file: the second can't be read, so it isn't passed over.
  assert.equal(checkFiles(new Map([...Object.entries(SUPA), ["supabase\\migrations\\001.sql", "create table public.x (id int);\n"]])).status, "NOT CHECKED");
});

test("checkFiles: readable-table names match however they are written (spaces, hyphens, camel case)", () => {
  const readable = (t, create = true) => checkFiles({ ...SUPA, "supabase/migrations/002.sql": `${create ? `create table ${t} (id int);\n` : ""}alter table ${t} enable row level security;\ncreate policy p on ${t} for select using (true);\n` });
  for (const t of ['"api keys"', '"api-keys"', '"APIKeys"', '"ChatMessages"', '"chat_messages"', '"Health-Records"', "access_tokens"]) {
    const r = readable(t);
    assert.equal(r.status, "BLOCKED", t);
    assert.ok(r.blocking[0].id.startsWith("lb:public-read:"), t);
  }
  // People-ish names block when the repo doesn't show their columns.
  assert.equal(readable('"UserAccounts"', false).status, "BLOCKED");
  // Public lists stay public.
  for (const t of ['"Products"', '"course-catalog"', '"BlogPosts"', "categories"]) assert.equal(readable(t).status, "CLEAR", t);
});

test("ignore file: an id with a space is written in quotes, and render prints it that way", () => {
  const files = { ...SUPA, "supabase/migrations/002.sql": 'create table "api keys" (id int);\nalter table "api keys" enable row level security;\ncreate policy p on "api keys" for select using (true);\n' };
  const r = checkFiles(files);
  assert.equal(r.blocking[0].id, "lb:public-read:api keys");
  const text = render(r);
  assert.ok(text.includes('   "lb:public-read:api keys"'), "pasteable id");
  const ok = checkFiles({ ...files, [IGNORE_FILE]: '"lb:public-read:api keys"   only test keys live here, checked by hand on 1 Dec\n' });
  assert.equal(ok.status, "CLEAR");
  assert.equal(ok.ignored[0].reason, "only test keys live here, checked by hand on 1 Dec");
  // The old way, unquoted, still reads ids without spaces; a broken quote is not an id.
  assert.equal(checkFiles({ ...files, [IGNORE_FILE]: 'lb:public-read:api keys   only test keys live here\n' }).status, "BLOCKED");
  assert.equal(checkFiles({ ...files, [IGNORE_FILE]: '"lb:public-read:api keys   only test keys live here\n' }).status, "BLOCKED");
});

test("checkFiles: a check that hits the findings limit with blockers found is BLOCKED, and says it stopped early", () => {
  const many = Array.from({ length: 20 }, (_, i) => `const a${i} = import.meta.env.VITE_SVC${i}_SECRET;`).join("\n");
  const r = checkFiles({ ...SUPA, "src/a.ts": many }, { maxFindings: 5 });
  assert.equal(r.status, "BLOCKED");
  assert.equal(r.blocking.length, 5);
  assert.match(r.reason, /stopped early \(5 findings\).*there may be more/);
  assert.match(render(r), /stopped early/);
});

test("checkFiles: a name that matched as written still matches (IDs, USERs, eMails, EMails, ORDERs, APIkeys)", () => {
  const readable = (t) => checkFiles({ ...SUPA, "supabase/migrations/002.sql": `alter table ${t} enable row level security;\ncreate policy p on ${t} for select using (true);\n` });
  for (const t of ['"IDs"', '"USERs"', '"eMails"', '"EMails"', '"ORDERs"', '"APIkeys"', '"ChatMessages"', '"api keys"']) assert.equal(readable(t).status, "BLOCKED", t);
  for (const t of ['"Products"', '"BlogPosts"', '"Categories"']) assert.equal(readable(t).status, "CLEAR", t);
});

test("checkFiles: blockers found next to a file that couldn't be checked still block, with a note", () => {
  const leak = { ...SUPA, "src/a.ts": "const k = import.meta.env.VITE_STRIPE_SECRET_KEY;\n" };
  for (const bad of ["a/../b.sql", "/abs/x.sql", "supabase/migrations/002.sql\0"]) {
    const r = checkFiles({ ...leak, [bad]: "select 1;\n" });
    assert.equal(r.status, "BLOCKED", bad);
    assert.ok(r.blocking.some((f) => f.id === "scan:public-secret:VITE_STRIPE_SECRET_KEY"), bad);
    assert.match(r.reason, /paths can't be used.*Some files couldn't be checked, so there may be more/, bad);
    assert.equal(checkFiles({ ...SUPA, [bad]: "select 1;\n" }).status, "NOT CHECKED", `${bad} with nothing found`);
  }
  const unread = checkFiles({ ...leak, "supabase/migrations/003.sql": null });
  assert.equal(unread.status, "BLOCKED");
  assert.match(unread.reason, /couldn't be read: supabase\/migrations\/003\.sql/);
});
