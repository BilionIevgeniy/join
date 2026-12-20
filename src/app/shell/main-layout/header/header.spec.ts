import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { screen, within } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '@features/auth';
import { WorkspaceSettingsStore, WorkspacesStore } from '@features/workspaces';
import { ModalService } from '@shared/ui/modal/modal.service';
import { ToastService } from '@shared/ui/toast/toast.service';
import { Header } from './header';

describe('Header', () => {
  const currentUser = signal({ initials: 'AA', color: '#FF7A00' });
  const isGuest = signal(false);
  const authStore = { isLoggedIn: signal(true), isGuest, currentUser, signOut: vi.fn() };
  const toast = { success: vi.fn(), error: vi.fn() };
  const permissions = signal({ canRename: true });
  const settings = { isSaving: signal(false), create: vi.fn() };
  const hasSeveral = signal(false);
  const open = vi.fn();
  const workspaces = {
    hasSeveral,
    entities: signal([
      { id: 'w1', name: "Anna's workspace" },
      { id: 'w2', name: 'Team' },
    ]),
    currentWorkspaceId: signal('w2'),
    open,
    permissions,
  };
  let fixture: ComponentFixture<Header>;

  beforeEach(() => {
    vi.resetAllMocks();
    isGuest.set(false);
    permissions.set({ canRename: true });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: authStore },
        { provide: ToastService, useValue: toast },
        { provide: WorkspacesStore, useValue: workspaces },
        { provide: WorkspaceSettingsStore, useValue: settings },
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

  it('says so too when the login page cannot be loaded, and asks for the page to go', async () => {
    vi.spyOn(TestBed.inject(Router), 'navigate').mockRejectedValue(new Error('chunk not loaded'));
    const loginUnavailable = vi.fn();
    fixture.componentInstance.loginUnavailable.subscribe(loginUnavailable);
    authStore.signOut.mockResolvedValue('this-device');
    await fixture.componentInstance.logout();

    expect(loginUnavailable).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('You have been signed out on this device.');
  });

  it('stays on the page when the sign-out failed', async () => {
    authStore.signOut.mockResolvedValue('failed');
    await fixture.componentInstance.logout();

    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
  });

  it('offers a switch only to someone with several workspaces', async () => {
    await fixture.whenStable();
    expect(screen.queryByRole('combobox')).toBeNull();

    hasSeveral.set(true);
    await fixture.whenStable();
    const switcher = screen.getByRole('combobox', { name: 'Workspace' });
    expect(switcher).toHaveDisplayValue(/Team/);

    await userEvent.selectOptions(switcher, 'w1');
    expect(open).toHaveBeenCalledExactlyOnceWith('w1');
    hasSeveral.set(false);
  });

  describe('its menu', () => {
    const openMenu = async () => {
      await fixture.whenStable();
      await userEvent.click(screen.getByRole('button', { name: 'User menu' }));
    };

    it('leads the owner to the settings, and nobody else', async () => {
      await openMenu();
      expect(screen.getByRole('link', { name: 'Workspace settings' })).toBeVisible();

      permissions.set({ canRename: false });
      await fixture.whenStable();
      expect(screen.queryByRole('link', { name: 'Workspace settings' })).toBeNull();
    });

    it('offers no new workspace to a demo visitor', async () => {
      isGuest.set(true);
      await openMenu();

      expect(screen.queryByRole('button', { name: 'New workspace' })).toBeNull();
    });

    /** The dialog is made outside the header; the layout, which shows it, is not rendered here. */
    async function openDialog() {
      await openMenu();
      await userEvent.click(screen.getByRole('button', { name: 'New workspace' }));
      const modal = TestBed.inject(ModalService);
      await vi.waitFor(() => expect(modal.hostElement()).not.toBeNull());
      const element = modal.hostElement()!;
      document.body.append(element);
      await userEvent.type(await within(element).findByLabelText('Workspace name'), 'Club');
      await userEvent.click(within(element).getByRole('button', { name: 'Create' }));
      return { modal, box: within(element) };
    }

    it('creates a workspace and shows its board', async () => {
      settings.create.mockResolvedValue({ isSaved: true, replacement: null });
      const { modal } = await openDialog();

      expect(settings.create).toHaveBeenCalledExactlyOnceWith('Club');
      await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith('Club is ready.'));
      expect(modal.isOpen()).toBe(false);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/', 'board']);
    });

    it('keeps the dialog with the reason when it is refused', async () => {
      settings.create.mockResolvedValue({ isSaved: false, message: 'You own 10 workspaces.' });
      const { modal, box } = await openDialog();

      await vi.waitFor(() =>
        expect(box.getByRole('alert')).toHaveTextContent('You own 10 workspaces.'),
      );
      expect(modal.isClosing()).toBe(false);
      expect(box.getByLabelText('Workspace name')).toHaveValue('Club');
      modal.dismiss();
    });
  });

  it('says in a toast that a workspace was not created when its dialog is gone', async () => {
    let answer!: (outcome: unknown) => void;
    settings.create.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await fixture.whenStable();
    await userEvent.click(screen.getByRole('button', { name: 'User menu' }));
    await userEvent.click(screen.getByRole('button', { name: 'New workspace' }));
    const modal = TestBed.inject(ModalService);
    await vi.waitFor(() => expect(modal.hostElement()).not.toBeNull());
    const element = modal.hostElement()!;
    document.body.append(element);
    await userEvent.type(await within(element).findByLabelText('Workspace name'), 'Club{Enter}');
    modal.dismiss();
    answer({ isSaved: false, message: 'Try again.' });

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('Try again.'));
  });

  it('closes its menu on a click anywhere else', async () => {
    await fixture.whenStable();
    fixture.componentInstance.toggleDropdown();
    document.body.click();

    expect(fixture.componentInstance.isDropdownClosing()).toBe(true);
  });
});
