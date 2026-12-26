// The Next.js check (src/next-hole.mjs): versions, lockfile formats, and what blocks, is listed, or is left alone.
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { check, checkFiles, render, IGNORE_FILE } from "../src/check.mjs";
import { isAffected, hasNewerHole, lockedVersions, nextHole, locksFor } from "../src/next-hole.mjs";
import { readTree } from "./tree.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = (next = "15.2.4", extra = {}) => JSON.stringify({ name: "app", scripts: { build: "next build" }, dependencies: { next, react: "19.0.0" }, ...extra });
const npm = (...v) => JSON.stringify({ lockfileVersion: 3, packages: Object.fromEntries([["", { name: "app" }], ...v.map((x, i) => [`${i ? `node_modules/p${i}/` : ""}node_modules/next`, { version: x }]), ["node_modules/next-themes", { version: "15.2.4" }]]) });
const pnpm = (v) => `lockfileVersion: '9.0'\n\npackages:\n\n  next-themes@0.4.6:\n    resolution: {integrity: x}\n\n  next@${v}:\n    resolution: {integrity: x}\n\nsnapshots:\n\n  next@${v}(react-dom@19.0.0(react@19.0.0))(react@19.0.0):\n    dependencies: {}\n`;
const PAGE = { "app/page.tsx": "export default function Page() { return null; }\n" };
const run = (files) => nextHole(new Map(Object.entries(files)));
const sev = (files) => run(files).findings.map((f) => f.severity);

function project(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-next-"));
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

test("the affected versions are the advisory's, at both ends of every range", () => {
  for (const v of ["14.3.0-canary.77", "14.3.0-canary.87", "15.0.0", "15.0.4", "15.1.0", "15.1.8", "15.2.4", "15.2.5", "15.3.5", "15.4.7", "15.5.6", "15.6.0-canary.57", "16.0.0", "16.0.6", "16.1.0-canary.11"]) assert.ok(isAffected(v), v);
  for (const v of ["13.5.11", "14.2.35", "14.3.0-canary.76", "15.0.5", "15.1.9", "15.2.6", "15.3.6", "15.4.8", "15.5.7", "15.5.31", "15.6.0-canary.58", "16.0.7", "16.0.10", "16.1.0-canary.12", "16.1.0", "16.5.3", "latest", "^15.2.4", ""]) assert.ok(!isAffected(v), v);
});

test("every lockfile format gives the version of next, and of nothing else", () => {
  assert.deepStrictEqual(lockedVersions("package-lock.json", npm("15.2.4", "14.2.3")), ["15.2.4", "14.2.3"]);
  assert.deepStrictEqual(lockedVersions("package-lock.json", JSON.stringify({ lockfileVersion: 1, dependencies: { next: { version: "15.2.4" }, a: { version: "1.0.0", dependencies: { next: { version: "16.0.1" } } } } })), ["15.2.4", "16.0.1"]);
  assert.deepStrictEqual(lockedVersions("pnpm-lock.yaml", pnpm("15.2.4")), ["15.2.4"]);
  assert.deepStrictEqual(lockedVersions("pnpm-lock.yaml", "packages:\n\n  /next/13.0.0_react@18.0.0:\n    dev: false\n\n  /next@15.2.4(react@19.0.0):\n    dev: false\n"), ["13.0.0", "15.2.4"]);
  assert.deepStrictEqual(lockedVersions("yarn.lock", `next-themes@^0.4.0:\n  version "0.4.6"\n\nnext@15.2.4:\n  version "15.2.4"\n  resolved "x"\n`), ["15.2.4"]);
  assert.deepStrictEqual(lockedVersions("yarn.lock", `"next@npm:^15.0.0, next@npm:15.2.4":\n  version: 15.2.4\n  resolution: "next@npm:15.2.4"\n`), ["15.2.4"]);
  assert.deepStrictEqual(lockedVersions("bun.lock", `{ "packages": { "next": ["next@15.2.4", "", {}, "sha512-x"], "next-themes": ["next-themes@0.4.6", ""], } }`), ["15.2.4"]);
  assert.strictEqual(lockedVersions("package-lock.json", "{ not json"), null);
});

test("an affected version with an App Router page blocks, in every lockfile format", () => {
  for (const lock of [{ "package-lock.json": npm("15.2.4") }, { "pnpm-lock.yaml": pnpm("15.2.4") }, { "yarn.lock": `next@15.2.4:\n  version "15.2.4"\n` }, { "bun.lock": `{"packages":{"next":["next@15.2.4",""]}}` }]) {
    const dir = project({ ...PAGE, "package.json": pkg(), ...lock });
    const r = same(dir);
    assert.strictEqual(r.status, "BLOCKED");
    const f = r.blocking.find((x) => x.id === "next:critical-hole:package.json");
    assert.strictEqual(f.severity, "critical");
    assert.strictEqual(f.where, Object.keys(lock)[0]);
    assert.match(f.fix, { "package-lock.json": /npm install next@15/, "pnpm-lock.yaml": /pnpm add next@15/, "yarn.lock": /yarn add next@15/, "bun.lock": /bun add next@15/ }[f.where]);
    assert.match(render(r), /lets a stranger run code on your server/);
  }
});

test("the update stays on the app's own major version", () => {
  const cmd = (v) => run({ ...PAGE, "package.json": pkg(v), "package-lock.json": npm(v) }).findings[0].fix;
  assert.match(cmd("16.0.3"), /next@16\b/);
  assert.match(cmd("15.0.1"), /next@15\b/);
  assert.match(cmd("14.3.0-canary.80"), /next@14\b/);
});

test("left alone: a fixed version, the Pages Router, a static export, and a project that never runs Next.js", () => {
  const lock = { "package-lock.json": npm("15.2.4") };
  assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg("^15.2.4"), "package-lock.json": npm("15.5.31") }), []);
  assert.deepStrictEqual(sev({ "pages/index.tsx": "", "package.json": pkg(), "package-lock.json": npm("16.5.3") }), []);
  assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg(), ...lock, "next.config.mjs": `export default { output: "export" };` }), []);
  assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg("15.2.4", { scripts: { build: "vite build" } }), ...lock }), []);
  assert.deepStrictEqual(sev({ ...PAGE, "node_modules/x/package.json": pkg(), "node_modules/x/app/page.js": "", "package.json": "{}" }), []);
});

test("a commented-out export and a standalone build still have a server", () => {
  for (const c of [`export default {\n  // output: "export",\n};`, `export default { /* output: "export" */ };`, `export default { output: "standalone" };`]) assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg(), "package-lock.json": npm("15.2.4"), "next.config.mjs": c }), ["critical"]);
});

test("listed, not blocking: files that disagree about the version, or an export only some of the time", () => {
  assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg("^15.2.4"), "package-lock.json": npm("15.2.4"), "pnpm-lock.yaml": pnpm("15.5.9") }), ["medium"]);
  assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg("15.5.9"), "package-lock.json": npm("15.2.4") }), ["medium"]);
  assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg(), "package-lock.json": npm("15.2.4"), "bun.lockb": "\u0000" }), ["medium"]);
  assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg(), "package-lock.json": npm("15.2.4"), "next.config.js": `module.exports = { output: process.env.CI ? "export" : undefined };` }), ["medium"]);
});

const newer = (files) => run(files).findings.map((f) => [f.id, f.severity]);
const LISTED = [["next:newer-holes:package.json", "medium"]];

test("the newer holes: the versions are the advisories', at both ends", () => {
  for (const v of ["10.0.0", "12.3.4", "13.5.11", "14.2.35", "15.0.0", "15.5.7", "15.5.24", "15.5.27", "16.0.0", "16.0.10", "16.3.3", "16.4.0"]) assert.ok(hasNewerHole(v), v);
  for (const v of ["9.5.5", "15.5.28", "15.5.31", "16.4.1", "16.5.3", "17.0.0", "latest", ""]) assert.ok(!hasNewerHole(v), v);
});

test("a version behind the newer fixes is listed once and doesn't block, on either router", () => {
  for (const v of ["14.2.35", "15.5.7", "15.5.27", "16.0.10", "16.4.0"]) assert.deepStrictEqual(newer({ ...PAGE, "package.json": pkg(v), "package-lock.json": npm(v) }), LISTED, v);
  assert.deepStrictEqual(newer({ "pages/index.tsx": "", "package.json": pkg(), "package-lock.json": npm("15.2.4") }), LISTED);
  const r = same(project({ ...PAGE, "package.json": pkg("16.0.10"), "pnpm-lock.yaml": pnpm("16.0.10") }));
  assert.notStrictEqual(r.status, "BLOCKED");
  assert.match(run({ ...PAGE, "package.json": pkg("16.0.10"), "pnpm-lock.yaml": pnpm("16.0.10") }).findings[0].fix, /pnpm add next@16\b/);
});

test("the December 2025 hole and the newer ones are one finding: the same update closes both", () => {
  assert.deepStrictEqual(newer({ ...PAGE, "package.json": pkg(), "package-lock.json": npm("15.2.4") }), [["next:critical-hole:package.json", "critical"]]);
});

test("Next.js 14 and older: says there is no fixed release, and to move to 15", () => {
  for (const files of [{ "package.json": pkg("14.2.16"), "package-lock.json": npm("14.2.16") }, { "package.json": pkg("^14.2.0") }]) {
    const [f] = run({ ...PAGE, ...files }).findings;
    assert.match(f.fix, /Move to Next\.js 15 \(npm install next@15\).*Version 14 had no release/);
    assert.match(f.prompt, /one major version at a time/);
  }
});

test("the newer holes are left alone: no image optimizer, a static export, a fixed copy in any lockfile", () => {
  const old = { ...PAGE, "package.json": pkg("^16.0.0"), "package-lock.json": npm("16.0.10") };
  for (const c of ["export default { images: { unoptimized: true } };", `export default { images: { loader: "custom", loaderFile: "./l.js" } };`]) {
    const r = run({ ...old, "next.config.mjs": c });
    assert.deepStrictEqual(r.findings, [], c);
    assert.ok(r.notes.length === 1 && /runs on Windows/.test(r.notes[0].how), c);
  }
  assert.ok(!run({ ...PAGE, "package.json": pkg("16.3.3"), "package-lock.json": npm("16.3.3"), "next.config.mjs": "export default { images: { unoptimized: true } };" }).notes.some((n) => /Windows/.test(n.how)));
  assert.deepStrictEqual(newer({ ...old, "next.config.mjs": "export default {\n  // images: { unoptimized: true },\n};" }), LISTED);
  assert.deepStrictEqual(newer({ ...old, "next.config.mjs": `export default { output: "export" };` }), []);
  assert.deepStrictEqual(newer({ ...old, "pnpm-lock.yaml": pnpm("16.5.3") }), []);
});

test("no lockfile: an exact version counts, a range installs a fixed one", () => {
  assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg("15.2.4") }), ["critical"]);
  assert.deepStrictEqual(sev({ ...PAGE, "package.json": pkg("^15.2.4") }), []);
});

test("two lockfiles, both affected: it blocks, and names a file with that file's version", () => {
  const [f] = run({ ...PAGE, "package.json": pkg("^15.5.4"), "package-lock.json": npm("15.5.4"), "pnpm-lock.yaml": pnpm("15.2.4") }).findings;
  assert.strictEqual(f.severity, "critical");
  assert.strictEqual(f.where, "package-lock.json");
  assert.match(f.title, /15\.5\.4/);
});

test("a lockfile that can't be read is said out loud", () => {
  for (const lock of [{ "bun.lockb": "\u0000" }, { "package-lock.json": "{ not json" }]) {
    const r = run({ ...PAGE, "package.json": pkg("^15.2.4"), ...lock });
    assert.deepStrictEqual(r.findings, []);
    assert.ok(r.notes.some((n) => n.pattern === "next-version"));
  }
});

test("a workspace app uses the lockfile above it, and its own when it has one", () => {
  const app = { "apps/web/package.json": pkg(), "apps/web/src/app/page.tsx": "", "package.json": "{}" };
  const [f] = run({ ...app, "pnpm-lock.yaml": pnpm("15.2.4") }).findings;
  assert.strictEqual(f.id, "next:critical-hole:apps/web/package.json");
  assert.strictEqual(f.where, "pnpm-lock.yaml");
  assert.deepStrictEqual(locksFor("apps/web", (n) => ["pnpm-lock.yaml", "apps/web/yarn.lock"].includes(n)), ["apps/web/yarn.lock"]);
  assert.strictEqual(same(project({ ...app, "pnpm-lock.yaml": pnpm("15.2.4") })).status, "BLOCKED");
});

test("a Next.js project is told where to see every other known hole; other projects aren't", () => {
  assert.ok(run({ ...PAGE, "package.json": pkg("16.5.3"), "package-lock.json": npm("16.5.3") }).notes.some((n) => /npm audit/.test(n.how)));
  assert.deepStrictEqual(run({ "package.json": JSON.stringify({ dependencies: { vite: "7.0.0" } }) }), { findings: [], notes: [] });
});

test("a person can ignore it with a reason, and the deploy guard holds the deploy", () => {
  const files = { ...PAGE, "package.json": pkg(), "package-lock.json": npm("15.2.4") };
  const r = check(project({ ...files, [IGNORE_FILE]: "next:critical-hole:package.json never online\n" }));
  assert.ok(!r.blocking.some((f) => f.id.startsWith("next:")));
  assert.strictEqual(r.ignored[0].reason, "never online");
  const dir = project(files);
  const g = spawnSync(process.execPath, [path.join(ROOT, "hooks", "launch-blockers", "guard.mjs")], { cwd: dir, input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "vercel --prod" }, cwd: dir }), encoding: "utf8" });
  assert.match(g.stdout, /"deny"/);
  assert.match(g.stdout, /Next\.js version that lets a stranger run code/);
});
