# Load Action

Calling `/feature load` is the go for this whole action: the analysis, the writes to `context/current-feature.md` and the `git mv` of the spec run without a separate plan and confirmation. Nothing else is changed: no branch, no code, no other file.

The analysis covers steps 0–2 of the feature canvas (problem, constraints, requirements); `/feature start` covers steps 3–5 (options, risks, decision) on top of it.

1. Check $ARGUMENTS (after "load"):
   - If it looks like a filename or a number (single word, no spaces): look for `context/features/plan/{name}.md`, or the file in that folder whose name starts with `{number}.`
   - If it's multiple words: use it as an inline feature description and generate goals
   - If empty: error - "load" requires a spec filename, a number or a feature description

2. Check the spec's dependencies in `context/features/plan/README.md`: if a feature it needs is not ticked, say so and stop

3. Analyse (read-only):
   - The whole spec, and the sources under its "Read first"
   - The ADRs in `docs/adr/` when the spec touches structure, data or security
   - `context/architecture-rules.md`, `context/coding-standards.md` and "Production standard" in `context/ai-interaction.md`
   - The code and config the spec will touch (search `src/`, `supabase/`, `package.json`, `angular.json`, `tsconfig*.json`): what exists today, which files and how many places change, installed versions where the spec names versions
   - From that, write:
     - **Problem**: who gains what, in one sentence; what happens if nothing is done; the non-goals; open questions
     - **Constraints**: what must not be broken (ADRs, architecture rules, BFSG/GDPR, versions, the production Supabase project, budgets), each with its source
     - **Requirements**: functional (from the spec), implicit (the checklist below, only the lines that apply, each with what it means for this spec), and quality scenarios as `stimulus → response → measure → checked by`
     - **Findings**: what the code showed that the spec does not say (a place the spec misses, a version that differs, a risk)

   Implicit requirements checklist: security (RLS, no secret in code or logs, least privilege); accessibility (WCAG 2.1 AA, keyboard, focus, labels); GDPR (personal data, deletion, export); UI states (pending, empty, error with Retry, no layout shift); errors in plain words; tests on the right level; docs and instructions that name what changes; CI and required checks; backward compatibility with the deployed app

4. Update current-feature.md:
   - Update H1 heading to include feature name (e.g., `# Current Feature: Angular 22 upgrade`)
   - Write goals as bullet points under ## Goals (from the spec's Scope and Acceptance criteria)
   - Write any additional notes/context under ## Notes (Non-goals, Read first, dependencies)
   - Write the analysis of step 3 under ## Analysis, with the subsections `### Problem`, `### Constraints`, `### Requirements`, `### Findings`
   - Rate the spec with "Choosing the model" in `context/ai-interaction.md`, by what it builds and not by its length, and write three lines under ## Model: `Plan:`, `Implementation:` and `architecture-reviewer:`, each with the model alias and the row of the table that decided it
   - Set Status to "Not Started"

5. Move the file from `context/features/plan/` to `context/features/` (`git mv`)

6. Confirm the spec is loaded and show the feature summary, the main findings and the open questions (only questions that only the user can answer: an account, a token, a choice between vendors, a trade-off with no standard answer), then the model: `for /feature start I recommend /model <alias>`
