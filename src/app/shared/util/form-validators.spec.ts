import { FormControl, FormGroup } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import {
  EMAIL_VALIDATORS,
  isFieldInvalid,
  NAME_VALIDATORS,
  PASSWORD_VALIDATORS,
} from './form-validators';

function nameErrors(value: string) {
  return new FormControl(value, NAME_VALIDATORS).errors;
}

describe('NAME_VALIDATORS', () => {
  it.each([
    'José',
    "O'Brien",
    'O’Brien',
    'Łukasz',
    'Şahin',
    'Müller',
    "'t Hooft",
    'Anne-Marie',
    'Jr.',
  ])('accepts the name %s', (name) => {
    expect(nameErrors(name)).toBeNull();
  });

  it.each(['  ', '--', "''", '<b>', 'R2D2', 'Anna1'])('refuses %j', (name) => {
    expect(nameErrors(name)).toHaveProperty('pattern');
  });

  it('refuses a name longer than the database accepts', () => {
    expect(nameErrors('A'.repeat(51))).toHaveProperty('maxlength');
  });
});

describe('EMAIL_VALIDATORS', () => {
  it.each([
    ['anna@example.com', true],
    ['anna.arendt+join@mail.example.de', true],
    ['', false],
    ['anna', false],
    ['anna@example', false],
    ['anna arendt@example.com', false],
  ])('"%s" is valid: %s', (email, valid) => {
    expect(new FormControl(email, EMAIL_VALIDATORS).valid).toBe(valid);
  });
});

describe('PASSWORD_VALIDATORS', () => {
  it.each([
    ['Secret-1!', null],
    ['', { required: true }],
    ['secret', { passwordRule: true }],
  ])('"%s" → %j', (password, errors) => {
    expect(new FormControl(password, PASSWORD_VALIDATORS).errors).toEqual(errors);
  });
});

describe('isFieldInvalid', () => {
  it('waits until the user has left the field', () => {
    const form = new FormGroup({ email: new FormControl('', EMAIL_VALIDATORS) });
    expect(isFieldInvalid(form, 'email')).toBe(false);

    form.controls.email.markAsTouched();
    expect(isFieldInvalid(form, 'email')).toBe(true);

    form.controls.email.setValue('anna@example.com');
    expect(isFieldInvalid(form, 'email')).toBe(false);
  });
});
