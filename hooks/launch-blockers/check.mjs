// launch-blockers check: reads a project on this computer and says BLOCKED, CLEAR or NOT CHECKED.
// check(dir) reads the folder with greenlitlab's reader, adds every file name (for the notes on what wasn't checked)
// and the ignore file, and hands the Map to checkFiles (check-files.mjs), which also runs on files held in memory.
import fs from "node:fs";
import path from "node:path";
import { readFolder } from "./scan.mjs";
import { checkFiles, IGNORE_FILE, LIST_SKIP, SCHEMA } from "./check-files.mjs";
import { TOOLCHAIN_FILES, TOOLCHAIN_DIRS, MAX_BYTES } from "./toolchain.mjs";

import { nextProjects, locksFor, MAX_LOCK_BYTES } from "./next-hole.mjs";

export * from "./check-files.mjs";

function listFiles(root, max = 4000) {
  const out = [];
  const stack = [root];
  while (stack.length && out.length < max) {
    const dir = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {}
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) LIST_SKIP.has(e.name) || stack.push(full);
      else if (e.isFile()) out.push(path.relative(root, full).split(path.sep).join("/"));
    }
  }
  return out;
}

// The agent setup files the AI toolchain checks read: Greenlit's reader skips .claude/ and never reads Markdown.
// Root-level files and folders only, the same paths toolchain.mjs's wantsPath accepts from memory.
function readToolchain(root, files) {
  const add = (name) => {
    const cur = files.get(name);
    if (cur != null) return; // already read, or left for greenlitlab's reader to read later
    try {
      const full = path.join(root, ...name.split("/"));
      const st = fs.statSync(full);
      if (st.isFile() && st.size <= MAX_BYTES) files.set(name, fs.readFileSync(full));
    } catch {}
  };
  const list = (dir, dirsOnly) => {
    try {
      return fs.readdirSync(path.join(root, ...dir.split("/")), { withFileTypes: true }).filter((e) => (dirsOnly ? e.isDirectory() : !e.isDirectory())).map((e) => e.name);
    } catch {
      return [];
    }
  };
  for (const f of TOOLCHAIN_FILES) add(f);
  for (const d of TOOLCHAIN_DIRS) {
    const dirs = d.endsWith("/*") ? list(d.slice(0, -2), true).map((x) => `${d.slice(0, -2)}/${x}`) : [d];
    for (const dir of dirs) for (const e of list(dir, false)) add(`${dir}/${e}`);
  }
}

// The lockfiles of projects that run Next.js, for the Next.js check: Greenlit's reader only notes that a lockfile exists.
function readNextLocks(root, files) {
  const disk = (name) => {
    try {
      const full = path.join(root, ...name.split("/"));
      const st = fs.statSync(full);
      return st.isFile() && st.size <= MAX_LOCK_BYTES ? fs.readFileSync(full, "utf8") : null;
    } catch {
      return null;
    }
  };
  for (const { dir } of nextProjects([...files.keys()], disk)) for (const l of locksFor(dir, (n) => files.has(n))) if (files.get(l) == null) files.set(l, disk(l));
}

// The folder on this computer: greenlitlab's reader, plus every file name (for the notes on what wasn't checked)
// and the ignore file.
export function check(dir = ".") {
  const root = path.resolve(dir);
  let input;
  try {
    input = readFolder(root);
  } catch (e) {
    return { schema: SCHEMA, status: "NOT CHECKED", dir, files: 0, reason: e.message, blocking: [], other: [], ignored: [], notChecked: [] };
  }
  for (const f of listFiles(root)) if (!input.files.has(f)) input.files.set(f, null);
  readToolchain(root, input.files);
  readNextLocks(root, input.files);
  try {
    input.files.set(IGNORE_FILE, fs.readFileSync(path.join(root, IGNORE_FILE)));
  } catch {
    input.files.delete(IGNORE_FILE);
  }
  return checkFiles(input.files, { ...input.opts, dir });
}
