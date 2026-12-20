import { Component } from '@angular/core';
import { render, screen } from '@testing-library/angular/zoneless';
import { expect, it } from 'vitest';
import { WorkspaceNameForm } from './workspace-name-form';

@Component({
  selector: 'app-two-forms',
  imports: [WorkspaceNameForm],
  template: `
    <app-workspace-name-form submitLabel="Save" name="Team" />
    <app-workspace-name-form submitLabel="Create" />
  `,
})
class TwoForms {}

// The dialog for a new workspace opens over the settings page.
it('keeps the label with its own field when two forms are on the page', async () => {
  await render(TwoForms);
  const fields = screen.getAllByLabelText('Workspace name');

  expect(fields).toHaveLength(2);
  expect(fields[0]).toHaveValue('Team');
  expect(fields[1]).toHaveValue('');
});
