// launch-blockers rules: writes the 1-in-5 File (rules/AGENTS.md) into a project, where the AI builder reads it.
// It only ever touches the block between its own markers: a re-run replaces that block, anything else in the
// file stays exactly as it was, and a file with only one of the markers is left alone.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const START = "<!-- launch-blockers rules: start (npx launch-blockers rules updates this block) -->";
export const END = "<!-- launch-blockers rules: end -->";
const START_RE = /<!-- launch-blockers rules: start\b[^>]*-->/g;
const END_RE = /<!-- launch-blockers rules: end\b[^>]*-->/g;
// Cursor reads .mdc rule files; alwaysApply puts the rules in every request.
export const CURSOR_FRONTMATTER = "---\ndescription: Security rules from Launch Blockers (the 1-in-5 File). Apply them to every change.\nglobs:\nalwaysApply: true\n---\n";

export const rulesText = () => fs.readFileSync(path.join(ROOT, "rules", "AGENTS.md"), "utf8").replace(/\r\n/g, "\n");

// Where the rules go. `p` is node's path module; tests pass path.win32 to check Windows folders.
export function targetFor(dir, which = "agents", p = path) {
  const root = p.resolve(dir);
  if (which === "claude") return p.join(root, "CLAUDE.md");
  if (which === "cursor") return p.join(root, ".cursor", "rules", "launch-blockers.mdc");
  return p.join(root, "AGENTS.md");
}

// Puts the marked block into `existing` (null when there's no file yet). Returns the new text and what changed.
export function applyBlock(existing, rules, { frontmatter = "" } = {}) {
  const body = `${START}\n${rules.replace(/\r\n/g, "\n").trimEnd()}\n${END}`;
  if (existing == null) return { text: `${frontmatter}${body}\n`, action: "created" };
  const eol = existing.includes("\r\n") ? "\r\n" : "\n";
  const block = body.replace(/\n/g, eol);
  const starts = [...existing.matchAll(START_RE)];
  const ends = [...existing.matchAll(END_RE)];
  if (starts.length === 0 && ends.length === 0) {
    const sep = existing === "" ? "" : existing.endsWith("\n") ? eol : eol + eol; // a blank line before the block
    return { text: `${existing}${sep}${block}${eol}`, action: "added" };
  }
  if (starts.length !== 1 || ends.length !== 1 || ends[0].index < starts[0].index)
    throw new Error("the launch-blockers markers in this file aren't one start and one end, in that order, so nothing was changed. Fix or remove them and run it again.");
  const from = starts[0].index;
  const to = ends[0].index + ends[0][0].length;
  const text = existing.slice(0, from) + block + existing.slice(to);
  return { text, action: text === existing ? "unchanged" : "updated" };
}

export function writeRules({ dir = ".", which = "agents" } = {}) {
  const file = targetFor(dir, which);
  let existing = null;
  try {
    existing = fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const { text, action } = applyBlock(existing, rulesText(), { frontmatter: which === "cursor" ? CURSOR_FRONTMATTER : "" });
  if (action !== "unchanged") {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  return { file, action };
}
