// Runs one hook from a settings file the way Claude Code does (code.claude.com/docs/en/hooks): with `args`, the program is started
// directly, with no shell, after ${CLAUDE_PROJECT_DIR} and ${CLAUDE_PLUGIN_ROOT} are filled in; without, the command goes to a shell.
// Usage: node run-hook.mjs <settings.json> < hook-input.json. HOOK_PATH replaces PATH for the hook.
import fs from "node:fs";
import { spawnSync } from "node:child_process";
const hook = JSON.parse(fs.readFileSync(process.argv[2], "utf8")).hooks.PreToolUse.flatMap((m) => m.hooks).find((h) => JSON.stringify(h).includes("/launch-blockers/guard.mjs"));
if (!hook) { console.error("no guard hook in the settings"); process.exit(9); }
const env = { ...process.env };
if (process.env.HOOK_PATH) { for (const k of Object.keys(env)) if (/^path$/i.test(k)) delete env[k]; env.PATH = process.env.HOOK_PATH; }
const fill = (s) => s.replace(/\$\{(CLAUDE_PROJECT_DIR|CLAUDE_PLUGIN_ROOT)\}/g, (_, k) => process.env[k] ?? "");
const opts = { input: fs.readFileSync(0), env, encoding: "utf8" };
const r = hook.args ? spawnSync(fill(hook.command), hook.args.map(fill), opts) : spawnSync("bash", ["-c", hook.command], opts);
process.stdout.write(r.stdout ?? "");
process.stderr.write(r.stderr ?? "");
// A hook that can't start, or ends with a code of its own, holds the command only when it says onFailure: "block".
process.exit(!r.error && (r.status === 0 || r.status === 2) ? r.status : hook.onFailure === "block" ? 2 : 1);
