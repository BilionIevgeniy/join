import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { withLoading } from './with-loading';

describe('withLoading', () => {
  it('turns the signal off when the operation fails', async () => {
    const loading = signal(false);
    const failed = withLoading(loading, () => Promise.reject(new Error('offline')));

    expect(loading()).toBe(true);
    await expect(failed).rejects.toThrow('offline');
    expect(loading()).toBe(false);
  });

  it('stays on until the last of two operations has finished', async () => {
    const loading = signal(false);
    let finishSave!: () => void;
    let finishLoad!: () => void;
    const save = withLoading(loading, () => new Promise<void>((done) => (finishSave = done)));
    const load = withLoading(loading, () => new Promise<void>((done) => (finishLoad = done)));

    finishSave();
    await save;
    expect(loading()).toBe(true);

    finishLoad();
    await load;
    expect(loading()).toBe(false);
  });
});
