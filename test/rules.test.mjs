import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { applyBlock, targetFor, rulesText, START, END, CURSOR_FRONTMATTER } from "../src/rules.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN = path.join(ROOT, "bin", "launch-blockers.mjs");
const run = (...args) => spawnSync("node", [BIN, ...args], { encoding: "utf8" });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "lb-rules-"));
const count = (s, sub) => s.split(sub).length - 1;

test("rules: a re-run replaces the block between the markers, never duplicates it, and keeps the user's text", () => {
  const dir = tmp();
  const file = path.join(dir, "AGENTS.md");
  fs.writeFileSync(file, "# Our project\n\nUse pnpm.\n");
  assert.equal(run("rules", dir).status, 0);
  const once = fs.readFileSync(file, "utf8");
  assert.ok(once.startsWith("# Our project\n\nUse pnpm.\n\n" + START + "\n"), "user text first, untouched, then a blank line");
  assert.equal(run("rules", dir).status, 0);
  assert.equal(fs.readFileSync(file, "utf8"), once, "the second run changes nothing");
  // Text the user adds after the block survives an update of the block.
  fs.writeFileSync(file, once.replace(/(## Rules\n)/, "$1OLD LINE\n") + "\nMy own rule after the block.\n");
  assert.match(run("rules", dir).stdout, /updated/);
  const after = fs.readFileSync(file, "utf8");
  assert.equal(count(after, START), 1);
  assert.equal(count(after, END), 1);
  assert.ok(!after.includes("OLD LINE"));
  assert.ok(after.startsWith("# Our project\n\nUse pnpm.\n"));
  assert.ok(after.endsWith("\nMy own rule after the block.\n"));
  fs.rmSync(dir, { recursive: true });
});

test("rules: one marker on its own, or end before start, changes nothing and exits 2", () => {
  const dir = tmp();
  const file = path.join(dir, "AGENTS.md");
  for (const text of [`notes\n${START}\nhalf a block, the end marker deleted\nmore notes\n`, `${END}\nx\n${START}\n`, `${START}\na\n${END}\n${START}\nb\n${END}\n`]) {
    fs.writeFileSync(file, text);
    const r = run("rules", dir);
    assert.equal(r.status, 2, text);
    assert.match(r.stderr, /nothing was changed/);
    assert.equal(fs.readFileSync(file, "utf8"), text);
  }
  fs.rmSync(dir, { recursive: true });
});

test("rules: Windows folders and CRLF files", () => {
  const w = path.win32;
  assert.equal(targetFor("C:\\Users\\me\\my app", "agents", w), "C:\\Users\\me\\my app\\AGENTS.md");
  assert.equal(targetFor("C:\\Users\\me\\my app", "claude", w), "C:\\Users\\me\\my app\\CLAUDE.md");
  assert.equal(targetFor("C:\\Users\\me\\my app\\", "cursor", w), "C:\\Users\\me\\my app\\.cursor\\rules\\launch-blockers.mdc");
  assert.equal(targetFor("D:/work/app", "cursor", w), "D:\\work\\app\\.cursor\\rules\\launch-blockers.mdc");
  // A file saved with Windows line endings keeps them, and a re-run is still a no-op.
  const crlf = "# Notes\r\nkeep\r\n";
  const a = applyBlock(crlf, rulesText());
  assert.equal(a.action, "added");
  assert.ok(a.text.startsWith(crlf + "\r\n" + START + "\r\n"));
  assert.ok(!/[^\r]\n/.test(a.text), "every line ends in CRLF");
  assert.equal(applyBlock(a.text, rulesText()).action, "unchanged");
  // And on this machine, a real folder with a space in its name.
  const dir = path.join(tmp(), "my app");
  fs.mkdirSync(dir);
  assert.equal(run("rules", dir, "--cursor").status, 0);
  const mdc = fs.readFileSync(path.join(dir, ".cursor", "rules", "launch-blockers.mdc"), "utf8");
  assert.ok(mdc.startsWith(CURSOR_FRONTMATTER + START), "frontmatter first, outside the markers");
  assert.match(mdc, /^alwaysApply: true$/m);
  assert.equal(run("rules", dir, "--cursor").status, 0);
  assert.equal(fs.readFileSync(path.join(dir, ".cursor", "rules", "launch-blockers.mdc"), "utf8"), mdc);
  fs.rmSync(path.dirname(dir), { recursive: true });
});

test("rules: --print writes the file to stdout and nothing to disk; --claude goes to CLAUDE.md", () => {
  const dir = tmp();
  const r = spawnSync("node", [BIN, "rules", "--print"], { encoding: "utf8", cwd: dir });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, fs.readFileSync(path.join(ROOT, "rules", "AGENTS.md"), "utf8").replace(/\r\n/g, "\n"));
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal(spawnSync("node", [BIN, "rules", "--claude"], { encoding: "utf8", cwd: dir }).status, 0);
  assert.deepEqual(fs.readdirSync(dir), ["CLAUDE.md"]);
  assert.equal(run("rules", dir, "--claude", "--cursor").status, 2);
  fs.rmSync(dir, { recursive: true });
});

test("the 1-in-5 File: every number is a published study figure, next to its page; the seven tools are named", () => {
  const md = rulesText();
  assert.ok(md.split("\n").length <= 60, "about 50 lines");
  const prose = md.replace(/\]\([^)]*\)/g, "]").replace(/`[^`]*`/g, "");
  const numbers = (prose.match(/\d[\d,.]*\d|\d/g) || []).map((n) => n.replace(/[.,]$/, ""));
  const allowed = new Set(["1", "5", "7", "30", "44", "322", "37", "1,167", "2.0"]); // 2.0 is Apache-2.0
  for (const n of numbers) assert.ok(allowed.has(n), `"${n}" isn't a published study figure`);
  const cites = [
    ["About 1 in 5 public Lovable apps would leak data or keys", "https://priberry.com/research/lovable-leaks/"],
    ["About 1 in 7 public Lovable apps with a database would leave personal data open to anyone: 44 of 322", "https://priberry.com/research/lovable-open-tables/"],
    ["About 1 in 30 public Lovable apps would ship an AI key to every visitor: 37 of 1,167", "https://priberry.com/research/lovable-ai-keys/"],
  ];
  for (const [claim, url] of cites) {
    const line = md.split("\n").find((l) => l.includes(claim));
    assert.ok(line, claim);
    assert.ok(line.includes(`(${url})`), `${claim} links ${url}`);
  }
  // The role / WITH CHECK rule has no study behind it yet: no number, no link, no study.
  const role = md.split("\n").find((l) => l.includes("WITH CHECK` as well as"));
  assert.ok(role);
  assert.ok(!/\d|study|research|priberry|\]\(/i.test(role), role);
  assert.match(md, /https:\/\/greenlit\.priberry\.com\/blockers\/key-panic\//);
  // The versions to stay above change with time, so the line links the guide that is kept up to date.
  const next = md.split("\n").find((l) => l.startsWith("- Next.js:"));
  assert.match(next, /`next@15\.5\.28` or `next@16\.4\.1`.*\(https:\/\/greenlit\.priberry\.com\/guides\/vulnerable-nextjs\/\)/);
  const footer = md.slice(md.indexOf("## Check before you ship"));
  const names = ["Launch Blockers", "Rolelock", "Meterlock", "Data Map", "Package Guard", "Greenlit", "Snapshot", "Crumple", "Tare", "MarkOS"];
  for (const t of names) assert.ok(footer.includes(`**${t}**`), t);
  assert.deepEqual([...footer.matchAll(/^- \*\*([^*]+)\*\*/gm)].map((m) => m[1]), names, "all ten, in order");
  assert.match(footer, /ten free, open-source tools/);
  assert.match(footer, /`npx rolelock@0\.1\.3 \.\/my-app`/);
  assert.match(footer, /MarkOS\*\*: an AI exec team on your own computer/);
  assert.match(md, /Apache-2\.0/);
});
