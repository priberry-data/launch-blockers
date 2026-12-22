// Copies Meterlock's analysis into src/ai-bill/, unedited, from a released tag of its repository:
//   npm run ai-bill -- v0.1.1 [path to a meterlock checkout, default ../meterlock]
// Meterlock isn't on npm, so its files travel inside this package (and inside the deploy guard). Only the files
// analyze.mjs imports are copied: none of them touches the disk, a process or the network. SOURCE.json records the
// tag and a hash of each file; test/ai-bill.test.mjs fails when a copy was edited.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const [tag, repo = path.join(ROOT, "..", "meterlock")] = process.argv.slice(2);
if (!/^v\d+\.\d+\.\d+$/.test(tag ?? "")) {
  console.error("Usage: npm run ai-bill -- v<version> [path to a meterlock checkout]");
  process.exit(2);
}
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
const out = path.join(ROOT, "src", "ai-bill");
const files = {};
const todo = ["analyze.mjs"];
while (todo.length) {
  const f = todo.pop();
  if (files[f]) continue;
  const text = git("show", `${tag}:src/check/${f}`).replace(/\r\n/g, "\n");
  files[f] = text;
  for (const m of text.matchAll(/^(?:import|export)\b[^;]*?\bfrom\s+"([^"]+)"/gm)) {
    if (!/^\.\/[\w-]+\.mjs$/.test(m[1])) throw new Error(`${f} imports ${m[1]}, which can't be copied`);
    todo.push(m[1].slice(2));
  }
}
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) if (f.endsWith(".mjs") && !files[f]) fs.rmSync(path.join(out, f));
const hashes = {};
for (const f of Object.keys(files).sort()) {
  fs.writeFileSync(path.join(out, f), files[f]);
  hashes[f] = crypto.createHash("sha256").update(files[f]).digest("hex");
}
fs.writeFileSync(path.join(out, "SOURCE.json"), JSON.stringify({ repo: "https://github.com/priberry-data/meterlock", tag, commit: git("rev-parse", `${tag}^{commit}`).trim(), license: "Apache-2.0", files: hashes }, null, 2) + "\n");
console.log(`copied ${Object.keys(files).length} files from meterlock ${tag} into src/ai-bill/`);
