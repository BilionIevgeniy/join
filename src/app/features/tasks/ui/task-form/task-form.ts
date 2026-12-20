/* eslint-disable max-lines -- the Signal Forms rewrite of feature 15 splits this form (context/features/plan/15.signal-forms.md) */
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';

import { Contact } from '@features/contacts';
import {
  Task,
  TaskPriority,
  TaskStatus,
  TaskCategory,
  Subtask,
  TaskFile,
  TaskDraft,
} from '../../domain/task.model';
import { TaskConflict } from '../task-conflict/task-conflict';
import { ScrollIntoView } from './scroll-into-view';
import { PriorityButton } from '../priority-button/priority-button';
import { Avatar } from '@shared/ui/avatar/avatar';
import { TaskFilePicker } from '../task-file-picker/task-file-picker';
import { isFieldInvalid } from '@shared/util/form-validators';
import { countRemaining, takeVisible } from '@shared/util/visible-items';

/** The database refuses more (`tasks_subtasks_valid`). */
const MAX_SUBTASKS = 50;

/**
 * TaskForm — create/edit form for a task.
 *
 * Used both as a standalone page ({@link AddTaskPage}) and inside the app-wide
 * modal (opened via {@link ModalService} for the "add task" / "edit task" flows).
 * Emits {@link save} with a draft ready to save; the caller owns actually
 * calling {@link TasksStore}.
 */
@Component({
  selector: 'app-task-form',
  imports: [
    ReactiveFormsModule,
    PriorityButton,
    Avatar,
    TaskConflict,
    TaskFilePicker,
    ScrollIntoView,
  ],
  templateUrl: './task-form.html',
  styleUrl: './task-form.scss',
})
export class TaskForm implements OnInit {
  // ─── DEPENDENCIES ───────────────────────────────────────────
  private fb = inject(FormBuilder);

  // ─── INPUTS ───────────────────────────────────────────────
  /** Column the task is created into when there's no existing task (create mode). */
  initialStatus = input<TaskStatus>('todo');
  /** Task being edited. `null` means create mode. */
  task = input<Task | null>(null);
  /** Full contact list, used to populate the "assigned to" dropdown. */
  contacts = input.required<Contact[]>();
  /** The local date as `YYYY-MM-DD`; a new due date must not be before it. */
  today = input.required<string>();
  /** Disables the save button / shows a spinner while a save request is in flight. */
  isLoading = input<boolean>(false);
  /** True when the last save was refused because the task has changed since. */
  hasConflict = input<boolean>(false);
  /** True when rendered inside the app-wide modal, as opposed to the standalone page. */
  isModal = input<boolean>(false);
  /** True when editing an existing task, as opposed to creating a new one. */
  isEdit = input<boolean>(false);

  // ─── OUTPUTS ──────────────────────────────────────────────
  /** Emitted with a draft ready to save when the user submits a valid form. */
  save = output<TaskDraft>();
  /** Emitted when the user gives up their input for the current version of the task. */
  reloadRequested = output<void>();
  /** Emitted when the user cancels out of the form (e.g. closes the modal). */
  cancelled = output<void>();

  // ─── STATE ────────────────────────────────────────────────
  subtasks = signal<Subtask[]>([]);
  files = signal<TaskFile[]>([]);
  subtaskInput = signal('');
  isSubtaskActive = signal(false);
  /** Why the last subtask change was refused, shown next to the field; empty when it was not. */
  subtaskError = signal('');
  editingSubtask = signal<string | null>(null); // id of subtask being edited
  isDropdownOpen = signal(false);
  isCategoryDropdownOpen = signal(false);
  searchQuery = signal('');
  categories: TaskCategory[] = ['User Story', 'Technical Task'];
  priorities: TaskPriority[] = ['urgent', 'medium', 'low'];

  /** Max number of assigned-contact avatars rendered before collapsing into a "+N" badge. */
  private readonly maxVisibleAvatars = 3;
  // Original dueDate of the task being edited, used to exempt an
  // unchanged past date from minDateValidator. Null when creating a new task.
  private originalDueDate: string | null = null;
  // Snapshot of title/description/.../subtasks as they were when the
  // modal opened. Set once in ngOnInit, never mutated afterwards.
  private originalSnapshot: string | null = null;

  // ─── FORM ─────────────────────────────────────────────────
  form = this.fb.group({
    // At least one character that is not a space: the database checks the trimmed title.
    title: ['', [Validators.required, Validators.pattern(/\S/)]],
    description: [''],
    dueDate: ['', [Validators.required, this.minDateValidator()]],
    priority: ['medium' as TaskPriority],
    category: ['' as TaskCategory, [Validators.required]],
    assigneeIds: [[] as string[]],
  });

  // Reactive view of the form's current value, used to compare against
  // the original snapshot in hasChanges. toSignal bridges the RxJS valueChanges
  // observable into a signal so it can be read inside computed().
  private formValue = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  // ─── COMPUTED ─────────────────────────────────────────────
  /** Filtered contacts passed down to the assigned-to dropdown. */
  filteredContacts = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    if (!q) return this.contacts();
    return this.contacts().filter(
      (c) => c.firstName.toLowerCase().includes(q) || c.lastName.toLowerCase().includes(q),
    );
  });

  // True only when the current form + subtasks actually differ in value
  // from the original snapshot — not just "something fired a change event".
  // Typing a character and deleting it again correctly stays "unchanged".

  hasChanges = computed(() => {
    if (this.originalSnapshot === null) return true;
    return (
      this.buildSnapshot(this.formValue(), this.subtasks(), this.files()) !== this.originalSnapshot
    );
  });

  // ─── LIFECYCLE ────────────────────────────────────────────

  ngOnInit(): void {
    const task = this.task();
    if (!task) return;

    // Exempt the task's existing dueDate from minDateValidator so editing
    // other fields doesn't block saving on an already-past due date.
    this.originalDueDate = task.dueDate;

    this.prefillFormFields(task);
    this.subtasks.set(task.subtasks ?? []);
    this.files.set(task.files ?? []);
    this.prefillAssignedContacts(task);

    // Capture the baseline to compare future edits against.
    this.originalSnapshot = this.buildSnapshot(this.form.value, this.subtasks(), this.files());
  }

  // ─── FORM VALIDITY ────────────────────────────────────────

  /** True when all required fields (title, dueDate, category) are valid. */
  isFormValid(): boolean {
    const { title, dueDate, category } = this.form.controls;
    return title.valid && dueDate.valid && category.valid;
  }

  isFieldInvalid(field: string): boolean {
    return isFieldInvalid(this.form, field);
  }

  // ─── PRIORITY ─────────────────────────────────────────────

  onPriorityChange(priority: TaskPriority): void {
    this.form.patchValue({ priority });
  }

  // ─── ASSIGNED CONTACTS ────────────────────────────────────

  toggleContact(contactId: string): void {
    const current = this.form.get('assigneeIds')!.value as string[];
    const updated = current.includes(contactId)
      ? current.filter((id) => id !== contactId)
      : [...current, contactId];
    this.form.patchValue({ assigneeIds: updated });
  }

  isContactSelected(contactId: string): boolean {
    const current = this.form.get('assigneeIds')!.value as string[];
    return current.includes(contactId);
  }

  getSelectedContacts(): Contact[] {
    const ids = this.form.get('assigneeIds')!.value as string[];
    return this.contacts().filter((c) => ids.includes(c.id!));
  }

  /** First {@link maxVisibleAvatars} selected contacts, for avatar-stack rendering. */
  getVisibleContacts(): Contact[] {
    return takeVisible(this.getSelectedContacts(), this.maxVisibleAvatars);
  }

  /** Count of selected contacts beyond {@link maxVisibleAvatars}, shown as a "+N" badge. */
  getRemainingContactsCount(): number {
    return countRemaining(this.getSelectedContacts(), this.maxVisibleAvatars);
  }

  onSearchChange(query: string): void {
    this.searchQuery.set(query);
  }

  openDropdown(): void {
    this.isDropdownOpen.set(true);
  }

  closeDropdown(): void {
    this.isDropdownOpen.set(false);
  }

  // ─── CATEGORY ─────────────────────────────────────────────

  toggleCategoryDropdown(): void {
    if (this.isCategoryDropdownOpen()) this.closeCategoryDropdown();
    else this.isCategoryDropdownOpen.set(true);
  }

  /** Closing the list without a choice shows that the category is required. */
  closeCategoryDropdown(): void {
    this.isCategoryDropdownOpen.set(false);
    this.form.controls.category.markAsTouched();
  }

  /** The field loses the focus also to its own open list: then the user is still choosing. */
  onCategoryBlur(): void {
    if (!this.isCategoryDropdownOpen()) this.form.controls.category.markAsTouched();
  }

  selectCategory(cat: TaskCategory): void {
    this.form.patchValue({ category: cat });
    this.form.get('category')!.markAsTouched();
    this.isCategoryDropdownOpen.set(false);
  }

  getSelectedCategory(): TaskCategory | '' {
    return (this.form.get('category')!.value as TaskCategory) ?? '';
  }

  // ─── SUBTASKS ─────────────────────────────────────────────

  addSubtask(): void {
    this.isSubtaskActive.set(true);
  }

  onSubtaskInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.subtaskInput.set(value);
    this.subtaskError.set('');
    if (value) {
      this.isSubtaskActive.set(true);
    } else {
      this.isSubtaskActive.set(false);
    }
  }

  clearSubtask(): void {
    this.subtaskError.set('');
    this.subtaskInput.set('');
    this.isSubtaskActive.set(false);
  }

  confirmSubtask(): void {
    const title = this.subtaskInput().trim();
    if (!title) return;
    if (this.subtasks().length >= MAX_SUBTASKS) {
      this.subtaskError.set(`A task can have at most ${MAX_SUBTASKS} subtasks.`);
      return;
    }
    const subtask: Subtask = {
      id: crypto.randomUUID(),
      title,
      done: false,
    };
    this.subtasks.update((list) => [...list, subtask]);
    this.subtaskInput.set('');
    this.isSubtaskActive.set(false);
  }

  onSubtaskKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.confirmSubtask();
    }
  }

  deleteSubtask(id: string): void {
    this.subtaskError.set('');
    this.subtasks.update((list) => list.filter((s) => s.id !== id));
  }

  startEditSubtask(id: string): void {
    this.subtaskError.set('');
    this.editingSubtask.set(id);
  }

  /** Renames a subtask; an empty title keeps the field open, as the database refuses it. */
  saveEditSubtask(id: string, newTitle: string): void {
    const title = newTitle.trim();
    this.subtaskError.set(title ? '' : 'Enter a title for the subtask.');
    if (!title) return;
    this.subtasks.update((list) => list.map((s) => (s.id === id ? { ...s, title } : s)));
    this.editingSubtask.set(null);
  }

  // ─── FORM ACTIONS ─────────────────────────────────────────

  onSave(): void {
    if (!this.isFormValid()) return;
    const { title, description, dueDate, priority, category, assigneeIds } = this.form.value;
    const draft: TaskDraft = {
      title: title!,
      description: description ?? '',
      dueDate: dueDate!,
      // Editing keeps the task's current column; only a brand-new task uses initialStatus.
      status: this.task()?.status ?? this.initialStatus(),
      priority: (priority as TaskPriority) ?? 'medium',
      category: category as TaskCategory,
      subtasks: this.subtasks(),
      files: this.files(),
      assigneeIds: assigneeIds ?? [],
    };
    this.save.emit(draft);
  }

  onClear(): void {
    this.form.reset({ priority: 'medium', assigneeIds: [] });
    this.subtasks.set([]);
    this.files.set([]);
    this.subtaskInput.set('');
    this.searchQuery.set('');
  }

  onCancel(): void {
    this.cancelled.emit();
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  /** Rejects past due dates, except the task's own original date so editing other fields doesn't block saving. */
  private minDateValidator(): ValidatorFn {
    return (control: AbstractControl) => {
      if (!control.value) return null;
      if (this.originalDueDate && control.value === this.originalDueDate) return null;
      return control.value < this.today() ? { minDate: true } : null;
    };
  }

  /** Serializes form + subtasks + files into a comparable string, used by {@link hasChanges}. */
  private buildSnapshot(
    formValue: typeof this.form.value,
    subtasks: Subtask[],
    files: TaskFile[],
  ): string {
    return JSON.stringify({
      title: formValue.title ?? '',
      description: formValue.description ?? '',
      dueDate: formValue.dueDate ?? '',
      priority: formValue.priority ?? 'medium',
      category: formValue.category ?? '',
      assigneeIds: [...(formValue.assigneeIds ?? [])].sort(),
      subtasks: subtasks.map((s) => ({ id: s.id, title: s.title, done: s.done })),
      // name+size+type, not id/data: id is a fresh UUID on every re-upload
      // (would falsely flag "changed" for a removed-then-re-added identical
      // file) and data is a potentially large Base64 string this computed
      // would otherwise re-stringify on every keystroke.
      files: files.map((f) => `${f.name}|${f.size}|${f.type}`).sort(),
    });
  }

  /** Prefills title/description/dueDate/priority/category from the task being edited. */
  private prefillFormFields(task: Task): void {
    this.form.patchValue({
      title: task.title,
      description: task.description,
      dueDate: task.dueDate ?? '',
      priority: task.priority,
      category: task.category,
    });
  }

  /** Prefills the picked assignees from the task. */
  private prefillAssignedContacts(task: Task): void {
    const ids = task.assignees.map((contact) => contact.id);
    this.form.patchValue({ assigneeIds: ids });
  }
}
