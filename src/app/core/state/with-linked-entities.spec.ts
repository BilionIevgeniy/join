import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { patchState, signalStore } from '@ngrx/signals';
import { removeEntity, setEntity, updateEntity } from '@ngrx/signals/entities';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withLinkedEntities } from './with-linked-entities';

interface Item {
  id: string;
  text: string;
}

describe('withLinkedEntities', () => {
  const key = signal<string | null>(null);
  const load = vi.fn<(signal: AbortSignal) => Promise<Item[]>>();
  const onLoadError = vi.fn();
  const ItemsStore = signalStore(
    { protectedState: false },
    withLinkedEntities({ key, load, toEntities: (items: Item[]) => items, onLoadError }),
  );
  const first = { id: 'a', text: 'first' };
  const second = { id: 'b', text: 'second' };

  beforeEach(() => {
    vi.resetAllMocks();
    key.set('anna');
    load.mockResolvedValue([first, second]);
    TestBed.configureTestingModule({ providers: [ItemsStore] });
  });

  async function settled(): Promise<void> {
    TestBed.inject(ItemsStore);
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }

  it('loads the entities of the key', async () => {
    const store = TestBed.inject(ItemsStore);
    expect(store.isLoading()).toBe(true);
    await settled();

    expect(store.entities()).toEqual([first, second]);
    expect(store.isLoading()).toBe(false);
  });

  it('loads nothing without a key', async () => {
    key.set(null);
    const store = TestBed.inject(ItemsStore);
    await settled();

    expect(load).not.toHaveBeenCalled();
    expect(store.entities()).toEqual([]);
    expect(store.isLoading()).toBe(false);
  });

  it('is changed by the entity updaters of NgRx', async () => {
    const store = TestBed.inject(ItemsStore);
    await settled();

    patchState(store, updateEntity({ id: 'a', changes: { text: 'changed' } }), removeEntity('b'));
    patchState(store, setEntity({ id: 'c', text: 'third' } as Item));

    expect(store.entities()).toEqual([
      { id: 'a', text: 'changed' },
      { id: 'c', text: 'third' },
    ]);
  });

  it('is empty at once when the key changes, and cancels the load of the old one', async () => {
    const store = TestBed.inject(ItemsStore);
    await settled();
    load.mockReturnValue(new Promise(() => undefined));
    key.set('ben');
    expect(store.entities()).toEqual([]);
    await settled();
    const signalOfBen = load.mock.calls[1][0];

    key.set(null);
    await settled();

    expect(signalOfBen.aborted).toBe(true);
    expect(store.entities()).toEqual([]);
  });

  it('keeps local changes while a reload runs, and shows its result', async () => {
    const store = TestBed.inject(ItemsStore);
    await settled();
    patchState(store, removeEntity('b'));
    let answer!: (items: Item[]) => void;
    load.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    store.reload();
    await settled();
    expect(store.isLoading()).toBe(true);
    expect(store.entities()).toEqual([first]);

    answer([second]);
    await settled();
    expect(store.entities()).toEqual([second]);
  });

  describe('when a load fails', () => {
    it('is empty, names the error and does not throw', async () => {
      load.mockRejectedValue(new Error('offline'));
      const store = TestBed.inject(ItemsStore);
      await settled();

      expect(store.entities()).toEqual([]);
      expect(store.loadError()).toEqual(new Error('offline'));
      expect(onLoadError).toHaveBeenCalledTimes(1);
    });

    // Nobody reads the list before the reload: a user on the contacts page has not seen the tasks.
    it('keeps the list that a failed reload could not replace', async () => {
      const store = TestBed.inject(ItemsStore);
      await settled();
      load.mockRejectedValue(new Error('offline'));
      store.reload();
      await settled();

      expect(store.entities()).toEqual([first, second]);
    });

    it('shows nothing of the old key when the load of the new one fails', async () => {
      const store = TestBed.inject(ItemsStore);
      await settled();
      expect(store.entities()).toHaveLength(2);
      load.mockRejectedValue(new Error('offline'));
      key.set('ben');
      await settled();

      expect(store.entities()).toEqual([]);
    });

    it('does not report the load of a user who has left', async () => {
      let fail!: (err: unknown) => void;
      load.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
      TestBed.inject(ItemsStore);
      await settled();

      key.set('ben');
      fail(new Error('aborted'));
      await settled();

      expect(onLoadError).not.toHaveBeenCalled();
    });
  });
});
