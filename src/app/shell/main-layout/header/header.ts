import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { Avatar } from '@shared/ui/avatar/avatar';
import { AuthStore } from '@features/auth';
import { WorkspacesStore } from '@features/workspaces';
import { WorkspaceSwitcher } from '@features/workspaces/ui';
import { newWorkspaceOpener } from './new-workspace-opener';

/** Header — top bar with the user avatar and its account/logout dropdown menu. */
@Component({
  selector: 'app-header',
  imports: [Avatar, RouterLink, WorkspaceSwitcher],
  templateUrl: './header.html',
  styleUrl: './header.scss',
  host: { '(document:click)': 'onDocumentClick($event)' },
})
export class Header {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private authStore = inject(AuthStore);
  /** Read by the template for the switcher. */
  workspacesStore = inject(WorkspacesStore);

  private newWorkspace = newWorkspaceOpener();

  // ─── STATE ────────────────────────────────────────────────
  isDropdownOpen = signal(false);
  isDropdownClosing = signal(false);

  // ─── COMPUTED ─────────────────────────────────────────────
  isLoggedIn = this.authStore.isLoggedIn;
  /** A demo visitor has one board and cannot add another. */
  isGuest = this.authStore.isGuest;
  permissions = this.workspacesStore.permissions;
  readonly settingsRoute = `/${RoutesEnum.WORKSPACE}`;
  userInitials = computed(() => this.authStore.currentUser()?.initials ?? '');
  userColor = computed(() => this.authStore.currentUser()?.color ?? '');

  private userButton = viewChild<ElementRef<HTMLElement>>('userButton');
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  // ─── DROPDOWN ─────────────────────────────────────────────

  toggleDropdown(): void {
    if (this.isDropdownOpen()) {
      this.closeDropdown();
    } else {
      this.isDropdownOpen.set(true);
    }
  }

  /** Plays the closing animation for 200ms before actually removing the dropdown from the DOM. */
  closeDropdown(): void {
    this.isDropdownClosing.set(true);
    setTimeout(() => {
      this.isDropdownOpen.set(false);
      this.isDropdownClosing.set(false);
    }, 200);
  }

  /** Closes the dropdown on any outside click; ignored while already closing to avoid restarting the animation. */
  onDocumentClick(event: MouseEvent): void {
    if (!this.isDropdownOpen() || this.isDropdownClosing()) return;
    if (!this.elementRef.nativeElement.contains(event.target as Node)) {
      this.closeDropdown();
    }
  }

  async openNewWorkspace(): Promise<void> {
    this.closeDropdown();
    // The menu goes, so the dialog gives the focus back to its button.
    this.userButton()?.nativeElement.focus();
    await this.newWorkspace();
  }

  /** The layout opens the login once the user is signed out (`watchSession`). */
  async logout(): Promise<void> {
    await this.authStore.signOut();
  }
}
