# 0016. Mail links sign nobody in, a proven address, and one session for every tab

- Status: accepted
- Date: 2026-12-20
- Amends [0013](0013-workspaces-invitations-and-membership.md) (what proves an address), [0010](0010-signalstore-keyed-by-user.md) (the session of other tabs) and [0009](0009-feature-folders-and-sheriff.md) (which files load the pages)

## Context

JOIN had no email confirmation and no password reset, and a tab kept showing the data of a user who had signed out in another one. Invitations need an address that its owner has proven. Until now a confirmation mail that was sent counted as the proof, which said nothing about which address: after a change it went on to the new one. Mail scanners open links, and a link from somebody else must not put a person into that sender's account.

## Options

What a link in a mail does:

1. **It signs the user in** (the default of Supabase). One step less, but a link from somebody else leads into their account, and a link for a new password opens a full session in every tab.
2. **It signs nobody in.** The page works on a session of its own and leads to the login.

How an account from before the confirmation proves its address:

1. **Read it from the columns of `auth.users`** (a trigger that sees `recovery_token` become empty). It depends on how Auth works inside.
2. **A mail "confirm your address".** It proves the address for whoever registered it, who keeps their password.
3. **A new password through a mail.** Whoever owns the mailbox sets it, and every other session ends.

## Decision

**Links: option 2.** `confirm-email` and `reset-password` use a second Supabase client that lives in memory and ends with the page (`core/supabase/mail-link-client.ts`). Opening the page uses nothing up; its form does. The token comes in the fragment, which reaches no server, and leaves the address at once. The template names the page and the app only the origin, as anybody can ask for a mail with any `RedirectTo`; each page takes only the token of its own mail.

**Both pages ask for the password.** Whoever registers an address first keeps their password: Auth gives a second sign-up the same account and drops its password, so the owner of the mailbox would confirm an account that a stranger can open (reproduced in the security review). So the confirmation sets the password typed there, before anything is proven. It is usually the one from the sign-up, and then nothing changes.

**Proof: option 3, and one source of truth.** `private.proven_addresses` holds one row per account with the address it has proven. Only `confirm_own_email()` writes it, for a token whose `amr` says `otp` (Auth signs that in for a session opened with a link from a mail, and `password` for a sign-in), which names the address of today and whose session is alive. `private.proven_email()` reads nothing else, and for the caller it also asks for a live session: an access token outlives its session by up to an hour, and a stranger's must not use what the owner has just proven.

**No change of the address by the user.** Tried on the local stack: while the confirmation is off, one link in the old mailbox moves the account to any address, its session says `otp`, and a change of the password clears the traces. A trigger refuses the change; JOIN has no screen for it. An administrator still can, and then ends the sessions of that user.

**Session.** `AuthStore` listens to `onAuthStateChange`. A sign-out or another account in another tab empties it, and with it every store keyed by the user. It ignores a sign-in: the command of a tab loads its own user. `watchSession` in the main layout is the only code that opens the login, and it leads back to the open page when the session ended elsewhere.

**`jwt_expiry` stays 3600.** RLS asks for the membership on every request, so a removed member is cut off at once, and a sign-out takes the token from the browser. A shorter time would only shorten the life of a token that was copied before.

**Route files.** `app.routes.ts` holds the two layouts; their pages are in `public.routes.ts` and `signed-in.routes.ts`, loaded on demand. This keeps the initial bundle inside its budget.

## Consequences

- After a confirmation or a new password the user types the password once more at the login
- A tab at the login does not notice a sign-in in another tab until it is reloaded
- The token of an ended session still reads the data of its own workspaces for up to an hour, but no invitation
- Auth keeps the names of the first sign-up for an address too. If that was a stranger, the owner corrects them in their contact (9b has the form for it)
- The typed password counts, also with a typo: "Forgot password" is the way out
- Auth also makes a short code for every mail, which JOIN never shows. It has the greatest length (`otp_length` 10), or it could be guessed
- The limit of mails per hour counts for the whole project, and asking for one needs no account: until the CAPTCHA (9c) a script can use it up, and then nobody can sign up or reset. A refused change of an address still sends its mail, as the trigger rolls back afterwards
- Auth accepts a loopback address such as `127.0.0.1` as `RedirectTo` without asking the list, so a mail can be made to lead there; no setting closes that
- The app gives the same answer for every address. The API itself does not: a second mail within a minute is refused only for an address with an account, and a sign-up can say that an address is taken
- The migration is safe with the old app, which knows none of it. The hosted steps have an order (README): redirect URLs, templates and SMTP before the app, the confirmation after it
- The conversion of a demo account has to replace the trigger against address changes
