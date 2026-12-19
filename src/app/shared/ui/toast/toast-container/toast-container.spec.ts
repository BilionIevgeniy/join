import { TestBed } from '@angular/core/testing';
import { render, screen, within } from '@testing-library/angular/zoneless';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from '../toast.service';
import { ToastContainer } from './toast-container';

describe('ToastContainer', () => {
  beforeEach(() => {
    // Angular renders through a timer as well, so the time has to go on by itself.
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function renderWith(...messages: string[]) {
    const { fixture } = await render(ToastContainer);
    for (const message of messages) TestBed.inject(ToastService).error(message);
    await fixture.whenStable();
    return fixture;
  }

  it('has its live region before the first toast, so a screen reader reads that one too', async () => {
    await renderWith();

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('puts each toast into the live region, the newest first', async () => {
    await renderWith('First', 'Second');

    const messages = within(screen.getByRole('status')).getAllByText(/First|Second/);
    expect(messages.map((message) => message.textContent)).toEqual(['Second', 'First']);
  });

  it('closes the toast whose button is clicked', async () => {
    const fixture = await renderWith('First', 'Second');
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });

    await user.click(screen.getAllByRole('button', { name: 'close' })[0]);
    await fixture.whenStable();

    expect(screen.queryByText('Second')).not.toBeInTheDocument();
    expect(screen.getByText('First')).toBeInTheDocument();
  });

  it('closes a toast by itself after three seconds', async () => {
    const fixture = await renderWith('First');

    // With a margin: the time also goes on by itself.
    vi.advanceTimersByTime(2500);
    await fixture.whenStable();
    expect(screen.getByText('First')).toBeInTheDocument();

    vi.advanceTimersByTime(500);
    await fixture.whenStable();

    expect(screen.queryByText('First')).not.toBeInTheDocument();
  });
});
