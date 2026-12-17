import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { RoutesEnum } from '@core/navigation/route-paths';
import { SignupHint } from './signup-hint/signup-hint';

const INTRO_MS = 900;

/**
 * PublicLayout — shell of the pages that need no account: login, sign-up, help and the legal
 * pages. It loads no data. Signed-in users see help and the legal pages in it too; the logo
 * leads everyone back (to the login, or past its guard to the summary).
 */
@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, RouterLink, SignupHint],
  templateUrl: './public-layout.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './public-layout.scss',
})
export class PublicLayout implements OnInit {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  // ─── STATE ────────────────────────────────────────────────
  private path = signal('');
  /** True only while the login intro plays: it hides the page, so it must never start as true. */
  animating = signal(false);
  private introTimer: ReturnType<typeof setTimeout> | undefined;

  // ─── COMPUTED ─────────────────────────────────────────────
  /** The two form pages sit centred; help and the legal pages are long texts. */
  page = computed(() => {
    const path = this.path();
    if (path === RoutesEnum.LOGIN) return 'login';
    return path === RoutesEnum.SIGNUP ? 'signup' : 'text';
  });

  // ─── LIFECYCLE ────────────────────────────────────────────

  ngOnInit(): void {
    this.updateForUrl(this.router.url);

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => this.updateForUrl(event.urlAfterRedirects));
    this.destroyRef.onDestroy(() => clearTimeout(this.introTimer));
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  private updateForUrl(url: string): void {
    this.path.set(url.split(/[?#]/)[0].slice(1));
    this.stopIntro();
    if (this.page() === 'login') this.playIntro();
  }

  private playIntro(): void {
    this.animating.set(true);
    this.introTimer = setTimeout(() => this.animating.set(false), INTRO_MS);
  }

  /** Leaving the login during the intro must not keep the next page hidden. */
  private stopIntro(): void {
    clearTimeout(this.introTimer);
    this.animating.set(false);
  }
}
