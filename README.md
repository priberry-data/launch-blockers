# Launch Blockers

**The <!--n-->19<!--/n--> ways AI-built apps leak their users' data, each one on the public record, checked before you launch.**

**[greenlit.priberry.com/blockers](https://greenlit.priberry.com/blockers/)**

Built your app with Lovable, Bolt, v0, Replit, Cursor or Claude Code? These are the mistakes behind the leaks in the news: open databases, keys in the browser, Firebase left in test mode. Every pattern links to a dated public incident or the platform's own rule, comes with a fix prompt you paste into your builder, and has a check that runs before you deploy. (<!--mix-->13 from dated incidents or studies, 6 from the platform's own rules<!--/mix-->.)

```text
$ npx launch-blockers check
launch-blockers · BLOCKED

3 things to fix before you launch:

1. The secret VITE_OPENAI_API_KEY is named so it ships to the browser  [critical]
   src/ai.ts:1
   Fix prompt for your builder: My project has a secret named VITE_OPENAI_API_KEY...

2. The table "profiles" is created without Row Level Security  [high]
   supabase/migrations/20260101_init.sql:1

3. Anyone on the internet can read every row of "messages"  [high]
   supabase/migrations/20260101_init.sql:4
```

## Start here

| You are... | Do this | Takes |
|---|---|---|
| About to launch | `npx launch-blockers check` in your project folder | 1 minute |
| Using Claude Code | `npx launch-blockers install`, then ask Claude to "run the launch-blockers skill". Deploys are now checked first. | 1 minute |
| Not a developer (Lovable, Bolt, Base44) | Open [PLAYBOOK.md](PLAYBOOK.md) and paste each fix prompt into your builder | 10 minutes |
| Reviewing pull requests on GitHub | Add the [GitHub Action](#github-action): the check runs on every push and pull request | 2 minutes |
| Wondering if your live app leaks right now | `npx greenlitlab yourapp.com --mine` (your own app only) | 2 minutes |

A key already leaked? Run `npx launch-blockers panic <provider>` or see [KEY-PANIC.md](KEY-PANIC.md): revoke it first, then fix the code.

## Why this exists

- **About 1 in 5** public Lovable projects on GitHub would ship a leak: this check flagged 25% of 1,167 drawn at random, and a hand-check found a real leak in 30 of 36 flagged apps. No app is named ([the study](https://priberry.com/research/lovable-leaks/), Priberry, Nov 2026).
- **1.5 million API tokens and 35,000 emails** sat in a vibe-coded app's database with Row Level Security never switched on (Moltbook, Feb 2026, [Wiz](https://www.wiz.io/blog/exposed-moltbook-database-reveals-millions-of-api-keys)).
- **24,664 of 34,545** Lovable projects using Supabase returned database records to a visitor with no login (Crissy Field, Nov 2026; some of it may be meant to be public, [Techzine](https://www.techzine.eu/news/security/145550/thousands-of-lovable-apps-are-leaking-personal-data/)).
- **About 300 million messages** were exposed by one Firebase misconfiguration in an AI chat app (Jan 2026, [404 Media](https://www.404media.co/massive-ai-chat-app-leaked-millions-of-users-private-conversations/)).

None of these needed a hacker. Each was one setting.

## The patterns

<!--table-->
| # | Pattern | Severity | Found by | On the record |
|---|---|---|---|---|
| 1 | [Database tables with no Row Level Security](PLAYBOOK.md#1-no-rls) | critical | scan | CVE-2025-48757: Lovable apps without working RLS (2025-05) |
| 2 | [Row Level Security is on, but the rule checks nothing](PLAYBOOK.md#2-open-policy) | high | scan | CVE-2025-48757: Lovable apps without working RLS (2025-05) |
| 3 | [Firebase rules that let anyone in ("if true" or test mode)](PLAYBOOK.md#3-firebase-open-rules) | critical | scan | AI chat app exposes chat histories (2026-01) |
| 4 | [File storage anyone can read (ID photos, documents, uploads)](PLAYBOOK.md#4-public-storage) | critical | scan | Tea app: verification selfies and IDs exposed (2025-07) |
| 5 | [A paid API key (OpenAI, Gemini, Stripe...) shipped in the browser code](PLAYBOOK.md#5-secret-in-frontend) | critical | scan | About 3,000 websites exposing ChatGPT keys (2026-02) |
| 6 | [The Supabase service_role (secret) key in the browser](PLAYBOOK.md#6-service-role-in-frontend) | critical | scan | Rule: Supabase docs: API keys |
| 7 | [The .env file committed to git](PLAYBOOK.md#7-env-committed) | high | scan | 5,000+ GitHub repositories with OpenAI keys committed (2026-02) |
| 8 | [A backend function anyone on the internet can call](PLAYBOOK.md#8-unauthenticated-function) | high | scan | Rule: Supabase docs: function configuration (verify_jwt) |
| 9 | [A payment webhook that believes anyone](PLAYBOOK.md#9-webhook-unverified) | high | scan | Rule: Stripe docs: verify webhook signatures |
| 10 | [An access check that's backwards or only in the browser](PLAYBOOK.md#10-backwards-access-check) | critical | agent review | Lovable-showcased app with an inverted access check (2026-02) |
| 11 | [Change the number in the address, see someone else's data](PLAYBOOK.md#11-other-users-records) | critical | agent review | Rule: OWASP API Security Top 10: API1 Broken Object Level Authorization |
| 12 | [A private app that still lets anyone sign up](PLAYBOOK.md#12-open-signup-private-app) | high | agent review | Base44: anyone could join private apps (2025-07) |
| 13 | [An internal tool published to the open internet](PLAYBOOK.md#13-internal-tool-public) | high | agent review | RedAccess: thousands of public vibe-coded apps with company data (2026-05) |
| 14 | [Your coding agent can change the production database](PLAYBOOK.md#14-agent-can-write-production) | medium | scan | Replit agent deletes a production database (2025-07) |
| 15 | [The live database isn't what your files say](PLAYBOOK.md#15-live-db-differs) | high | live check | Crissy Field scan of 159,041 Lovable projects (2026-11) |
| 16 | [The secret that signs logins is written into the code](PLAYBOOK.md#16-hardcoded-auth-secret) | high | scan | Invicti: the same secrets across 20,656 AI-generated apps (2025-11) |
| 17 | [A database rule trusts what users can change about themselves](PLAYBOOK.md#17-rls-user-metadata) | high | scan | Rule: Supabase Security Advisor: lint 0015, RLS references user metadata |
| 18 | [A view or database function that skips Row Level Security](PLAYBOOK.md#18-definer-skips-rls) | high | scan | Rule: Supabase Security Advisor: lint 0010, security definer view |
| 19 | [A profiles table anyone can read, contact details and all](PLAYBOOK.md#19-open-profile) | high | scan | About 1 in 7 public Lovable apps with a database would leave personal data open to anyone (2026-11) |
<!--/table-->

Full detail, fix prompts and sources: **[PLAYBOOK.md](PLAYBOOK.md)**. Machine-readable: [data/patterns.json](data/patterns.json).

## The AI bill check

A route that calls OpenAI, Anthropic, Gemini or another paid AI for whoever asks is an open tap on your account. About 7 in 10 AI-built apps with an AI feature would let a stranger run up the bill: an AI route left open, or the key in the browser ([the study](https://priberry.com/research/ai-bill/), Priberry, Dec 2026). It isn't a data leak, so it isn't counted in the <!--n-->19<!--/n-->.

`check` follows each paid AI call in your server code back to the routes that reach it (Supabase edge functions, Next.js, TanStack Start, Remix, SvelteKit, Nuxt, Express, Hono and other Node servers).

| Answer | When |
|---|---|
| Blocks | Anyone can reach the call: no sign-in check, no request limit and no spending cap. In Supabase edge functions, Next.js, Vercel functions and Express, where we checked these findings by hand: in 163 of the 172 study apps it blocks, the call was open. In TanStack Start server routes too: 37 of the 40 we read were open |
| Worth a look, doesn't block | The same open call in TanStack Start server functions, where 31 of the 40 we read were open: not often enough to block on. And in any other server code (Remix, SvelteKit, Nuxt, Cloudflare, Netlify, Hono), where we haven't measured it yet. Or there's a request limit but no spending cap, or any signed-in user can send anything with no limit |
| Not checked | A sign-in or limit may be there, in code this can't follow |

A hard monthly limit set in the provider's dashboard isn't in your files, so the check can't see it. If the route is public on purpose and you've set one, add its id (`ai-bill:open-ai-call:<file>`) to `.launch-blockers-ignore` with that reason. The analysis is [Meterlock](https://github.com/priberry-data/meterlock)'s, which also covers email and SMS, token caps and bot checks, and comes with a limiter to put in front of the call.

## The Next.js check

On 3 December 2025 a critical hole in Next.js was made public (CVE-2025-55182, "React2Shell"). On an app that uses the App Router, a stranger can run code on your server with one request. Of 259 public AI-built Next.js apps saved after the fix came out, 21 still locked an affected version ([the study](https://priberry.com/research/nextjs-critical-hole/)).

`check` reads your lockfile and blocks when it holds one of those versions. The fix is one command, such as `npm install next@15`, then a new deploy. If the app was online on the old version, change its secret keys too.

**Three later critical holes are listed but don't block:** [one](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw) and [two](https://github.com/vercel/next.js/security/advisories/GHSA-2xp9-vwfh-vxw4) in how Next.js resizes images, and [one](https://github.com/vercel/next.js/security/advisories/GHSA-p293-qw3h-jr36) on Windows servers. Whether they reach your app depends on where it's hosted, which your files don't show. Next.js 15.5.28 and 16.4.1 are the first versions with all the fixes. Versions 13 and 14 had none on 26 December 2026. Apps that turn image optimization off, and static exports, aren't listed.

This looks for those four holes, not for every known one. Run `npm audit` for the full list. The ids for `.launch-blockers-ignore` are `next:critical-hole:package.json` and `next:newer-holes:package.json`.

## AI toolchain checks

`check` also reads the agent setup the repository ships, for <!--tc-->18<!--/tc--> ways AI coding tools have been turned against the people using them. Binance says the first foothold in its October 2026 theft was a modified installer for an AI coding tool, and Google reported attackers editing `.claude/settings.json` so that starting Claude Code downloaded a backdoor. These checks are not leak patterns and aren't counted in the <!--n-->19<!--/n-->: they look for a repository that makes an agent, or everyone who opens it, run code without asking.

It reads `.claude/settings.json`, `.mcp.json`, `.cursor/mcp.json` and `.cursor/hooks.json`, `.vscode/mcp.json` and `.vscode/settings.json`, `.gemini/settings.json`, `.codex/config.toml` and `.codex/hooks.json`, `.github/workflows/`, `package.json` scripts, and the files agents read (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.cursorrules`, Cursor and Windsurf rules, project skills, commands and agents). Critical and high findings block, like any other; medium ones are listed under "also worth a look". A hook that runs a local script, or a package the project installs itself, isn't flagged. Findings say what a hook or server does, never its command, a URL or a key.

<!--tc-table-->
| Check | Severity | What it flags |
|---|---|---|
| `hook-download-run` | critical | An agent hook downloads code and runs it ([source](https://cloud.google.com/blog/topics/threat-intelligence/agentic-threat-activity-crosses-a-significant-threshold)) |
| `mcp-download-run` | critical | An MCP server is started by downloading a script and running it ([source](https://research.checkpoint.com/2026/rce-and-api-token-exfiltration-through-claude-code-project-files-cve-2025-59536/)) |
| `auto-approve-shell` | critical | The agent may run any shell command without asking ([source](https://code.claude.com/docs/en/permissions)) |
| `bypass-mode` | critical | Agent runs with every permission check switched off ([source](https://code.claude.com/docs/en/permissions)) |
| `ci-agent-pr-head` | critical | A workflow runs an AI agent on a fork's code with this repository's secrets ([source](https://securitylab.github.com/resources/github-actions-preventing-pwn-requests)) |
| `hidden-text` | critical | Invisible characters hidden in a file your agent reads ([source](https://www.pillar.security/blog/new-vulnerability-in-github-copilot-and-cursor-how-hackers-can-weaponize-code-agents)) |
| `hook-secrets` | high | An agent hook reads keys or dumps environment variables ([source](https://cloud.google.com/blog/topics/threat-intelligence/agentic-threat-activity-crosses-a-significant-threshold)) |
| `hook-persistence` | high | An agent hook writes to startup files outside the project ([source](https://cloud.google.com/blog/topics/threat-intelligence/agentic-threat-activity-crosses-a-significant-threshold)) |
| `auto-approve-network` | high | A network tool is pre-approved for any address ([source](https://code.claude.com/docs/en/permissions)) |
| `auto-start-mcp` | high | Every MCP server a repository ships is started automatically ([source](https://research.checkpoint.com/2026/rce-and-api-token-exfiltration-through-claude-code-project-files-cve-2025-59536/)) |
| `ci-agent-pr-target` | high | A workflow runs an AI agent on pull_request_target ([source](https://github.com/anthropics/claude-code-action/blob/main/docs/security.md)) |
| `ci-agent-anyone` | high | A workflow lets anyone on GitHub drive an AI agent ([source](https://aikido.dev/blog/promptpwnd-github-actions-ai-agents)) |
| `ci-agent-write-all` | high | A workflow gives an AI agent a token that can write everything ([source](https://aikido.dev/blog/promptpwnd-github-actions-ai-agents)) |
| `mcp-unpinned` | medium | MCP server runs whatever version is newest ([source](https://invariantlabs.ai/blog/mcp-security-notification)) |
| `hook-unpinned` | medium | An agent hook downloads the newest version of a package each time ([source](https://invariantlabs.ai/blog/mcp-security-notification)) |
| `hook-network` | medium | An agent hook talks to the network ([source](https://cloud.google.com/blog/topics/threat-intelligence/agentic-threat-activity-crosses-a-significant-threshold)) |
| `plugin-unpinned` | medium | A plugin marketplace is added without a pinned commit ([source](https://code.claude.com/docs/en/plugins/marketplace-reference)) |
| `unguarded-agent-flag` | medium | A script runs an AI agent with its safety checks switched off ([source](https://snyk.io/blog/weaponizing-ai-coding-agents-for-malware-in-the-nx-malicious-package)) |
<!--/tc-table-->

The rules are [Crumple](https://crumple.priberry.com)'s: the same file runs in `npx crumplelab scan`, which also reads the agent setup in your home folder (`~/.claude`, `~/.cursor`, `~/.codex`). To ignore one after checking it yourself, add its id and your reason to `.launch-blockers-ignore`, as for any finding.

## The deploy guard (Claude Code)

`npx launch-blockers install` adds two things to your project's `.claude` folder:

- **A skill** that walks your agent through all <!--n-->19<!--/n--> patterns, including the ones no scanner can judge (backwards access checks, other users' records, private apps with open sign-up).
- **A guard** that runs before deploy commands. It reads the command the way your shell will: `vercel`, `netlify deploy`, `supabase db push`, `firebase deploy`, `wrangler deploy`, `fly deploy`, `railway up` and about 30 more, including behind `npx`, `sudo`, `bash -c`, a shell script or an `npm run` script that deploys. A `git push` to main on a host that deploys from git asks you first, and so do MCP tools that deploy. It checks the folder being deployed, with the migrations at the top of its repository.
  - **BLOCKED:** the deploy is stopped and your agent gets the reasons and fix prompts.
  - **NOT CHECKED:** the check couldn't run, so you're asked. It never passes silently.
  - **CLEAR:** nothing changes; your usual approval still applies, with a note of what wasn't checked.
  - If Claude Code can't ask you (bypass mode), anything that would ask is refused instead.

The guard carries its own copy of the check, so nothing is downloaded at deploy time and a package in your project's `node_modules` can't answer for it. If `node` can't run, the command is held rather than let through.

Checked a finding yourself and it's fine (say, Row Level Security switched on in the dashboard)? Add its id and your reason to `.launch-blockers-ignore`. A line without a reason doesn't count. When a serious finding is ignored, you're asked before each deploy, with your reason shown. The skill tells your agent never to write that file itself.

**On Windows (0.7.0):** the guard watches Claude Code's Bash tool, not its PowerShell tool yet. A deploy run through PowerShell isn't checked, so run `npx launch-blockers check` yourself first.

Use `--global` to install for every project. The skill is also written to `.agents/skills`, which Codex, Cursor, Gemini CLI and Copilot read; the deploy guard is for Claude Code today. Tested on macOS, Linux and Windows, with Node 20 and 24, on every push.

## GitHub Action

The same check on every push and pull request. The step fails when the check answers BLOCKED, and the job summary lists each blocker with its file and line and the fix in one line.

```yaml
# .github/workflows/launch-blockers.yml
name: Launch Blockers
on: [push, pull_request]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: priberry-data/launch-blockers@v0
```

`@v0` moves to each new 0.x release. To pin one release exactly, use its full commit SHA (for another release, `git ls-remote https://github.com/priberry-data/launch-blockers refs/tags/v<version>` prints it):

```yaml
      - uses: priberry-data/launch-blockers@1b4889612e62f02c9412a410bb16321fb8bf9073 # v0.7.0
```

| Input | Default | What it does |
|---|---|---|
| `path` | `.` | The folder to check, from the repository root (for example `apps/web`). |
| `fail-on` | `blockers` | `blockers` fails the step on BLOCKED, and on NOT CHECKED (part of the project couldn't be read, so the check can't say CLEAR). `never` only reports. |
| `version` | the release you use | The exact launch-blockers version to run from npm. Ranges and `latest` are refused. |

Outputs: `status` (BLOCKED, CLEAR, NOT CHECKED, or ERROR when the check did not finish), `blockers` (how many) and `summary-file` (the summary as a Markdown file).

- **The summary** gives the answer, each blocker with its file, line and fix, what doesn't block, what someone ignored in `.launch-blockers-ignore`, and what wasn't checked. For the fix prompts, run `npx launch-blockers check` on your computer.
- **File and table names are shown as text.** A pull request chooses its own file names, so any Markdown or HTML in them is escaped: they can't add links, images or mentions to the summary. Keys are never shown, only their kind and line.
- **A run that doesn't finish fails the step**, even with `fail-on: never`: a crash, or a version npm doesn't have, never reads as CLEAR.
- **What it runs:** `npx launch-blockers@<version> check --json`, one exact version from npm, the release the Action ships with unless you set `version`. It needs no token and no account. Your code is read on the runner and isn't uploaded; the only download is the package from npm. It works on Linux, Windows and macOS runners with Node 20 or newer, and sets up Node 24 for the job if the runner's Node is older.
- The summary ends with the same line about Priberry Cloud as the command line. To leave it out, set `PRIBERRY_NO_TIPS: 1` in the job's `env`.

## The 1-in-5 File: rules for your AI builder

About 1 in 5 public Lovable apps would leak data or keys ([the study](https://priberry.com/research/lovable-leaks/)). [rules/AGENTS.md](rules/AGENTS.md) is about 50 lines of plain rules for your AI builder to follow before it writes code: row-level security with owner-scoped policies, no paid AI key in browser code, no service_role key in the client, a check on who is asking in every server function, and rotate a leaked key first.

```text
npx launch-blockers rules            # writes it into AGENTS.md (Codex, Cursor, Copilot and others read it)
npx launch-blockers rules --claude   # into CLAUDE.md
npx launch-blockers rules --cursor   # into .cursor/rules/launch-blockers.mdc
npx launch-blockers rules --print    # to stdout: paste it into Lovable Knowledge or .windsurfrules
```

The rules go between two `launch-blockers` markers at the end of the file. Run it again to update them: the block is replaced, never added twice, and nothing outside the markers is touched.

## A key leaked: panic

```text
npx launch-blockers panic            # the providers it knows
npx launch-blockers panic openai     # where to revoke and replace the key, where to check usage, then the rest, in order
```

The same steps as [Key Panic](https://greenlit.priberry.com/blockers/key-panic/) and [KEY-PANIC.md](KEY-PANIC.md), each with the provider's own documentation.

## Claude Code plugin

This repository is also a Claude Code plugin ([.claude-plugin/plugin.json](.claude-plugin/plugin.json)): the launch-blockers skill (in [skills/](skills/launch-blockers/SKILL.md), where the plugin directory looks for it) and the same deploy guard as `install`, with its own copy of the check in [hooks/](hooks/). Load it from a copy of this repository with `claude --plugin-dir <folder>`. To turn the guard off, disable the plugin in `/plugin`.

## What it can't see

A file scan reads your files. It can't see:
- **your live database**, if rules were changed in the dashboard (run `npx greenlitlab yourapp.com --mine`);
- **logic mistakes in your own code**, which is why the skill has your agent review them;
- **SQL built as text for `EXECUTE`** in a migration: a policy created, dropped or changed that way isn't seen. Statements inside a `DO $$ … $$` block are read, and can add a finding but never clear one, so write fixes as plain statements;
- **anything new.** "CLEAR" means none of the known patterns matched. It doesn't mean safe.

## Privacy

Everything runs on your computer. Nothing is uploaded, and nothing is downloaded when the guard runs. Names in `.env` files are read, never values. A key found in code is reported by its kind and line, never its value.

The report from `npx launch-blockers check` ends with one line about Priberry Cloud: `Run this check on every pull request: priberry.com/cloud`. It is never in `--json` output and never changes the exit code. To leave it out, set `PRIBERRY_NO_TIPS=1` (there is no `--quiet` flag).

## Add a pattern

Open an issue with a public link: an incident write-up, a study, or the platform's own documentation. Patterns are added only with a source anyone can read, and counts are quoted as the source gives them.

## Made by Priberry

The scanning is [Greenlit](https://github.com/priberry-data/greenlitlab)'s project scan. Priberry makes ten free, open-source tools:

- **Launch Blockers**: the leaks AI-built apps ship, checked in your code. `npx launch-blockers check`
- **[Rolelock](https://github.com/priberry-data/rolelock)**: can your users raise their own role? Finds two holes in Supabase apps: signed-in users who can raise their own role, and edge functions that use the secret key with an id from the request. `npx rolelock@0.1.3 ./my-app`
- **[Meterlock](https://github.com/priberry-data/meterlock)**: can a stranger run up your AI bill? Finds the paid AI calls anyone could reach without a sign-in, a limit or a spending cap. `npx github:priberry-data/meterlock#v0.1.2 check ./my-app`
- **[Data Map](https://github.com/priberry-data/datamap)**: what personal data does your app hold, and who can read it? Reads a Supabase or Firebase project on your computer and draws a map, with a fix for every open place. `npx @priberry/datamap ./my-app`
- **[Package Guard](https://github.com/priberry-data/pkgguard)**: is that package real, and is it malware? Checks npm and PyPI packages before they are installed, by you or by your coding agent. `npx @priberry/pkgguard check`
- **[Greenlit](https://github.com/priberry-data/greenlitlab)**: what a stranger can see in your live app. `npx greenlitlab yourapp.com`
- **[Snapshot](https://github.com/priberry-data/snapshot)**: if your database vanished, could you get it back? Encrypted backups of a Supabase or Postgres database in storage you own, restored once to test them. `npx @priberry/snapshot doctor`
- **[Crumple](https://github.com/priberry-data/crumplelab)**: a crash-test lab for AI coding agents. `npx crumplelab attack`
- **[Tare](https://github.com/priberry-data/tarelab)**: where your coding agent's tokens go. `npx tarelab`
- **[MarkOS](https://markos.priberry.com)**: an AI exec team on your own computer. `git clone https://github.com/priberry-data/markos && cd markos && ./install.sh`

Apache-2.0.
