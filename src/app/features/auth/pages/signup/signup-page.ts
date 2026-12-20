import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { RoutesEnum } from '@core/navigation/route-paths';
import { AuthStore } from '../../data-access/auth.store';
import {
  EMAIL_VALIDATORS,
  NAME_VALIDATORS,
  PASSWORD_VALIDATORS,
  isFieldInvalid,
} from '@shared/util/form-validators';
import { ToastService } from '@shared/ui/toast/toast.service';
import { PASSWORD_RULE } from '@shared/util/password-rule';
import { withLoading } from '@shared/util/with-loading';
import { Button } from '@shared/ui/button/button';
import { FormError } from '@shared/ui/form-error/form-error';
import { CheckboxButton } from '@shared/ui/checkbox-button/checkbox-button';
import { BackButton } from '@shared/ui/back-button/back-button';

/**
 * Cross-field validator: fails with `passwordsMismatch` unless `password` and
 * `confirmPassword` are identical. Must be a form-group-level validator (not a
 * field-level one) since it needs to read both controls at once.
 */
function passwordsMatchValidator(control: AbstractControl): ValidationErrors | null {
  const password = control.get('password')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;
  return password === confirmPassword ? null : { passwordsMismatch: true };
}

/** SignupPage — account creation form (name, email, password, privacy policy consent). */
@Component({
  selector: 'app-signup-page',
  imports: [ReactiveFormsModule, RouterLink, Button, CheckboxButton, BackButton, FormError],
  templateUrl: './signup-page.html',
  styleUrl: './signup-page.scss',
})
export class SignupPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private fb = inject(FormBuilder);
  private authStore = inject(AuthStore);
  private router = inject(Router);
  private toast = inject(ToastService);

  // ─── STATE ────────────────────────────────────────────────
  showPassword = signal(false);
  /** True until the next page is there: a second click would sign up again. */
  isLoading = signal(false);
  showConfirmPassword = signal(false);
  acceptedPolicy = signal(false);
  policyTouched = signal(false);

  // ─── FORM ─────────────────────────────────────────────────
  form = this.fb.group(
    {
      firstName: ['', NAME_VALIDATORS],
      lastName: ['', NAME_VALIDATORS],
      email: ['', EMAIL_VALIDATORS],
      password: ['', PASSWORD_VALIDATORS],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordsMatchValidator },
  );

  /** Bridges the form's RxJS `valueChanges` into a signal so it can be read inside `computed()`. */
  private formValue = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  // ─── COMPUTED ─────────────────────────────────────────────
  hasPasswordInput = computed(() => !!this.formValue().password);
  hasConfirmPasswordInput = computed(() => !!this.formValue().confirmPassword);

  /** Why the last attempt was refused; it goes once the user corrects the input. */
  formError = this.authStore.formError;
  readonly passwordRule = PASSWORD_RULE;

  constructor() {
    this.authStore.clearFormError();
    this.form.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.authStore.clearFormError());
  }

  // ─── PUBLIC API ───────────────────────────────────────────

  isFormValid(): boolean {
    return this.form.valid && this.acceptedPolicy();
  }

  isFieldInvalid(field: string): boolean {
    return isFieldInvalid(this.form, field);
  }

  /** True when the field itself is invalid, or the group-level `passwordsMismatch` error is set. */
  isConfirmPasswordInvalid(): boolean {
    const control = this.form.get('confirmPassword');
    if (!control || !control.touched) return false;
    return control.invalid || this.form.hasError('passwordsMismatch');
  }

  togglePasswordVisibility(): void {
    this.showPassword.update((v) => !v);
  }

  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword.update((v) => !v);
  }

  toggleAcceptPolicy(): void {
    this.acceptedPolicy.update((v) => !v);
  }

  async onSubmit(): Promise<void> {
    this.policyTouched.set(true);
    if (this.form.invalid || !this.acceptedPolicy()) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.isLoading()) return;
    await withLoading(this.isLoading, () => this.signUp());
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  private async signUp(): Promise<void> {
    const { firstName, lastName, email, password } = this.form.value;
    const outcome = await this.authStore.signUp({
      firstName: firstName!,
      lastName: lastName!,
      email: email!,
      password: password!,
    });
    if (outcome === 'signed-in') {
      await this.router.navigate(['/', RoutesEnum.SUMMARY]);
      this.toast.success('You signed up successfully!');
    } else if (outcome === 'confirm-email') {
      // In the state and not in the address, which lands in logs and in the history.
      await this.router.navigate(['/', RoutesEnum.CHECK_INBOX], {
        state: { email, isJustSent: true },
      });
    }
  }
}
