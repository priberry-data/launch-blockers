// The AI bill check: paid AI calls (OpenAI, Anthropic, Gemini, OpenRouter...) that anyone on the internet can make
// this app pay for. The analysis is Meterlock's, copied unedited into ai-bill/ (see SOURCE.json there); this file
// picks what it reads, and decides what blocks a launch:
//   blocks      a call anyone can reach with no sign-in, no request limit and no spending cap, all proven, on a kind
//               of route where these findings were checked by hand (MEASURED)
//   doesn't     the same on any other kind of route, or a smaller gap: a limit but no spending cap, or a signed-in user free to send anything
//   said aloud  a call whose checks are in code that can't be followed. "Not sure" is never a finding here.
// Paid keys in browser code are left to Greenlit's scan, which already blocks them.
// It never throws: if it can't run, the rest of the check still answers and "Not checked" says so.
import { analyze } from "./ai-bill/analyze.mjs";
import { IS_AI } from "./ai-bill/calls.mjs";

export const AI_BILL_LIMITS = Object.freeze({ maxFiles: 4000, maxFileBytes: 1e6, maxBytes: 24 * 1024 * 1024 });
const MORE = "npx github:priberry-data/meterlock#v0.1.2 check .";
const CODE = /\.(m?[jt]sx?|cjs|cts|vue|svelte|astro)$|(^|\/)supabase\/config\.toml$/;
// The folders Greenlit's folder reader and Meterlock's both leave out: packages, build output, tests, other checkouts.
const SKIP = new Set(["node_modules", ".claude", "worktrees", "__tests__", "__mocks__", "__fixtures__", "fixtures", "e2e", "cypress", ".git", "dist", "build", "out", ".next", ".nuxt", ".svelte-kit", ".output", ".vercel", ".netlify", ".wrangler", "coverage", ".turbo", ".cache", "vendor", ".venv", "venv", ".expo", "ios", "android", "Pods"]);
const TEST_DIRS = new Set(["test", "tests", "spec", "specs"]);
// A file that can stop a request before the route runs. Named but not read, no route can be called open.
const GATE = /(^|\/)(middleware|proxy|hooks\.server|_middleware)\.[cm]?[jt]sx?$|(^|\/)server\/middleware\//;

const wanted = (name) => {
  if (!CODE.test(name) || name.startsWith("../")) return false;
  const dirs = name.split("/").slice(0, -1);
  return !dirs.some((d, i) => SKIP.has(d) || (TEST_DIRS.has(d) && !dirs.slice(0, i).some((x) => x === "app" || x === "pages" || x === "routes")));
};
const sizeOf = (v) => (typeof v === "string" ? Buffer.byteLength(v) : v.byteLength);
const failed = (why) => ({ findings: [], notes: [{ pattern: "ai-bill", what: `Whether a stranger can run up your AI bill (${why})`, how: `Check it on its own: ${MORE}` }] });

// The kinds of route whose open calls may block. Priberry's December 2026 study had these findings checked by hand: of
// 172 apps this check blocks, 163 were right (95%) and 5 wrong (the rest: low stakes, or unclear). TanStack Start
// was read separately (23 Dec 2026, 40 fresh apps per kind, the bar set beforehand: 80% right, lower bound 65%). Its server routes
// were right in 37 of 40 and block. Its server functions were right in 31 of 40, under the bar, so they are shown and don't block.
// Nor do the kinds with too few apps to measure: Remix, SvelteKit, Nuxt, Cloudflare, Netlify, plain Node servers.
const MEASURED = new Set(["Supabase edge function", "Next.js route handler", "Next.js API route", "Server action", "Vercel function", "Express route", "TanStack server route"]);

const RULES = {
  "open-proxy-no-limit": { id: "open-ai-call", severity: "critical", title: (p) => `Anyone on the internet can use your ${p} account for anything, and you pay` },
  "public-no-limit": { id: "open-ai-call", severity: "high", title: (p) => `Anyone on the internet can run up your ${p} bill` },
  "public-no-budget": { id: "no-spending-cap", severity: "medium", title: (p) => `Anyone can use your ${p} account, and there's a request limit but no spending cap` },
  "signed-in-open-proxy": { id: "signed-in-open-prompt", severity: "medium", title: (p) => `Any signed-in user can use your ${p} account for anything, with no limit` },
};
const WHY = {
  "open-ai-call": "No sign-in check, request limit or spending cap was found before this paid call. Bots look for routes like this one, and the bill is yours. A hard monthly limit in the provider's dashboard caps the loss, and stops the app for everyone when it's hit.",
  "no-spending-cap": "Requests are limited, but nothing stops the total from growing.",
  "signed-in-open-prompt": "One account, which may be free to make, is enough to spend as much as it likes.",
};
const FIX = {
  "open-ai-call": "Check the user is signed in before the call, and limit requests per user. If it must stay public, limit requests per IP and set a daily spending cap.",
  "no-spending-cap": "Set a daily spending cap, per user and in total.",
  "signed-in-open-prompt": "Limit requests per user, and keep the model and the instructions on the server.",
};

// files: the check's Map of path to content. read(path, value): the content of one entry, or null when it can't be
// read. maxBytes and msLeft: the caller's own limits (msLeft: a function giving the time it has left); past either, the
// answer is "not checked", never a part of one. Returns { findings, notes }, with stopped
// ("time" or "bytes") when the caller's limit was reached.
export function aiBill(files, { read = (k, v) => v, analyze: run = analyze, maxBytes = Infinity, msLeft = () => Infinity } = {}) {
  try {
    const code = new Map();
    const unread = [];
    let bytes = 0;
    for (const [k, v] of files) {
      const name = String(k).replace(/\\/g, "/").replace(/^(\.\/)+/, "");
      if (!wanted(name)) continue;
      if (msLeft() <= 0) return { ...failed("the check ran out of time"), stopped: "time" };
      const content = read(k, v);
      if (content == null || typeof content === "symbol" || sizeOf(content) > AI_BILL_LIMITS.maxFileBytes) {
        unread.push(name);
        continue;
      }
      bytes += sizeOf(content);
      if (bytes > maxBytes) return { ...failed("the check reached its size limit"), stopped: "bytes" };
      if (code.size >= AI_BILL_LIMITS.maxFiles || bytes > AI_BILL_LIMITS.maxBytes) return failed("this project is too big for the quick check");
      code.set(name, typeof content === "string" ? content : new TextDecoder().decode(content));
    }
    if (msLeft() <= 0) return { ...failed("the check ran out of time"), stopped: "time" };
    const result = run(code, { skipped: unread.map((path) => ({ path, why: "not read" })) });
    const gateUnread = unread.some((n) => GATE.test(n));
    const byId = new Map();
    let unsure = 0; // calls that would be findings here if their missing checks were proven
    for (const f of result.findings) {
      if (!f.endpoint) continue; // a key in browser code: Greenlit's scan reports those
      if (IS_AI[f.endpoint.provider] === false) continue; // email and SMS: a sign-up form that sends one is often public on purpose
      const rule = RULES[f.rule];
      if (!rule) continue;
      if (!f.sure || gateUnread) {
        unsure++;
        continue;
      }
      const { file, line, providerLabel: provider } = f.endpoint;
      const id = `ai-bill:${rule.id}:${file}`;
      const had = byId.get(id);
      if (had) {
        if (!had.lines.includes(line)) had.lines.push(line);
        continue;
      }
      // Findings come worst first, so the first one in a file speaks for the rest.
      byId.set(id, { lines: [line], finding: { id, severity: rule.id !== "open-ai-call" || MEASURED.has(f.endpoint.kind) ? rule.severity : "medium", where: `${file}:${line}`, title: rule.title(provider), why: WHY[rule.id], fix: FIX[rule.id], first: null, prompt: f.prompt } });
    }
    const findings = [...byId.values()].map(({ lines, finding }) => (lines.length > 1 ? { ...finding, why: `${finding.why} The same goes for line${lines.length > 2 ? "s" : ""} ${lines.slice(1, 6).join(", ")}${lines.length > 6 ? ` and ${lines.length - 6} more` : ""}.` } : finding));
    const notes = unsure ? [{ pattern: "ai-bill", what: `${unsure} paid AI call${unsure > 1 ? "s" : ""} whose sign-in or limits are in code this can't follow`, how: `See each one: ${MORE}` }] : [];
    return { findings, notes };
  } catch {
    return failed("the check didn't finish");
  }
}
