import { describe, expect, it } from 'vitest';
import { Contact } from '@features/contacts';
import { Task } from './task.model';
import { withCurrentAssignees } from './current-assignees';

function contact(id: string, first_name: string): Contact {
  return {
    id,
    first_name,
    last_name: 'Tester',
    email: null,
    phone: null,
    color: '#FF7A00',
    initials: first_name[0],
    auth_user_id: null,
  };
}

const anna = contact('a', 'Anna');
const ben = contact('b', 'Ben');
const task = { id: 't1', assigned_contacts: [{ contact: anna }, { contact: ben }] } as Task;

describe('withCurrentAssignees', () => {
  it('drops a contact deleted in this session', () => {
    const result = withCurrentAssignees(task, { a: anna }, new Set(['b']));

    expect(result.assigned_contacts).toEqual([{ contact: anna }]);
  });

  it('shows a contact as the list knows it now', () => {
    const renamed = { ...anna, first_name: 'Annabel', initials: 'AT' };
    const result = withCurrentAssignees(task, { a: renamed, b: ben }, new Set());

    expect(result.assigned_contacts).toEqual([{ contact: renamed }, { contact: ben }]);
  });

  it('keeps every assignee when the contacts have not loaded', () => {
    expect(withCurrentAssignees(task, {}, new Set())).toBe(task);
  });

  it('returns the same task when the list holds equal copies of its contacts', () => {
    // The board loads tasks and contacts separately: equal contacts are different objects.
    expect(withCurrentAssignees(task, { a: { ...anna }, b: { ...ben } }, new Set())).toBe(task);
  });
});
