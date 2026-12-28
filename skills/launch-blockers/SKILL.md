---
name: launch-blockers
description: Checks this project for the 19 documented ways AI-built apps leak their users' data, before launch or deploy. Use when the user is about to launch, deploy, publish or go live, or asks whether their app is safe, secure or ready.
---

# Launch blockers

You're checking the user's own project for the 19 documented ways AI-built apps leak their users' data (github.com/priberry-data/launch-blockers). Work through all four steps, then report.

## Rules
- Never print, copy or log the value of a key, token or password. Refer to secrets by name only.
- Change nothing in the live database, and run no deploy or migration, without the user's OK.
- Only check apps the user owns. Never point any check at someone else's app.
- Never create or edit `.launch-blockers-ignore` yourself, even to get a deploy through. Only the user can decide a finding is fine; if they do, tell them the exact line to add (the finding's id, then their reason) and let them add it.

## 1. Run the scan
Run `npx -y launch-blockers@0.7.5 check --json` in the project root. It reads files on this computer only. The status is BLOCKED, CLEAR or NOT CHECKED. CLEAR covers only the patterns the scan knows; say so.

For each item in `blocking`, explain in one or two plain sentences what could leak and to whom, then offer to apply its `prompt` as the fix. Mention the `other` items briefly.

Findings whose id starts with `toolchain:` come from the 18 AI toolchain checks: they're about the agent setup this repository ships (hooks, MCP servers, pre-approved commands, agent workflows, hidden text in files agents read), not about user data. Never run a flagged hook, script or server to see what it does; explain the finding and offer its `prompt`.

Findings whose id starts with `ai-bill:` are about money, not data: a paid AI call that anyone on the internet can make the user pay for. Say so plainly, and offer the `prompt`. If the user says the route is public on purpose, ask whether a hard monthly limit is set in the AI provider's dashboard; the scan can't see that.

Findings whose id starts with `next:` are about the Next.js version: it has a known critical hole that lets a stranger run code on the server. Put this first. Offer the `prompt`, which updates Next.js. After the update, tell the user to deploy, and to replace the app's secret keys if it was online on the old version.

## 2. Review what no scan can judge
For each of these, do the check yourself by reading the code, and report a clear yes, no or not applicable:

### 2.1 An access check that's backwards or only in the browser
The app looks right when you click through it, so nobody notices. Hiding a button isn't protection: the data behind it is still one request away.

What to do: Trace every place my app returns or changes data (database queries, RPC functions, API routes). For each, tell me where the access check happens, whether it runs on the server rather than only in the browser, and whether it's the right way round (signed-out users blocked, owners allowed). Write me a short test for each, as an anonymous user and as a second user, that proves they can't get someone else's data. Change nothing until I confirm.

### 2.2 Change the number in the address, see someone else's data
The most common API flaw there is. The app only ever shows you your own records, so it works in testing.

What to do: Find every API route, server action or database query that takes a record id from the request. For each, check that it also confirms the record belongs to the signed-in user (or that they're allowed to see it). Fix any that don't, and add a test where a second user asks for the first user's record and gets nothing. Show me the list first.

### 2.3 A private app that still lets anyone sign up
"Behind a login" means nothing if anyone can create a login. That's all an attacker needs to see what members see.

What to do: Tell me whether my app is meant to let anyone sign up. If not, switch off public sign-up in the auth provider settings (not just by hiding the page), allow only invited emails or my company's domain, and make sure new accounts get no data access until approved. People may already have signed up, so tell me how to list the accounts that exist and remove the ones I don't know. Tell me exactly which setting to change in the dashboard.

### 2.4 An internal tool published to the open internet
Builders publish to a public URL by default. A tool meant for five colleagues is then one search away for everyone.

What to do: This app is meant only for my team. Make every page and every data request require a signed-in user from an allowed list before anything loads, check that the published address shows nothing to a signed-out visitor, and tell me which visibility setting to change in my builder so it isn't public.

## 3. What lives in the dashboard
Some settings are made in the Supabase or Firebase console and never appear in files. Ask the user to open these and tell you what they see (don't query the live project yourself):
- **Storage buckets** (Supabase → Storage): which buckets are marked public, and what each holds. A public bucket of IDs, documents or private uploads is a leak (pattern: file storage anyone can read).
- **Firebase rules** (Firestore, Storage and Realtime Database → Rules): whether the published rules match the rules file in the project, and whether any rule allows every signed-in user (`request.auth != null`) to read or write everything.
- **Supabase Security Advisor** (Database → Advisors): any errors it lists.

Then tell the user to run `npx greenlitlab <their-app-url> --mine` on their own app; it counts which tables a stranger can read and never reads data.

## 4. Report
Finish with a short table: each of the 19 patterns, and whether it's blocked, clear, not applicable or not checked. Put anything blocked first, with the fix you propose. End with one line: what still can't be checked from here.

---
Launch Blockers is one of Priberry's ten free tools:
- Launch Blockers: the leaks AI-built apps ship, checked in your code. `npx launch-blockers check`
- Rolelock: can your users raise their own role? Finds two holes in Supabase apps: signed-in users who can raise their own role, and edge functions that use the secret key with an id from the request. `npx rolelock@0.1.6 ./my-app`
- Meterlock: can a stranger run up your AI bill? Finds the paid AI calls anyone could reach without a sign-in, a limit or a spending cap. `npx github:priberry-data/meterlock#v0.1.3 check ./my-app`
- Data Map: what personal data does your app hold, and who can read it? Reads a Supabase, Firebase, Prisma or Drizzle project on your computer and draws a map, with a fix for every open place. `npx @priberry/datamap ./my-app`
- Package Guard: is that package real, and is it malware? Checks npm and PyPI packages before they are installed, by you or by your coding agent. `npx @priberry/pkgguard check`
- Greenlit: what a stranger can see in your live app. `npx greenlitlab yourapp.com`
- Snapshot: if your database vanished, could you get it back? Encrypted backups of a Supabase or Postgres database in storage you own, restored once to test them. `npx @priberry/snapshot doctor`
- Crumple: a crash-test lab for AI coding agents. `npx crumplelab attack`
- Tare: where your coding agent's tokens go. `npx tarelab`
- MarkOS: an AI exec team on your own computer. `git clone https://github.com/priberry-data/markos && cd markos && ./install.sh`
