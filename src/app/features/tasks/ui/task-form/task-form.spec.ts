import { inputBinding, outputBinding, signal } from '@angular/core';
import { render, screen } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Contact } from '@features/contacts';
import { Task } from '../../domain/task.model';
import { TaskForm } from './task-form';

const emil = {
  id: 'c1',
  firstName: 'Emil',
  lastName: 'Erle',
  initials: 'EE',
  color: '#FF7A00',
} as Contact;
const task: Task = {
  id: 't1',
  title: 'Plan the sprint',
  description: '',
  status: 'inProgress',
  priority: 'urgent',
  category: 'User Story',
  dueDate: '2026-12-01',
  createdAt: '2026-11-01T10:00:00Z',
  subtasks: [{ id: 's1', title: 'Estimate', done: false }],
  files: [],
  assignees: [],
  version: 1,
  number: 42,
};

describe('TaskForm', () => {
  const save = vi.fn();
  const isLoading = signal(false);
  const hasConflict = signal(false);
  const reloadRequested = vi.fn();

  beforeEach(() => {
    save.mockClear();
    isLoading.set(false);
    hasConflict.set(false);
    reloadRequested.mockClear();
    // jsdom has no date picker; the form opens it on a click.
    HTMLInputElement.prototype.showPicker = vi.fn();
    // jsdom has no layout and no scrollIntoView; e2e/task.spec.ts checks that a list is visible.
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    delete (HTMLInputElement.prototype as Partial<HTMLInputElement>).showPicker;
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  function renderForm(edited: Task | null = null) {
    return render(TaskForm, {
      bindings: [
        inputBinding('today', () => '2026-12-18'),
        inputBinding('contacts', () => [emil]),
        inputBinding('task', () => edited),
        inputBinding('isEdit', () => edited !== null),
        inputBinding('initialStatus', () => 'awaitingFeedback'),
        inputBinding('isLoading', isLoading),
        inputBinding('hasConflict', hasConflict),
        outputBinding('save', save),
        outputBinding('reloadRequested', reloadRequested),
      ],
    });
  }

  const title = () => screen.getByLabelText(/^Title/);
  const dueDate = () => screen.getByLabelText(/^Due date/);
  const category = () => screen.getByLabelText(/^Category/);
  const assignedTo = () => screen.getByLabelText('Assigned to');
  const button = (name: string) => screen.getByRole('button', { name });
  /** The message below a field; feature 11 links the two (11.design-tokens-and-ui-kit.md). */
  const messageOf = (field: HTMLElement) =>
    field.closest('.add-task__field')!.querySelector('.add-task__error')?.textContent;

  async function fillRequired(): Promise<void> {
    await userEvent.type(title(), 'Plan the sprint');
    await userEvent.type(dueDate(), '2026-12-24');
    await userEvent.click(category());
    await userEvent.click(await screen.findByRole('button', { name: 'Technical Task' }));
  }

  describe('when someone else has changed the task', () => {
    it('keeps the input, says why, and reloads only on request', async () => {
      const { fixture } = await renderForm(task);
      await userEvent.clear(title());
      await userEvent.type(title(), 'My title');

      hasConflict.set(true);
      await fixture.whenStable();

      expect(screen.getByRole('alert')).toHaveTextContent('discards what you entered');
      expect(title()).toHaveValue('My title');
      expect(button('Ok')).toBeDisabled();
      expect(reloadRequested).not.toHaveBeenCalled();

      await userEvent.click(button('Reload task'));
      expect(reloadRequested).toHaveBeenCalledOnce();

      // The other version loads now; nothing is being saved.
      isLoading.set(true);
      await fixture.whenStable();
      expect(button('Ok')).toBeDisabled();
      expect(button('Reload task')).toBeDisabled();
    });
  });

  describe('saving', () => {
    it('hands over a draft of everything the user filled in', async () => {
      await renderForm();
      await fillRequired();
      await userEvent.type(screen.getByLabelText('Description'), 'Pick the stories');
      await userEvent.click(button('Low'));
      await userEvent.type(screen.getByLabelText('Subtasks'), 'Estimate{Enter}');
      await userEvent.click(assignedTo());
      await userEvent.click(await screen.findByRole('checkbox', { name: 'Emil Erle' }));
      await userEvent.click(button('Create Task'));

      expect(save).toHaveBeenCalledExactlyOnceWith({
        title: 'Plan the sprint',
        description: 'Pick the stories',
        dueDate: '2026-12-24',
        status: 'awaitingFeedback',
        priority: 'low',
        category: 'Technical Task',
        subtasks: [{ id: expect.any(String), title: 'Estimate', done: false }],
        files: [],
        assigneeIds: ['c1'],
      });
    });

    it('keeps the column and the past due date of an edited task', async () => {
      await renderForm(task);

      await userEvent.type(title(), ' again');
      await userEvent.click(button('Ok'));

      expect(save).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          title: 'Plan the sprint again',
          status: 'inProgress',
          dueDate: '2026-12-01',
        }),
      );
    });

    it('saves an edited task only when something has changed', async () => {
      await renderForm(task);
      expect(button('Ok')).toBeDisabled();

      await userEvent.type(title(), '!');
      expect(button('Ok')).toBeEnabled();

      await userEvent.type(title(), '{Backspace}');
      expect(button('Ok')).toBeDisabled();
    });

    it('cannot create a task twice while the request runs', async () => {
      const { fixture } = await renderForm();
      await fillRequired();
      isLoading.set(true);
      await fixture.whenStable();

      expect(button('Saving…')).toBeDisabled();
      expect(button('Clear ✕')).toBeDisabled();
      await userEvent.click(button('Saving…'));
      expect(save).not.toHaveBeenCalled();
    });

    it('cannot save an edited task twice while the request runs', async () => {
      const { fixture } = await renderForm(task);
      await userEvent.type(title(), ' again');
      isLoading.set(true);
      await fixture.whenStable();

      expect(button('Saving…')).toBeDisabled();
    });

    it('waits for the required fields', async () => {
      await renderForm();
      expect(button('Create Task')).toBeDisabled();

      await fillRequired();

      expect(button('Create Task')).toBeEnabled();
    });
  });

  describe('messages next to a field', () => {
    it('shows none before the user has been there', async () => {
      await renderForm();

      for (const field of [title(), dueDate(), category()]) {
        expect(messageOf(field)).toBeUndefined();
      }
    });

    it.each([
      ['title', title],
      ['due date', dueDate],
      ['category', category],
    ])('says that the %s is required once the user leaves it empty', async (_name, field) => {
      await renderForm();

      field().focus();
      await userEvent.tab();

      expect(messageOf(field())).toBe('This field is required');
    });

    it('does not accept a title of spaces only', async () => {
      await renderForm();
      await userEvent.type(title(), '   ');
      await userEvent.tab();
      expect(messageOf(title())).toBe('This field is required');

      await userEvent.type(title(), 'Plan the sprint');
      expect(messageOf(title())).toBeUndefined();
    });

    it('accepts a due date from today on', async () => {
      await renderForm();
      await userEvent.type(dueDate(), '2026-12-17');
      await userEvent.tab();
      expect(messageOf(dueDate())).toBe('Date cannot be in the past');

      await userEvent.clear(dueDate());
      await userEvent.type(dueDate(), '2026-12-18');
      expect(messageOf(dueDate())).toBeUndefined();
    });

    it('says that the category is required when its list closes without a choice', async () => {
      await renderForm();
      await userEvent.click(category());
      expect(await screen.findByRole('button', { name: 'User Story' })).toBeInTheDocument();
      expect(messageOf(category())).toBeUndefined();

      await userEvent.keyboard('{Escape}');

      expect(messageOf(category())).toBe('This field is required');
    });

    it('accepts the category picked from the list', async () => {
      await renderForm();
      await userEvent.click(category());
      await userEvent.click(await screen.findByRole('button', { name: 'User Story' }));

      expect(category()).toHaveValue('User Story');
      expect(messageOf(category())).toBeUndefined();
    });
  });

  // The form mirrors the checks on `tasks` (supabase/migrations), so a save is not refused.
  describe('subtasks', () => {
    const editInput = () => screen.getByRole('textbox', { name: 'Subtask title' });

    async function rename(newTitle: string): Promise<void> {
      await renderForm(task);
      await userEvent.click(button('Edit subtask'));
      await userEvent.clear(editInput());
      await userEvent.type(editInput(), newTitle);
      await userEvent.click(button('Save subtask'));
    }

    it('limits a renamed subtask to the length the database accepts', async () => {
      await renderForm(task);
      await userEvent.click(button('Edit subtask'));

      expect(editInput()).toHaveAttribute('maxlength', '200');
    });

    it('renames a subtask without the spaces around the title', async () => {
      await rename('  Estimate again ');

      expect(screen.queryByRole('textbox', { name: 'Subtask title' })).not.toBeInTheDocument();
      await userEvent.click(button('Edit subtask'));
      expect(editInput()).toHaveValue('Estimate again');
    });

    it('keeps the field open and the old title when the new one is empty', async () => {
      await rename('   ');

      expect(editInput()).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('Enter a title for the subtask.');
      await userEvent.type(title(), ' again');
      await userEvent.click(button('Ok'));
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ subtasks: task.subtasks }));
    });

    it('stops at 50 subtasks and says why', async () => {
      const subtasks = Array.from({ length: 50 }, (_, i) => ({
        id: `s${i}`,
        title: `Step ${i}`,
        done: false,
      }));
      await renderForm({ ...task, subtasks });

      await userEvent.type(screen.getByLabelText('Subtasks'), 'One more{Enter}');

      expect(screen.getAllByRole('listitem')).toHaveLength(50);
      expect(screen.getByLabelText('Subtasks')).toHaveValue('One more');
      expect(screen.getByRole('alert')).toHaveTextContent('A task can have at most 50 subtasks.');
    });
  });

  describe('the assignee list', () => {
    const emilInList = () => screen.queryByRole('checkbox', { name: 'Emil Erle' });

    // Focus opened the list and the click that caused it closed it again.
    it('stays open after a click on the search field', async () => {
      await renderForm();

      await userEvent.click(assignedTo());

      expect(emilInList()).toBeInTheDocument();
    });

    it('closes on Esc from a checkbox in the list', async () => {
      await renderForm();
      await userEvent.click(assignedTo());
      emilInList()!.focus();

      await userEvent.keyboard('{Escape}');

      expect(emilInList()).not.toBeInTheDocument();
    });

    it('opens again when the user types after Esc', async () => {
      await renderForm();
      await userEvent.click(assignedTo());
      await userEvent.keyboard('{Escape}');
      expect(emilInList()).not.toBeInTheDocument();

      await userEvent.type(assignedTo(), 'Em', { skipClick: true });

      expect(emilInList()).toBeInTheDocument();
    });
  });
});
