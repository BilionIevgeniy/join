import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../data-access/auth.store';
import { LoginPage } from './login-page';

describe('LoginPage', () => {
  const authStore = { isLoading: signal(false), signIn: vi.fn(), signInAsGuest: vi.fn() };
  let page: LoginPage;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthStore, useValue: authStore }],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page = TestBed.createComponent(LoginPage).componentInstance;
    page.form.setValue({ email: 'anna@example.com', password: 'Secret-1!' });
  });

  it('opens the summary after a sign-in', async () => {
    authStore.signIn.mockResolvedValue(true);
    await page.onLogin();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/', 'summary']);
  });

  it('opens the summary of a new demo', async () => {
    authStore.signInAsGuest.mockResolvedValue(true);
    await page.onGuestLogin();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/', 'summary']);
  });

  it('stays when the sign-in is refused', async () => {
    authStore.signIn.mockResolvedValue(false);
    await page.onLogin();

    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });
});
