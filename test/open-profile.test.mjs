// Pattern 19, open-profile: a read rule of true on a table with contact columns. Greenlit's scan finds it
// (scan:open-profile:<table>); here it blocks when anyone can read, and warns when only signed-in users can.
// Every schema is made up for the test. The behaviour needs greenlitlab with scan:open-profile: with an older pin
// these tests are skipped, and the data test still runs.
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import * as greenlit from "greenlitlab/src/scan-files.mjs";
import { checkFiles, render, IGNORE_FILE } from "../src/check.mjs";

const skip = typeof greenlit.contactColumn === "function" ? false : "needs greenlitlab with scan:open-profile (the next release)";
const PKG = { "package.json": '{"dependencies":{"@supabase/supabase-js":"2"}}', "package-lock.json": "{}" };
const MEMBERS = `create table public.members (id uuid primary key, display_name text, avatar_url text, contact_email text, phone_number text);
alter table public.members enable row level security;
`;
const project = (...sql) => ({ ...PKG, ...Object.fromEntries(sql.map((s, i) => [`supabase/migrations/20260101000${i}_m.sql`, s])) });

test("data: pattern 19 is open-profile, matched by scan:open-profile and backed by Supabase's own docs", () => {
  const { patterns } = JSON.parse(fs.readFileSync(new URL("../data/patterns.json", import.meta.url), "utf8"));
  const p = patterns.find((x) => x.id === "open-profile");
  assert.equal(patterns.indexOf(p), 18, "added last, so the PLAYBOOK anchors of the others don't move");
  assert.deepEqual(p.greenlit_ids, ["scan:open-profile"]);
  assert.equal(p.detection, "scan");
  const urls = p.rules.map((r) => r.source_url);
  assert.ok(urls.includes("https://supabase.com/docs/guides/database/postgres/row-level-security"));
  assert.ok(urls.includes("https://supabase.com/docs/guides/database/views#view-security"));
  assert.match(p.fix_prompt, /auth\.uid\(\) = id/);
  assert.match(p.fix_prompt, /security_invoker = true/);
});

test("open-profile: anyone can read every member's email and phone: BLOCKED, once", { skip }, () => {
  const r = checkFiles(project(`${MEMBERS}create policy "Members are visible to everyone" on public.members for select using (true);\n`));
  assert.equal(r.status, "BLOCKED");
  assert.deepEqual(r.blocking.map((f) => f.id), ["scan:open-profile:members"]);
  assert.equal(r.blocking[0].severity, "high");
  assert.match(r.blocking[0].title, /contact_email, phone_number/);
  assert.ok(![...r.blocking, ...r.other].some((f) => f.id.startsWith("lb:public-read") || f.id.startsWith("scan:public-read")), "not reported twice");
  assert.ok(render(r).includes("   scan:open-profile:members"), "the ignore id is printed");
});

test("open-profile: only signed-in users can read: a warning that doesn't block", { skip }, () => {
  for (const pol of ["for select to authenticated using (true)", "for select using (auth.uid() is not null)"]) {
    const r = checkFiles(project(`${MEMBERS}create policy p on public.members ${pol};\n`));
    assert.equal(r.status, "CLEAR", pol);
    assert.deepEqual(r.other.map((f) => `${f.id}:${f.severity}`), ["scan:open-profile:members:medium"], pol);
  }
});

test("open-profile: not flagged for public columns only, an owner rule, a dropped rule, or a view", { skip }, () => {
  const none = (r) => assert.ok(![...r.blocking, ...r.other].some((f) => f.id.startsWith("scan:open-profile")));
  none(checkFiles(project("create table public.badges (id int, label text, icon_url text);\nalter table public.badges enable row level security;\ncreate policy b on badges for select using (true);\n")));
  none(checkFiles(project(`${MEMBERS}create policy p on members for select using (auth.uid() = id);\n`)));
  none(checkFiles(project(`${MEMBERS}create policy p on members for select using (true);\n`, "drop policy p on public.members;\n")));
  // The fix: owner-only reads, public fields in a security_invoker view. Nothing blocks.
  const fixed = checkFiles(project(`${MEMBERS}create policy p on members for select using (true);\n`, "drop policy p on public.members;\ncreate policy own on public.members for select to authenticated using ((select auth.uid()) = id);\ncreate view public.member_cards with (security_invoker = true) as select id, display_name, avatar_url from public.members;\n"));
  assert.equal(fixed.status, "CLEAR");
  none(fixed);
});

test("open-profile: Row Level Security off is pattern 1 (scan:no-rls), not a second finding", { skip }, () => {
  const r = checkFiles(project("create table public.members (id uuid, contact_email text);\ncreate policy p on members for select using (true);\n"));
  assert.deepEqual(r.blocking.map((f) => f.id), ["scan:no-rls:members"]);
});

test("open-profile: a person can wave it through in the ignore file, with a reason", { skip }, () => {
  const files = project(`${MEMBERS}create policy p on public.members for select using (true);\n`);
  const r = checkFiles({ ...files, [IGNORE_FILE]: "scan:open-profile:members   a staff directory, published on purpose, checked 3 Dec\n" });
  assert.equal(r.status, "CLEAR");
  assert.equal(r.ignored[0].id, "scan:open-profile:members");
});

test("open-profile: a place or listing table with its public address and phone warns, it doesn't block", { skip }, () => {
  for (const [t, cols] of [["restaurants", "street_address text, zip_code text, phone_number text"], ["stores", "address text, phone text"], ["jobs", "contact_email text"], ["organizations", "support_email text"]]) {
    const r = checkFiles(project(`create table public.${t} (id uuid primary key, name text, ${cols});\nalter table public.${t} enable row level security;\ncreate policy "Anyone can view" on public.${t} for select using (true);\n`));
    assert.equal(r.status, "CLEAR", t);
    assert.deepEqual(r.other.map((f) => `${f.id}:${f.severity}`), [`scan:open-profile:${t}:medium`], t);
    assert.match(r.other[0].prompt, /Is this meant to be public\?/, t);
  }
  // People's details on a list-like table still block.
  for (const [t, cols] of [["waitlist", "email text"], ["bookings", "customer_email text"], ["event_attendees", "email text"]])
    assert.equal(checkFiles(project(`create table public.${t} (id uuid primary key, ${cols});\nalter table public.${t} enable row level security;\ncreate policy p on public.${t} for select using (true);\n`)).status, "BLOCKED", t);
});

test("open-profile: column grants with only public columns, or a revoke for every reader, leave nothing to fix", { skip }, () => {
  const base = `${MEMBERS}create policy pub on public.members for select using (true);\n`;
  assert.equal(checkFiles(project(base, "revoke select on public.members from anon, authenticated;\ngrant select (id, display_name, avatar_url) on public.members to anon, authenticated;\n")).status, "CLEAR");
  assert.equal(checkFiles(project(base, "revoke all on public.members from anon, authenticated;\n")).status, "CLEAR");
  // Anon shut out, signed-in users still read: a warning.
  const r = checkFiles(project(base, "revoke select on public.members from anon;\n"));
  assert.equal(r.status, "CLEAR");
  assert.deepEqual(r.other.map((f) => `${f.id}:${f.severity}`), ["scan:open-profile:members:medium"]);
});

test("open-profile: a renamed table is still checked", { skip }, () => {
  const r = checkFiles(project(`${MEMBERS}create policy pub on public.members for select using (true);\n`, "alter table public.members rename to club_members;\n"));
  assert.deepEqual(r.blocking.map((f) => f.id), ["scan:open-profile:club_members"]);
});
