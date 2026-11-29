// launch-blockers panic: what to do, in order, when a key leaks. From data/key-panic.json, the data behind
// the Key Panic page (greenlit.priberry.com/blockers/key-panic/). Plain text.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const panicData = () => JSON.parse(fs.readFileSync(path.join(ROOT, "data", "key-panic.json"), "utf8"));

export function findProvider(data, name) {
  const q = String(name).toLowerCase().trim();
  return data.providers.find((p) => p.id === q) || data.providers.find((p) => p.name.toLowerCase() === q) || null;
}

export function listProviders(data = panicData()) {
  const w = Math.max(...data.providers.map((p) => p.id.length));
  return [`Key Panic: what to do when a key leaks. ${data.page}`, "", "npx launch-blockers panic <provider>, where <provider> is one of:", ...data.providers.map((p) => `  ${p.id.padEnd(w)}  ${p.name}`)].join("\n");
}

export function renderPanic(p, data = panicData()) {
  const docs = (o) => [o?.doc, ...(o?.more ?? [])].filter(Boolean).map((u) => `     ${u}`);
  const out = [`Key Panic: ${p.name}`, p.anchor, ""];
  if (p.public_by_design) out.push(`Meant to be public: ${p.public_by_design.keys}. Treat any other key as a secret.`, `     ${p.public_by_design.doc}`, "");
  const detail = { revoke: p.revoke, usage: p.usage };
  data.steps.forEach((s, i) => {
    out.push(`${i + 1}. ${s.title}`);
    if (detail[s.id]) out.push(`     ${detail[s.id].where}`, ...docs(detail[s.id]));
    else out.push(...(s.docs ?? []).map((u) => `     ${u}`));
  });
  out.push("", `Watch out: ${p.gotcha.text}`, ...docs(p.gotcha), "", `Checked ${data.checked}. Every provider: ${data.page}`);
  return out.join("\n");
}
