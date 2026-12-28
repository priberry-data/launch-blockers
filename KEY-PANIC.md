<!-- Generated from site/key-panic/index.html and data/key-panic.json by scripts/key-panic-md.mjs. Don't edit by hand: change the page, then run npm run key-panic-md. -->

# API key leaked? What to do, in order

The live page, with the same steps: **[greenlit.priberry.com/blockers/key-panic/](https://greenlit.priberry.com/blockers/key-panic/)**

**An API key leaked. Revoke it first. Then fix the code.**

Your key shipped in the browser bundle under a `VITE_` or `NEXT_PUBLIC_` name, got committed to git, or was pasted in a public repo. Moving the code doesn't make it safe. Anyone who copied the key still has it. So step 1 is always the same: **kill the key and make a new one**.

*Date checked: 29 November 2026. Every provider step links to that provider's own documentation. Menus change, so if a step doesn't match what you see, follow the linked page.*

## Contents

1. [Is this key meant to be public?](#public)
2. [The five steps, in this order](#steps)
3. [Where to revoke it](#providers): 18 providers

<a id="public"></a>
## Is this key meant to be public?

Some keys are built to sit in the browser. If yours is one of these, you don't need to rotate it. What protects you is the setting behind it.

| Key | Why it's fine in the browser | What actually protects you |
|---|---|---|
| Stripe publishable key `pk_live_…` / `pk_test_…` | Stripe marks it safe to expose. It can't create charges or read account data. [Stripe API keys](https://docs.stripe.com/keys) | Keeping `sk_` and `rk_` keys on the server. |
| Supabase publishable key, or the legacy `anon` key | Supabase says it's safe to expose in a web page or app. [Supabase API keys](https://supabase.com/docs/guides/api/api-keys) | Row Level Security. The key reaches only what your policies allow. [Patterns 1 and 2](https://greenlit.priberry.com/blockers/#patterns) |
| Firebase web config `apiKey` | Firebase says these keys are OK in code and checked-in config. [Firebase API keys](https://firebase.google.com/docs/projects/api-keys) | Security Rules and App Check. Unless the same key may also call Gemini: then it's a secret. [See Firebase](#firebase) |
| Google Maps key in a web page (Maps JavaScript, Static Maps) | The page needs it to load the map, so every visitor can see it. Google says to restrict a leaked one first. [Maps security guide](https://developers.google.com/maps/api-security-best-practices) | Website restrictions and API restrictions, plus App Check for Maps JavaScript and Places. Replace it only if abuse goes on. [See Google Cloud](#google-cloud) |
| Clerk publishable key | Clerk says it's safe on the frontend and needn't be rotated if made public. [Clerk: which keys to rotate](https://clerk.com/docs/guides/secure/rotate-api-keys#which-keys-to-rotate) | Keeping the Clerk secret key on the server. |
| Mapbox public token `pk.…` | Public tokens are the ones meant for maps in web and mobile apps. [Mapbox tokens](https://docs.mapbox.com/accounts/guides/tokens/) | URL restrictions on a public token you make, so other sites can't use it. The default token can't have them. Secret `sk.` tokens never go in the browser. [See Mapbox](#mapbox) |

Everything else is a secret: secret keys, restricted keys, `service_role`, access keys, auth tokens, personal access tokens. If one of those is public, start at step 1.

<a id="steps"></a>
## The five steps, in this order

<a id="revoke"></a>
### 1. Revoke and replace the key. Now.

Before you touch the code. Not after the fix, not after the redeploy. Removing a key from your code doesn't take it back: copies live on in old builds, caches, forks and other people's clones. GitHub's own guide says revoking is the step that matters. [GitHub: remediating a leaked secret](https://docs.github.com/en/code-security/tutorials/remediate-leaked-secrets/remediating-a-leaked-secret)

- Open your provider below, delete or disable the leaked key, and create a new one.
- Provider guides often say: create the new key, switch over, then delete the old one, so nothing goes down. Our advice when the key is already public: disable or delete it right away wherever the provider lets you, and accept a short outage. Every minute it stays live, someone else can use it.
- Don't put the new key back where the old one leaked. It goes into a server's secret settings in step 3.

<a id="usage"></a>
### 2. Check usage, logs and billing for abuse.

Look at the window from when the key first went public until you revoked it. Each provider below says where.

- Spikes in requests or spend. Models, regions or products you don't use.
- Things you didn't create: new keys, users, servers, functions. Emails or texts you didn't send.
- Some logs are kept only a short time. Supabase's free plan keeps API logs for one day. Look today.
- Set a spend limit or budget alert while you're there. If you find abuse, write to the provider's support with the dates.

<a id="move"></a>
### 3. Move the call to a server.

A `VITE_` variable is bundled into the code every visitor downloads. [Vite docs](https://vite.dev/guide/env-and-mode#env-variables). A `NEXT_PUBLIC_` variable is inlined into the JavaScript sent to the browser. [Next.js docs](https://nextjs.org/docs/app/guides/environment-variables#bundling-environment-variables-for-the-browser). Renaming it isn't enough. The call itself has to move.

```text
browser ─▶ your function ─▶ provider
           holds the key
the browser never sees the key
```

Paste this into Lovable, Bolt, Cursor or Claude Code:

```text
My app calls an API from the browser with a secret key. Move every call that uses it into a server-side function (a Supabase Edge Function, a Vercel or Netlify function, a Cloudflare Worker, or my backend). Keep the key in that function's secret environment settings, with no VITE_ or NEXT_PUBLIC_ prefix. The browser calls my function, never the provider. Only signed-in users may call it, and limit how often each user can. If visitors who aren't signed in need it (a public chat, a contact form), limit each address and the whole app per day instead. Then list every place the old key name still appears.
```

A server function anyone can call is the next leak. [Pattern 8](PLAYBOOK.md#8-unauthenticated-function) covers it.

<a id="redeploy"></a>
### 4. Rebuild and redeploy.

Put the new key in your host's secret settings, not in a `.env` file in git. Build again and deploy. Old deployments and cached files can stay reachable for a while. That's one more reason step 1 comes first: the key in them is already dead.

<a id="confirm"></a>
### 5. Confirm the key is gone.

**From the build.** Build first, so you search the new files. Then search your build folder for the variable name and for a distinctive chunk of the old key: about 12 characters from the middle, not the prefix every key shares. Never paste the whole key into a command.

```sh
grep -rl "A_UNIQUE_CHUNK" dist build out .next/static 2>/dev/null
```

It prints only the names of files that still hold the key. No output means none do.

**From git history.** GitHub secret scanning reads your whole history on every branch, and it's free on public repositories. [About secret scanning](https://docs.github.com/en/code-security/secret-scanning/introduction/about-secret-scanning). To find the commits yourself:

```sh
git log --oneline -S "A_UNIQUE_CHUNK" --all
```

Rewriting history doesn't un-leak a key. GitHub says copies stay in other people's clones and in forks, and that the first step is to revoke. [GitHub: removing sensitive data](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository). That's why step 1 is first.

<a id="providers"></a>
## Where to revoke it

Find yours. Providers marked *public key* also have a key that's meant to sit in the browser.

1. [OpenAI](#openai)
2. [Anthropic](#anthropic)
3. [Gemini](#gemini)
4. [Google Cloud](#google-cloud) · *public key*
5. [OpenRouter](#openrouter)
6. [Stripe](#stripe) · *public key*
7. [Supabase](#supabase) · *public key*
8. [Firebase](#firebase) · *public key*
9. [Resend](#resend)
10. [Twilio](#twilio)
11. [AWS](#aws)
12. [GitHub](#github)
13. [Mapbox](#mapbox) · *public key*
14. [Clerk](#clerk) · *public key*
15. [Replicate](#replicate)
16. [Groq](#groq)
17. [Mistral](#mistral)
18. [ElevenLabs](#elevenlabs)

<a id="openai"></a>
### OpenAI

- **Revoke:** On the API keys page, `platform.openai.com/api-keys`, delete the leaked key and create a new one. OpenAI says to rotate a leaked key immediately. [OpenAI docs](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)
- **Usage:** The Usage page, `platform.openai.com/usage`. [OpenAI docs](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)
- **Watch out:** OpenAI says never to deploy a key in browsers or mobile apps. Spend alerts alone don't stop traffic; a hard spend limit does. [OpenAI docs](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)

<a id="anthropic"></a>
### Anthropic (Claude API)

- **Revoke:** In the Claude Console, API keys (`platform.claude.com/settings/keys`), open the three-dot menu next to the key and choose Delete API key. Then Create key for a new one. [compromised key help](https://support.claude.com/en/articles/8384961-what-should-i-do-if-i-suspect-my-api-key-has-been-compromised)
- **Usage:** The Usage page, `platform.claude.com/usage`, filtered to that key. Spend is on `platform.claude.com/cost`. [cost and usage reporting](https://support.claude.com/en/articles/9534590-cost-and-usage-reporting-in-the-claude-console)
- **Watch out:** Disable can be undone; Delete is permanent. For a leaked key, delete. If your code sets `dangerouslyAllowBrowser` or the `anthropic-dangerous-direct-browser-access` header, the key is in the browser. [Claude API authentication](https://platform.claude.com/docs/en/manage-claude/authentication)

<a id="gemini"></a>
### Google Gemini / Google AI Studio

- **Revoke:** Disable the leaked key in the Google Cloud console. Make a new key in Google AI Studio (`aistudio.google.com/api-keys`) and deploy it. Delete the old key only once the new one works. Google's checklist makes and checks the new key before disabling the old one, so nothing goes down. For a key that's already public, we'd disable first and take the short outage. If you don't see Disable, delete it on the Credentials page; a deleted key can be restored within 30 days. [Gemini leak response](https://aistudio.google.com/docs/api-key#leak-response) · [Google Cloud API keys](https://docs.cloud.google.com/docs/authentication/api-keys)
- **Usage:** AI Studio's Usage page (`aistudio.google.com/usage`), plus billing and API usage in the Google Cloud console. [Gemini leak response](https://aistudio.google.com/docs/api-key#leak-response)
- **Watch out:** Since 28 May 2026, new keys made in AI Studio are auth keys. They're tied to a service account and limited to the Gemini API by default, and Google says it stops leaked ones fast. An older standard key made in the Cloud console needs a restriction: the Gemini API rejects unrestricted standard keys. Either way, don't wait for Google to block it. [Gemini API keys](https://aistudio.google.com/docs/api-key) · [restricting keys](https://aistudio.google.com/docs/api-key#restricting-keys)

<a id="google-cloud"></a>
### Google Cloud API keys (Maps and others)

> **Public key:** A Maps key used in a web page is visible to every visitor. If it leaked from there, Google says to restrict it first: website restrictions, API restrictions, and App Check for Maps JavaScript and Places. Replace it only if it can't be restricted or abuse goes on after you do. [Maps security guide](https://developers.google.com/maps/api-security-best-practices)

- **Revoke:** Any other leaked key: on the Credentials page (`console.cloud.google.com/apis/credentials`), select the key and click Delete. Google says it's rejected after a few minutes. Then create a new key with API and application restrictions. A deleted key can be restored within 30 days. [Google Cloud API keys](https://docs.cloud.google.com/docs/authentication/api-keys) · [deleting a key](https://developers.google.com/maps/api-security-best-practices)
- **Usage:** Metrics Explorer: add a filter on the label `credential_id` and pick the key. It shows which APIs that key called. Then check billing for the same days. [checking API key usage](https://developers.google.com/maps/api-security-best-practices)
- **Watch out:** Rotate key makes a new key with the old one's restrictions, but the old key keeps working until you delete it. For a public leak, delete it now instead. Google calls unrestricted keys insecure: set both API and application restrictions on the new key. [Google Cloud API keys](https://docs.cloud.google.com/docs/authentication/api-keys) · [rotating with care](https://developers.google.com/maps/api-security-best-practices)

<a id="openrouter"></a>
### OpenRouter

- **Revoke:** At `openrouter.ai/settings/keys`, delete the leaked key and create a new one. [OpenRouter API keys](https://openrouter.ai/docs/api-keys)
- **Usage:** The Activity page, `openrouter.ai/activity`, filtered by API key. [OpenRouter activity](https://openrouter.ai/docs/guides/features/activity)
- **Watch out:** OpenRouter is a GitHub secret scanning partner and may email you about a leak. A key with no credit limit can spend your whole balance, auto top-ups included. Set a limit on the new key. [OpenRouter API keys](https://openrouter.ai/docs/api-keys)

<a id="stripe"></a>
### Stripe

> **Public key:** Publishable keys (`pk_`) are meant to be public. Stripe says they're safe to expose. Secret (`sk_`) and restricted (`rk_`) keys are not.

- **Revoke:** On the API keys page (`dashboard.stripe.com/apikeys`), open the ⋯ menu on the key, choose Rotate key, and set Expiry to Now. [rolling keys](https://docs.stripe.com/keys#rolling-keys)
- **Usage:** The key's ⋯ menu, View request logs, opens its requests in Workbench. [request logs](https://docs.stripe.com/keys#view-request-logs)
- **Watch out:** Rotation can keep the old key working for up to 7 days. For a leak, pick Now. Webhook signing secrets are separate from API keys. [rolling keys](https://docs.stripe.com/keys#rolling-keys)

<a id="supabase"></a>
### Supabase

> **Public key:** The publishable key and the legacy `anon` key are meant to be public. They reach only what Row Level Security allows. Secret keys and `service_role` are not.

- **Revoke:** Create a new secret key in Settings › API Keys, then delete the leaked secret key. Deleting can't be undone. For a leaked legacy `service_role` key: switch your server to a new secret key and your app to a publishable key, then deactivate the legacy keys. Edge Functions that read `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_ANON_KEY` hold the legacy keys, so change those too. Then, on the JWT signing keys page, click Migrate JWT secret, then Rotate keys, and revoke the legacy secret under Previously used. [rotating leaked keys](https://supabase.com/docs/guides/security/rotate-leaked-api-keys) · [JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys)
- **Usage:** Logs in the dashboard, filtered to API Gateway requests. Retention depends on your plan: 1 day on Free, 7 on Pro. [Supabase logs](https://supabase.com/docs/guides/telemetry/logs)
- **Watch out:** Supabase's order switches clients first. If someone is using the leaked key now, it says to retire it right away, even though parts of your app stop working. Deactivating the legacy keys turns off `anon` and `service_role` together. Don't re-enable them for a missed client; that brings the leaked key back. Revoking the legacy JWT secret right away signs out everyone who's signed in. To avoid that, wait at least 1 hour 15 minutes after Rotate keys (with 1-hour sessions), so current sessions expire. [rotating leaked keys](https://supabase.com/docs/guides/security/rotate-leaked-api-keys) · [JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys)

<a id="firebase"></a>
### Firebase

> **Public key:** The web config `apiKey` is meant to be public. Firebase says these keys are fine in code. Your data is protected by Security Rules and App Check, not by hiding the key.

- **Revoke:** What needs rotating is a service account private key (the Admin SDK JSON file). In the Google Cloud console, Service accounts › the account › Keys › Delete. Make a new one in the Firebase console, Settings › Service accounts. [deleting service account keys](https://docs.cloud.google.com/iam/docs/keys-create-delete) · [Admin SDK setup](https://firebase.google.com/docs/admin/setup)
- **Usage:** Cloud Logging audit logs, for activity by that service account. Admin Activity logs are always on. Data Access logs, which show what was read, are off by default except for BigQuery, so reads may not show up. [compromised credentials](https://docs.cloud.google.com/docs/security/compromised-credentials) · [audit logs](https://docs.cloud.google.com/logging/docs/audit)
- **Watch out:** If your Firebase key is also allowed to call Gemini, it's a secret now. Firebase says never allow the Gemini Developer API on a public key; use a separate restricted key. [separate keys](https://firebase.google.com/docs/projects/api-keys#use-separate-keys-for-specific-apis). Deleting a service account key doesn't cancel short-lived tokens already made from it; disabling the service account does. That cuts off every app using the account, the new key too. Wait at least 60 minutes before turning it back on, or up to 12 hours if you extended token lifetimes. [deleting service account keys](https://docs.cloud.google.com/iam/docs/keys-create-delete) · [compromised credentials](https://docs.cloud.google.com/docs/security/compromised-credentials)

<a id="resend"></a>
### Resend

- **Revoke:** On `resend.com/api-keys`, click More options, then Remove API key. It stops working at once. Create a replacement. [Resend docs](https://resend.com/docs/knowledge-base/how-to-handle-a-leaked-api-key)
- **Usage:** Logs (`resend.com/logs`) filtered by API key, and Emails (`resend.com/emails`) for what was sent. [Resend docs](https://resend.com/docs/knowledge-base/how-to-handle-a-leaked-api-key)
- **Watch out:** Resend keeps 30 days of activity, so look soon. Give the new key Sending access, not Full access. [Resend docs](https://resend.com/docs/knowledge-base/how-to-handle-a-leaked-api-key)

<a id="twilio"></a>
### Twilio

- **Revoke:** Auth Token: account settings › Keys & Credentials › API keys & tokens. Request a secondary token, update your apps, then Promote to primary. The old token stops working. API keys: open each one and click Delete this API Key. [rotate auth token](https://www.twilio.com/docs/usage/fraud-response-guide/contain#rotate-auth-token)
- **Usage:** Billing & Usage › Account usage. Then Monitor › Logs › Calls and Messaging, and the Audit Events log. [Twilio usage](https://www.twilio.com/docs/usage/how-do-i) · [fraud guide](https://www.twilio.com/docs/usage/fraud-response-guide/analyze)
- **Watch out:** Untick Geo permissions for countries you don't serve, and turn on SMS Pumping Protection, so a stolen credential can't run up calls and texts. [geo permissions](https://www.twilio.com/docs/usage/fraud-response-guide/contain#restrict-geographic-permissions) · [SMS pumping](https://www.twilio.com/docs/usage/fraud-response-guide/contain#enable-twilio-fraud-protection)

<a id="aws"></a>
### AWS access keys

- **Revoke:** Sign in as the root user or another admin, not as the leaked user. IAM console › Users › the user › Security credentials › Access keys. Choose Actions › Deactivate on the leaked key, create a new one, then Actions › Delete on the leaked one. A user can have only two access keys, so if there are already two, you can't create first. [updating access keys](https://docs.aws.amazon.com/IAM/latest/UserGuide/id-credentials-access-keys-update.html) · [IAM quotas](https://docs.aws.amazon.com/general/latest/gr/iam-service.html)
- **Usage:** CloudTrail Event history for access keys, policies, roles or users you didn't create. Cost Explorer for charges. Check every Region. [AWS Knowledge Center](https://repost.aws/knowledge-center/potential-account-compromise)
- **Watch out:** Temporary credentials already made from the key keep working after you delete it: up to 36 hours, 12 by default. To stop them, attach a deny policy such as AWSDenyAll to the user. That blocks the new key too, until you remove it. [temporary credentials](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_temp_control-access_disable-perms.html). AWS may attach a quarantine policy to the user. Don't remove it; follow the support case. It only partly limits charges and doesn't make the account safe. It also stops that user from changing its own keys or opening CloudTrail Event history, which is why you work as another admin. [quarantine policy](https://docs.aws.amazon.com/aws-managed-policy/latest/reference/AWSCompromisedKeyQuarantineV3.html) · [exposed keys check](https://docs.aws.amazon.com/awssupport/latest/user/security-checks.html#exposed-access-keys)

<a id="github"></a>
### GitHub personal access tokens

- **Revoke:** Settings › Developer settings › Personal access tokens › Fine-grained tokens or Tokens (classic). Click Delete next to the token. [deleting a token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#deleting-a-personal-access-token)
- **Usage:** Your security log, for what happened on your account. GitHub says only organization and enterprise audit logs can be searched for one token's events. [remediating a leaked secret](https://docs.github.com/en/code-security/tutorials/remediate-leaked-secrets/remediating-a-leaked-secret)
- **Watch out:** GitHub revokes a token pushed to a public repository or gist on its own. Check yours is gone anyway, then look at what it did while it was live. [token revocation](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/token-expiration-and-revocation)

<a id="mapbox"></a>
### Mapbox

> **Public key:** Public tokens (`pk.`) are meant for the browser. Secret tokens (`sk.`) must never be there.

- **Revoke:** A leaked secret `sk.` token: on the Access tokens page (`console.mapbox.com/account/access-tokens`), delete it first, then make a new one. Deleting is permanent. Mapbox's usual order (new token, redeploy, then delete) is for a planned change. If you delete the default public token, Mapbox makes a new one for you. [rotating tokens](https://docs.mapbox.com/accounts/guides/tokens/#rotating-access-tokens)
- **Usage:** The Statistics page, `console.mapbox.com/account/statistics`. [Mapbox tokens](https://docs.mapbox.com/accounts/guides/tokens/)
- **Watch out:** A token with secret scopes is shown only once. Put it straight into your server's secret settings. URL restrictions can't go on the default public token, and they don't work for mobile apps built with the Mapbox SDKs. For a web app, make a new public token, restrict it to your sites, and use that. Mapbox calls URL restrictions best-effort, not a lock. [URL restrictions](https://docs.mapbox.com/accounts/guides/tokens/#url-restrictions)

<a id="clerk"></a>
### Clerk

> **Public key:** The publishable key is meant to be public. Clerk says it needn't be rotated if exposed. The secret key is not.

- **Revoke:** Dashboard › API keys: add a new secret key, set it as `CLERK_SECRET_KEY` everywhere, redeploy, then delete the old key. [rotate your secret key](https://clerk.com/docs/guides/secure/rotate-api-keys#rotate-your-secret-key)
- **Usage:** Each secret key shows when it was last used on the API keys page. [rotate your secret key](https://clerk.com/docs/guides/secure/rotate-api-keys#rotate-your-secret-key)
- **Watch out:** Clerk warns you if the old key was used recently. After a leak, that use may not be yours. Delete it as soon as your redeploy works. [Clerk key rotation](https://clerk.com/docs/guides/secure/rotate-api-keys)

<a id="replicate"></a>
### Replicate

- **Revoke:** On `replicate.com/account/api-tokens`, click disable next to the token. Create a new one. [disabling tokens](https://replicate.com/docs/topics/security/api-tokens#disabling-api-tokens)
- **Usage:** Current usage is on your account billing page, `replicate.com/account/billing`. [Replicate billing](https://replicate.com/docs/topics/billing)
- **Watch out:** Replicate scans public GitHub repos and may disable a leaked token itself and email you. Apps on that token stop working until they get the new one. [Replicate API tokens](https://replicate.com/docs/topics/security/api-tokens)

<a id="groq"></a>
### Groq

- **Revoke:** Revoke the key at `console.groq.com/keys`, make a new one, and redeploy. [Groq docs](https://console.groq.com/docs/production-readiness/security-onboarding#incident-response)
- **Usage:** Pick the project, then the Dashboard's Usage, Metrics and Logs pages. [Groq projects](https://console.groq.com/docs/projects)
- **Watch out:** Keys belong to the project they were made in, so check the right one. [Groq projects](https://console.groq.com/docs/projects). Groq's own words: "Never reuse compromised keys, even temporarily." [Groq incident response](https://console.groq.com/docs/production-readiness/security-onboarding#incident-response)

<a id="mistral"></a>
### Mistral

- **Revoke:** Admins: Admin Panel › API › API Keys (`admin.mistral.ai/organization/api-keys`), then delete the key. You manage your own keys from your User Profile in Studio. Mistral's docs describe deleting only from the admin list, so if you can't delete yours in Studio, ask an admin. [Mistral API keys](https://docs.mistral.ai/admin/identity-access/api-keys)
- **Usage:** Admin Panel › API › Usage (`admin.mistral.ai/organization/usage`). [Mistral usage](https://docs.mistral.ai/admin/billing-usage/usage-limits)
- **Watch out:** A key keeps working until it's revoked or expires. A key with no expiry never stops on its own. The admin key list shows each key's last-used date. [Mistral API keys](https://docs.mistral.ai/admin/identity-access/api-keys)

<a id="elevenlabs"></a>
### ElevenLabs

- **Revoke:** In API key settings (`elevenlabs.io/app/settings/api-keys`), create a new key and delete the old one. Service account keys: Workspace settings › Service Accounts. [rotating API keys](https://elevenlabs.io/docs/overview/administration/workspaces/api-keys#rotating-api-keys)
- **Usage:** Developers › Analytics › Usage, filtered by API key, and the Request Log tab. [usage analytics](https://elevenlabs.io/docs/overview/administration/usage-analytics)
- **Watch out:** A key committed to a public GitHub repo is disabled automatically, but only if third-party disabling is on for it. That's on by default for non-Enterprise plans and off for Enterprise plans. Give the new key a credit quota. [detecting leaked keys](https://elevenlabs.io/docs/overview/administration/workspaces/api-keys#detecting-leaked-keys)

---

Missing a provider, or a step changed? Tell us: [hello@priberry.com](mailto:hello@priberry.com?subject=key%20panic) · [github issues](https://github.com/priberry-data/launch-blockers/issues). Stop it happening again: `npx launch-blockers check` flags a secret named to ship to the browser before you deploy. [launch blockers](https://greenlit.priberry.com/blockers/)

[launch blockers](https://greenlit.priberry.com/blockers/) · © 2026 [priberry](https://priberry.com/) · ten free tools: [launch blockers](https://greenlit.priberry.com/blockers/), the documented leaks, checked before you deploy · [rolelock](https://priberry.com/rolelock/), can your users raise their own role · [meterlock](https://priberry.com/meterlock/), can a stranger run up your AI bill · [data map](https://priberry.com/data-map/), what personal data does your app hold, and who can read it · [package guard](https://priberry.com/package-guard/), is that package real, and is it malware · [greenlit](https://greenlit.priberry.com/), the free safety grade for AI-built apps · [snapshot](https://priberry.com/snapshot/), if your database vanished, could you get it back · [crumple](https://crumple.priberry.com/), crash-test your agent · [tare](https://tare.priberry.com/), what your agent wastes · [markos](https://markos.priberry.com/), an AI exec team on your own computer

<sub>Lovable, Bolt, v0, Replit, Cursor, Claude Code, Supabase and Firebase are trademarks of their owners. Launch Blockers is independent and not affiliated with any of them. The same goes for OpenAI, Anthropic, Google, Gemini, OpenRouter, Stripe, Resend, Twilio, AWS, GitHub, Mapbox, Clerk, Replicate, Groq, Mistral, ElevenLabs, Vercel, Netlify, Cloudflare, Vite and Next.js.</sub>
