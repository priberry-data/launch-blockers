#!/usr/bin/env node
// Helpers for .github/workflows/action-test.yml, which runs this repository's Action (uses: ./) on the samples.
//
//   node scripts/action-selftest.mjs crafted <folder>
//     writes a project whose file name and SQL table name are made of Markdown and HTML (links, an image, a script,
//     a mention, an email, an issue number), each in a finding that blocks.
//   node scripts/action-selftest.mjs expect
//     checks one run of the Action, from environment variables: NAME, OUTCOME and WANT_OUTCOME (success or failure),
//     STATUS and WANT_STATUS, and with CRAFTED=1 also SUMMARY_FILE: the summary must show the crafted text and,
//     rendered by GitHub's own Markdown API (GITHUB_TOKEN), contain no link, image or HTML element.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const EVIL = "@octocat <img src=x onerror=alert(1)> [click](https://evil.example) me@evil.example www.evil.example #12 ![img](https://evil.example/a.png) <script>alert(1)</script>";
export const EVIL_FILE = "[click](www.evil.example)<img src=x onerror=alert(1)>@octocat me@evil.example #12 `tick`.ts";

export function writeCrafted(dir) {
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.mkdirSync(path.join(dir, "supabase", "migrations"), { recursive: true });
  fs.writeFileSync(path.join(dir, "package.json"), '{ "name": "crafted", "private": true }\n');
  // A made-up key, built here so no key-shaped string sits in the repository.
  const key = "sk-" + "proj-" + crypto.randomBytes(30).toString("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
  fs.writeFileSync(path.join(dir, "src", EVIL_FILE), `export const key = "${key}";\n`);
  fs.writeFileSync(path.join(dir, "supabase", "migrations", "20260101_init.sql"), `create table public."${EVIL.replace(/"/g, "")}" (id uuid primary key, email text);\n`);
}

// What GitHub's renderer turned into an element: links (mentions and autolinks are links too), images, raw HTML.
export const elements = (html) => [...html.matchAll(/<(a|img|script|iframe|svg|style|video|object|embed|form|input)\b/gi)].map((m) => m[1].toLowerCase());

async function expect() {
  const { NAME, OUTCOME, WANT_OUTCOME, STATUS, WANT_STATUS, CRAFTED, SUMMARY_FILE } = process.env;
  const problems = [];
  if (OUTCOME !== WANT_OUTCOME) problems.push(`the step's outcome was ${OUTCOME}, expected ${WANT_OUTCOME}`);
  if (STATUS !== WANT_STATUS) problems.push(`status was "${STATUS}", expected "${WANT_STATUS}"`);
  if (CRAFTED === "1") {
    const md = fs.readFileSync(SUMMARY_FILE, "utf8");
    if (!md.includes("octocat") || !md.includes("evil")) problems.push("the crafted names aren't in the summary at all");
    if (/^#{1,6} (?!Launch Blockers)/m.test(md)) problems.push("a heading other than the summary's own");
    const res = await fetch("https://api.github.com/markdown", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "content-type": "application/json", "x-github-api-version": "2022-11-28" },
      body: JSON.stringify({ text: md, mode: "gfm", context: process.env.GITHUB_REPOSITORY }),
    });
    if (!res.ok) problems.push(`GitHub's Markdown API answered ${res.status}`);
    else {
      const html = await res.text();
      const found = elements(html);
      if (found.length) problems.push(`the rendered summary has elements it must not: ${[...new Set(found)].join(", ")}`);
      if (!html.includes("octocat")) problems.push("the rendered summary lost the crafted text");
      if (!found.length) console.log(`rendered summary: ${html.length} characters, no links, images or HTML elements`);
    }
  }
  if (problems.length) {
    console.log(`::error title=${NAME}::${problems.join("; ")}`);
    process.exitCode = 1;
  } else console.log(`${NAME}: ok (${OUTCOME}, ${STATUS})`);
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "crafted") writeCrafted(path.resolve(arg));
else if (cmd === "expect") await expect();
else if (cmd) {
  console.error("usage: node scripts/action-selftest.mjs crafted <folder> | expect");
  process.exitCode = 2;
}
