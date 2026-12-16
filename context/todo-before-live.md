# Before a public launch

JOIN is a portfolio project that does everything a real product does. What only a real launch needs — money, a lawyer, a company — is listed here, not in the feature plan. Nothing else goes here ("Found work" in `context/ai-interaction.md`).

## Needs a decision or money

- Supabase paid plan (daily backups / PITR, no pausing of an inactive free project) and a custom SMTP sender for auth emails (the built-in sender is rate-limited and meant for testing)
- A legal review of Impressum and Datenschutzerklärung (feature 18 writes them for a private portfolio)
- Storage abuse by registered users: sign-up is open and email confirmation comes with feature 9, and a registered user has no row or size quota (each task's files are capped at 3 MB, demo boards at 3 MB, 200 boards in all: a script can use them up and lock other visitors out of the demo, which only CAPTCHA prevents); before a launch, confirmation on, and Storage with per-workspace quotas (feature 10)
- CAPTCHA for anonymous (demo) sign-ins, as the Supabase docs recommend (Cloudflare Turnstile or hCaptcha: an account and a choice of vendor); until then the Auth rate limit of 30 demo sessions per hour per IP and the nightly cleanup (feature 3, ADR 0005)
- Hosting for a launch: Vercel Hobby (`join.ievgenbilion.de`, ADR 0004) allows non-commercial use only and its DPA coverage on that plan is unverified; a launch needs Vercel Pro with the DPA signed, or a German or EU static host

## Watch

- Angular 23: `ng update` as its own feature when it is released (Angular majors are ignored by Dependabot)
- TypeScript 7 (native compiler): only when Angular and typescript-eslint allow it in their peer ranges
