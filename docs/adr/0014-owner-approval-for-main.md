# 0014. The owner approves what others merge into main

- Status: accepted
- Date: 2026-12-19
- Amends [0006](0006-environments-previews-and-migrations.md)

## Context

A merge into `main` goes to production by itself: migrations, Edge Functions and the app. Until now a pull request needed green checks and no approval, because a solo author cannot approve their own. The repository has a second person with write access by now. A pull request can also change the workflows that check it, so the checks alone do not protect production from a mistake or a stolen account.

## Options

1. **Read access for everybody else**, with pull requests from forks: the strongest, but it makes daily work harder for somebody who belongs to the project.
2. **The owner approves every deployment** through a required reviewer on the environment `production`: also stops the owner's own releases until somebody clicks.
3. **An approval for pull requests into `main`**, with an exception for the owner.

## Decision

Option 3, as a second ruleset next to the first one:

- `main: PR only` stays as it is: pull requests only, and `ci`, `integration` and `e2e` green. Nobody can bypass it, the owner included
- `main: approval by the owner` asks for one approval. A new commit ends it, and the last push needs the approval of somebody else. Repository admins may bypass this ruleset, and only for pull requests

Two rulesets, because an exception applies to a whole ruleset: in one, the owner could also have skipped the checks.

## Consequences

- With one admin and one other person, the approval is the owner's. With a third writer, two others could approve each other: then CODEOWNERS for `.github/`, `scripts/` and `supabase/` is needed
- The owner merges with `gh pr merge --admin`, and nobody else looks at their changes. The review agents and the checks stay the only second pair of eyes there
- **Still accepted:** the environment `preview` is open to every branch, and its Vercel token could deploy to production (0006). Only people with write access can reach it. A separate Vercel project for previews would close it
