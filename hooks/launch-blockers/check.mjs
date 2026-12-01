// launch-blockers check: reads a project on this computer and says BLOCKED, CLEAR or NOT CHECKED.
// check(dir) reads the folder with greenlitlab's reader, adds every file name (for the notes on what wasn't checked)
// and the ignore file, and hands the Map to checkFiles (check-files.mjs), which also runs on files held in memory.
import fs from "node:fs";
import path from "node:path";
import { readFolder } from "./scan.mjs";
import { checkFiles, IGNORE_FILE, LIST_SKIP, SCHEMA } from "./check-files.mjs";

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
  try {
    input.files.set(IGNORE_FILE, fs.readFileSync(path.join(root, IGNORE_FILE)));
  } catch {
    input.files.delete(IGNORE_FILE);
  }
  return checkFiles(input.files, { ...input.opts, dir });
}
