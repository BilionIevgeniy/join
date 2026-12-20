import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from '@shared/ui/toast/toast.service';
import { AuthStore } from '../../data-access/auth.store';
import { SignupPage } from './signup-page';

describe('SignupPage', () => {
  const authStore = { signUp: vi.fn(), formError: () => null, clearFormError: vi.fn() };
  const toast = { success: vi.fn() };
  let page: SignupPage;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: authStore },
        { provide: ToastService, useValue: toast },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page = TestBed.createComponent(SignupPage).componentInstance;
    page.form.setValue({
      firstName: 'Anna',
      lastName: 'Arendt',
      email: 'anna@example.com',
      password: 'Secret-1!',
      confirmPassword: 'Secret-1!',
    });
    page.toggleAcceptPolicy();
  });

  it('opens the summary when the user is signed in at once', async () => {
    authStore.signUp.mockResolvedValue('signed-in');
    await page.onSubmit();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/', 'summary']);
    expect(toast.success).toHaveBeenCalledWith('You signed up successfully!');
  });

  it('leads to the inbox, with the address out of the URL', async () => {
    authStore.signUp.mockResolvedValue('confirm-email');
    await page.onSubmit();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/', 'check-inbox'], {
      state: { email: 'anna@example.com', isJustSent: true },
    });
  });

  it('keeps the page and its input after a failure', async () => {
    authStore.signUp.mockResolvedValue('failed');
    await page.onSubmit();

    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
