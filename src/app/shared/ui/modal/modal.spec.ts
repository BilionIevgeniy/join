import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { Modal } from './modal';

describe('Modal', () => {
  let fixture: ComponentFixture<Modal>;

  function dialog(text: string): HTMLElement {
    const element = document.createElement('section');
    element.textContent = text;
    return element;
  }

  async function show(hostElement: HTMLElement | null): Promise<string> {
    fixture.componentRef.setInput('isOpen', hostElement !== null);
    fixture.componentRef.setInput('hostElement', hostElement);
    await fixture.whenStable();
    return fixture.nativeElement.textContent.trim();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(Modal);
    fixture.componentRef.setInput('isClosing', false);
  });

  it('shows the dialog in the panel that opens with it, and the one that replaces it', async () => {
    expect(await show(dialog('first'))).toBe('first');
    expect(await show(dialog('second'))).toBe('second');
  });

  it('shows a dialog again after the modal was closed', async () => {
    await show(dialog('first'));
    expect(await show(null)).toBe('');
    expect(await show(dialog('second'))).toBe('second');
  });
});
