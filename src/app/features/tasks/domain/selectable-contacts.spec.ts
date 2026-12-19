import { describe, expect, it } from 'vitest';
import { Contact } from '@features/contacts';
import { selectableContacts } from './selectable-contacts';
import { Task } from './task.model';

const emil = { id: 'c1', firstName: 'Emil' } as Contact;
const olga = { id: 'c2', firstName: 'Olga' } as Contact;

describe('selectableContacts', () => {
  it('adds an assignee the loaded contacts lack', () => {
    const task = { assignees: [emil, olga] } as Task;

    expect(selectableContacts([emil], task)).toEqual([emil, olga]);
  });

  it('offers the loaded contacts for a new task', () => {
    expect(selectableContacts([emil])).toEqual([emil]);
  });
});
