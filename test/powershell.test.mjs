// Deploys run through Claude Code's PowerShell tool (Windows) are guarded like those in Bash.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fromPowerShell } from "../src/powershell.mjs";
import { classify } from "../src/classify.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-ps-"));
fs.cpSync(path.join(ROOT, "samples", "leaky"), dir, { recursive: true });
fs.mkdirSync(path.join(dir, "web app"));
const read = (c) => classify(fromPowerShell(c), dir);

const DEPLOYS = [
  "vercel --prod", "vercel.cmd --prod", "npx vercel --prod", "npx.cmd vercel deploy --prod", "npm run deploy", "npm.cmd run deploy",
  "& vercel --prod", "& 'C:\\Users\\a b\\AppData\\Roaming\\npm\\vercel.cmd' --prod", '& "C:\\tools\\vercel.cmd" --prod', "C:\\tools\\vercel.cmd --prod",
  "npm test; if ($LASTEXITCODE -eq 0) { vercel --prod }", "npm run build; vercel --prod", "npm run build && vercel --prod",
  "$env:VERCEL_ORG_ID = 'x'; vercel --prod", "vercel `\n  --prod", "vercel `\r\n  --prod", "supabase db push", "supabase.exe db push", "firebase deploy --only hosting",
  "Invoke-Expression 'vercel --prod'", 'iex "vercel --prod"', 'powershell -NoProfile -Command "vercel --prod"', "pwsh -c 'vercel --prod'", "powershell.exe -ExecutionPolicy Bypass -Command 'vercel --prod'",
  "cmd /c vercel --prod", "cmd.exe /d /c vercel --prod", "Start-Process vercel -ArgumentList '--prod' -Wait", "Start-Process -FilePath npx.cmd -ArgumentList 'vercel','--prod'",
  "# ship it\nvercel --prod", "$out = $(vercel --prod)", "$out = vercel --prod", "$out=vercel --prod", "$x = 'a'; $y = 2; vercel --prod", "vercel --prod | Out-Host", "vercel --prod *> log.txt", "vercel --prod 2>&1 | Tee-Object log.txt",
];
const ORDINARY = [
  "npm test", "Get-ChildItem -Recurse | Where-Object { $_.Length -gt 1MB }", "Get-Content .\\vercel.json", "git status", "git commit -m 'fix: vercel --prod; firebase deploy'",
  'git commit -m "docs: `"vercel --prod`" is guarded"', "git commit -m @'\nvercel --prod isn't guarded\n'@", "Write-Output \"it's done: vercel --prod\"", "Write-Host 'don''t run vercel --prod'",
  "$x = Get-Date; \"$($x.Year)\"", "Remove-Item .\\dist -Recurse -Force", "Set-Location 'web app'; npm run build", "vercel env pull .env.local", "vercel.cmd login", "(Get-Content package.json | ConvertFrom-Json).scripts",
  "Get-ChildItem | ForEach-Object { $_.Name }", "$h = @{ a = 1; b = 'two' }; $h['a']", "Test-Path C:\\temp\\", "dir C:\\Users\\me\\", "npm i -D vercel", "foreach ($f in Get-ChildItem) { $f.Name }", "# vercel --prod",
  "Select-String -Path .\\src\\*.ts -Pattern 'deploy'", "[System.IO.File]::ReadAllText('x.txt')", "if (Test-Path .env) { 'yes' } else { 'no' }", "Start-Process notepad", "$cmd = 'vercel --prod'", "$i += 1", "$env:DEPLOY_TARGET = 'vercel'",
];

test("PowerShell: deploys are seen, however they are typed", () => {
  const missed = DEPLOYS.filter((c) => { const r = read(c); return !r.deploys.length && !r.maybe.length; });
  assert.deepEqual(missed, []);
});

test("PowerShell: ordinary commands, and text that mentions a deploy, pass", () => {
  assert.deepEqual(ORDINARY.map((c) => [c, read(c)]).filter(([, r]) => r.deploys.length || r.maybe.length).map(([c, r]) => [c, r.deploys.map((d) => d.kind), r.maybe]), []);
});

test("PowerShell: the folder a deploy runs from is followed", () => {
  for (const c of ["Set-Location 'web app'; vercel --prod", 'cd "web app"; vercel --prod', "Push-Location '.\\web app'; vercel --prod", "sl web` app; vercel --prod"]) assert.equal(read(c).deploys[0]?.dir, path.join(dir, "web app"), c);
});

test("the installed guard refuses a deploy from the PowerShell tool", () => {
  execFileSync("node", [path.join(ROOT, "bin", "launch-blockers.mjs"), "install", dir]);
  const entry = JSON.parse(fs.readFileSync(path.join(dir, ".claude", "settings.json"), "utf8")).hooks.PreToolUse[0];
  assert.match("PowerShell", new RegExp(`^(${entry.matcher})$`));
  const hook = (command) => spawnSync("node", [path.join(dir, ".claude", "hooks", "launch-blockers", "guard.mjs")], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "PowerShell", tool_input: { command }, cwd: dir }), encoding: "utf8" });
  assert.equal(JSON.parse(hook("vercel.cmd --prod").stdout).hookSpecificOutput.permissionDecision, "deny");
  assert.equal(hook("Get-ChildItem").stdout, "");
});
