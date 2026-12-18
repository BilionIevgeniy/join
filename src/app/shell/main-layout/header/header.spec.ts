import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { ToastService } from '@shared/ui/toast/toast.service';
import { Header } from './header';

describe('Header', () => {
  const currentUser = signal({ initials: 'AA', color: '#FF7A00' });
  const authStore = { isLoggedIn: signal(true), currentUser, signOut: vi.fn() };
  const toast = { success: vi.fn() };
  let fixture: ComponentFixture<Header>;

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
    fixture = TestBed.createComponent(Header);
  });

  it.each([
    ['everywhere', 'You have been signed out.'],
    ['this-device', 'You have been signed out on this device.'],
  ])('after a sign-out "%s" opens the login page and says so', async (outcome, message) => {
    authStore.signOut.mockResolvedValue(outcome);
    await fixture.componentInstance.logout();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/', 'login']);
    expect(toast.success).toHaveBeenCalledWith(message);
  });

  it('stays on the page when the sign-out failed', async () => {
    authStore.signOut.mockResolvedValue('failed');
    await fixture.componentInstance.logout();

    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });

  it('closes its menu on a click anywhere else', async () => {
    await fixture.whenStable();
    fixture.componentInstance.toggleDropdown();
    document.body.click();

    expect(fixture.componentInstance.isDropdownClosing()).toBe(true);
  });
});
