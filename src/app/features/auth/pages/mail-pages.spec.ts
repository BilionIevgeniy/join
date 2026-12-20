import { Location } from '@angular/common';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { render, screen } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from '@shared/util/data-error';
import { AUTH_REPOSITORY } from '../data-access/auth.repository';
import { MAIL_LINK_REPOSITORY } from '../data-access/mail-link.repository';
import { MailLinkStore } from '../data-access/mail-link.store';
import { MailRequestStore } from '../data-access/mail-request.store';
import { CheckInboxPage } from './check-inbox/check-inbox-page';
import { ConfirmEmailPage } from './confirm-email/confirm-email-page';
import { ForgotPasswordPage } from './forgot-password/forgot-password-page';
import { ResetPasswordPage } from './reset-password/reset-password-page';

// The four pages of the mails, with their real stores over a fake repository.
describe('the pages of the mails', () => {
  const repository = {
    sendReset: vi.fn(),
    resendConfirmation: vi.fn(),
    open: vi.fn(),
    savePassword: vi.fn(),
    proveAddress: vi.fn(),
    close: vi.fn(),
  };
  const app = { storedAccount: vi.fn(), forgetSession: vi.fn() };
  const fragment = new BehaviorSubject<string | null>(null);

  beforeEach(() => {
    vi.resetAllMocks();
    for (const call of Object.values(repository)) call.mockResolvedValue(undefined);
    repository.open.mockResolvedValue('u-anna');
    app.storedAccount.mockResolvedValue(null);
    fragment.next(null);
  });

  async function open<T>(page: Type<T>, store: Type<unknown>, state: unknown = null) {
    const replaceState = vi.fn();
    await render(page, {
      providers: [
        provideRouter([]),
        { provide: AUTH_REPOSITORY, useValue: app },
        { provide: ActivatedRoute, useValue: { fragment } },
      ],
      configureTestBed: (testBed) => {
        testBed.overrideComponent(page, {
          set: { providers: [{ provide: MAIL_LINK_REPOSITORY, useValue: repository }, store] },
        });
        const location = testBed.inject(Location);
        vi.spyOn(location, 'getState').mockReturnValue(state);
        vi.spyOn(location, 'replaceState').mockImplementation(replaceState);
      },
    });
    return { replaceState };
  }

  const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

  describe('forgot password', () => {
    it('answers the same for every address, and waits before the next mail', async () => {
      await open(ForgotPasswordPage, MailRequestStore);
      await userEvent.type(screen.getByLabelText('Email address'), 'anna@example.com{Enter}');

      expect(await screen.findByText(/If anna@example.com has an account/)).toBeVisible();
      expect(repository.sendReset).toHaveBeenCalledExactlyOnceWith('anna@example.com');
      expect(screen.getByRole('button', { name: 'Send the link' })).toBeDisabled();

      // A typo in the address is corrected at once.
      await userEvent.type(screen.getByLabelText('Email address'), 'x');
      expect(screen.getByRole('button', { name: 'Send the link' })).toBeEnabled();
    });

    it('explains a wrong address next to it, and sends nothing', async () => {
      await open(ForgotPasswordPage, MailRequestStore);
      const email = screen.getByLabelText('Email address');
      await userEvent.type(email, 'anna@{Enter}');

      expect(screen.getByText(/Enter a valid email address/)).toBeVisible();
      expect(email).toHaveFocus();
      expect(repository.sendReset).not.toHaveBeenCalled();
    });

    it('keeps the address and says why nothing was sent', async () => {
      repository.sendReset.mockRejectedValue(new DataError('rate-limited', null));
      await open(ForgotPasswordPage, MailRequestStore);
      await userEvent.type(screen.getByLabelText('Email address'), 'anna@example.com{Enter}');

      expect(await screen.findByText('Too many attempts. Please try again later.')).toBeVisible();
      expect(screen.getByLabelText('Email address')).toHaveValue('anna@example.com');
      expect(screen.getByRole('button', { name: 'Send the link' })).toBeEnabled();

      await userEvent.type(screen.getByLabelText('Email address'), 'x');
      expect(screen.queryByText(/Too many attempts/)).toBeNull();
    });
  });

  describe('check your inbox', () => {
    it('knows the address from the sign-up and sends the mail again', async () => {
      await open(CheckInboxPage, MailRequestStore, { email: 'anna@example.com' });
      expect(screen.getByLabelText('Email address')).toHaveValue('anna@example.com');

      await userEvent.click(screen.getByRole('button', { name: 'Send it again' }));

      expect(repository.resendConfirmation).toHaveBeenCalledExactlyOnceWith('anna@example.com');
      expect(await screen.findByText(/an email is on its way/)).toBeVisible();
    });

    it('waits after the sign-up, which has just sent one', async () => {
      const arrival = { email: 'anna@example.com', isJustSent: true };
      await open(CheckInboxPage, MailRequestStore, arrival);

      expect(screen.getByRole('button', { name: 'Send it again' })).toBeDisabled();
      expect(screen.getByRole('status')).toHaveTextContent('You can ask for another one');
      expect(screen.getByRole('status')).not.toHaveTextContent('on its way');
    });

    it('asks for the address when the page was opened by itself', async () => {
      await open(CheckInboxPage, MailRequestStore);

      expect(screen.getByText(/We sent a link to your email address/)).toBeVisible();
      expect(screen.getByLabelText('Email address')).toHaveValue('');
    });
  });

  describe('confirm the address', () => {
    const confirm = async () => {
      await userEvent.type(await screen.findByLabelText('Password'), 'Secret-1!{Enter}');
    };

    it('uses the link up only with the form, and takes the token out of the address', async () => {
      fragment.next('token_hash=abc');
      const { replaceState } = await open(ConfirmEmailPage, MailLinkStore);
      expect(replaceState).toHaveBeenCalledOnce();
      expect(repository.open).not.toHaveBeenCalled();

      await confirm();

      expect(repository.open).toHaveBeenCalledExactlyOnceWith('signup', 'abc');
      expect(repository.savePassword).toHaveBeenCalledExactlyOnceWith('Secret-1!');
      expect(await heading('Your address is confirmed')).toHaveFocus();
      expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    });

    it('offers a new mail for a dead link, and takes the next link in the same tab', async () => {
      repository.open.mockRejectedValueOnce(new DataError('link-expired', null));
      fragment.next('token_hash=old');
      await open(ConfirmEmailPage, MailLinkStore);
      await confirm();

      expect(await heading('This link no longer works')).toHaveFocus();
      expect(screen.getByRole('alert')).toHaveTextContent('This link has expired');
      expect(screen.getByRole('link', { name: 'Send a new email' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Confirm my address' })).toBeNull();

      fragment.next('token_hash=new');
      await confirm();
      expect(repository.open).toHaveBeenLastCalledWith('signup', 'new');
    });

    it('leads nobody to the board of another account', async () => {
      app.storedAccount.mockResolvedValue({ id: 'u-ben', isAnonymous: true });
      fragment.next('token_hash=abc');
      await open(ConfirmEmailPage, MailLinkStore);
      await confirm();

      expect(await screen.findByText(/Another account is signed in to this browser/)).toBeVisible();
      expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull();
    });

    it.each([null, 'token_hash=evil&x=/confirm-email', 'access_token=abc'])(
      'asks to open the link again when the address ends with %j',
      async (ending) => {
        fragment.next(ending);
        await open(ConfirmEmailPage, MailLinkStore);

        expect(screen.getByText('Please open the link from the email again.')).toBeVisible();
        expect(screen.queryByRole('button')).toBeNull();
      },
    );
  });

  describe('a new password', () => {
    const password = () => screen.getByLabelText('New password');
    const again = () => screen.getByLabelText('Repeat the new password');

    async function fill(first: string, second = first) {
      await userEvent.clear(password());
      await userEvent.type(password(), first);
      await userEvent.clear(again());
      await userEvent.type(again(), `${second}{Enter}`);
    }

    beforeEach(() => fragment.next('token_hash=abc'));

    it('is checked before the link is used up', async () => {
      await open(ResetPasswordPage, MailLinkStore);
      await fill('Secret-1!', 'Secret-2!');
      expect(screen.getByText('The passwords do not match.')).toBeVisible();
      expect(again()).toHaveFocus();

      await fill('secret');
      expect(password()).toHaveAttribute('aria-invalid', 'true');
      expect(password()).toHaveFocus();
      expect(repository.open).not.toHaveBeenCalled();
    });

    it('is saved and leads to the login', async () => {
      await open(ResetPasswordPage, MailLinkStore);
      await fill('Secret-1!');

      expect(await heading('Your new password is saved')).toHaveFocus();
      expect(repository.savePassword).toHaveBeenCalledExactlyOnceWith('Secret-1!');
      expect(screen.getByRole('link', { name: 'Log in' })).toBeVisible();
    });

    it('is refused in the form, with everything typed', async () => {
      repository.savePassword.mockRejectedValueOnce(new DataError('same-password', null));
      await open(ResetPasswordPage, MailLinkStore);
      await fill('Secret-1!');

      expect(await screen.findByText(/This is your current password/)).toBeVisible();
      expect(password()).toHaveValue('Secret-1!');
    });

    it('names the other account that stays signed in here', async () => {
      app.storedAccount.mockResolvedValue({ id: 'u-ben', isAnonymous: false });
      await open(ResetPasswordPage, MailLinkStore);
      await fill('Secret-1!');

      expect(await screen.findByText(/Another account is signed in to this browser/)).toBeVisible();
      expect(screen.queryByRole('link', { name: 'Log in' })).toBeNull();
    });

    it('can be shown while it is typed', async () => {
      await open(ResetPasswordPage, MailLinkStore);
      const toggle = screen.getByRole('button', { name: 'Show New password' });
      expect(password()).toHaveAttribute('type', 'password');

      await userEvent.click(toggle);

      expect(password()).toHaveAttribute('type', 'text');
      expect(toggle).toHaveAttribute('aria-pressed', 'true');
    });
  });

  it('end with their page', () => {
    expect(TestBed.inject(MAIL_LINK_REPOSITORY, null, { optional: true })).toBeNull();
  });
});
