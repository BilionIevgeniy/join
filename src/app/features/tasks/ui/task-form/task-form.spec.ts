import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskForm } from './task-form';

// The form mirrors the checks on `tasks` (supabase/migrations), so a save is not refused.
describe('TaskForm limits', () => {
  let fixture: ComponentFixture<TaskForm>;
  let form: TaskForm;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [TaskForm],
    });
    fixture = TestBed.createComponent(TaskForm);
    fixture.componentRef.setInput('today', '2026-12-18');
    fixture.componentRef.setInput('contacts', []);
    form = fixture.componentInstance;
    form.subtasks.set([{ id: 's1', title: 'Estimate', done: false }]);
    form.editingSubtask.set('s1');
    await fixture.whenStable();
  });

  function editInput(): HTMLInputElement {
    return fixture.nativeElement.querySelector('.add-task__subtask-edit');
  }

  async function saveEdit(title: string): Promise<void> {
    editInput().value = title;
    fixture.nativeElement.querySelector('[aria-label="Save subtask"]').click();
    await fixture.whenStable();
  }

  it('limits a renamed subtask to the length the database accepts', () => {
    expect(editInput().maxLength).toBe(200);
  });

  it('renames a subtask without the spaces around the title', async () => {
    await saveEdit('  Estimate again ');

    expect(form.subtasks()[0].title).toBe('Estimate again');
    expect(form.editingSubtask()).toBeNull();
  });

  it('keeps the field open and the old title when the new one is empty', async () => {
    await saveEdit('   ');

    expect(form.subtasks()[0].title).toBe('Estimate');
    expect(editInput()).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'Enter a title for the subtask.',
    );
  });

  it('stops at 50 subtasks and says why', async () => {
    form.subtasks.set(
      Array.from({ length: 50 }, (_, i) => ({ id: `s${i}`, title: `Step ${i}`, done: false })),
    );
    form.subtaskInput.set('One more');

    form.confirmSubtask();
    await fixture.whenStable();

    expect(form.subtasks()).toHaveLength(50);
    expect(form.subtaskInput()).toBe('One more');
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'A task can have at most 50 subtasks.',
    );
  });

  it('does not accept a task title of spaces only', () => {
    form.form.controls.title.setValue('   ');
    expect(form.form.controls.title.valid).toBe(false);

    form.form.controls.title.setValue(' Plan the sprint');
    expect(form.form.controls.title.valid).toBe(true);
  });

  it('accepts a due date from today on', () => {
    form.form.controls.due_date.setValue('2026-12-17');
    expect(form.form.controls.due_date.valid).toBe(false);

    form.form.controls.due_date.setValue('2026-12-18');
    expect(form.form.controls.due_date.valid).toBe(true);
  });
});

// Focus opened the list and the click that caused it closed it again.
describe('TaskForm assignee list', () => {
  let fixture: ComponentFixture<TaskForm>;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [TaskForm] });
    fixture = TestBed.createComponent(TaskForm);
    fixture.componentRef.setInput('today', '2026-12-18');
    fixture.componentRef.setInput('contacts', [
      { id: 'c1', first_name: 'Emil', last_name: 'Erle', initials: 'EE', color: '#FF7A00' },
    ]);
    await fixture.whenStable();
  });

  function search(): HTMLInputElement {
    return fixture.nativeElement.querySelector('#assigned');
  }

  async function clickSearch(): Promise<void> {
    // A mouse click focuses the field first, then clicks it.
    search().dispatchEvent(new FocusEvent('focus'));
    search().click();
    await fixture.whenStable();
  }

  it('stays open after a click on the search field', async () => {
    await clickSearch();

    expect(fixture.componentInstance.isDropdownOpen()).toBe(true);
  });

  it('closes on Esc from a checkbox in the list', async () => {
    await clickSearch();
    const checkbox = fixture.nativeElement.querySelector(
      '.add-task__dropdown input[type=checkbox]',
    );
    checkbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();

    expect(fixture.componentInstance.isDropdownOpen()).toBe(false);
  });

  it('opens again when the user types after Esc', async () => {
    await clickSearch();
    search().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    search().value = 'Em';
    search().dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(fixture.componentInstance.isDropdownOpen()).toBe(true);
  });
});
