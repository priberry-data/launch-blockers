import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("an anon delete rule written inside a DO block blocks the launch", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-do-"));
  fs.mkdirSync(path.join(dir, "supabase", "migrations"), { recursive: true });
  fs.writeFileSync(path.join(dir, "supabase", "migrations", "1_a.sql"), [
    "create table public.notes (id uuid primary key, body text);",
    "alter table public.notes enable row level security;",
    "do $$ begin",
    "  create policy d on public.notes for delete to anon using (true);",
    "end $$;",
  ].join("\n"));
  const bin = path.join(root, JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).bin["launch-blockers"]);
  const run = spawnSync(process.execPath, [bin, "check", "--json"], { cwd: dir, encoding: "utf8" });
  assert.match(run.stdout, /BLOCKED/);
  assert.match(run.stdout, /policy-true:notes:delete/);
  fs.rmSync(dir, { recursive: true, force: true });
});
