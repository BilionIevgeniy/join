import { FormControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';
import { NAME_VALIDATORS } from './form-validators';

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
