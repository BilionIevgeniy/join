import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RETURN_URL, safeReturnUrl } from '@core/navigation/return-url';
import { RoutesEnum } from '@core/navigation/route-paths';
import { AuthStore } from '../../data-access/auth.store';
import { EMAIL_VALIDATORS, isFieldInvalid } from '@shared/util/form-validators';
import { withLoading } from '@shared/util/with-loading';
import { Button } from '@shared/ui/button/button';
import { FormError } from '@shared/ui/form-error/form-error';

/** LoginPage — email/password sign-in form, plus a no-credentials guest login. */
@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, RouterLink, Button, FormError],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
})
export class LoginPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private fb = inject(FormBuilder);
  private authStore = inject(AuthStore);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  // ─── STATE ────────────────────────────────────────────────
  showPassword = signal(false);
  /** True until the next page is there: a second click would start a second session. */
  isLoading = signal(false);
  /** True while the credentials are checked; the demo has a button of its own. */
  isSigningIn = signal(false);

  // ─── FORM ─────────────────────────────────────────────────
  form = this.fb.group({
    email: ['', EMAIL_VALIDATORS],
    // Any password: an account from before may have one that the rule for new ones refuses.
    password: ['', Validators.required],
  });

  /** Bridges the form's RxJS `valueChanges` into a signal so it can be read inside `computed()`. */
  private formValue = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  // ─── COMPUTED ─────────────────────────────────────────────
  hasPasswordInput = computed(() => !!this.formValue().password);

  /** Why the last attempt was refused; it goes once the user corrects the input. */
  formError = this.authStore.formError;
  /** Offers a new confirmation mail. */
  isUnconfirmed = this.authStore.isUnconfirmed;
  readonly checkInboxRoute = `/${RoutesEnum.CHECK_INBOX}`;
  readonly forgotPasswordRoute = `/${RoutesEnum.FORGOT_PASSWORD}`;

  constructor() {
    this.authStore.clearFormError();
    this.form.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.authStore.clearFormError());
  }

  // ─── PUBLIC API ───────────────────────────────────────────

  isFormValid(): boolean {
    return this.form.valid;
  }

  isFieldInvalid(field: string): boolean {
    return isFieldInvalid(this.form, field);
  }

  togglePasswordVisibility(): void {
    this.showPassword.update((v) => !v);
  }

  async onLogin(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.value;
    await withLoading(this.isSigningIn, () =>
      this.enter(() => this.authStore.signIn(email!, password!)),
    );
  }

  async onGuestLogin(): Promise<void> {
    await this.enter(() => this.authStore.signInAsGuest());
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  private async enter(signIn: () => Promise<boolean>): Promise<void> {
    if (this.isLoading()) return;
    await withLoading(this.isLoading, async () => {
      if (!(await signIn())) return;
      const returnUrl = this.route.snapshot.queryParamMap.get(RETURN_URL);
      await this.router.navigateByUrl(safeReturnUrl(returnUrl));
    });
  }
}
