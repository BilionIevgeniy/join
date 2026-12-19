import { inputBinding, outputBinding, signal } from '@angular/core';
import { render, screen } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './confirm-dialog';

describe('ConfirmDialog', () => {
  const isBusy = signal(false);
  const confirmed = vi.fn();
  const cancelled = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    isBusy.set(false);
    await render(ConfirmDialog, {
      bindings: [
        inputBinding('heading', () => 'Remove Ben?'),
        inputBinding('text', () => 'They lose access at once.'),
        inputBinding('confirmLabel', () => 'Remove'),
        inputBinding('isBusy', isBusy),
        outputBinding('confirmed', confirmed),
        outputBinding('cancelled', cancelled),
      ],
    });
  });

  it('starts on Cancel, so Enter does no harm', async () => {
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    expect(cancelled).toHaveBeenCalledOnce();
    expect(confirmed).not.toHaveBeenCalled();
  });

  it('confirms with the button that names the action', async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(confirmed).toHaveBeenCalledOnce();
  });

  it('closes with Escape, but not once the action runs', async () => {
    await userEvent.keyboard('{Escape}');
    expect(cancelled).toHaveBeenCalledOnce();

    isBusy.set(true);
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled());
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
    screen.getByRole('heading').dispatchEvent(escape);
    expect(cancelled).toHaveBeenCalledOnce();
  });
});
