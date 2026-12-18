import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModalService } from './modal.service';

@Component({ selector: 'app-first-dialog', template: 'first' })
class FirstDialog {}

@Component({ selector: 'app-second-dialog', template: 'second' })
class SecondDialog {}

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

  it('keeps a dialog that opens while the previous one is still closing', () => {
    modal.close();
    modal.open(SecondDialog);
    vi.runAllTimers();

    expect(modal.isOpen()).toBe(true);
    expect(modal.hostElement()?.textContent).toBe('second');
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
