#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { version: VERSION } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

const HELP = `launch-blockers ${VERSION}: the ways AI-built apps leak their users' data, checked before you launch.

  npx launch-blockers check [folder]     BLOCKED, CLEAR or NOT CHECKED for a project on this computer
  npx launch-blockers check --json       the same, as JSON
  npx launch-blockers install            add the skill and the deploy guard to Claude Code for this project
  npx launch-blockers install --global   the same, for every project
  npx launch-blockers list               every pattern, with the incident behind it, and the AI toolchain checks
  npx launch-blockers rules              write the 1-in-5 File (security rules for your AI builder) into AGENTS.md
  npx launch-blockers rules --claude     the same, into CLAUDE.md (--cursor: .cursor/rules/launch-blockers.mdc)
  npx launch-blockers rules --print      print the rules, to paste into Lovable Knowledge or .windsurfrules
  npx launch-blockers panic <provider>   a key leaked: what to do, in order (panic alone lists the providers)

Exit codes for check: 0 CLEAR, 1 BLOCKED, 3 NOT CHECKED, 2 a usage mistake or an error.
Your code is read on this computer and never sent anywhere.
The human report ends with one line about Priberry Cloud; PRIBERRY_NO_TIPS=1 leaves it out.`;
const CLOUD_TIP = "Run this check on every pull request: priberry.com/cloud";

// Exit 2 for a usage mistake or a crash, so it can never be read as 1 (BLOCKED) or 0 (CLEAR).
process.on("uncaughtException", (e) => {
  console.error(`launch-blockers: ${e?.message || e}`);
  process.exit(2);
});
let opt, positionals;
try {
  ({ values: opt, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: "boolean" }, global: { type: "boolean" }, claude: { type: "boolean" }, cursor: { type: "boolean" }, print: { type: "boolean" }, help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" } } }));
} catch (e) {
  console.error(`launch-blockers: ${e.message}\n\n${HELP}`);
  process.exit(2);
}
const cmd = positionals[0];

if (opt.version) console.log(VERSION);
else if (opt.help || !cmd) console.log(HELP);
else if (cmd === "check") {
  const { check, render } = await import("../src/check.mjs");
  const r = check(positionals[1] || ".");
  if (opt.json) console.log(JSON.stringify(r, null, 2));
  else {
    const color = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
    console.log(render(r, { color }));
    // One line about Priberry Cloud, in the human report only (never with --json). PRIBERRY_NO_TIPS=1 turns it off.
    if (!process.env.PRIBERRY_NO_TIPS || process.env.PRIBERRY_NO_TIPS === "0") console.log(color ? `\x1b[2m${CLOUD_TIP}\x1b[0m` : CLOUD_TIP);
  }
  process.exitCode = { CLEAR: 0, BLOCKED: 1, "NOT CHECKED": 3 }[r.status];
} else if (cmd === "install") {
  const { install } = await import("../src/install.mjs");
  try {
    const done = install({ global: opt.global, dir: positionals[1] || ".", version: VERSION });
    console.log(`launch-blockers installed for Claude Code${opt.global ? " (every project)" : ""}:\n${done.map((d) => `  ${d}`).join("\n")}\n\nDeploy commands are now checked first. If Claude Code is already open, restart it (or open /hooks) so it loads the guard.\nThen ask Claude: "run the launch-blockers skill".`);
  } catch (e) {
    console.error(`launch-blockers: ${e.message}`);
    process.exitCode = 2;
  }
} else if (cmd === "list") {
  const { patterns } = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "patterns.json"), "utf8"));
  if (opt.json) console.log(JSON.stringify(patterns, null, 2));
  else {
    patterns.forEach((p, i) => console.log(`${String(i + 1).padStart(2)}. ${p.title}  [${p.severity}, ${p.detection}]\n    ${p.incidents.map((x) => `${x.date} ${x.title}`).join(" · ") || "rule: " + (p.rules[0]?.source_name || "")}`));
    console.log("\nPlus the AI bill check: a paid AI call anyone on the internet can make you pay for (no sign-in, no request limit, no spending cap).\n    https://priberry.com/research/ai-bill/");
    console.log("\nPlus the Next.js check: a locked Next.js version with the critical hole of December 2025, which lets a stranger run code on your server. Versions behind three later critical fixes are listed and don't block.\n    https://priberry.com/research/nextjs-critical-hole/");
    // The AI toolchain checks: crumplelab's rules for the agent setup a repository ships (also run by crumple scan).
    const { RULES } = await import("../src/toolchain.mjs");
    console.log(`\nPlus ${RULES.length} AI toolchain checks on the agent setup this repository ships (hooks, MCP servers, approvals, agent workflows, hidden text):`);
    for (const r of RULES) console.log(`    ${r.rule.padEnd(22)} [${r.severity}] ${r.title}\n    ${" ".repeat(22)} ${r.ref}`);
  }
} else if (cmd === "rules") {
  const { writeRules, rulesText } = await import("../src/rules.mjs");
  if (opt.claude && opt.cursor) {
    console.error("launch-blockers: pick one of --claude and --cursor (run it twice for both)");
    process.exitCode = 2;
  } else if (opt.print) process.stdout.write(rulesText());
  else {
    try {
      const { file, action } = writeRules({ dir: positionals[1] || ".", which: opt.claude ? "claude" : opt.cursor ? "cursor" : "agents" });
      const said = { created: "wrote", added: "added the rules to the end of", updated: "updated the rules in", unchanged: "already up to date:" }[action];
      console.log(`launch-blockers: ${said} ${file}\nThe rules sit between launch-blockers markers; run this again to update them. Nothing outside the markers is touched.`);
    } catch (e) {
      console.error(`launch-blockers: ${e.message}`);
      process.exitCode = 2;
    }
  }
} else if (cmd === "panic") {
  const { panicData, findProvider, listProviders, renderPanic } = await import("../src/panic.mjs");
  const data = panicData();
  if (!positionals[1]) console.log(listProviders(data));
  else {
    const p = findProvider(data, positionals.slice(1).join(" "));
    if (p) console.log(renderPanic(p, data));
    else {
      console.error(`launch-blockers: no Key Panic entry for "${positionals.slice(1).join(" ")}"\n\n${listProviders(data)}`);
      process.exitCode = 2;
    }
  }
} else {
  console.error(`launch-blockers: unknown command "${cmd}"\n\n${HELP}`);
  process.exitCode = 2;
}
