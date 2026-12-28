// The GitHub Action's job summary (scripts/action-summary.mjs) and the Action's own files.
// Every name, path and reason in the check's JSON is untrusted: a pull request chooses its file names and its SQL table
// names, so the summary must not let them become links, images, HTML, mentions or new lines. A crash must never read as
// CLEAR, and the step's exit code must follow fail-on.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildSummary, checkInputs, escapeText, codeSpan, redact, CLOUD_TIP } from "../scripts/action-summary.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const { version } = JSON.parse(read("package.json"));

// The real JSON of the leaky sample, from this checkout's CLI.
const run = (dir) => {
  try {
    return { stdout: execFileSync(process.execPath, [path.join(ROOT, "bin", "launch-blockers.mjs"), "check", "--json", dir], { encoding: "utf8" }), exitCode: 0 };
  } catch (e) {
    return { stdout: e.stdout, exitCode: e.status };
  }
};
const leaky = run(path.join(ROOT, "samples", "leaky"));
const clean = run(path.join(ROOT, "samples", "clean"));
const base = { stderr: "", failOn: "blockers", version: "0.2.10", path: "samples/leaky", env: {} };
const finding = (over = {}) => ({ id: "scan:x", severity: "high", where: "src/a.ts:1", title: "A title", why: "why", fix: "A fix.", first: null, prompt: "p", replay: null, ...over });
const result = (over = {}) => JSON.stringify({ schema: 2, dir: ".", files: 3, status: "BLOCKED", blocking: [finding()], other: [], ignored: [], notChecked: [], ...over });

// What GitHub would turn into a link, an image, HTML or a mention, outside code spans (a code span shows its text as is).
const outsideCode = (md) => md.replace(/(`+)(?:(?!\1)[\s\S])*?\1/g, "");
const injected = (md) => {
  const t = outsideCode(md);
  const hits = [];
  if (/\]\(/.test(t.replace(/\\\]\\\(/g, ""))) hits.push("link");
  if (/<(?!br>)[a-z!\/]/i.test(t.replace(/\\</g, ""))) hits.push("html");
  if (/(^|[^\\])(https?:\/\/|www\.)/i.test(t)) hits.push("autolink");
  if (/@[A-Za-z0-9]/.test(t)) hits.push("mention or email");
  if (/(^|[^\\])#\d/.test(t)) hits.push("issue reference");
  return hits;
};

test("CLEAR passes, says what it covers, and ends with the Cloud line", () => {
  assert.equal(clean.exitCode, 0);
  const s = buildSummary({ ...base, ...clean, path: "samples/clean" });
  assert.equal(s.status, "CLEAR");
  assert.equal(s.blockers, 0);
  assert.equal(s.exitCode, 0);
  assert.match(s.markdown, /^## Launch Blockers: CLEAR$/m);
  assert.match(s.markdown, /Not checked/);
  assert.equal(s.markdown.trimEnd().split("\n").at(-1), CLOUD_TIP);
});

test("BLOCKED fails the step, listing each blocker with file:line and its fix", () => {
  assert.equal(leaky.exitCode, 1);
  const s = buildSummary({ ...base, ...leaky });
  assert.equal(s.status, "BLOCKED");
  assert.equal(s.blockers, 3);
  assert.equal(s.exitCode, 1);
  assert.match(s.markdown, /^## Launch Blockers: BLOCKED$/m);
  assert.match(s.markdown, /3 things to fix before you launch/);
  for (const where of ["`src/ai.ts:1`", "`supabase/migrations/20260101_init.sql:1`", "`supabase/migrations/20260101_init.sql:4`"]) assert.ok(s.markdown.includes(where), where);
  assert.ok(s.markdown.includes(escapeText("Rename it without the public prefix and use it only in backend code.")));
  assert.ok(s.markdown.includes(escapeText("make a new one for your backend, then revoke this one straight away.")), "the rotate-first step is shown");
  assert.match(s.markdown, /npx launch-blockers@0\.2\.10 check/);
});

test("fail-on: never reports BLOCKED and NOT CHECKED without failing the step", () => {
  assert.equal(buildSummary({ ...base, ...leaky, failOn: "never" }).exitCode, 0);
  assert.equal(buildSummary({ ...base, ...leaky, failOn: "never" }).status, "BLOCKED");
  const nc = { stdout: result({ status: "NOT CHECKED", reason: "No code files were found here.", blocking: [] }), exitCode: 3 };
  assert.equal(buildSummary({ ...base, ...nc }).exitCode, 1, "NOT CHECKED fails with fail-on: blockers");
  assert.equal(buildSummary({ ...base, ...nc, failOn: "never" }).exitCode, 0);
  assert.match(buildSummary({ ...base, ...nc }).markdown, /^## Launch Blockers: NOT CHECKED$/m);
});

test("a crash fails the step, even with fail-on: never, and never reads as CLEAR", () => {
  const crashes = [
    { stdout: "", exitCode: 2, stderr: "launch-blockers: boom" },
    { stdout: "", exitCode: 1, stderr: "npm ERR! 404 Not Found" },
    { stdout: "", exitCode: 0 },
    { stdout: "{not json", exitCode: 0 },
    { stdout: result({ status: "CLEAR", blocking: [] }), exitCode: 1 },
    { stdout: result({ status: "BLOCKED" }), exitCode: 0 },
    { stdout: result({ status: "MAYBE" }), exitCode: 0 },
    { stdout: JSON.stringify({ status: "CLEAR" }), exitCode: 0 },
    { stdout: "null", exitCode: 0 },
    { stdout: result(), exitCode: null },
  ];
  for (const c of crashes)
    for (const failOn of ["blockers", "never"]) {
      const s = buildSummary({ ...base, stderr: "", ...c, failOn });
      assert.equal(s.status, "ERROR", JSON.stringify(c));
      assert.equal(s.exitCode, 1, JSON.stringify(c));
      assert.doesNotMatch(s.markdown, /CLEAR/, JSON.stringify(c));
      assert.match(s.markdown, /did not finish/);
    }
  const s = buildSummary({ ...base, stdout: "", exitCode: 2, stderr: "```\n<img src=x>\n## heading" });
  const fence = s.markdown.match(/^(`{3,})\n[\s\S]*?\n\1$/m);
  assert.ok(fence && fence[1].length > 3, "stderr sits in a fence longer than the backticks inside it");
  const rest = s.markdown.replace(fence[0], "");
  assert.doesNotMatch(rest, /^## heading/m, "stderr stays inside its code block");
  assert.deepEqual(injected(rest), []);
});

test("crafted names and reasons can't inject links, images, HTML, mentions or lines", () => {
  const evil = "[click](https://evil.example) ![img](https://evil.example/a.png) <img src=x onerror=alert(1)> <script>alert(1)</script> @octocat me@evil.example www.evil.example #12 **bold** | pipe\n## injected\r\n- item \u202Ereversed";
  const r = result({
    reason: evil,
    blocking: [finding({ title: evil, where: evil + ":1", fix: evil, first: evil, severity: evil })],
    other: [finding({ title: evil, severity: "medium" })],
    ignored: [finding({ title: evil, reason: evil })],
    notChecked: [{ pattern: "x", what: evil, how: evil }],
  });
  const s = buildSummary({ ...base, stdout: r, exitCode: 1 });
  assert.deepEqual(injected(s.markdown), []);
  assert.doesNotMatch(s.markdown, /^## injected/m);
  assert.doesNotMatch(s.markdown, /^- item/m);
  assert.doesNotMatch(s.markdown, /\u202E/);
  assert.match(s.markdown, /octocat/, "the text is still shown, escaped");
});

test("escapeText escapes every Markdown character and breaks mentions; codeSpan survives backticks", () => {
  assert.equal(escapeText("a_b*c"), "a\\_b\\*c");
  assert.equal(escapeText("@x #1"), "\\@\u200Bx \\#\u200B1");
  assert.equal(escapeText("x\ny"), "x y");
  assert.equal(codeSpan("src/a.ts:1"), "`src/a.ts:1`");
  for (const s of ["a`b", "a``b`c", "`start", "end`", "```"]) {
    const span = codeSpan(s);
    const fence = span.match(/^`+/)[0];
    assert.ok(!s.includes(fence), `${s}: the fence is longer than any run inside`);
    assert.ok(span.endsWith(fence));
    assert.equal(span.slice(fence.length, -fence.length).trim(), s);
  }
});

test("long fields and long lists are capped", () => {
  assert.ok(escapeText("x".repeat(10_000)).length <= 400);
  assert.ok(codeSpan("y".repeat(10_000)).length <= 400);
  const many = result({ blocking: Array.from({ length: 500 }, (_, i) => finding({ title: "t".repeat(5000), where: `w${i}`.repeat(1000), fix: "f".repeat(5000), first: "r".repeat(5000) })), other: Array.from({ length: 500 }, () => finding({ title: "o".repeat(5000) })) });
  const s = buildSummary({ ...base, stdout: many, exitCode: 1 });
  assert.equal(s.blockers, 500);
  assert.match(s.markdown, /and 450 more/);
  assert.ok(s.markdown.length < 128 * 1024, `summary is ${s.markdown.length} characters`);
  const crash = buildSummary({ ...base, stdout: "", exitCode: 2, stderr: "e".repeat(1_000_000) });
  assert.ok(crash.markdown.length < 16 * 1024);
});

test("key-like values are hidden; names and file:line are kept", () => {
  const keys = ["sk-" + "proj-" + "Ab1".repeat(16), "sk_" + "live_" + "Cd2".repeat(10), "AI" + "za" + "Sy" + "Ef3".repeat(12), "ey" + "JhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.abcdefghijklmnop", "gh" + "p_" + "Gh4".repeat(12), "AK" + "IA" + "ABCDEFGHIJKLMNOP"];
  for (const k of keys) {
    assert.ok(!redact(`key ${k} here`).includes(k), k);
    const s = buildSummary({ ...base, stdout: result({ blocking: [finding({ title: `The key ${k} is in the code`, where: "src/ai.ts:1", fix: k })] }), exitCode: 1 });
    assert.ok(!s.markdown.includes(k) && !s.markdown.includes(k.replace(/[!-/:-@[-`{-~]/g, "\\$&")), k);
  }
  for (const keep of ["VITE_OPENAI_API_KEY", "src/ai.ts:1", "supabase/migrations/20260101_init.sql:4", "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY", "really_long_component_file_name_for_settings_page.tsx"]) assert.equal(redact(keep), keep);
});

test("the Cloud line follows PRIBERRY_NO_TIPS exactly as the CLI does", () => {
  const tip = (env) => buildSummary({ ...base, ...leaky, env }).markdown.includes(CLOUD_TIP);
  assert.equal(CLOUD_TIP, "Run this check on every pull request: priberry.com/cloud");
  assert.equal(tip({}), true);
  assert.equal(tip({ PRIBERRY_NO_TIPS: "1" }), false);
  assert.equal(tip({ PRIBERRY_NO_TIPS: "0" }), true);
  assert.equal(tip({ PRIBERRY_NO_TIPS: "" }), true);
  assert.equal(buildSummary({ ...base, stdout: "", exitCode: 2, env: {} }).markdown.includes(CLOUD_TIP), true);
  assert.ok(read("bin/launch-blockers.mjs").includes(`const CLOUD_TIP = ${JSON.stringify(CLOUD_TIP)};`), "the same line as the CLI");
});

test("inputs: an exact version and a known fail-on, nothing else", () => {
  assert.equal(checkInputs({ version: "0.2.10", failOn: "blockers" }).ok, true);
  assert.equal(checkInputs({ version: "1.0.0", failOn: "never" }).ok, true);
  for (const v of ["latest", "^0.2.9", "0.2", "0.2.x", "*", "0.2.10-beta.1", "", "0.2.9 || 1.0.0", "file:../x", "0.2.9; rm -rf /"]) assert.equal(checkInputs({ version: v, failOn: "blockers" }).ok, false, v);
  for (const f of ["", "BLOCKERS", "high", "always"]) assert.equal(checkInputs({ version: "0.2.10", failOn: f }).ok, false, f);
  const bad = checkInputs({ version: "<img src=x>", failOn: "blockers" });
  assert.deepEqual(injected(bad.markdown), []);
});

test("action.yml pins this release, keeps inputs out of shell code, and pins setup-node by SHA", () => {
  const y = read("action.yml");
  assert.match(y, new RegExp(`version:\\s*\\n\\s*description:[^\\n]*\\n\\s*default:\\s*"?${version.replace(/\./g, "\\.")}"?\\s*\\n`), "the default version is package.json's");
  assert.match(y, /^\s*using: composite$/m);
  assert.doesNotMatch(y, /using: docker/);
  // Only the env: blocks may read inputs; run: blocks get them as environment variables.
  for (const block of y.split(/\n\s*- /).filter((b) => /\brun: \|/.test(b))) assert.doesNotMatch(block.split(/\n\s*env:/)[0], /\$\{\{/, block);
  for (const m of y.matchAll(/uses: ([^\s]+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, `${m[1]} is pinned by full SHA`);
  assert.match(y, /launch-blockers@\$LB_VERSION/);
  assert.match(y, /--json -- /, "the path can't be read as an option");
});

test("publish.yml runs only for release tags, never the moving v0 tag", () => {
  const y = read(".github/workflows/publish.yml");
  const tags = y.match(/tags:\s*\[([^\]]*)\]/)[1].split(",").map((t) => t.trim().replace(/^["']|["']$/g, ""));
  const glob = (g) => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") + "$");
  const matches = (tag) => tags.some((t) => glob(t).test(tag));
  assert.equal(matches("v0"), false);
  assert.equal(matches(`v${version}`), true);
});

test("the README shows the Action pinned by tag and by SHA, with read-only permissions", () => {
  const r = read("README.md");
  assert.match(r, /## GitHub Action/);
  assert.match(r, /uses: priberry-data\/launch-blockers@v0\b/);
  assert.match(r, /uses: priberry-data\/launch-blockers@[0-9a-f<]/);
  assert.match(r, /contents: read/);
});
