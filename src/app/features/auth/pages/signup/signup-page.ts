import { Component, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../data-access/auth.service';
import {
  EMAIL_VALIDATORS,
  NAME_VALIDATORS,
  PASSWORD_VALIDATORS,
  isFieldInvalid,
} from '@shared/util/form-validators';
import { Button } from '@shared/ui/button/button';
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
  imports: [ReactiveFormsModule, RouterLink, Button, CheckboxButton, BackButton],
  templateUrl: './signup-page.html',
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection -- Eager until feature 6 moves this component to OnPush (context/features/plan/6.stores-repositories-data-contract.md)
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './signup-page.scss',
})
export class SignupPage {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);

  // ─── STATE ────────────────────────────────────────────────
  showPassword = signal(false);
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
  isLoading = this.authService.isLoading;
  hasPasswordInput = computed(() => !!this.formValue().password);
  hasConfirmPasswordInput = computed(() => !!this.formValue().confirmPassword);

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

  onSubmit(): void {
    this.policyTouched.set(true);
    if (this.form.invalid || !this.acceptedPolicy()) {
      this.form.markAllAsTouched();
      return;
    }
    const { firstName, lastName, email, password } = this.form.value;
    this.authService.signUp({
      firstName: firstName!,
      lastName: lastName!,
      email: email!,
      password: password!,
    });
  }
}
