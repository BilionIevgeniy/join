import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { AuthStore } from '../../data-access/auth.store';
import {
  EMAIL_VALIDATORS,
  PASSWORD_VALIDATORS,
  isFieldInvalid,
} from '@shared/util/form-validators';
import { withLoading } from '@shared/util/with-loading';
import { Button } from '@shared/ui/button/button';

/** LoginPage — email/password sign-in form, plus a no-credentials guest login. */
@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, Button],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
})
export class LoginPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private fb = inject(FormBuilder);
  private authStore = inject(AuthStore);
  private router = inject(Router);

  // ─── STATE ────────────────────────────────────────────────
  showPassword = signal(false);
  /** True until the next page is there: a second click would start a second session. */
  isLoading = signal(false);

  // ─── FORM ─────────────────────────────────────────────────
  form = this.fb.group({
    email: ['', EMAIL_VALIDATORS],
    password: ['', PASSWORD_VALIDATORS],
  });

  /** Bridges the form's RxJS `valueChanges` into a signal so it can be read inside `computed()`. */
  private formValue = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  // ─── COMPUTED ─────────────────────────────────────────────
  hasPasswordInput = computed(() => !!this.formValue().password);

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
    await this.enter(() => this.authStore.signIn(email!, password!));
  }

  async onGuestLogin(): Promise<void> {
    await this.enter(() => this.authStore.signInAsGuest());
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  private async enter(signIn: () => Promise<boolean>): Promise<void> {
    if (this.isLoading()) return;
    await withLoading(this.isLoading, async () => {
      if (await signIn()) await this.router.navigate(['/', RoutesEnum.SUMMARY]);
    });
  }
}
