import { Component, computed, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModalService } from './modal.service';

@Component({ selector: 'app-first-dialog', template: 'first' })
class FirstDialog {}

@Component({ selector: 'app-second-dialog', template: 'second' })
class SecondDialog {}

@Component({
  selector: 'app-form-dialog',
  template: `<button (click)="saved.emit(name())">
    {{ name() }}{{ isSaving() ? ' (saving)' : '' }}
  </button>`,
})
class FormDialog {
  name = input('');
  isSaving = input(false);
  saved = output<string>();
}

describe('ModalService', () => {
  let modal: ModalService;

  beforeEach(() => {
    vi.useFakeTimers();
    modal = TestBed.inject(ModalService);
    modal.open(FirstDialog);
  });

  afterEach(() => {
    modal.dismiss();
    vi.useRealTimers();
  });

  it('dismisses the dialog at once and unlocks the page', () => {
    expect(document.body.style.overflow).toBe('hidden');

    modal.dismiss();

    expect(modal.isOpen()).toBe(false);
    expect(modal.hostElement()).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('gives the focus back to the button that opened the first of two dialogs', () => {
    modal.dismiss();
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();

    modal.open(FirstDialog);
    button.blur();
    modal.open(SecondDialog);
    modal.dismiss();

    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it('keeps a dialog that opens while the previous one is still closing', () => {
    modal.close();
    modal.open(SecondDialog);
    vi.runAllTimers();

    expect(modal.isOpen()).toBe(true);
    expect(modal.hostElement()?.textContent).toBe('second');
  });

  it('tells whether a dialog is still the one on screen', () => {
    const first = modal.open(FirstDialog);
    expect(first.isOpen()).toBe(true);

    const second = modal.open(SecondDialog);
    expect(first.isOpen()).toBe(false);

    void second.close();
    expect(second.isOpen()).toBe(false);
  });

  it('lets a late answer close only the dialog it belongs to', () => {
    const first = modal.open(FirstDialog);
    const second = modal.open(SecondDialog);

    first.close();
    vi.runAllTimers();
    expect(modal.hostElement()?.textContent).toBe('second');

    second.close();
    vi.runAllTimers();
    expect(modal.isOpen()).toBe(false);
  });

  describe('a dialog with inputs and outputs', () => {
    /** Renders the dialog and gives its button. */
    function button(): HTMLButtonElement {
      TestBed.tick();
      return modal.hostElement()!.querySelector('button')!;
    }

    it('gets its inputs and reports its outputs', () => {
      const saved = vi.fn();
      modal.open(FormDialog, { inputs: { name: 'Plan' }, actions: { saved } });

      button().click();

      expect(saved).toHaveBeenCalledExactlyOnceWith('Plan');
    });

    it('follows a signal while it is open', () => {
      const isSaving = signal(false);
      modal.open(FormDialog, { inputs: { name: 'Plan' }, syncInputs: { isSaving } });
      expect(button().textContent.trim()).toBe('Plan');

      isSaving.set(true);

      expect(button().textContent.trim()).toBe('Plan (saving)');
    });

    it.each([
      [
        'closed',
        () => {
          modal.close();
          vi.runAllTimers();
        },
      ],
      ['replaced by another dialog', () => modal.open(SecondDialog)],
    ])('stops following the signal once it is %s', (_case, leave) => {
      const source = signal(false);
      const read = vi.fn(() => source());
      modal.open(FormDialog, { syncInputs: { isSaving: computed(read) } });
      TestBed.tick();
      leave();
      read.mockClear();

      source.set(true);
      TestBed.tick();

      expect(read).not.toHaveBeenCalled();
    });
  });

  describe('the promise of close', () => {
    it('resolves once the animation has ended, also for a second click', async () => {
      const ref = modal.open(FirstDialog);
      const isOpenWhenClosed = Promise.all([ref.close(), ref.close()]).then(() => modal.isOpen());
      vi.runAllTimers();

      expect(await isOpenWhenClosed).toBe(false);
    });

    // Without this, the code that waits to show a message would wait for ever.
    it.each([
      ['another dialog opens during the animation', () => modal.open(SecondDialog)],
      ['the page goes away during the animation', () => modal.dismiss()],
    ])('resolves when %s', async (_case, interrupt) => {
      const closed = modal.open(FirstDialog).close();
      interrupt();

      await expect(closed).resolves.toBeUndefined();
    });

    it('is resolved already for a dialog that was replaced', async () => {
      const first = modal.open(FirstDialog);
      modal.open(SecondDialog);

      await expect(first.close()).resolves.toBeUndefined();
    });
  });
});
