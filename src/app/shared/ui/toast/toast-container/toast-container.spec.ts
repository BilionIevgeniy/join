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

    await user.click(screen.getAllByRole('button', { name: 'Close message' })[0]);
    await fixture.whenStable();

    expect(screen.queryByText('Second')).not.toBeInTheDocument();
    expect(screen.getByText('First')).toBeInTheDocument();
  });

  it.each([
    ['success', 4000],
    ['error', 10_000],
  ] as const)('closes a %s toast by itself after %d milliseconds', async (type, duration) => {
    const { fixture } = await render(ToastContainer);
    TestBed.inject(ToastService)[type]('Message');
    await fixture.whenStable();

    // With a margin: the time also goes on by itself.
    vi.advanceTimersByTime(duration - 500);
    await fixture.whenStable();
    expect(screen.getByText('Message')).toBeInTheDocument();

    vi.advanceTimersByTime(500);
    await fixture.whenStable();
    expect(screen.queryByText('Message')).not.toBeInTheDocument();
  });

  it('stays as long as the pointer is on it', async () => {
    const fixture = await renderWith('Long text');
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    await user.hover(screen.getByText('Long text'));
    vi.advanceTimersByTime(60_000);
    await fixture.whenStable();
    expect(screen.getByText('Long text')).toBeInTheDocument();

    await user.unhover(screen.getByText('Long text'));
    vi.advanceTimersByTime(10_000);
    await fixture.whenStable();
    expect(screen.queryByText('Long text')).not.toBeInTheDocument();
  });
});
