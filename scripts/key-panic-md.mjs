// Builds KEY-PANIC.md from site/key-panic/index.html (the text) and data/key-panic.json (providers, anchors, docs, date).
// The page is the source of truth. The JSON is a cross-check: if the two disagree, this stops instead of writing.
// Run: npm run key-panic-md
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = path.join(ROOT, "KEY-PANIC.md");
const REPO_BLOB = "https://github.com/priberry-data/launch-blockers/blob/main/";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// --- a tiny HTML tree, enough for this one hand-written page ---
const VOID = new Set(["meta", "link", "br", "img", "input", "hr", "source", "wbr"]);
function parse(html) {
  const root = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/gi;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[5] !== undefined) { top.children.push({ text: m[5] }); continue; }
    if (!m[2]) continue; // comment or doctype
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const i = stack.map((n) => n.tag).lastIndexOf(tag);
      if (i < 1) throw new Error(`key-panic-md: stray </${tag}>`);
      stack.length = i;
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
    const node = { tag, attrs, children: [] };
    top.children.push(node);
    if (!VOID.has(tag) && !m[4]) stack.push(node);
    // script and style bodies are raw text; skip them whole
    if (tag === "script" || tag === "style") {
      const end = html.toLowerCase().indexOf(`</${tag}>`, re.lastIndex);
      re.lastIndex = end < 0 ? html.length : end;
    }
  }
  return root;
}
const els = (n) => (n.children || []).filter((c) => c.tag);
const hasClass = (n, c) => (n.attrs?.class || "").split(/\s+/).includes(c);
function findAll(n, pred, out = []) {
  for (const c of els(n)) { if (pred(c)) out.push(c); findAll(c, pred, out); }
  return out;
}
const find = (n, pred) => findAll(n, pred)[0];
const byId = (n, id) => find(n, (c) => c.attrs.id === id);
const need = (v, what) => { if (!v) throw new Error(`key-panic-md: page is missing ${what}`); return v; };

const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
const rawText = (n) => (n.text !== undefined ? n.text : (n.children || []).map(rawText).join(""));
const text = (n) => decode(rawText(n));

// --- inline HTML to Markdown ---
function makeInline(page) {
  const href = (h) => {
    if (h.startsWith("#") || h.startsWith("mailto:")) return h;
    const abs = new URL(h, page).href;
    return abs.startsWith(REPO_BLOB) ? abs.slice(REPO_BLOB.length) : abs; // repo files stay relative on GitHub
  };
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/</g, "&lt;").replace(/([*`\[\]])/g, "\\$1");
  const inline = (n) => {
    if (n.text !== undefined) return esc(decode(n.text));
    if (n.attrs["aria-hidden"] === "true" || hasClass(n, "lbl")) return "";
    const inner = () => n.children.map(inline).join("");
    switch (n.tag) {
      case "code": case "kbd": {
        const t = text(n);
        return t.includes("`") ? "`` " + t + " ``" : "`" + t + "`";
      }
      case "a": return `[${inner().trim()}](${href(n.attrs.href)})`;
      case "b": case "strong": return `**${inner().trim()}**`;
      case "i": case "em": return `*${inner().trim()}*`;
      case "br": return "\n";
      default: return inner();
    }
  };
  const md = (n) => inline(n).replace(/\s+/g, " ").trim();
  md.inner = (n) => md({ ...n, tag: "span" }); // a link's text without the link
  return md;
}

// A <pre> becomes a fenced block: spans unwrapped, entities decoded, the "$ " shell prompt dropped.
function fence(pre, lang) {
  const body = pre.children.filter((c) => !(c.tag === "span" && hasClass(c, "p"))).map(text).join("").replace(/^\s+/, "").replace(/\s+$/, "");
  return "```" + lang + "\n" + body + "\n```";
}

function block(n, inline) {
  switch (n.tag) {
    case "p": return inline(n);
    case "ul": case "ol": return els(n).map((li, i) => `${n.tag === "ol" ? `${i + 1}.` : "-"} ${inline(li)}`).join("\n");
    case "pre": return fence(n, hasClass(n, "install") ? "sh" : "text");
    default: throw new Error(`key-panic-md: no Markdown rule for <${n.tag}>`);
  }
}

const sentenceCase = (s) => s.replace(/(^|[.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase());
const cell = (s) => s.replace(/\|/g, "\\|");

export function render() {
  const html = fs.readFileSync(path.join(ROOT, "site", "key-panic", "index.html"), "utf8");
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "key-panic.json"), "utf8"));
  const doc = parse(html);
  const inline = makeInline(data.page);
  const out = [];
  const push = (...xs) => out.push(...xs, "");

  // Title and the top of the page
  const title = sentenceCase(text(need(find(doc, (n) => n.tag === "title"), "<title>")).replace(/ · Launch Blockers$/, "").trim());
  const hero = need(find(doc, (n) => n.tag === "section" && hasClass(n, "hero")), "the hero section");
  const tagline = need(find(hero, (n) => hasClass(n, "tagline")), "the tagline");
  const lede = need(find(hero, (n) => hasClass(n, "lede")), "the lede");
  const checked = need(find(hero, (n) => hasClass(n, "checked")), "the date checked line");
  const [y, mo, d] = data.checked.split("-").map(Number);
  const checkedWords = `${d} ${MONTHS[mo - 1]} ${y}`;
  if (!text(checked).includes(checkedWords)) throw new Error(`key-panic-md: the page's date line doesn't say ${checkedWords} (data/key-panic.json "checked")`);

  push(
    "<!-- Generated from site/key-panic/index.html and data/key-panic.json by scripts/key-panic-md.mjs. Don't edit by hand: change the page, then run npm run key-panic-md. -->",
  );
  push(`# ${title}`);
  push(`The live page, with the same steps: **[${data.page.replace(/^https:\/\//, "")}](${data.page})**`);
  push(`**${sentenceCase(inline(tagline).replace(/^>\s*/, ""))}**`);
  push(inline(lede));
  push(`*${inline(checked)}*`);
  push(
    "## Contents",
  );
  push(
    [
      "1. [Is this key meant to be public?](#public)",
      "2. [The five steps, in this order](#steps)",
      "3. [Where to revoke it](#providers): 18 providers",
    ].join("\n").replace("18 providers", `${data.providers.length} providers`),
  );

  // [1] Is this key meant to be public?
  const pub = need(byId(doc, "public"), "#public");
  const h2 = (sec) => sentenceCase(text(need(find(sec, (n) => n.tag === "h2"), "a section title")).replace(/═\[\d+\]═/, "").trim());
  push(`<a id="public"></a>`, `## ${h2(pub)}`);
  const table = need(find(pub, (n) => n.tag === "table"), "the public keys table");
  const heads = findAll(table, (n) => n.tag === "th").map((th) => sentenceCase(inline(th)));
  const rows = findAll(table, (n) => n.tag === "tr" && !find(n, (c) => c.tag === "th"));
  if (rows.length !== 6) throw new Error(`key-panic-md: expected 6 rows in the public keys table, found ${rows.length}`);
  for (const n of els(pub)) {
    if (n.tag === "p") push(inline(n));
    else if (hasClass(n, "scroll")) {
      push(
        [
          `| ${heads.join(" | ")} |`,
          `|${heads.map(() => "---").join("|")}|`,
          ...rows.map((tr) => `| ${els(tr).map((td) => cell(inline(td))).join(" | ")} |`),
        ].join("\n"),
      );
    }
  }

  // [2] The five steps
  const steps = need(byId(doc, "steps"), "#steps");
  push(`<a id="steps"></a>`, `## ${h2(steps)}`);
  const lis = els(need(find(steps, (n) => n.tag === "ol" && hasClass(n, "steps")), "the steps list"));
  const stepIds = lis.map((li) => li.attrs.id).join(",");
  if (stepIds !== data.steps.map((s) => s.id).join(",")) throw new Error(`key-panic-md: steps on the page (${stepIds}) don't match data/key-panic.json`);
  lis.forEach((li, i) => {
    push(`<a id="${li.attrs.id}"></a>`, `### ${i + 1}. ${inline(need(find(li, (n) => n.tag === "h3"), "a step title"))}`);
    for (const n of els(li)) if (n.tag !== "h3") push(block(n, inline));
    for (const url of data.steps[i].docs || []) {
      if (!findAll(li, (n) => n.tag === "a").some((a) => a.attrs.href === url)) throw new Error(`key-panic-md: step ${li.attrs.id} doesn't link ${url}`);
    }
  });

  // [3] Where to revoke it
  const provs = need(byId(doc, "providers"), "#providers");
  push(`<a id="providers"></a>`, `## ${h2(provs)}`);
  const sections = els(provs).filter((n) => n.tag === "section" && hasClass(n, "prov"));
  const pageIds = sections.map((s) => s.attrs.id).join(",");
  const jumpIds = findAll(need(find(provs, (n) => hasClass(n, "jump")), "the provider jump list"), (n) => n.tag === "a").map((a) => a.attrs.href.slice(1)).join(",");
  const dataIds = data.providers.map((p) => p.id).join(",");
  if (pageIds !== dataIds || jumpIds !== dataIds) throw new Error(`key-panic-md: providers differ.\n page:  ${pageIds}\n jump:  ${jumpIds}\n data:  ${dataIds}`);
  if (sections.length !== 18) throw new Error(`key-panic-md: expected 18 providers, found ${sections.length}`);

  push(
    "Find yours. Providers marked *public key* also have a key that's meant to sit in the browser.",
  );
  push(
    data.providers
      .map((p, i) => {
        const a = find(provs, (n) => n.tag === "a" && n.attrs.href === `#${p.id}`);
        return `${i + 1}. [${inline.inner(a)}](#${p.id})${p.public_by_design ? " · *public key*" : ""}`;
      })
      .join("\n"),
  );

  const LABEL = { revoke: "Revoke", usage: "Usage", "watch out": "Watch out" };
  const DATA_KEY = { revoke: "revoke", usage: "usage", "watch out": "gotcha" };
  sections.forEach((sec, i) => {
    const p = data.providers[i];
    if (p.anchor !== `${data.page}#${p.id}`) throw new Error(`key-panic-md: ${p.id} anchor is ${p.anchor}`);
    const h3 = need(find(sec, (n) => n.tag === "h3"), `${p.id} heading`);
    const name = inline({ ...h3, children: h3.children.filter((c) => c.tag !== "a") });
    push(`<a id="${p.id}"></a>`, `### ${name}`);
    const pk = find(sec, (n) => hasClass(n, "pubkey"));
    if (!!pk !== !!p.public_by_design) throw new Error(`key-panic-md: ${p.id} public-by-design differs between page and data`);
    if (pk) push(`> **Public key:** ${inline(pk)}`);
    const dl = need(find(sec, (n) => n.tag === "dl"), `${p.id} details`);
    const kids = els(dl);
    if (kids.length !== 6) throw new Error(`key-panic-md: ${p.id} should have revoke, usage and watch out`);
    const lines = [];
    for (let k = 0; k < kids.length; k += 2) {
      const label = text(kids[k]).trim();
      const dd = kids[k + 1];
      if (!LABEL[label] || dd.tag !== "dd") throw new Error(`key-panic-md: ${p.id} has an unexpected "${label}"`);
      const doc = p[DATA_KEY[label]]?.doc;
      if (!doc || !findAll(dd, (n) => n.tag === "a").some((a) => a.attrs.href === doc)) throw new Error(`key-panic-md: ${p.id} ${label} doesn't link ${doc}`);
      lines.push(`- **${LABEL[label]}:** ${inline(dd)}`);
    }
    if (p.public_by_design && !html.includes(`href="${p.public_by_design.doc}"`)) throw new Error(`key-panic-md: ${p.id} public-key doc isn't linked on the page`);
    push(lines.join("\n"));
  });

  const note = need(find(provs, (n) => n.tag === "p" && hasClass(n, "note")), "the closing note");
  push("---");
  push(inline(note));

  // Footer: the lineup and the trademark line, from the page
  const foot = need(find(doc, (n) => n.tag === "footer"), "the footer");
  const spans = els(foot).filter((n) => n.tag === "span");
  const home = need(find(doc, (n) => n.tag === "a" && hasClass(n, "home")), "the home link");
  const legal = need(spans.find((n) => hasClass(n, "legal")), "the trademark line");
  push(`[${inline.inner(home)}](${new URL(home.attrs.href, data.page).href}) · ${inline(spans[0])}`);
  push(`<sub>${inline(legal)}</sub>`);

  const md = out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
  const stray = md
    .split(/^```[\s\S]*?^```/m)
    .join("")
    .replace(/<a id="[a-z-]+"><\/a>|<\/?sub>|<!-- [\s\S]*? -->/g, "")
    .match(/<\/?[a-zA-Z][^>]*>/);
  if (stray) throw new Error(`key-panic-md: an HTML tag survived: ${stray[0]}`);
  return md;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const md = render();
  fs.writeFileSync(OUT, md);
  console.log(`wrote KEY-PANIC.md (${Buffer.byteLength(md)} bytes)`);
}
