import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactService } from '@features/contacts';
import { TaskService } from '../data-access/task.service';
import { CreateTaskDto, Task } from '../domain/task.model';
import { AddTaskPage } from './add-task-page';

describe('AddTaskPage after a save', () => {
  let finishSave: (task: Task | null) => void;
  const router = { navigate: vi.fn() };
  const addTask = vi.fn(() => new Promise<Task | null>((resolve) => (finishSave = resolve)));

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: TaskService, useValue: { isSaving: signal(false), addTask } },
        { provide: ContactService, useValue: { contacts: signal([]) } },
      ],
    });
    // Only the page's logic is under test, not the task form it renders.
    TestBed.overrideComponent(AddTaskPage, { set: { template: '', imports: [] } });
  });

  it('opens the board', async () => {
    const page = TestBed.createComponent(AddTaskPage).componentInstance;
    const save = page.onSave({} as CreateTaskDto);
    finishSave({ id: 't1' } as Task);
    await save;

    expect(router.navigate).toHaveBeenCalledWith(['/', 'board']);
  });

  it('keeps the page and its input after a failed save', async () => {
    const page = TestBed.createComponent(AddTaskPage).componentInstance;
    const save = page.onSave({} as CreateTaskDto);
    finishSave(null);
    await save;

    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('leaves the user on the page they opened while the save was running', async () => {
    const fixture = TestBed.createComponent(AddTaskPage);
    const save = fixture.componentInstance.onSave({} as CreateTaskDto);
    // The user went to the board and opened Add Task again: this page is gone, a new one runs.
    fixture.destroy();
    finishSave({ id: 't1' } as Task);
    await save;

    expect(router.navigate).not.toHaveBeenCalled();
  });
});
