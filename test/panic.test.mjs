import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN = path.join(ROOT, "bin", "launch-blockers.mjs");
const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "key-panic.json"), "utf8"));
const run = (...args) => spawnSync("node", [BIN, "panic", ...args], { encoding: "utf8" });

test("panic: with no provider, lists every provider id", () => {
  const r = run();
  assert.equal(r.status, 0);
  for (const p of data.providers) assert.match(r.stdout, new RegExp(`^  ${p.id} +${p.name.replace(/[()]/g, "\\$&")}$`, "m"));
});

test("panic <provider>: the five steps in order, where to revoke and check usage, the gotcha and the page link, for every provider", () => {
  for (const p of data.providers) {
    const r = run(p.id);
    assert.equal(r.status, 0, p.id);
    const out = r.stdout;
    assert.ok(out.includes(p.anchor), `${p.id}: page link`);
    let at = -1;
    data.steps.forEach((s, i) => {
      const k = out.indexOf(`${i + 1}. ${s.title}`);
      assert.ok(k > at, `${p.id}: step ${i + 1} in order`);
      at = k;
    });
    for (const t of [p.revoke.where, p.revoke.doc, p.usage.where, p.gotcha.text]) assert.ok(out.includes(t), `${p.id}: ${t.slice(0, 40)}`);
    assert.ok(out.indexOf(p.revoke.where) < out.indexOf("2. "), `${p.id}: revoke details under step 1`);
    if (p.public_by_design) assert.ok(out.indexOf(p.public_by_design.keys) < out.indexOf("1. "), `${p.id}: public keys said first`);
    else assert.ok(!out.includes("Meant to be public"), p.id);
    assert.ok(!/\x1b\[/.test(out), "plain text");
  }
});

test("panic: names are matched without case; an unknown provider exits 2 with the list", () => {
  assert.equal(run("Stripe").status, 0);
  assert.match(run("OpenRouter").stdout, /^Key Panic: OpenRouter$/m);
  const r = run("not-a-provider");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no Key Panic entry/);
  assert.match(r.stderr, /openai/);
});
