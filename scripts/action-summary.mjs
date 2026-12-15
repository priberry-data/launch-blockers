#!/usr/bin/env node
// The GitHub Action's job summary, built from `launch-blockers check --json` (see action.yml).
//
// Every string in the JSON is untrusted: a pull request picks its own file names and SQL table names, and the ignore
// file's reasons are free text. So each one is cleaned (control and direction characters out, one line, a length cap,
// key-like values hidden), then either escaped (every ASCII punctuation character backslash-escaped, and a zero-width
// space after @ and # so GitHub makes no mention, email or issue link) or shown as a code span. A run that didn't end
// with a well-formed answer whose status matches the exit code is a crash: the step fails, whatever fail-on says.
//
//   node scripts/action-summary.mjs --check-inputs   validates LB_VERSION and LB_FAIL_ON
//   node scripts/action-summary.mjs                  reads LB_OUT, LB_ERR, LB_EXIT and writes the summary and outputs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const CLOUD_TIP = "Run this check on every pull request: priberry.com/cloud";
const EXIT_OF = { CLEAR: 0, BLOCKED: 1, "NOT CHECKED": 3 };
const MAX_BLOCKERS = 50;
const MAX_LIST = 20;

// Known key shapes, and any long run of letters and digits in mixed case: shown as [hidden]. The check's JSON never
// carries a key's value (it names keys by kind and line); this is a second line of defence.
const KEYS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bsk-(?:proj-|ant-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g,
  /\b[rsp]k_(?:live|test)_[A-Za-z0-9]{10,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}/g,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bglpat-[A-Za-z0-9_-]{20,}/g,
];
const LONG_TOKEN = /[A-Za-z0-9+=_-]{40,}/g;
export function redact(s) {
  let t = String(s ?? "");
  for (const re of KEYS) t = t.replace(re, "[hidden]");
  return t.replace(LONG_TOKEN, (m) => (/[0-9]/.test(m) && /[a-z]/.test(m) && /[A-Z]/.test(m) ? "[hidden]" : m));
}

// One line of plain text: no control characters, no direction overrides or invisible characters, keys hidden, capped.
function clean(s, max) {
  let t = String(s ?? "").slice(0, max * 8);
  t = t.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "");
  t = redact(t).replace(/\s+/g, " ").trim();
  const chars = Array.from(t);
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : t;
}

// Plain text for Markdown: every ASCII punctuation character escaped (no links, images, HTML, emphasis, tables, math,
// headings), and a zero-width space after @ and # (GitHub still links mentions, emails and issues through escapes).
export function escapeText(s, max = 200) {
  return clean(s, max).replace(/[!-/:-@[-`{-~]/g, "\\$&").replace(/[@#]/g, "$&\u200B");
}

// A code span whose fence is longer than any run of backticks inside, so the text can't close it.
export function codeSpan(s, max = 160) {
  const t = clean(s, max);
  if (!t) return "";
  const longest = Math.max(0, ...(t.match(/`+/g) ?? []).map((r) => r.length));
  const fence = "`".repeat(longest + 1);
  const pad = /^`|`$/.test(t) ? " " : "";
  return `${fence}${pad}${t}${pad}${fence}`;
}

export function checkInputs({ version, failOn }) {
  const problems = [];
  if (!/^\d+\.\d+\.\d+$/.test(String(version ?? ""))) problems.push(`version must be an exact launch-blockers version such as 0.2.10 (no ranges, tags or "latest"); got ${codeSpan(version, 60) || "nothing"}`);
  if (!["blockers", "never"].includes(failOn)) problems.push(`fail-on must be blockers or never; got ${codeSpan(failOn, 60) || "nothing"}`);
  if (!problems.length) return { ok: true };
  return { ok: false, markdown: ["## Launch Blockers: the check did not run", "", ...problems.map((p) => `- ${p}`), ""].join("\n") };
}

const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

// Reads the check's JSON; anything other than a well-formed answer whose status matches the exit code is a crash.
function parse(stdout, exitCode) {
  if (!Number.isInteger(exitCode)) return { error: "it didn't exit normally" };
  if (![0, 1, 3].includes(exitCode)) return { error: `it stopped with exit code ${exitCode}` };
  let r;
  try {
    r = JSON.parse(String(stdout ?? ""));
  } catch {
    return { error: String(stdout ?? "").trim() ? "its output wasn't JSON" : "it printed no answer" };
  }
  if (!r || typeof r !== "object" || !(r.status in EXIT_OF) || !Array.isArray(r.blocking)) return { error: "its answer wasn't one this Action knows" };
  if (EXIT_OF[r.status] !== exitCode) return { error: `its answer didn't match its exit code (${exitCode})` };
  if (r.status === "CLEAR" && r.blocking.length) return { error: "its answer listed blockers without blocking" };
  const list = (x) => (Array.isArray(x) ? x.filter((f) => f && typeof f === "object") : []);
  return { r: { ...r, blocking: list(r.blocking), other: list(r.other), ignored: list(r.ignored), notChecked: list(r.notChecked) } };
}

function fenced(text, maxLines = 20, maxWidth = 200) {
  const lines = String(text ?? "").split(/\r?\n/).filter((l) => l.trim()).slice(-maxLines).map((l) => clean(l, maxWidth));
  if (!lines.length) return [];
  const longest = Math.max(2, ...lines.join("\n").match(/`+/g)?.map((r) => r.length) ?? [0]);
  const fence = "`".repeat(longest + 1);
  return [fence, ...lines, fence, ""];
}

export function buildSummary({ stdout, stderr = "", exitCode, failOn = "blockers", version, path: where = ".", env = process.env }) {
  const tips = !env.PRIBERRY_NO_TIPS || env.PRIBERRY_NO_TIPS === "0";
  const run = `npx launch-blockers@${version} check`;
  const folder = codeSpan(where || ".", 120);
  const out = [];
  const { r, error } = parse(stdout, exitCode);

  if (error) {
    out.push("## Launch Blockers: the check did not finish", "", `launch-blockers ${escapeText(version, 20)} was run on ${folder}, but ${escapeText(error)}. With no answer, nothing here counts as passing, so this step fails.`, "");
    const tail = fenced(stderr);
    if (tail.length) out.push("Last lines it printed:", "", ...tail);
    out.push(`Run ${codeSpan(run)} on your computer to see the error.`, "");
    if (tips) out.push(CLOUD_TIP);
    return { status: "ERROR", blockers: 0, exitCode: 1, markdown: out.join("\n") + "\n", log: `launch-blockers ${version}: the check did not finish (${error}).` };
  }

  const n = r.blocking.length;
  const files = Number.isInteger(r.files) ? `${plural(r.files, "file")} read` : null;
  const about = `in ${folder} (${files ? files + ", " : ""}launch-blockers ${escapeText(version, 20)})`;
  out.push(`## Launch Blockers: ${r.status}`, "");
  if (r.status === "BLOCKED") out.push(`**${plural(n, "thing")} to fix before you launch** ${about}.`, "");
  else if (r.status === "CLEAR") out.push(`Nothing ${about} matches a known leak pattern. CLEAR covers only the known patterns: see what wasn't checked below.`, "");
  else out.push(`The check couldn't read everything it needs ${about}, so it can't say CLEAR.`, "");
  if (r.reason) out.push(`> ${escapeText(r.reason, 400)}`, "");

  r.blocking.slice(0, MAX_BLOCKERS).forEach((f, i) => {
    const fix = [f.first, f.fix].filter(Boolean).map((x) => escapeText(x, 300)).join(" ");
    out.push(`${i + 1}. **${escapeText(f.title)}** (${escapeText(f.severity, 20)})  `, `   ${[codeSpan(f.where), fix].filter(Boolean).join(": ")}`);
  });
  if (n > MAX_BLOCKERS) out.push("", `…and ${n - MAX_BLOCKERS} more.`);
  if (n) out.push("");

  const list = (head, items, line) => {
    if (!items.length) return;
    out.push(head, "", ...items.slice(0, MAX_LIST).map((x) => `- ${line(x)}`));
    if (items.length > MAX_LIST) out.push(`- …and ${items.length - MAX_LIST} more`);
    out.push("");
  };
  list("**Also worth a look** (doesn't block):", r.other, (f) => [escapeText(f.title), codeSpan(f.where)].filter(Boolean).join(" "));
  list("**Ignored** in `.launch-blockers-ignore` (a person should have checked each one):", r.ignored, (f) => `${escapeText(f.title)}: ${escapeText(f.reason)}`);
  list("**Not checked** (CLEAR never covers these):", r.notChecked, (x) => escapeText(x.what));

  if (n) out.push(`Fix prompts to paste into your AI builder: run ${codeSpan(run)} in this folder.`, "");
  if (r.status === "NOT CHECKED" && failOn === "blockers") out.push("This step fails on NOT CHECKED (fail-on: blockers), the same way the deploy guard asks instead of passing.", "");
  if (tips) out.push(CLOUD_TIP);

  const fails = r.status !== "CLEAR" && failOn !== "never";
  return { status: r.status, blockers: n, exitCode: fails ? 1 : 0, markdown: out.join("\n") + "\n", log: `launch-blockers ${version}: ${r.status}${n ? `, ${plural(n, "blocker")}` : ""}.` };
}

// ---- When run by action.yml ----

function writeOutputs(o) {
  if (!process.env.GITHUB_OUTPUT) return;
  fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(o).map(([k, v]) => `${k}=${String(v).replace(/[\r\n]/g, " ")}`).join("\n") + "\n");
}
function writeSummary(markdown) {
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  const dir = process.env.LB_TMP || fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || process.cwd(), "launch-blockers-"));
  const file = path.join(dir, "summary.md");
  fs.writeFileSync(file, markdown);
  return file;
}
const readOr = (f) => {
  try {
    return f ? fs.readFileSync(f, "utf8") : "";
  } catch {
    return "";
  }
};

function main(argv) {
  const version = process.env.LB_VERSION ?? "";
  const failOn = process.env.LB_FAIL_ON ?? "";
  if (argv.includes("--check-inputs")) {
    const c = checkInputs({ version, failOn });
    if (c.ok) return 0;
    const file = writeSummary(c.markdown);
    writeOutputs({ status: "ERROR", blockers: 0, "summary-file": file });
    console.log("::error title=Launch Blockers::The inputs aren't valid. See the job summary.");
    return 1;
  }
  const exit = process.env.LB_EXIT;
  const stderr = readOr(process.env.LB_ERR);
  const s = buildSummary({ stdout: readOr(process.env.LB_OUT), stderr, exitCode: /^\d+$/.test(exit ?? "") ? Number(exit) : null, failOn, version, path: process.env.LB_PATH || ".", env: process.env });
  const file = writeSummary(s.markdown);
  writeOutputs({ status: s.status, blockers: s.blockers, "summary-file": file });
  console.log(s.log);
  if (s.status === "ERROR" && stderr.trim()) {
    // The tool's own error, with workflow commands switched off so nothing in it can act on the run.
    const token = crypto.randomBytes(16).toString("hex");
    console.log(`::stop-commands::${token}`);
    console.log(stderr.split(/\r?\n/).slice(-40).map((l) => redact(l).slice(0, 400)).join("\n"));
    console.log(`::${token}::`);
  }
  if (s.exitCode) console.log(`::error title=Launch Blockers::${s.status === "ERROR" ? "The check did not finish" : s.status === "BLOCKED" ? `${s.blockers} blocker${s.blockers === 1 ? "" : "s"} to fix before launch` : "NOT CHECKED"}. See the job summary.`);
  return s.exitCode;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
