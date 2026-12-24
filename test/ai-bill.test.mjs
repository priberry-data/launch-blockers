// The AI bill check (Meterlock's analysis, copied into src/ai-bill/) inside check, the in-memory checkFiles, the
// CLI and the deploy guard. Meterlock's own fixtures and tests live in its repository.
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { check, checkFiles, render, IGNORE_FILE } from "../src/check.mjs";
import { aiBill, AI_BILL_LIMITS } from "../src/ai-bill.mjs";
import { readTree } from "./tree.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN = path.join(ROOT, "bin", "launch-blockers.mjs");

function project(files, base = "clean") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-aibill-"));
  if (base) fs.cpSync(path.join(ROOT, "samples", base), dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), body);
  }
  return dir;
}
const same = (dir) => {
  const folder = check(dir);
  const { files, opts } = readTree(dir);
  assert.deepStrictEqual(checkFiles(files, { ...opts, dir }), folder, "the in-memory check differs from the folder check");
  return folder;
};
const bill = (list) => list.filter((f) => f.id.startsWith("ai-bill:"));
const ids = (list) => bill(list).map((f) => f.id).sort();
const note = (r) => r.notChecked.find((n) => n.pattern === "ai-bill");

const CALL = `const client = new OpenAI();\n`;
const route = (before = "", body = `const { messages } = await req.json();`) => `import OpenAI from "openai";
import { auth } from "@clerk/nextjs/server";
${CALL}export async function POST(req) {
  ${before}
  ${body}
  const out = await client.chat.completions.create({ model: "gpt-5-mini", max_tokens: 300, messages });
  return Response.json(out);
}
`;
const SIGNED_IN = `const { userId } = await auth(); if (!userId) return new Response("no", { status: 401 });`;
const OPEN = { "app/api/chat/route.ts": route() };

test("ai bill: a route anyone can call with no limit blocks, from the folder and from memory alike", () => {
  const r = same(project(OPEN));
  assert.equal(r.status, "BLOCKED");
  assert.deepStrictEqual(ids(r.blocking), ["ai-bill:open-ai-call:app/api/chat/route.ts"]);
  const [f] = bill(r.blocking);
  assert.match(f.where, /^app\/api\/chat\/route\.ts:\d+$/);
  assert.match(f.title, /OpenAI/);
  assert.match(f.why, /sign-in/);
  assert.ok(f.fix && f.prompt);
  assert.match(render(r), /AI bill|run up/);
});

test("ai bill: a sign-in check means it doesn't block; the open prompt is still worth a look", () => {
  const r = same(project({ "app/api/chat/route.ts": route(SIGNED_IN) }));
  assert.equal(r.status, "CLEAR");
  assert.deepStrictEqual(ids(r.blocking), []);
  assert.deepStrictEqual(ids(r.other), ["ai-bill:signed-in-open-prompt:app/api/chat/route.ts"]);
  assert.ok(r.other.every((f) => !["critical", "high"].includes(f.severity)));
});

test("ai bill: a check it can't prove never blocks, and is said out loud", () => {
  const r = same(project({ "app/api/chat/route.ts": `import { requireUser } from "@acme/auth";\n${route("await requireUser(req);")}` }));
  assert.equal(r.status, "CLEAR");
  assert.deepStrictEqual(ids([...r.blocking, ...r.other]), []);
  assert.match(note(r).what, /1 paid AI call/);
  assert.match(note(r).how, /meterlock/);
});

test("ai bill: middleware that wasn't read turns an open route into not sure", () => {
  const files = new Map(Object.entries({ ...OPEN, "middleware.ts": null }));
  const r = checkFiles(files);
  assert.deepStrictEqual(ids(r.blocking), []);
  assert.ok(note(r));
  // The same project, with middleware that can be read and never runs for this route, blocks.
  files.set("middleware.ts", 'export function middleware() {}\nexport const config = { matcher: ["/dashboard/:path*"] };\n');
  assert.deepStrictEqual(ids(checkFiles(files).blocking), ["ai-bill:open-ai-call:app/api/chat/route.ts"]);
});

test("ai bill: a project with no AI calls gets no finding and no note", () => {
  const r = same(project({}));
  assert.equal(r.status, "CLEAR");
  assert.equal(note(r), undefined);
});

test("ai bill: tests, fixtures, build output and packages are never reported", () => {
  const r = same(project({ "tests/api/chat/route.ts": route(), "fixtures/app/api/chat/route.ts": route(), "node_modules/x/app/api/chat/route.ts": route(), "dist/server.js": route(), "out/server.js": route() }));
  assert.deepStrictEqual(ids([...r.blocking, ...r.other]), []);
});

test("ai bill: a paid key in browser code is reported once, by the check that already did", () => {
  const r = same(project({ "src/ai.ts": `export const key = import.meta.env.VITE_OPENAI_API_KEY;\n` }));
  assert.equal(r.status, "BLOCKED");
  assert.deepStrictEqual(ids([...r.blocking, ...r.other]), []);
});

test("ai bill: a public form that sends an email isn't an AI bill", () => {
  const mail = (guard) => `${guard}export async function POST(req) {
  const { email } = await req.json();
  ${guard ? "await requireUser(req);" : ""}
  await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY }, body: JSON.stringify({ to: email }) });
  return new Response("ok");
}
`;
  const r = same(project({ "app/api/newsletter/route.ts": mail(""), "app/api/invite/route.ts": mail('import { requireUser } from "@acme/auth";\n') }));
  assert.deepStrictEqual(ids([...r.blocking, ...r.other]), []);
  assert.equal(note(r), undefined);
});

test("ai bill: a provider this file doesn't know is still reported, not dropped as if it were email", () => {
  const f = { rule: "public-no-limit", sure: true, prompt: "p", endpoint: { file: "a.ts", line: 1, kind: "Express route", provider: "brand-new", providerLabel: "Brand New" } };
  assert.equal(aiBill(new Map([["a.ts", "x"]]), { analyze: () => ({ findings: [f] }) }).findings.length, 1);
});

test("ai bill: an open TanStack Start server route blocks, as measured", () => {
  const r = same(project({ "src/routes/api/chat.ts": `import { createFileRoute } from "@tanstack/react-router";
import OpenAI from "openai";
export const Route = createFileRoute("/api/chat")({ server: { handlers: { POST: async ({ request }) => {
  const { messages } = await request.json();
  const client = new OpenAI();
  return Response.json(await client.chat.completions.create({ model: "gpt-5-mini", max_tokens: 300, messages }));
} } } });
` }));
  assert.equal(r.status, "BLOCKED");
  assert.deepStrictEqual(ids(r.blocking), ["ai-bill:open-ai-call:src/routes/api/chat.ts"]);
});

test("ai bill: a kind of code that isn't right often enough, or hasn't been measured, is shown with its place but doesn't block", () => {
  const r = same(project({ "src/lib/chat.functions.ts": `import { createServerFn } from "@tanstack/react-start";
import OpenAI from "openai";
export const chat = createServerFn({ method: "POST" }).handler(async ({ data }) => {
  const client = new OpenAI();
  return client.chat.completions.create({ model: "gpt-5-mini", max_tokens: 300, messages: data.messages });
});
`, "src/routes/index.tsx": `import { chat } from "../lib/chat.functions";
export const send = (messages) => chat({ data: { messages } });
` }));
  assert.equal(r.status, "CLEAR");
  assert.deepStrictEqual(ids(r.blocking), []);
  assert.deepStrictEqual(ids(r.other), ["ai-bill:open-ai-call:src/lib/chat.functions.ts"]);
  assert.match(render(r), /Anyone on the internet can .*OpenAI.*\(src\/lib\/chat\.functions\.ts:\d+\)/);
});

test("ai bill: several open calls in one file are one blocker, whose id survives edits above it", () => {
  const two = route().replace("return Response.json(out);", `const b = await client.chat.completions.create({ model: "gpt-5-mini", messages });\n  return Response.json([out, b]);`);
  const a = check(project({ "app/api/chat/route.ts": two }));
  const b = check(project({ "app/api/chat/route.ts": `// a comment\n\n${two}` }));
  assert.equal(bill(a.blocking).length, 1);
  assert.deepStrictEqual(ids(a.blocking), ids(b.blocking));
  assert.notEqual(bill(a.blocking)[0].where, bill(b.blocking)[0].where);
});

test("ai bill: a person can ignore it with a reason", () => {
  const r = same(project({ ...OPEN, [IGNORE_FILE]: "ai-bill:open-ai-call:app/api/chat/route.ts   public demo, hard monthly limit set at OpenAI\n" }));
  assert.equal(r.status, "CLEAR");
  assert.deepStrictEqual(ids(r.ignored), ["ai-bill:open-ai-call:app/api/chat/route.ts"]);
});

test("ai bill: past its limits, or if it fails, the rest of the check still answers and says so", () => {
  const many = new Map(Object.entries(OPEN));
  for (let i = 0; i <= AI_BILL_LIMITS.maxFiles; i++) many.set(`src/f${i}.ts`, "export {};\n");
  const big = aiBill(many);
  assert.deepStrictEqual(big.findings, []);
  assert.match(big.notes[0].what, /AI bill/);
  const broken = aiBill(new Map(Object.entries(OPEN)), { analyze: () => { throw new Error("boom"); } });
  assert.deepStrictEqual(broken.findings, []);
  assert.match(broken.notes[0].what, /AI bill/);
});

test("ai bill: the caller's byte and time limits hold for this check too, and it never answers from a part", () => {
  const files = new Map(Object.entries(OPEN));
  const note = (r) => r.notChecked.find((n) => n.pattern === "ai-bill");
  const all = checkFiles(files, { deadlineMs: Infinity, maxBytes: Infinity });
  assert.ok([...all.blocking].some((f) => f.id.startsWith("ai-bill:")));
  const bytes = checkFiles(files, { maxBytes: 20 });
  assert.ok(![...bytes.blocking, ...bytes.other].some((f) => f.id.startsWith("ai-bill:")));
  assert.match(note(bytes).what, /size limit/);
  assert.equal(bytes.status, "NOT CHECKED");
  // A clock that jumps a second each time it is read: the scan uses up the five seconds.
  let t = 0;
  const time = checkFiles(files, { deadlineMs: 5000, now: () => (t += 1000) });
  assert.match(note(time).what, /ran out of time/);
  assert.equal(time.status, "NOT CHECKED");
  assert.match(time.reason, /stopped early \(5000 ms/);
  // The time runs out just before the analysis: it isn't started.
  let looks = 0, ran = false;
  const analyze = () => { ran = true; return { findings: [] }; };
  aiBill(files, { msLeft: () => ++looks, analyze });
  const last = looks;
  ran = false; looks = 0;
  assert.equal(aiBill(files, { msLeft: () => (++looks < last ? 1 : 0), analyze }).stopped, "time");
  assert.equal(ran, false);
});

test("ai bill: the CLI exits 1, and the deploy guard refuses and talks about the bill, not a data leak", () => {
  const dir = project(OPEN);
  const cli = spawnSync("node", [BIN, "check", dir, "--json"], { encoding: "utf8" });
  assert.equal(cli.status, 1, cli.stderr);
  const plug = fs.mkdtempSync(path.join(os.tmpdir(), "lb-aibill-plug-"));
  fs.cpSync(path.join(ROOT, "hooks"), path.join(plug, "hooks"), { recursive: true });
  const g = spawnSync("node", [path.join(plug, "hooks", "launch-blockers", "guard.mjs")], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "vercel --prod" }, cwd: dir }), encoding: "utf8", cwd: plug });
  const o = JSON.parse(g.stdout).hookSpecificOutput;
  assert.equal(o.permissionDecision, "deny");
  assert.match(o.permissionDecisionReason, /AI bill/);
  assert.doesNotMatch(o.permissionDecisionReason, /can leak data/);
});

test("ai bill: src/ai-bill is Meterlock's code as released, unedited (npm run ai-bill -- <tag> to update)", () => {
  const src = JSON.parse(fs.readFileSync(path.join(ROOT, "src", "ai-bill", "SOURCE.json"), "utf8"));
  assert.match(src.tag, /^v\d+\.\d+\.\d+$/);
  assert.ok(fs.readFileSync(path.join(ROOT, "src", "ai-bill.mjs"), "utf8").includes(`meterlock#${src.tag} check`), "the command it points to is the same release");
  const here = fs.readdirSync(path.join(ROOT, "src", "ai-bill")).filter((f) => f.endsWith(".mjs")).sort();
  assert.deepStrictEqual(here, Object.keys(src.files).sort());
  for (const f of here) {
    const text = fs.readFileSync(path.join(ROOT, "src", "ai-bill", f), "utf8").replace(/\r\n/g, "\n");
    assert.equal(crypto.createHash("sha256").update(text).digest("hex"), src.files[f], f);
    assert.doesNotMatch(text, /from "node:|child_process|\bfetch\s*\(\s*["'`]http/, `${f} touches no disk, process or network`);
    assert.equal(fs.readFileSync(path.join(ROOT, "hooks", "launch-blockers", "ai-bill", f), "utf8").replace(/\r\n/g, "\n"), text, `${f}: run npm run plugin`);
  }
});
