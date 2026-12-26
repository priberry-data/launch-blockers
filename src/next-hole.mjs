// The Next.js check: does this project lock a Next.js version with the critical hole of 3 December 2025
// (GHSA-9qr9-h5gf-34mp, "React2Shell"), which lets a stranger run code on the server? The App Router is affected, the
// Pages Router isn't. Reads package.json, the lockfile and next.config; no network. Imports nothing, so the deploy
// guard carries a copy.
//
// It blocks only when everything agrees: the project runs Next.js, has an App Router page, isn't a static export, and
// every Next.js version in its lockfile is affected. When the files disagree the finding is listed and doesn't block.
// Priberry's December 2026 study used the same rules: priberry.com/research/nextjs-critical-hole/
export const REF = "https://github.com/vercel/next.js/security/advisories/GHSA-9qr9-h5gf-34mp";
export const LOCKS = ["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock"];
export const MAX_LOCK_BYTES = 32 * 1024 * 1024;

// [first affected, first fixed], from the advisory's ranges. The last two are canary lines its text names.
const RANGES = [
  ["14.3.0-canary.77", "15.0.5"],
  ["15.1.0-canary.0", "15.1.9"],
  ["15.2.0-canary.0", "15.2.6"],
  ["15.3.0-canary.0", "15.3.6"],
  ["15.4.0-canary.0", "15.4.8"],
  ["15.5.0-canary.0", "15.5.7"],
  ["15.6.0-canary.0", "15.6.0-canary.58"],
  ["16.0.0-canary.0", "16.0.7"],
  ["16.1.0-canary.0", "16.1.0-canary.12"],
];

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const parse = (v) => {
  const m = VERSION.exec(String(v).trim());
  return m && { n: [+m[1], +m[2], +m[3]], pre: m[4] ? m[4].split(".") : null };
};
// Semantic versioning order: a pre-release comes before its release, numbers compare as numbers.
function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a.n[i] !== b.n[i]) return a.n[i] - b.n[i];
  if (!a.pre || !b.pre) return a.pre ? -1 : b.pre ? 1 : 0;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const [x, y] = [a.pre[i], b.pre[i]];
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    if (x === y) continue;
    const [nx, ny] = [/^\d+$/.test(x), /^\d+$/.test(y)];
    if (nx && ny) return +x - +y;
    if (nx !== ny) return nx ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}
export function isAffected(version) {
  const v = parse(version);
  return !!v && RANGES.some(([from, to]) => compare(v, parse(from)) >= 0 && compare(v, parse(to)) < 0);
}

// Every version of the package "next" a lockfile holds. null when the file can't be read as that kind of lockfile.
export function lockedVersions(name, text) {
  const out = new Set();
  const all = (re) => {
    for (const m of text.matchAll(re)) out.add(m[1]);
  };
  if (/(^|\/)(package-lock|npm-shrinkwrap)\.json$/.test(name)) {
    let j;
    try {
      j = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch {
      return null;
    }
    for (const [k, p] of Object.entries(j?.packages ?? {})) if (/(^|\/)node_modules\/next$/.test(k) && p?.version && (!p.name || p.name === "next")) out.add(p.version);
    const walk = (deps, depth) => {
      for (const [k, d] of Object.entries(deps ?? {})) {
        if (k === "next" && d?.version) out.add(d.version);
        if (d?.dependencies && depth < 50) walk(d.dependencies, depth + 1);
      }
    };
    if (!j?.packages) walk(j?.dependencies, 0);
  } else if (name.endsWith("pnpm-lock.yaml")) all(/^ {2}['"]?\/?next[@/](\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)/gm);
  else if (name.endsWith("yarn.lock")) all(/^"?next@[^\n]*:\r?\n {2}version:? "?([^"\s]+)/gm);
  else if (name.endsWith("bun.lock")) all(/:\s*\[\s*"next@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)"/g);
  else return null;
  return [...out].filter(parse);
}

const dirOf = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const under = (dir, rest) => (dir ? `${dir}/${rest}` : rest);
const up = (dir) => {
  const out = [dir];
  while (dir) out.push((dir = dirOf(dir)));
  return out;
};
const SKIP = /(^|\/)(node_modules|\.next|dist|build|out|\.git)\//;
const RUNS_NEXT = /(^|[\s;&|/"'])next(\s|$|["'])/;
const APP_PAGE = /^(src\/)?app\/(.*\/)?page\.(jsx?|tsx?|mdx)$/;
const CONFIG = /(^|\/)next\.config\.(js|mjs|cjs|ts|mts)$/;
const asText = (v) => (v == null || typeof v === "symbol" ? null : typeof v === "string" ? v : new TextDecoder().decode(v));

// The projects here that run Next.js: { dir, spec }. read(path) gives a file's content, or null.
export function nextProjects(names, read) {
  const out = [];
  for (const name of names) {
    if (!/(^|\/)package\.json$/.test(name) || SKIP.test(name)) continue;
    let j;
    try {
      j = JSON.parse(asText(read(name)).replace(/^\uFEFF/, ""));
    } catch {
      continue;
    }
    const spec = j?.dependencies?.next ?? j?.devDependencies?.next;
    if (typeof spec !== "string" || !Object.values(j.scripts ?? {}).some((s) => RUNS_NEXT.test(String(s)))) continue;
    out.push({ dir: dirOf(name), spec });
  }
  return out;
}
// The lockfiles that decide what a project installs: those beside it, or in the nearest folder above that has any.
export function locksFor(dir, has) {
  for (const d of up(dir)) {
    const found = [...LOCKS, "bun.lockb"].map((l) => under(d, l)).filter(has);
    if (found.length) return found;
  }
  return [];
}

const ADD = { "pnpm-lock.yaml": "pnpm add", "yarn.lock": "yarn add", "bun.lock": "bun add", "bun.lockb": "bun add" };
const WHY = "This version has a critical hole made public on 3 December 2025 (CVE-2025-55182, also called React2Shell). On an app that uses the App Router, a stranger can send one request and run their own code on your server, with no login. That gives them your secret keys and your data. Attackers have used it widely. Some hosts block the known attacks, but only an update closes the hole.";

// files: the check's Map of path to content. read(path, value): one entry's content, or null. Returns { findings, notes }.
export function nextHole(files, { read = (k, v) => v } = {}) {
  const findings = [];
  const notes = [];
  try {
    const keys = new Map();
    for (const k of files.keys()) keys.set(String(k).replace(/\\/g, "/").replace(/^(\.\/)+/, ""), k);
    const names = [...keys.keys()];
    const get = (name) => asText(read(keys.get(name), files.get(keys.get(name))));
    const projects = nextProjects(names, get);
    if (!projects.length) return { findings, notes };
    notes.push({ pattern: "known-holes", what: "Other known holes in Next.js and the rest of your packages", how: "Only the critical Next.js hole of December 2025 is checked here. For the full list run: npm audit (or pnpm audit, yarn audit, bun audit)" });
    for (const { dir, spec } of projects) {
      const inside = names.filter((n) => !SKIP.test(n) && (!dir || n.startsWith(`${dir}/`))).map((n) => (dir ? n.slice(dir.length + 1) : n));
      if (!inside.some((n) => APP_PAGE.test(n))) continue;
      const config = inside.filter((n) => CONFIG.test(n) && !n.includes("/")).map((n) => get(under(dir, n)) ?? "").join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      if (/\boutput\s*:\s*["'`]export["'`]/.test(config)) continue; // plain files: no server to attack
      const pinned = parse(spec.replace(/^[=v\s]+/, "")) ? spec.replace(/^[=v\s]+/, "").trim() : null;
      const locks = locksFor(dir, (n) => keys.has(n));
      const versions = new Set();
      const unread = [];
      let from = null;
      for (const l of locks) {
        const text = get(l);
        const v = text == null || text.length > MAX_LOCK_BYTES ? null : lockedVersions(l, text);
        if (!v) unread.push(l);
        else for (const x of v) versions.add(x);
        if (v?.some(isAffected)) from ??= l;
      }
      const note = (why) => notes.push({ pattern: "next-version", what: `Which Next.js version ${dir ? `${dir}/` : "this app"} installs (${why})`, how: "Run: npx --no next --version. If it says 15 or 16, compare it with the fixed versions: nextjs.org/blog/CVE-2025-66478" });
      if (!versions.size) {
        if (pinned) versions.add(pinned);
        else {
          if (unread.length) note(`${unread.join(", ")} couldn't be read`);
          continue; // no lockfile and a range: a new install gets a fixed version
        }
      }
      const all = [...versions];
      const bad = all.filter(isAffected);
      if (!bad.length) {
        if (unread.length) note(`${unread.join(", ")} couldn't be read`);
        continue;
      }
      const conditional = /\boutput\s*:/.test(config) && /["'`]export["'`]/.test(config);
      const sure = bad.length === all.length && !unread.length && !conditional && (!pinned || isAffected(pinned));
      const v = bad[0];
      const major = v.startsWith("16.") ? "16" : v.startsWith("14.") ? "14" : "15";
      const add = ADD[(locks.find((l) => l === from) ?? locks[0] ?? "").split("/").pop()] ?? "npm install";
      const cmd = `${add} next@${major}`;
      const doubt = conditional ? "The settings make a static export only some of the time, and the export has no server to attack." : `The files disagree (${[pinned && `package.json asks for ${pinned}`, `the lockfiles hold ${all.join(", ")}`, unread.length && `${unread.join(", ")} couldn't be read`].filter(Boolean).join("; ")}), so your live app may already run a fixed version. Check with: npx --no next --version`;
      findings.push({
        id: `next:critical-hole:${under(dir, "package.json")}`,
        severity: sure ? "critical" : "medium",
        where: from ?? under(dir, "package.json"),
        title: sure ? `Next.js ${v} lets a stranger run code on your server` : `Next.js ${v}, which has a critical hole, is still in your lockfile`,
        why: sure ? WHY : `${WHY} ${doubt}`,
        fix: `Update Next.js (${cmd}), deploy, then change your secret keys if the app was online on this version.`,
        first: null,
        prompt: `My app uses Next.js ${v}, which has a critical security hole (${REF}).${dir ? ` The app is in the folder ${dir}.` : ""} Update Next.js to the newest ${major} version with "${cmd}", update eslint-config-next to the same version if I use it, and keep only one lockfile. Then run the build and fix anything that breaks. Show me the version that "npx --no next --version" prints. Remind me to deploy, and then to replace every secret key this app uses if it was online before the update. Don't print any key.`,
        ref: REF,
      });
    }
  } catch {
    return { findings: [], notes: [{ pattern: "next-version", what: "Whether your Next.js version has a known critical hole (the check didn't finish)", how: "Run: npm audit" }] };
  }
  return { findings, notes };
}
