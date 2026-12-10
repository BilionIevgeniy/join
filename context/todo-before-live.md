# Before a public launch

JOIN is a portfolio project that does everything a real product does. What only a real launch needs — money, a lawyer, a company — is listed here, not in the feature plan. Nothing else goes here ("Found work" in `context/ai-interaction.md`).

## Needs a decision or money

- Supabase paid plan (daily backups / PITR, no pausing of an inactive free project) and a custom SMTP sender for auth emails (the built-in sender is rate-limited and meant for testing)
- A legal review of Impressum and Datenschutzerklärung (feature 18 writes them for a private portfolio)
- Hosting for a launch: Vercel Hobby (`join.ievgenbilion.de`, ADR 0004) allows non-commercial use only and its DPA coverage on that plan is unverified; a launch needs Vercel Pro with the DPA signed, or a German or EU static host

## Watch

- Angular 23: `ng update` as its own feature when it is released (Angular majors are ignored by Dependabot)
- TypeScript 7 (native compiler): only when Angular and typescript-eslint allow it in their peer ranges
