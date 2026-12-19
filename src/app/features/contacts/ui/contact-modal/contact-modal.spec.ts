import { inputBinding } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { render, screen } from '@testing-library/angular/zoneless';
import { describe, expect, it } from 'vitest';
import { Contact } from '../../domain/contact.model';
import { ContactModal } from './contact-modal';

// The form mirrors the checks on `contacts` (supabase/migrations), so a save is not refused.
describe('ContactModal limits', () => {
  function form() {
    TestBed.configureTestingModule({ imports: [ContactModal] });
    return TestBed.createComponent(ContactModal).componentInstance.form;
  }

  it('refuses a phone number longer than 30 characters', () => {
    const phone = form().controls.phone;
    phone.setValue('+49 '.padEnd(31, '1'));

    expect(phone.hasError('maxlength')).toBe(true);
  });

  it('refuses an email address longer than 254 characters', () => {
    const email = form().controls.email;
    email.setValue(`${'a'.repeat(250)}@example.com`);

    expect(email.hasError('maxlength')).toBe(true);
  });
});

describe('ContactModal of a contact with an account', () => {
  it('shows the address of the account, which cannot be changed here', async () => {
    const contact: Contact = {
      id: 'c1',
      firstName: 'Anna',
      lastName: 'Arendt',
      email: 'anna@example.com',
      phone: null,
      color: '#FF7A00',
      initials: 'AA',
      authUserId: 'u1',
    };
    await render(ContactModal, {
      bindings: [inputBinding('mode', () => 'edit'), inputBinding('contact', () => contact)],
    });

    const email = screen.getByLabelText('Email');
    expect(email).toHaveValue('anna@example.com');
    expect(email).toHaveAttribute('readonly');
    expect(email).toHaveAccessibleDescription('This is the address you sign in with.');
  });
});
