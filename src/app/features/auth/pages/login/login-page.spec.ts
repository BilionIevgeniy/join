import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { render, screen } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../data-access/auth.store';
import { LoginPage } from './login-page';

describe('LoginPage', () => {
  const authStore = { signIn: vi.fn(), signInAsGuest: vi.fn() };
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.resetAllMocks();
    await render(LoginPage, {
      providers: [provideRouter([]), { provide: AuthStore, useValue: authStore }],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  const email = () => screen.getByLabelText('Email');
  const password = () => screen.getByLabelText('Password');
  const loginButton = () => screen.getByRole('button', { name: 'Log in' });
  const guestButton = () => screen.getByRole('button', { name: 'Guest Log in' });

  async function signIn(): Promise<void> {
    await userEvent.type(email(), 'anna@example.com');
    await userEvent.type(password(), 'Secret-1!');
    await userEvent.click(loginButton());
  }

  it('opens the summary after a sign-in', async () => {
    authStore.signIn.mockResolvedValue(true);

    await signIn();

    expect(authStore.signIn).toHaveBeenCalledExactlyOnceWith('anna@example.com', 'Secret-1!');
    expect(navigate).toHaveBeenCalledWith(['/', 'summary']);
  });

  it('opens the summary of a new demo', async () => {
    authStore.signInAsGuest.mockResolvedValue(true);

    await userEvent.click(guestButton());

    expect(navigate).toHaveBeenCalledWith(['/', 'summary']);
  });

  // The store shows why in a toast.
  it('stays and keeps the input when the sign-in is refused', async () => {
    authStore.signIn.mockResolvedValue(false);

    await signIn();

    expect(navigate).not.toHaveBeenCalled();
    expect(email()).toHaveValue('anna@example.com');
    expect(password()).toHaveValue('Secret-1!');
    await vi.waitFor(() => expect(loginButton()).toBeEnabled());
  });

  it('explains a wrong email address once the user leaves the field', async () => {
    await userEvent.type(email(), 'anna@');
    expect(screen.queryByText('Please enter a valid email address.')).not.toBeInTheDocument();

    await userEvent.tab();

    expect(await screen.findByText('Please enter a valid email address.')).toBeInTheDocument();
    expect(loginButton()).toBeDisabled();
  });

  it('starts one demo, however often the button is clicked before the summary is there', async () => {
    let arrive!: (value: boolean) => void;
    navigate.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    authStore.signInAsGuest.mockResolvedValue(true);

    // Two clicks before Angular can disable the button.
    guestButton().click();
    guestButton().click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
    await vi.waitFor(() => expect(guestButton()).toBeDisabled());
    arrive(true);

    await vi.waitFor(() => expect(guestButton()).toBeEnabled());
    expect(authStore.signInAsGuest).toHaveBeenCalledTimes(1);
  });
});
