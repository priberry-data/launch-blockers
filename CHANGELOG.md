# Changelog

## 0.7.6

Supabase plans to deprecate its `anon` and `service_role` keys in early 2027. The check and the deploy guard now know the new ones (with
Greenlit 0.6.12 and Meterlock 0.1.4):

- **A new-style secret key (`sb_secret_…`) in the code, in the built app or in a database file now blocks.** Before, only the old kind did, and
  neither was looked for in database files. **If you use the new keys, run the check again.**
- **A server function that sends a secret key back to its caller now blocks** (`get-openai-key` and the like). The key isn't in the app's code, so
  nothing pointed at it before.
- **Build settings that copy a secret key into the website now block** when the browser's code uses the key (`define` or `envPrefix` in Vite,
  `env` in Next.js). Public apps do this with their Gemini key.
- **Fixed: functions protected by Supabase's own sign-in wrapper (`withSupabase`) were blocked** as open, and as an AI bill anyone could run up.
- **A call only your own server can make** (a scheduled job, a webhook, another function with a secret) is no longer called "any signed-in user".
- The demo keys that every local Supabase prints no longer block.

## 0.7.5

Every fix prompt was followed word for word on made-up apps. These left a hole open or broke the app, and are corrected (with
Greenlit 0.6.11 and Meterlock 0.1.3):

- **A leaked key:** make the new one, put it on the server, then revoke the old one the same day. For Supabase's service_role key the steps say what
  switching off the old keys turns off with it, and to revoke the old signing secret too. The prompts no longer call browser keys leaks.
- **Who calls a function comes first.** A public chat, a webhook or a scheduled job gets a check that fits, not a sign-in that breaks it.
- **The rules file was wrong about roles.** `WITH CHECK` doesn't stop users changing `role`, `plan` or `credits` in their own row. It now says to
  keep those in a table users can't write to. If you ran `npx launch-blockers rules`, run it again.
- **Open tables:** drop every open policy, give existing rows an owner, copy existing public names, and keep contact forms working.
- **Login secrets and `.env` files:** set the new values in your host first, or the app stops when the fix goes live.
- **Key Panic:** the search prints file names only, not whole built files, and says to build first.

## 0.7.4

- **The fix prompt for a Supabase table without Row Level Security could leave it open.** Old policies do nothing while Row Level Security is
  off, and start working when it is turned on, so one that lets everyone in keeps the table readable. The prompt now says to look at those
  first (Greenlit 0.6.10), and so does the playbook. Prompts that close a function to strangers now keep it for your own server. Prompts for open Firestore
  rules now let people add their own documents, and those for storage buckets close the open policies without stopping uploads. What is found and what blocks a launch are the same.

## 0.7.3

- **The rules file and the skill now send your agent to Rolelock 0.1.5.** They named 0.1.3. Rolelock 0.1.3 could say CLEAR on a project where Lovable's older migration files had not been read.
  Run `npx launch-blockers rules` or `npx launch-blockers install` again, whichever you used, to get the new text.
- The scanners inside are Greenlit 0.6.9 and Crumple 0.5.5. If a new Supabase table may be closed until a grant opens it, the
  finding now says so. The check gave the same answer as 0.7.2 on all 697 public projects we compared.
- **The 1-in-5 File has a rule about new Supabase tables.** Supabase no longer promises a new table any access by itself. The rule
  tells your AI to grant each role only what it needs, and never to answer "permission denied for table" by opening a private table
  to everyone. Run `npx launch-blockers rules` again to get it.

## 0.7.2

- **The deploy guard works on Windows without Git Bash.** Claude Code then runs hooks in PowerShell, which couldn't start the
  guard. In a project and in the Claude Code plugin it is now started directly, with no shell. A global install on Windows is too.
- If you installed it with `npx launch-blockers install`, run that again to get the new entry. The old one is replaced.
- **The guard never reads your whole disk or home folder.** A deploy command that named a folder that doesn't exist, such as
  `vercel --cwd /wrong/path`, made it check whatever folder above did exist. It now checks the project you're in. For a deploy run
  from the home folder itself, it asks you instead of reading everything.
- Needs Claude Code 2.1.139 or later (May 2026). From 2.1.295 on, a deploy is also held when the guard can't start at all.

## 0.7.1

- **On Windows, the deploy guard now sees deploys run through Claude Code's PowerShell tool.** Until now it only watched the
  Bash tool, so such a deploy went out unchecked. If you installed the guard with `npx launch-blockers install`, run that
  again: your settings need the new entry. The Claude Code plugin gets it with its update.
- It reads PowerShell's own ways of writing a command: `vercel.cmd`, `& "C:\path\vercel.cmd"`, `Set-Location`, `iex`,
  `Start-Process`, `cmd /c`, `powershell -Command`. Text that only mentions a deploy, such as a commit message, still passes.
- Not covered yet: a Windows computer without Git Bash, where Claude Code runs hooks in PowerShell instead.

## 0.7.0

- **The Next.js check lists apps that are behind three later critical fixes.** 0.6.0 said nothing about Next.js 15.5.7 to 15.5.27, or 16.0.7 to 16.4.0. These holes matter only when a server resizes images for Next.js, or runs on Windows, and the files can't show that, so the finding doesn't block.
- Next.js 13 and 14 are listed too, on either router: they had no release with all the fixes on 26 December 2026.
- Not listed: static exports, and apps with `images.unoptimized` or their own image loader. An app that already has the December 2025 finding gets only that one, because the same update closes everything.
- Tried on the 558 saved apps of our Next.js study: 27 get the new finding. Most of the others that are behind have image optimization turned off (511 of the 558 do). What blocks is unchanged: all 198 apps the study found affected, and none it found fixed.
- **The 1-in-5 File has rules for packages:** don't write versions from memory, stay above Next.js's known critical holes,
  never make up a package name, keep one lockfile. The copy on priberry.com has them already.
- The file starts Crumple with `scan`, which needs no key.

## 0.6.0

- **The Next.js check.** `check` (and the GitHub Action, and the deploy guard) now blocks when an app locks a Next.js version with the critical hole of 3 December 2025 (CVE-2025-55182, "React2Shell"), which lets a stranger run code on the server. In our December 2026 study, 21 of 259 public AI-built Next.js apps saved after the fix came out still locked one ([the study](https://priberry.com/research/nextjs-critical-hole/)). 0.5.0 said nothing about it.
- **An Action on `@v0` can now fail on it.** The fix is one command on the same major version, such as `npm install next@15`.
- It blocks only when everything agrees: the project runs Next.js, has an App Router page, isn't a static export, and every Next.js version in its lockfile is affected. When the files disagree, it's listed and doesn't block. Lockfiles from npm, pnpm, yarn and bun are read; bun's older binary `bun.lockb` isn't, and "Not checked" says so when that matters.
- Tried on the study's 558 apps that list Next.js: it blocked all 198 the study found affected and none of the 310 found fixed. It blocked 7 more that the study had left out or called unclear; we read those, and each holds an app on an affected version.
- **It isn't a full list of known holes.** For a Next.js project, "Not checked" now says so and names `npm audit`.
- It's listed apart from the 19 leak patterns and 18 AI toolchain checks, which are unchanged. Nothing is sent anywhere: the affected versions are in the package.

## 0.5.0

- **An open AI call in a TanStack Start server route now blocks.** We read 40 of these findings in fresh apps, with the bar set beforehand: 37 were right. The GitHub Action on `@v0` can now fail on one. If a route is public on purpose and has a hard limit at the provider, ignore it with a reason, as before.
- **Server functions in TanStack Start still don't block.** 31 of the 40 we read were right, which isn't often enough.
- **Fewer certain findings that turn out wrong** (Meterlock 0.1.2): a sign-in check or limit in a helper, a server function nothing uses, and `examples/` or `docs/` folders are now "not sure". A key the caller sends is recognised in more places.
- **Finds database functions their own migration failed to lock** (greenlitlab 0.6.5). On Supabase the public can call a new function in two ways, and `revoke … from public` closes only one. When a function meant for the server is still open this way, it blocks; when it was meant for signed-in users, it's listed. An Action on `@v0` can now fail on one.
- **No longer says "anyone can call it" about functions that are closed.** On 216 public AI-built apps, checked against a real Postgres, that was wrong 156 times in 8 apps; now it's never wrong there.
- **The fix for a `SECURITY DEFINER` function no longer breaks pages that visitors can see.** When your access rules call the function (`has_role` in most Lovable apps), the advice now limits those rules to signed-in users first, then takes the function away from visitors.
- **"Not checked" names one more thing for Supabase apps:** whether a signed-in user can give themselves an admin role, a paid plan or credits, with the command that checks it: `npx rolelock`.
- **Used as a library, the AI bill check now keeps to the limits you give `checkFiles`** (`maxBytes`, `deadlineMs`). Past them it says "Not checked". The command line and the Action have no such limits and are unchanged.

## 0.4.0

- **The AI bill check.** `check` (and the GitHub Action, and the deploy guard) now finds paid AI calls that anyone on the internet can make you pay for. It blocks when a route calls OpenAI, Anthropic, Gemini, OpenRouter or another paid AI with no sign-in check, no request limit and no spending cap, in Supabase edge functions, Next.js, Vercel functions and Express. 0.3.1 answered CLEAR for these.
- **An Action on `@v0` can now fail on them.** If a route is public on purpose and has a hard limit at the provider, add its id (`ai-bill:open-ai-call:<file>`) and the reason to `.launch-blockers-ignore`.
- The same open call in TanStack Start, Remix, SvelteKit, Nuxt, Cloudflare, Netlify or another Node server is shown with its file and line, and doesn't block: the study behind this check had too few of them to measure how often it's right there.
- Smaller gaps never block: a request limit with no spending cap, or a signed-in user free to send anything, are listed under "also worth a look". When a sign-in or limit may be in code the check can't follow, "Not checked" says so. Email and SMS calls aren't reported.
- The analysis is Meterlock 0.1.1's, copied unedited into `src/ai-bill/` (Meterlock isn't on npm; `SOURCE.json` has the tag and a hash of each file). It's listed apart from the 19 leak patterns and isn't counted in them.
- The 19 leak patterns and 18 AI toolchain checks are unchanged.

## 0.3.1

- **The rules file and the skill now name Rolelock 0.1.2.** 0.3.0 named `rolelock@0.1.1`, which can say CLEAR when a hole exists. If you ran `npx launch-blockers rules` before, run `npx launch-blockers@0.3.1 rules` again to update the file in your project.
- The rules file, the skill and the README also name Meterlock, which finds the AI calls a stranger could run up.
- Uses greenlitlab 0.6.4 and crumplelab 0.5.2. The checks are unchanged: the same 19 leak patterns and 18 AI toolchain checks give the same answers as 0.3.0.

## 0.3.0

- **AI toolchain checks.** `check` (and the GitHub Action, and the deploy guard) now also reads the agent setup a repository ships, with 18 checks: agent hooks that download and run code, read keys, write to startup files or talk to the network; MCP servers started from a downloaded script or without a pinned version; every shell command, or a network tool, pre-approved; bypass-permissions mode in the shared settings; every repository MCP server trusted without asking; plugin marketplaces without a pinned commit; GitHub workflows that run an AI agent on `pull_request_target` (critical when they check out the pull request's code), for anyone (`"*"`), or with `write-all`; agents run with their checks off in scripts; and invisible text in `CLAUDE.md`, `AGENTS.md`, Cursor rules and project skills. Covers Claude Code, Codex, Gemini CLI, Cursor and VS Code. See "AI toolchain checks" in the README and `launch-blockers list`.
- Critical and high toolchain findings block like any other finding, so an Action on `@v0` can now fail on them; medium ones (an MCP server or hook without a pinned version, a hook that talks to the network, an unpinned marketplace, a skip-permissions flag in a script) are listed and don't block. Ids look like `toolchain:auto-approve-shell:.claude/settings.json`, and `.launch-blockers-ignore` takes them like any other id.
- The rules are Crumple's: one import-free file, `src/toolchain.mjs` in crumplelab 0.5.1 (an exact dependency), which `crumple scan` runs too. The deploy guard carries its own copy, like the scanner. These checks are listed apart from the 19 leak patterns and aren't counted in them.
- "Not checked" now names the agent setup in your home folder (`~/.claude`, `~/.cursor`, `~/.codex`), with the command that checks it: `npx crumplelab scan`.
- The rules file (`npx launch-blockers rules`) and the skill pin `rolelock@0.1.1`.
- The scanner is unchanged: still greenlitlab 0.6.2.

## 0.2.10

- **A GitHub Action.** `uses: priberry-data/launch-blockers@v0` runs `npx launch-blockers@0.2.10 check --json` on every push and pull request (`action.yml`, composite, no Docker). The step fails when the check answers BLOCKED or NOT CHECKED (`fail-on: never` only reports), and the job summary lists each blocker with its file and line and its fix in one line, plus what doesn't block, what someone ignored and what wasn't checked. Inputs: `path`, `fail-on`, `version` (an exact version only; ranges and `latest` are refused). Outputs: `status`, `blockers`, `summary-file`. See the README's "GitHub Action" section.
- **The summary treats every name as untrusted.** File names, table names and ignore reasons come from the pull request, so each is cleaned (no control or direction characters, one line, capped, key-like values hidden) and escaped, or shown as a code span: they can't add links, images, HTML, mentions or headings. A run that doesn't finish (a crash, a version npm doesn't have, output that isn't a well-formed answer matching its exit code) fails the step as ERROR, whatever `fail-on` says, and never reads as CLEAR. It ends with the same Priberry Cloud line as `check`; `PRIBERRY_NO_TIPS=1` leaves it out.
- Tests: `test/action-summary.test.mjs` (the summary, the inputs, `action.yml`'s pins) and `.github/workflows/action-test.yml`, which runs the Action itself on Linux, Windows and macOS: the leaky sample fails with BLOCKED, the clean sample passes with CLEAR, `fail-on: never` passes, a missing version fails as ERROR, and a project with Markdown and HTML in its file and table names gives a summary that GitHub's own Markdown renderer shows with no link, image or HTML element.
- The npm publish workflow now runs only for release tags (`v1.2.3`), so the moving `v0` tag never starts a publish.
- The command line and the scanner are unchanged: still greenlitlab 0.6.2.

## 0.2.9

- **`launch-blockers check` ends its report with one line about Priberry Cloud:** "Run this check on every pull request: priberry.com/cloud". Only the human report of `check` shows it: never `--json`, the deploy guard, `list`, `rules` or `panic`, and it never changes the exit code. It has no colour when the output isn't a terminal. Set `PRIBERRY_NO_TIPS=1` to leave it out. Launch Blockers has no `--quiet` flag.
- `check --json` is byte for byte what 0.2.8 printed (test/cloud-tip.test.mjs compares it with 0.2.8's output for the leaky sample). Proof the new tests check the change: run against 0.2.8's `bin/launch-blockers.mjs`, three of the four fail (the line missing, and the default-on control in the other two); with the change all four pass.
- The scanner is unchanged: still greenlitlab 0.6.2.

## 0.2.8

- **Rules written inside `DO $$ … $$` blocks are now read** (greenlitlab 0.6.2). Until now an always-true rule written that way was missed and the check could say CLEAR. A statement inside a block can add or raise a finding and never removes or lowers one, so a view, function or rule that is created and then locked inside a block with a condition or error handler can be reported although it is closed. SQL built as text for `EXECUTE` is still not read.

## 0.2.7

- **Pattern 19: a profiles table anyone can read, contact details and all** (`open-profile`). A Row Level Security policy `for select` (or `for all`) whose condition is `true` on a table with email, phone, birth date, address or ID number columns. A read rule covers every column, so a profiles table meant to show a name and an avatar hands out the email next to it. From Priberry's study of public Lovable apps (in 25 of the 32 apps that exposed contact details, the open table was a profiles or users table with a rule like this), backed by Supabase's own docs on Row Level Security and on views (`security_invoker`). The fix prompt: limit reads to the row's owner (`auth.uid() = id`), or keep the public fields in their own table or view and lock the base table.
- Found by greenlitlab's `scan:open-profile:<table>` (the next greenlitlab release): **blocks** when anyone can read people's details, and **warns without blocking** when only signed-in users can, since anyone can sign up. Columns added later with `alter table … add column` count, and a renamed table keeps its policies.
- **Places, listings and organisations warn instead of blocking.** A table named for a place, listing or organisation (`stores`, `restaurants`, `events`, `properties`, `jobs`, `organizations`…), or whose contact columns are all a business's own (`support_email`, `venue_address`, `agent_phone`, `public_email`), is a warning whose prompt asks whether it is meant to be public: keep it and add an ignore line if these are a business's details, lock it to the owner if they are people's. `waitlist`, `leads`, `bookings`, `event_attendees` and `posts.author_email` still block.
- **Only what can really be read counts.** A restrictive policy with a real condition, `revoke select` from `anon` or `authenticated`, and column grants that open only some columns narrow the finding to the roles and contact columns that can still be read; none left means no finding.
- README: "What it can't see" now says SQL inside a `DO` block or built for `EXECUTE` isn't read. Until the greenlitlab pin moves, the check behaves as before and the new tests are skipped.
- **Ignore lines:** such a table used to block as `lb:public-read:<table>`; it now blocks as `scan:open-profile:<table>`, so an old line for it stops matching and the finding shows again until the line is updated (fails safe). Tables readable by everyone without contact columns keep their `lb:public-read` ids.
- `simulator/patterns.js` is rebuilt from the data, which also brings in the fix prompts already updated in `data/patterns.json` for keys in the frontend, the service_role key and committed `.env` files.

## 0.2.6

- **The check also runs over files held in memory.** `checkFiles(files, opts)` (in `src/check-files.mjs`, re-exported from `src/check.mjs`) takes a `Map` of path to content and gives the same answer as `check(folder)`, with no disk, git or network. `check` now reads the folder into that map and calls it; a parity test runs every audit scan case and sample project both ways. The `.launch-blockers-ignore` file is read from the map.
- Uses greenlitlab 0.6.0, whose `scanFiles` is the scan underneath. A tracked `.env` sent without its values shows as a finding to review that doesn't block; on a folder the values are read, as before.
- **A migration that can't be read now gives NOT CHECKED instead of CLEAR.** Before, a `.sql` file the check had no permission to read (or that vanished mid-check) was left out without a word, and the answer could be CLEAR. It is now counted and listed as unread.
- **A quoted table name with a hyphen no longer reads as missing Row Level Security.** `create table "my-table" …; alter table "my-table" enable row level security;` (also `public."my-table"` and `"public"."my-table"`) was reported BLOCKED because the name was cut at the hyphen. Quoted names keep their case and unquoted ones fold to lower case, as in Postgres. The names that make a fully readable table block (`orders`, `messages`, `api_keys`…) are now matched after the table name is split into words, so `"Order-Items"`, `"chat messages"`, `"ChatMessages"`, `"api keys"` and `"APIKeys"` block like `order_items`, `chat_messages` and `api_keys`. A name also matches as written, as before (`"APIkeys"`, `"eMails"`, `"IDs"`, `"ORDERs"`). On every existing audit case and sample the answers are unchanged.
- **Old ignore lines for quoted tables with capitals stop matching.** An id now carries the table's real name, so a line such as `scan:no-rls:profiles` no longer ignores a finding on a table created as `"Profiles"` (its id is now `scan:no-rls:Profiles`). This fails safe: the finding shows again until the line is updated.
- **Ignore ids with spaces.** A quoted table name can put a space in an id (`lb:public-read:api keys`). Write it in double quotes in `.launch-blockers-ignore` (`"lb:public-read:api keys"   reason`); the report prints such ids that way, ready to paste.
- **A partial check with blockers found answers BLOCKED.** When some files couldn't be checked (a path that can't be used, a file that couldn't be read, a limit reached, too many files), blockers found in the files that were read are listed and the answer is BLOCKED, with a note that there may be more. With no blockers it stays NOT CHECKED, never CLEAR.
- **A path the check had to drop gives NOT CHECKED.** If a file that could change the answer (code, SQL, rules, config, `.env`) arrives with a path that can't be used (absolute, `a/../b.sql`, a NUL character, or two names for one file), the answer is NOT CHECKED and names the path.
- `checkFiles` also takes a plain object and reads `\` in a path as `/`. A check that reaches one of scanFiles' limits (`maxFindings`, `maxBytes`, `deadlineMs`, used by hosted checks) is never CLEAR: with blockers found before it stopped it answers BLOCKED with those blockers and a "stopped early" note, otherwise NOT CHECKED, naming the limit. `npx launch-blockers check` and the deploy guard set no limits.
- The deploy guard's folder now also holds `check-files.mjs` and greenlitlab's `scan-files.mjs`, and its findings carry the same replay links as `npx launch-blockers check`.

## 0.2.5

- **Six Priberry tools.** The README, the 1-in-5 File (`rules/AGENTS.md`), the skill and the site footers now name Rolelock too (`npx rolelock@0.1.0 ./my-app`), and every list gives each tool its one command, MarkOS included.

## 0.2.4

- **The skill moved to `skills/launch-blockers/`**, the folder the Claude plugin directory looks for (it was `skill/`). `npx launch-blockers install` still writes it to the same places: `.claude/skills/launch-blockers/` and `.agents/skills/launch-blockers/` (with `--global`, under your home folder).
- **Site refresh** (greenlit.priberry.com/blockers/): shows the current version, lists `npx launch-blockers rules` (the 1-in-5 File) and `npx launch-blockers panic <provider>`, and the footer names all five Priberry tools. Key Panic has its own preview image.

## 0.2.3

- **The 1-in-5 File.** [rules/AGENTS.md](rules/AGENTS.md): about 50 lines of security rules for your AI builder, from Priberry's studies of public Lovable apps (about 1 in 5 would leak data or keys). `npx launch-blockers rules` writes it into AGENTS.md; `--claude` into CLAUDE.md, `--cursor` into .cursor/rules/launch-blockers.mdc, `--print` to stdout for Lovable Knowledge or .windsurfrules. It lives between two markers: a re-run replaces that block and never touches anything else in the file.
- **`npx launch-blockers panic <provider>`**: the Key Panic steps for one provider, in order, in plain text. `panic` alone lists the 18 providers.
- **Claude Code plugin.** `.claude-plugin/plugin.json` bundles the skill and the deploy guard (`hooks/hooks.json`, the same PreToolUse entry `install` writes), with the guard's own copy of the check in `hooks/launch-blockers/`, since a plugin arrives without `node_modules`. Passes `claude plugin validate`.
- Uses greenlitlab ^0.5.2: keys and service_role tokens baked into the built app (`dist/`, `build/`, `out/`, `.next/static`) are found too.

## 0.2.2 (29 November 2026)

- **Rotate first.** The fix prompts for a secret in the frontend, a service_role key in the browser, and a committed `.env` now start by telling you to revoke and replace the key. Moving the code doesn't make a leaked key safe again.
- Still uses greenlitlab 0.5.1. The built-app scan (keys and service_role tokens baked into `dist/`, `build/`, `out/`, `.next/static`) arrives with greenlitlab 0.5.2 in the next release.

## 0.2.1

- Uses greenlitlab 0.5.1: far fewer false alarms on real projects. It was hand-checked against public Lovable apps on GitHub, and 90% of the findings checked were real. See greenlitlab's changelog for each fix.
- A login secret that only falls back to a fixed value when the environment variable is missing is reported as its own finding, linked to the same replay.
- A table anyone can read in full is a blocker when its name is sensitive (messages, payments, patients, documents, credentials and the like) or it has personal columns (email, phone, address, date of birth). Supabase's starter policy that makes profiles with only a username and avatar readable by everyone is now a note, not a blocker. When a table's columns aren't in the repo, a name like profiles still blocks.

## 0.2.0 (23 November 2026)

Rebuilt after an adversarial audit (20 November 2026) that found about 60 ways to get a deploy past 0.1.0's guard. Every case is now a test.

- **The guard reads commands the way the shell will:** quoting, `&&`/`;`/pipes, subshells, heredocs, `cd`, wrappers (`npx`, `sudo`, `env`, `timeout`, `xargs`, `pnpm dlx`, `bunx` and others), `bash -c`, shell scripts, `eval`, `make`/`just` targets, and `npm`/`pnpm`/`yarn`/`bun` scripts resolved from package.json. About 40 deploy tools are known. `git push` to main or a deploy remote asks first when the host deploys from git, and so do MCP tools that deploy. `--help` and `--dry-run` pass.
- **Each finding links to a replay of that leak** in the leak simulator (greenlit.priberry.com/blockers/simulator), on a pretend app, for the 12 patterns it plays. The link is also in `--json` as `replay`.
- **It checks the folder being deployed** (`--cwd`, a path argument, `cd`), from the top of its git repository.
- **Nothing is downloaded at deploy time.** Install copies the check next to the guard, so an offline deploy doesn't stall and a package planted in `node_modules` can't answer CLEAR. If node can't run, the command is held.
- **No quiet passes:** in bypass mode anything that would ask is refused; a CLEAR that depends on an ignored serious finding asks, with the reason shown; ignore lines need a real reason; the agent is told never to write the ignore file.
- **The check:** a table everyone can read is a blocker when it holds something about people; a scan that hit the file cap or couldn't read a rules file is NOT CHECKED. Uses greenlitlab 0.5.0's new scan.
- **3 new patterns, 18 in all:** login secrets written into code (Invicti, Nov 2025), rules that trust `user_metadata` (Supabase lint 0015), and views or functions that skip Row Level Security (Supabase lints 0010 and 0028). New sources for keys in the browser (Truffle Security on Google keys and Gemini) and agents with database access (General Analysis).
- The skill is also written to `.agents/skills` for Codex, Cursor, Gemini CLI and Copilot, and adds the dashboard checks (public buckets, published Firebase rules, Security Advisor).
- Exit codes: 0 CLEAR, 1 BLOCKED, 3 NOT CHECKED, 2 for a usage mistake or a crash.

## 0.1.0 (20 November 2026)

- 15 patterns, each tied to a dated public incident or study, or to the platform's own rule, with a fix prompt.
- `launch-blockers check`: BLOCKED, CLEAR or NOT CHECKED for a project on your computer, using Greenlit's project scan (greenlitlab 0.4.4, which adds Firebase rules).
- `launch-blockers install`: a Claude Code skill, and a guard that checks the project before deploy commands.
- `launch-blockers list`: every pattern with the incident behind it.
- Website at greenlit.priberry.com/blockers/: `site/` uses relative paths only and is copied into Greenlit's site with `npm run site`.
