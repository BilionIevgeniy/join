import { inputBinding, outputBinding, signal } from '@angular/core';
import { render, screen } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeleteWorkspaceDialog } from './delete-workspace-dialog';

describe('DeleteWorkspaceDialog', () => {
  const isBusy = signal(false);
  const confirmed = vi.fn();
  const cancelled = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    isBusy.set(false);
    await render(DeleteWorkspaceDialog, {
      bindings: [
        inputBinding('name', () => 'Team'),
        inputBinding('text', () => 'All its tasks are deleted.'),
        inputBinding('isBusy', isBusy),
        outputBinding('confirmed', confirmed),
        outputBinding('cancelled', cancelled),
      ],
    });
  });

  it('starts in the field, and says which name it waits for', async () => {
    const field = screen.getByLabelText('Type Team to confirm');
    expect(field).toHaveFocus();
    await userEvent.keyboard('Tea{Enter}');

    expect(field).toHaveAccessibleDescription('This is not the name of the workspace.');
    expect(confirmed).not.toHaveBeenCalled();
    await userEvent.keyboard('m{Enter}');
    expect(confirmed).toHaveBeenCalledOnce();
  });

  it('cannot be confirmed twice or closed while it deletes', async () => {
    await userEvent.keyboard('Team');
    isBusy.set(true);
    await userEvent.keyboard('{Enter}{Escape}');

    expect(confirmed).not.toHaveBeenCalled();
    expect(cancelled).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled();
  });
});
