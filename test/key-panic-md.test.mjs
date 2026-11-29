import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import { render, OUT } from "../scripts/key-panic-md.mjs";

test("KEY-PANIC.md matches the key panic page (run npm run key-panic-md after editing the page)", () => {
  const md = render();
  assert.equal(fs.readFileSync(OUT, "utf8"), md, "KEY-PANIC.md is out of date: run npm run key-panic-md");
  const data = JSON.parse(fs.readFileSync(new URL("../data/key-panic.json", import.meta.url), "utf8"));
  assert.ok(md.includes(`(${data.page})`), "links the live page");
  assert.equal((md.match(/^### \d\. /gm) || []).length, 5, "five steps");
  for (const p of data.providers) assert.ok(md.includes(`<a id="${p.id}"></a>`), `${p.id} has a section`);
  assert.ok(!/\]\((?:\.\.\/|\/)/.test(md), "no links relative to the site");
});
