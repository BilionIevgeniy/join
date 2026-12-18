import { Component, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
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
import { Button } from '@shared/ui/button/button';

/** LoginPage — email/password sign-in form, plus a no-credentials guest login. */
@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, Button],
  templateUrl: './login-page.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './login-page.scss',
})
export class LoginPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private fb = inject(FormBuilder);
  private authStore = inject(AuthStore);
  private router = inject(Router);

  // ─── STATE ────────────────────────────────────────────────
  showPassword = signal(false);

  // ─── FORM ─────────────────────────────────────────────────
  form = this.fb.group({
    email: ['', EMAIL_VALIDATORS],
    password: ['', PASSWORD_VALIDATORS],
  });

  /** Bridges the form's RxJS `valueChanges` into a signal so it can be read inside `computed()`. */
  private formValue = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  // ─── COMPUTED ─────────────────────────────────────────────
  isLoading = this.authStore.isLoading;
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
    if (await this.authStore.signIn(email!, password!)) this.openSummary();
  }

  async onGuestLogin(): Promise<void> {
    if (await this.authStore.signInAsGuest()) this.openSummary();
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  private openSummary(): void {
    void this.router.navigate(['/', RoutesEnum.SUMMARY]);
  }
}
