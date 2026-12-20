import { describe, expect, it } from 'vitest';
import { linkFromMail } from '../../e2e/support/mail';
import { MailLinkRepository } from '../../src/app/features/auth/data-access/mail-link.repository';
import {
  adminClient,
  anonClient,
  clientWithToken,
  demoUser,
  openLink,
  ownWorkspaceOf,
  provenUser,
  recoveryToken,
  registeredUser,
  signedIn,
  signUpRaw,
  TestUser,
  uniqueEmail,
} from './helpers';

/** Only an owner with a proven address may invite. */
async function isProven(user: Pick<TestUser, 'id' | 'client'>): Promise<boolean> {
  const { error } = await user.client.rpc('invite_member', {
    p_workspace_id: await ownWorkspaceOf(user.id),
    p_email: uniqueEmail('someone'),
  });
  if (error && error.code !== 'JN001') throw error;
  return !error;
}

/** What the owner of the mailbox types: another one in every run, as no password belongs in the code. */
const newPassword = `Aa1!${crypto.randomUUID()}`;
const mailLinks = () => new MailLinkRepository(anonClient(), 'http://localhost:4200');

describe('the proof of an address', () => {
  it('is not given to a session opened with a password, to a demo, or without a session', async () => {
    const user = await registeredUser('Paula');

    expect((await user.client.rpc('confirm_own_email')).error?.code).toBe('42501');
    expect((await (await demoUser()).client.rpc('confirm_own_email')).error?.code).toBe('42501');
    expect((await anonClient().rpc('confirm_own_email')).error).not.toBeNull();
    expect(await isProven(user)).toBe(false);
  });

  it('comes with a new password for an account from before, which ends the old sessions', async () => {
    const user = await registeredUser('Rita');
    const links = mailLinks();

    expect(await links.open('recovery', await recoveryToken(user.email))).toBe(user.id);
    await links.savePassword(newPassword);
    await links.proveAddress();
    // A second try after a lost answer.
    await links.proveAddress();
    await links.close('global');

    expect((await user.client.auth.refreshSession()).error).not.toBeNull();
    await expect(signedIn(user.email)).rejects.toMatchObject({ code: 'invalid_credentials' });
    const client = await signedIn(user.email, newPassword);
    expect(await isProven({ id: user.id, client })).toBe(true);
  });

  // Whoever registers an address first must not get in with the help of its owner.
  it('counts only for the password of the person who opened the mail', async () => {
    const email = uniqueEmail('victim');
    const names = { first_name: 'Vic', last_name: 'Tim' };
    expect((await signUpRaw(email, names)).ok).toBe(true);
    const links = mailLinks();
    const again = await adminClient().auth.admin.generateLink({
      type: 'signup',
      email,
      password: newPassword,
      options: { data: names },
    });

    const id = await links.open('signup', again.data.properties!.hashed_token);
    await links.savePassword(newPassword).catch((err) => {
      expect(err).toMatchObject({ code: 'same-password' });
    });
    await links.proveAddress();

    await expect(signedIn(email)).rejects.toMatchObject({ code: 'invalid_credentials' });
    const client = await signedIn(email, newPassword);
    expect(await isProven({ id, client })).toBe(true);
  });

  it('is of no use to a token whose session has ended', async () => {
    const inviter = await provenUser('Ines');
    const stranger = await registeredUser('Sly');
    const { data } = await stranger.client.auth.getSession();
    const old = clientWithToken(data.session!.access_token);
    const links = mailLinks();
    await links.open('recovery', await recoveryToken(stranger.email));
    await links.savePassword(newPassword);
    await links.proveAddress();
    const workspaceId = await ownWorkspaceOf(inviter.id);
    await inviter.client.rpc('invite_member', {
      p_workspace_id: workspaceId,
      p_email: stranger.email,
    });
    const { data: invitation } = await adminClient()
      .from('workspace_invitations')
      .select('id')
      .eq('email', stranger.email)
      .single();

    expect((await old.rpc('my_invitations')).data).toEqual([]);
    expect((await old.rpc('accept_invitation', { p_id: invitation!.id })).error?.code).toBe(
      'P0002',
    );
    const owner = await signedIn(stranger.email, newPassword);
    expect((await owner.rpc('my_invitations')).data).toHaveLength(1);
  });

  it('is not given for an address the token does not name', async () => {
    const user = await registeredUser('Tom');
    const opened = await openLink('recovery', await recoveryToken(user.email));
    const email = uniqueEmail('tom.new');
    await adminClient().auth.admin.updateUserById(user.id, { email, email_confirm: true });

    expect((await opened.client.rpc('confirm_own_email')).error?.code).toBe('42501');
  });

  it('does not go on to another address', async () => {
    const user = await provenUser('Moni');
    expect(await isProven(user)).toBe(true);

    const email = uniqueEmail('moni.new');
    await adminClient().auth.admin.updateUserById(user.id, { email, email_confirm: true });

    expect(await isProven(user)).toBe(false);
  });

  it('goes with the account', async () => {
    const owner = await provenUser('Olga');
    const guest = await registeredUser('Gil');
    const links = mailLinks();
    await links.open('recovery', await recoveryToken(guest.email));
    await links.proveAddress();
    const invitation = { p_workspace_id: await ownWorkspaceOf(owner.id), p_email: guest.email };
    expect((await owner.client.rpc('invite_member', invitation)).error).toBeNull();

    expect((await adminClient().auth.admin.deleteUser(guest.id)).error).toBeNull();

    expect((await adminClient().auth.admin.getUserById(guest.id)).data.user).toBeNull();
    const { data } = await adminClient()
      .from('workspace_invitations')
      .select('id')
      .eq('email', guest.email);
    expect(data).toEqual([]);
  });
});

// With one link in the old mailbox, an account could take an address nobody opened a mail of.
describe('a change of the address', () => {
  it('is refused, as a request and through a link', async () => {
    const user = await provenUser('Eva');
    const victim = uniqueEmail('victim');

    expect((await user.client.auth.updateUser({ email: victim })).error).not.toBeNull();
    const link = await adminClient().auth.admin.generateLink({
      type: 'email_change_current',
      email: user.email,
      newEmail: victim,
    });
    expect(link.error).not.toBeNull();

    const { data } = await adminClient().auth.admin.getUserById(user.id);
    expect(data.user?.email).toBe(user.email);
    expect(data.user?.new_email ?? '').toBe('');
  });
});

describe('the links of the mails', () => {
  it('work once, and say why not a second time', async () => {
    const { email } = await registeredUser('Ina');
    const token = await recoveryToken(email);
    await openLink('recovery', token);

    await expect(mailLinks().open('recovery', token)).rejects.toMatchObject({
      code: 'link-expired',
    });
  });

  it('fit only their own page: a reset cannot pass for a confirmation', async () => {
    const { email } = await registeredUser('Rob');

    await expect(mailLinks().open('signup', await recoveryToken(email))).rejects.toMatchObject({
      code: 'link-expired',
    });
  });

  it('lead to the page of the mail, whatever page the request names', async () => {
    const { email } = await registeredUser('Zoe');
    await anonClient().auth.resetPasswordForEmail(email, {
      redirectTo: 'http://localhost:4200/confirm-email#token_hash=evil&x=',
    });

    const link = new URL(await linkFromMail(email, 'Set a new password for JOIN'));
    // The page refuses a fragment that is more than a token (`link-token.ts`).
    expect(`${link.pathname}${link.hash}`).not.toMatch(/^\/confirm-email#token_hash=[\w-]+$/);
    expect(link.href).toMatch(/\/reset-password#token_hash=[\w-]+$/);
  });

  it.each([undefined, 'https://evil.example/x'])(
    'lead to the app when the request names %s',
    async (redirectTo) => {
      const { email } = await registeredUser('Una');
      await anonClient().auth.resetPasswordForEmail(email, { redirectTo });

      expect(await linkFromMail(email, 'Set a new password for JOIN')).toMatch(
        /^http:\/\/localhost:4200\/reset-password#token_hash=[\w-]+$/,
      );
    },
  );

  it('are asked for with the same answer for a known and an unknown address', async () => {
    const { email } = await registeredUser('Kim');

    await expect(mailLinks().sendReset(email)).resolves.toBeUndefined();
    await expect(mailLinks().sendReset(uniqueEmail('nobody'))).resolves.toBeUndefined();
    await expect(mailLinks().resendConfirmation(uniqueEmail('nobody'))).resolves.toBeUndefined();
  });

  it('set only a new password that keeps the rule', async () => {
    const { email } = await registeredUser('Lou');
    const links = mailLinks();
    await links.open('recovery', await recoveryToken(email));

    await expect(links.savePassword('only-lower-1')).rejects.toMatchObject({
      code: 'weak-password',
    });
    await expect(links.savePassword('Integration-test-1!')).rejects.toMatchObject({
      code: 'same-password',
    });
  });

  it('are the only way in after a sign-up', async () => {
    const email = uniqueEmail('new');
    const response = await signUpRaw(email, { first_name: 'New', last_name: 'User' });

    expect(response.ok).toBe(true);
    expect(await response.json()).not.toHaveProperty('access_token');
    await expect(signedIn(email)).rejects.toMatchObject({ code: 'email_not_confirmed' });
  });
});
