import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactsStore } from '@features/contacts';
import { ToastService } from '@shared/ui/toast/toast.service';
import { TasksStore } from '../data-access/tasks.store';
import { TaskDraft, Task } from '../domain/task.model';
import { AddTaskPage } from './add-task-page';

describe('AddTaskPage after a save', () => {
  let finishSave: (task: Task | null) => void;
  const router = { navigate: vi.fn() };
  const toast = { success: vi.fn() };
  const addTask = vi.fn(() => new Promise<Task | null>((resolve) => (finishSave = resolve)));

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: ToastService, useValue: toast },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: TasksStore, useValue: { isSaving: signal(false), add: addTask } },
        { provide: ContactsStore, useValue: { entities: signal([]) } },
      ],
    });
    // Only the page's logic is under test, not the task form it renders.
    TestBed.overrideComponent(AddTaskPage, { set: { template: '', imports: [] } });
  });

  it('opens the board, and says that the task was created once the board is there', async () => {
    let arrive!: () => void;
    router.navigate.mockReturnValue(new Promise<void>((resolve) => (arrive = resolve)));
    const page = TestBed.createComponent(AddTaskPage).componentInstance;
    const save = page.onSave({} as TaskDraft);
    finishSave({ id: 't1' } as Task);
    await vi.waitFor(() => expect(router.navigate).toHaveBeenCalledWith(['/', 'board']));
    expect(toast.success).not.toHaveBeenCalled();

    arrive();
    await save;
    expect(toast.success).toHaveBeenCalledWith('Task created successfully.');
  });

  it('keeps the page and its input after a failed save', async () => {
    const page = TestBed.createComponent(AddTaskPage).componentInstance;
    const save = page.onSave({} as TaskDraft);
    finishSave(null);
    await save;

    expect(router.navigate).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('leaves the user on the page they opened while the save was running', async () => {
    const fixture = TestBed.createComponent(AddTaskPage);
    const save = fixture.componentInstance.onSave({} as TaskDraft);
    // The user went to the board and opened Add Task again: this page is gone, a new one runs.
    fixture.destroy();
    finishSave({ id: 't1' } as Task);
    await save;

    expect(router.navigate).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Task created successfully.');
  });
});
