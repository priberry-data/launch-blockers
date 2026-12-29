// launch-blockers checkFiles: the check over files held in memory (a Map of path to content, as greenlitlab's
// scanFiles takes), with no disk, git or network. It says BLOCKED, CLEAR or NOT CHECKED. The pattern-matching is
// Greenlit's project scan; this file decides what blocks a launch and, just as important, says out loud what no file
// scan can see, so "CLEAR" never means more than it checked. check.mjs reads a folder on this computer into the
// same Map for the command line and the deploy guard.
import { scanFiles, HOSTED_LIMITS } from "./scan-files.mjs";
import { checkToolchain, wantsPath } from "./toolchain.mjs";
import { aiBill } from "./ai-bill.mjs";
import { nextHole } from "./next-hole.mjs";


// Findings whose leak the simulator plays get a link to a replay of exactly that leak, on a pretend app.
// Keep SIMULATED in step with the switches in simulator/sim.js. REPLAY maps each Greenlit finding to the first
// simulated pattern in data/patterns.json that lists it; test/replay.test.mjs fails when the two drift apart.
const SIM = "https://greenlit.priberry.com/blockers/simulator/";
export const SIMULATED = new Set(["no-rls", "open-policy", "firebase-open-rules", "public-storage", "secret-in-frontend", "service-role-in-frontend", "env-committed", "unauthenticated-function", "webhook-unverified", "hardcoded-auth-secret", "rls-user-metadata", "definer-skips-rls"]);
export const REPLAY = Object.freeze({ "lb:public-read": "open-policy", "scan:no-rls": "no-rls", "scan:policy-true": "open-policy", "scan:public-read": "open-policy", "scan:firebase-open": "firebase-open-rules", "scan:firebase-signed-in": "firebase-open-rules", "scan:public-bucket": "public-storage", "scan:storage-open": "public-storage", "scan:public-secret": "secret-in-frontend", "scan:key-in-code": "secret-in-frontend", "scan:ai-in-browser": "secret-in-frontend", "scan:google-key": "secret-in-frontend", "scan:key-returned": "secret-in-frontend", "scan:key-in-build": "secret-in-frontend", "scan:service-role-literal": "service-role-in-frontend", "scan:service-role-client": "service-role-in-frontend", "scan:env-tracked": "env-committed", "scan:verify-jwt": "unauthenticated-function", "scan:webhook": "webhook-unverified", "scan:hardcoded-auth-secret": "hardcoded-auth-secret", "scan:auth-secret-fallback": "hardcoded-auth-secret", "scan:policy-user-metadata": "rls-user-metadata", "scan:view-auth-users": "definer-skips-rls", "scan:view-definer": "definer-skips-rls", "scan:matview-exposed": "definer-skips-rls", "scan:definer-function": "definer-skips-rls" });
const replayOf = (id) => {
  const pat = REPLAY[String(id).split(":").slice(0, 2).join(":")];
  return pat ? `${SIM}#v=1&p=${pat}` : null;
};

// Anything this serious stops the deploy. Medium and low are shown but don't block.
const BLOCKS = new Set(["critical", "high"]);
export const SCHEMA = 2;
// A table that holds something about a person. Reading all of it, with no login, is the leak in the news.
// Names that are sensitive whatever their columns: messages, payments, health records, documents, credentials.
const SENSITIVE_WORDS = String.raw`messages?|chats?|conversations?|payments?|invoices?|orders?|transactions?|patients?|medical|health_?records?|appointments?|bookings?|addresses|documents?|uploads?|notes?|secrets?|credentials?|passwords?|(api|access|refresh|auth)_?(keys?|tokens?)|sessions?|kyc|verifications?|identities|applications?|applicants?|candidates?|employees?|submissions?|contacts?|leads?|emails?|phones?|tickets?`;
// Names that often hold people, but are also often public on purpose (Supabase's own starter makes profiles readable by
// everyone). These block when the table has personal columns (email, phone, address...) or when its columns aren't in the repo.
const PEOPLE_WORDS = String.raw`users?|profiles?|accounts?|customers?|members?|subscriptions?|students?|comments?|reviews?|wallets?|referrals?|signups?|waitlists?|registrations?|feedback|surveys?|responses?|kyc|records?|guests?|attendees?|clients?|tenants?|parents?|children|kids|drivers?|riders?|staff|teams?|organizations?|orgs?|companies|health|ids`;

// A table name as lower-case words joined by "_", so the lists above match however it is written: "ChatMessages",
// "chat-messages", "chat messages" and "APIKeys" read as chat_messages and api_keys.
const words = (t) => String(t).replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").toLowerCase();

// A name matches a list if its words do ("ChatMessages" -> chat_messages) or the name as written does, the way it was
// matched before words were split ("APIkeys", "eMails", "IDs", "ORDERs").
const listMatch = (list) => {
  const split = new RegExp(`(^|_)(${list})(_|$)`);
  const asWritten = new RegExp(`(^|[^a-z0-9])(${list})([^a-z0-9]|$)`, "i");
  return (t) => split.test(words(t)) || asWritten.test(String(t));
};
const isSensitive = listMatch(SENSITIVE_WORDS);
const isPeople = listMatch(PEOPLE_WORDS);

// Folders the "what wasn't checked" notes never look in.
export const LIST_SKIP = new Set(["node_modules", ".git", "dist", "build", ".next", ".vercel", ".netlify", ".wrangler", "coverage"]);
// .launch-blockers-ignore: one finding per line, its id then the reason a person checked it, e.g.
//   scan:verify-jwt:stripe-webhook   signed webhook: verifies the Stripe-Signature header itself
// An id with a space in it (a quoted table name such as "user profiles") is written in double quotes, as render shows it:
//   "scan:no-rls:user profiles"   RLS is on in the dashboard, checked 1 Dec
// A line without a reason is ignored itself, so nothing gets waved through by accident. Ignored findings are always listed.
export const IGNORE_FILE = ".launch-blockers-ignore";
function readIgnores(text) {
  return String(text ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.match(/^("(?:[^"\\]|\\.)*")\s+(.+)$/) ?? l.match(/^(\S+)\s+(.+)$/))
    .filter((m) => m && m[2].replace(/[\s.\-_*#x]/gi, "").length >= 8) // a reason, not padding
    .map((m) => ({ id: m[1].startsWith('"') ? unquote(m[1]) : m[1], reason: m[2].trim() }))
    .filter((r) => r.id);
}
const unquote = (q) => {
  try {
    return JSON.parse(q);
  } catch {
    return null;
  }
};
// An id as a person writes it back into the ignore file: quoted when it holds a space or starts with a quote.
export const ignoreId = (id) => (/[\s"]/.test(id) ? JSON.stringify(id) : id);
// Files whose content can change the answer: code, SQL, rules, config, .env. A path scanFiles had to drop (absolute,
// "..", NUL, the same as another) that looks like one of these means part of the project went unread.
const COULD_MATTER = /\.(sql|rules|toml|json|jsonc|js|jsx|ts|tsx|mjs|cjs|py|vue|svelte|astro|ya?ml)$|(^|\/)(\.env[^/]*|\.dev\.vars)$/i;
const textOf = (v) => (v == null ? null : typeof v === "string" ? v : new TextDecoder("utf-8", { ignoreBOM: true }).decode(v));
// greenlitlab's folder reader leaves a marker for a file it reads later, and a reader on the Map for it.
const LAZY = Symbol.for("greenlitlab.scanFiles.lazy");

// One entry of the Map as greenlitlab's reader left it: its content, or null when it can't be read.
function entry(map, k, v) {
  if (v !== LAZY) return v;
  try {
    return map[LAZY]?.(k) ?? null;
  } catch {
    return null;
  }
}

// The AI toolchain checks (crumplelab's src/toolchain.mjs) over the agent setup files in the Map: agent settings,
// hooks, MCP configs, workflows, package.json scripts and the instruction files agents read.
function toolchainFindings(map) {
  const files = new Map();
  for (const [k, v] of map) {
    const name = String(k).replace(/\\/g, "/").replace(/^(\.\/)+/, "");
    if (!wantsPath(name)) continue;
    const content = entry(map, k, v);
    if (content != null && typeof content !== "symbol") files.set(name, content);
  }
  return checkToolchain(files).map((f) => ({ id: f.id, severity: f.severity, where: f.where, title: f.title, why: f.why, fix: f.fix, first: null, prompt: f.prompt, ref: f.ref, ...(f.line ? { line: f.line } : {}) }));
}

// files: a Map (or a plain object) of path, relative to the project, to content, or null for a file whose content
// wasn't sent. "\" in a path is read as "/".
// opts: as greenlitlab's scanFiles (tracked, prefix, nested, built, truncated, and the limits maxFindings, maxBytes and
// deadlineMs), plus dir, the name shown in the result.
export function checkFiles(input, opts = {}) {
  const shown = opts.dir ?? ".";
  // One time limit for the whole check: what the scan used is gone when the AI bill check starts.
  const limit = (v, d) => (typeof v === "number" && v >= 0 ? v : d);
  const now = typeof opts.now === "function" ? opts.now : Date.now;
  const deadlineMs = limit(opts.deadlineMs, HOSTED_LIMITS.deadlineMs);
  const started = deadlineMs === Infinity ? 0 : now();
  const msLeft = () => (deadlineMs === Infinity ? Infinity : deadlineMs - (now() - started));
  let scan;
  try {
    scan = scanFiles(input, opts);
  } catch (e) {
    return { schema: SCHEMA, status: "NOT CHECKED", dir: shown, files: 0, reason: e.message, blocking: [], other: [], ignored: [], notChecked: [] };
  }
  const map = input instanceof Map ? input : new Map(Object.entries(input));
  // Every file name the caller knows of (another checkout counts by its folder name), for the notes below.
  const files = [...map.keys(), ...(opts.nested ?? [])].map((k) => String(k).replace(/\\/g, "/").replace(/^(\.\/)+/, "")).filter((k) => !k.endsWith("/") && !k.startsWith("../") && !k.split("/").slice(0, -1).some((d) => LIST_SKIP.has(d)));
  const notChecked = [];
  if (files.some((f) => /supabase|firebase|firestore|\.rules$/i.test(f))) {
    notChecked.push({ pattern: "live-db-differs", what: "Your live database", how: "Rules changed in the Supabase or Firebase console never show up in files. Check the live app: npx greenlitlab <your-app-url> --mine" });
  }
  notChecked.push({ pattern: "client-side-auth", what: "Who-can-see-what logic in your own code", how: "No pattern scan can judge this. The launch-blockers skill walks your agent through it." });
  if (files.some((f) => /(^|\/)supabase(\/|$)/i.test(f))) {
    notChecked.push({ pattern: "raise-own-role", what: "Whether a signed-in user can give themselves an admin role, a paid plan or credits", how: "That needs every rule and function read together. Check it with: npx rolelock" });
  }
  notChecked.push({ pattern: "agent-setup-home", what: "The agent setup in your own home folder (~/.claude, ~/.cursor, ~/.codex)", how: "Only the repository's agent files are read here. Check your own with: npx crumplelab scan" });
  if (scan.gitUnavailable) notChecked.push({ pattern: "env-committed", what: "Whether a .env file is committed", how: "This folder isn't a git repository (or git isn't installed), so tracked files couldn't be listed." });

  // Other checkouts inside this one (git worktrees, submodules) are skipped as separate projects. One where the app's
  // own code would live (supabase/, src/, app/...) is the app, so nothing was really checked.
  const nested = scan.nested ?? [];
  if (nested.length) notChecked.push({ pattern: "nested-checkout", what: `Separate checkouts inside this folder: ${nested.slice(0, 5).join(", ")}${nested.length > 5 ? ` and ${nested.length - 5} more` : ""}`, how: "Each is its own project. Run npx launch-blockers check inside any of them you deploy." });
  const core = nested.filter((n) => /(^|\/)(supabase|src|app|migrations|functions|api|server|lib|pages|db|database|firebase)$/.test(n));

  const base = { schema: SCHEMA, dir: shown, files: scan.files };
  if (core.length) return { ...base, status: "NOT CHECKED", reason: `${core.join(", ")} ${core.length > 1 ? "are separate checkouts" : "is a separate checkout"} (it has its own .git), so the app's code there wasn't read. Run the check inside it.`, blocking: [], other: [], ignored: [], notChecked };
  // A partial read is not a clean read: say why instead of answering CLEAR for files that were never opened. Blockers
  // found in the files that were read still block.
  // A path that couldn't be used (absolute, "..", NUL, the same as another file) hides that file from the check.
  const dropped = (scan.skippedPaths ?? []).filter((p) => COULD_MATTER.test(String(p.path).replace(/\\/g, "/").replace(/\?+/g, "")));
  let partial = dropped.length
    ? `Some files weren't read because their paths can't be used: ${dropped.slice(0, 5).map((p) => `${p.path} (${p.reason})`).join(", ")}${dropped.length > 5 ? ` and ${dropped.length - 5} more` : ""}.`
    : scan.files === 0
      ? "No code files were found here."
      : scan.unread?.length
        ? `Some files that matter couldn't be read: ${scan.unread.slice(0, 5).join(", ")}${scan.unread.length > 5 ? ` and ${scan.unread.length - 5} more` : ""}.`
        : scan.stopped
          ? `The check stopped early (${{ findings: `${scan.stopped.limit} findings`, bytes: `${scan.stopped.limit} bytes read`, time: `${scan.stopped.limit} ms` }[scan.stopped.reason] ?? scan.stopped.reason}), so not every file was read.`
          : scan.truncated
            ? `The project has more than ${scan.files} code files, which is more than one check reads. Run npx launch-blockers check on the app's own folder.`
            : null;
  // A whole table readable by anyone is fine for products or courses and a leak for people's data: block those.
  const findings = [];
  const toolchain = toolchainFindings(map);
  for (const f of scan.findings) {
    if (f.id === "scan:public-read:everyone" && Array.isArray(f.tables)) {
      const people = f.tables.filter((t) => isSensitive(t.table) || t.people || (isPeople(t.table) && t.known !== true));
      const rest = f.tables.filter((t) => !people.includes(t));
      for (const t of people)
        findings.push({ id: `lb:public-read:${t.table}`, severity: "high", where: t.where, title: `Anyone on the internet can read every row of "${t.table}"`, why: `A Row Level Security policy on "${t.table}" lets everyone read with the condition true, and the table looks like it holds information about people. This is the leak in CVE-2025-48757 and in the Moltbook incident.`, fix: "Limit reads to the row's owner (auth.uid() = the owner column), or to signed-in users who need it.", first: null, prompt: `In my database, the table "${t.table}" has a Row Level Security policy that lets anyone read every row (the condition is true). Tell me what personal information it holds. Then write a new migration that drops every policy that lets everyone read it and adds one so a user can only read their own rows (auth.uid() = the owner column). If you have to add that column, fill it in for the rows that already exist, or tell me which rows have no owner: nobody sees those afterwards. If some fields must be public, copy them, existing rows included, into a separate public table kept in step by a trigger (security definer, with search_path set to ''). If visitors add rows here without signing in, such as a contact form, keep that working. Don't edit old migrations. Show me the SQL.` });
      if (rest.length) findings.push({ ...f, tables: rest, title: `${rest.length} table${rest.length > 1 ? "s" : ""} can be read in full by everyone`, why: `${rest.map((t) => t.table).join(", ")}. Each has a policy whose condition is simply "true". That is fine for a public list such as products or courses, and a leak for anything about people.` });
      continue;
    }
    findings.push(f);
  }
  findings.push(...toolchain);
  const next = nextHole(map, { read: (k, v) => entry(map, k, v) });
  findings.push(...next.findings);
  notChecked.push(...next.notes);
  const bill = aiBill(map, { read: (k, v) => entry(map, k, v), maxBytes: limit(opts.maxBytes, HOSTED_LIMITS.maxBytes), msLeft });
  findings.push(...bill.findings);
  notChecked.push(...bill.notes);
  if (bill.stopped) partial ||= `The check stopped early (${bill.stopped === "time" ? `${deadlineMs} ms` : `${opts.maxBytes} bytes read`}), before the AI bill check.`;
  const ignores = readIgnores(textOf(map.get(IGNORE_FILE)));
  const ignored = [];
  const live = [];
  for (const f of findings) {
    const rule = ignores.find((i) => i.id === f.id);
    if (rule) ignored.push({ ...f, reason: rule.reason });
    else live.push({ ...f, replay: replayOf(f.id) });
  }
  const blocking = live.filter((f) => BLOCKS.has(f.severity));
  const other = live.filter((f) => !BLOCKS.has(f.severity));
  if (partial) {
    if (blocking.length && scan.files === 0) return { ...base, status: "BLOCKED", reason: "No app code files were found here, so only the agent setup was checked: these blockers are in it.", blocking, other, ignored, notChecked };
    if (blocking.length) return { ...base, status: "BLOCKED", reason: `${partial} Some files couldn't be checked, so there may be more: these blockers were found in the ones that were.`, blocking, other, ignored, notChecked };
    return { ...base, status: "NOT CHECKED", reason: partial, blocking: [], other: [], ignored: [], notChecked };
  }
  return { ...base, status: blocking.length ? "BLOCKED" : "CLEAR", blocking, other, ignored, notChecked };
}

export function render(r, { color = false } = {}) {
  const c = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  const safe = (s) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "?");
  r = JSON.parse(JSON.stringify(r), (k, v) => (typeof v === "string" ? safe(v) : v));
  const head = { BLOCKED: c("1;31", "BLOCKED"), CLEAR: c("1;32", "CLEAR"), "NOT CHECKED": c("1;33", "NOT CHECKED") }[r.status];
  const lines = [`launch-blockers · ${head}`, ""];
  if (r.reason) lines.push(`  ${r.reason}`, "");
  if (r.blocking.length) {
    lines.push(`${r.blocking.length} thing${r.blocking.length > 1 ? "s" : ""} to fix before you launch:`);
    r.blocking.forEach((f, i) => lines.push(``, `${i + 1}. ${f.title}  [${f.severity}]`, `   ${f.where}`, `   ${f.why}`, `   Fix prompt for your builder:`, `   ${c("2", String(f.prompt).replace(/\n/g, "\n   "))}`, ...(f.replay ? [`   Watch this leak happen on a pretend app: ${f.replay}`] : []), ...(f.ref && !f.replay ? [`   Background: ${f.ref}`] : [])));
    lines.push("", `Checked one yourself and it's fine (say, RLS turned on in the dashboard)? Add a line to ${IGNORE_FILE}: its id from the list below, then why. Only a person should do this, never an agent.`, ...r.blocking.map((f) => `   ${ignoreId(f.id)}`), "");
  } else if (r.status === "CLEAR") lines.push(`Nothing in the ${r.files} files read matches a known leak pattern.`, "");
  if (r.ignored?.length) lines.push(`Ignored by you in ${IGNORE_FILE}:`, ...r.ignored.map((f) => `  - ${f.title} (${f.id}): ${f.reason}`), "");
  if (r.other.length) lines.push(`Also worth a look (doesn't block): ${r.other.map((f) => (String(f.id).startsWith("ai-bill:") ? `${f.title} (${f.where})` : f.title)).join("; ")}`, "");
  if (r.notChecked.length) {
    lines.push("Not checked (CLEAR never covers these):");
    r.notChecked.forEach((n) => lines.push(`  - ${n.what}: ${n.how}`));
    lines.push("");
  }
  lines.push("Read on this computer; your code wasn't sent anywhere. Patterns: github.com/priberry-data/launch-blockers");
  return lines.join("\n");
}
