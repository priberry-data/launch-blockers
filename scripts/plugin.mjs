// Builds the Claude Code plugin's deploy guard: hooks/launch-blockers/ (the guard with its own copy of the check,
// the same files `npx launch-blockers install` writes) and hooks/hooks.json (the same PreToolUse entry install
// writes, pointed at the plugin's folder). A plugin is fetched without node_modules, so everything it runs is here.
// Run after changing src/ or the version: npm run plugin. test/plugin.test.mjs fails when these are out of date.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeGuardBundle, guardCommand, hookEntry } from "../src/install.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PLUGIN_COMMAND = guardCommand("node", `"\${CLAUDE_PLUGIN_ROOT}/hooks/launch-blockers/guard.mjs"`, "disable the launch-blockers plugin in /plugin");

export function build(root = ROOT) {
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const hooks = path.join(root, "hooks");
  writeGuardBundle(path.join(hooks, "launch-blockers"), version);
  fs.writeFileSync(path.join(hooks, "hooks.json"), JSON.stringify({ description: "launch-blockers deploy guard: checks the project before a deploy command runs", hooks: { PreToolUse: [hookEntry(PLUGIN_COMMAND)] } }, null, 2) + "\n");
  return version;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = path.join(ROOT, ".claude-plugin", "plugin.json");
  const v = build();
  const m = JSON.parse(fs.readFileSync(manifest, "utf8"));
  m.version = v;
  fs.writeFileSync(manifest, JSON.stringify(m, null, 2) + "\n");
  console.log(`built the plugin's deploy guard for ${v}: hooks/launch-blockers/, hooks/hooks.json, .claude-plugin/plugin.json`);
}
