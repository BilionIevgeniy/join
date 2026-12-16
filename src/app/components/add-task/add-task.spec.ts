import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SUPABASE } from '@core/supabase/supabase-client';
import { AddTaskComponent } from './add-task';

// The form mirrors the checks on `tasks` (supabase/migrations), so a save is not refused.
describe('AddTaskComponent limits', () => {
  let fixture: ComponentFixture<AddTaskComponent>;
  let form: AddTaskComponent;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [AddTaskComponent],
      providers: [{ provide: SUPABASE, useValue: {} }],
    });
    fixture = TestBed.createComponent(AddTaskComponent);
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
});
