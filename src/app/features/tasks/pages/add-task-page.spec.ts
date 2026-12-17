import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ContactService } from '@features/contacts';
import { TaskService } from '../data-access/task.service';
import { CreateTaskDto } from '../domain/task.model';
import { AddTaskPage } from './add-task-page';

describe('AddTaskPage after a save', () => {
  function setup(url: string) {
    const router = { url, navigate: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        {
          provide: TaskService,
          useValue: { isLoading: signal(false), addTask: () => Promise.resolve({ id: 't1' }) },
        },
        { provide: ContactService, useValue: { contacts: signal([]) } },
      ],
    });
    const page = TestBed.runInInjectionContext(() => new AddTaskPage());
    return { page, router };
  }

  it('opens the board', async () => {
    const { page, router } = setup('/add-task?status=todo');
    await page.onSave({} as CreateTaskDto);

    expect(router.navigate).toHaveBeenCalledWith(['/', 'board']);
  });

  it('leaves the user where they went while the save was running', async () => {
    const { page, router } = setup('/help');
    await page.onSave({} as CreateTaskDto);

    expect(router.navigate).not.toHaveBeenCalled();
  });
});
