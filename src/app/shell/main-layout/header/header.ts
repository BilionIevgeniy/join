import {
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { ToastService } from '@shared/ui/toast/toast.service';
import { Avatar } from '@shared/ui/avatar/avatar';
import { AuthStore } from '@features/auth';

/** Header — top bar with the user avatar and its account/logout dropdown menu. */
@Component({
  selector: 'app-header',
  imports: [Avatar, RouterLink],
  templateUrl: './header.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './header.scss',
})
export class Header {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private authStore = inject(AuthStore);
  private router = inject(Router);
  private toast = inject(ToastService);

  // ─── STATE ────────────────────────────────────────────────
  isDropdownOpen = signal(false);
  isDropdownClosing = signal(false);

  // ─── COMPUTED ─────────────────────────────────────────────
  isLoggedIn = this.authStore.isLoggedIn;
  userInitials = computed(() => this.authStore.currentUser()?.initials ?? '');
  userColor = computed(() => this.authStore.currentUser()?.color ?? '');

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
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isDropdownOpen() || this.isDropdownClosing()) return;
    if (!this.elementRef.nativeElement.contains(event.target as Node)) {
      this.closeDropdown();
    }
  }

  async logout(): Promise<void> {
    const outcome = await this.authStore.signOut();
    if (outcome === 'failed') return;
    await this.router.navigate(['/', RoutesEnum.LOGIN]);
    this.toast.success(
      outcome === 'everywhere'
        ? 'You have been signed out.'
        : 'You have been signed out on this device.',
    );
  }
}
