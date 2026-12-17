import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { RoutesEnum } from '@core/navigation/route-paths';
import { SignupHint } from '@components/shared/signup-hint/signup-hint';

/** AuthLayout — shell for unauthenticated pages; plays the login intro animation and toggles the signup hint. */
@Component({
  selector: 'app-auth-layout',
  imports: [RouterOutlet, RouterLink, SignupHint],
  templateUrl: './auth-layout.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './auth-layout.scss',
})
export class AuthLayout implements OnInit {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  // ─── STATE ────────────────────────────────────────────────
  /** True only while the login intro plays: it hides the page, so it must never start as true. */
  animating = signal(false);
  hideSignupHint = signal(false);

  // ─── LIFECYCLE ────────────────────────────────────────────

  ngOnInit(): void {
    this.updateForUrl(this.router.url);

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => this.updateForUrl(event.urlAfterRedirects));
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  /** Re-evaluates intro-animation and signup-hint visibility for the current URL. */
  private updateForUrl(url: string): void {
    this.playIntroIfLogin(url);
    this.hideSignupHint.set(url.includes(RoutesEnum.SIGNUP));
  }

  private playIntroIfLogin(url: string): void {
    if (!url.includes(RoutesEnum.LOGIN)) return;

    this.animating.set(true);
    setTimeout(() => this.animating.set(false), 900);
  }
}
