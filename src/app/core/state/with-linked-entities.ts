import { computed, linkedSignal, resource, Signal, untracked } from '@angular/core';
import {
  signalStoreFeature,
  withComputed,
  withLinkedState,
  withMethods,
  withProps,
} from '@ngrx/signals';
import { EntityId, EntityMap } from '@ngrx/signals/entities';

export interface LinkedEntitiesConfig<Entity, Loaded> {
  /** Whose list this is. `null` loads nothing and empties the store; a new key loads again. */
  key: Signal<string | null>;
  load: (signal: AbortSignal) => Promise<Loaded>;
  /** The entities of a load, as the store shall show them. Signals read here are not tracked. */
  toEntities: (loaded: Loaded) => readonly Entity[];
  /** Called for a failed load, but not for one that a new key has cancelled. */
  onLoadError: (err: unknown) => void;
}

/**
 * Entities loaded by a `resource()` and changed locally in between (ADR 0010). The state has the
 * shape of NgRx's `withEntities`, so its updaters work on it, but it is linked to the resource:
 * a load replaces it and a new key empties it, without an effect that copies signals.
 *
 * The state depends on the key and the loaded value and on nothing else. Any other signal would
 * throw the local changes away when it changes: join other stores in a `withComputed` after this.
 */
export function withLinkedEntities<Entity extends { id: string }, Loaded>(
  config: LinkedEntitiesConfig<Entity, Loaded>,
) {
  return signalStoreFeature(
    withProps(() => ({ _resource: keyedResource(config) })),
    withLinkedState(({ _resource }) => {
      // `value()` throws after a failed load, so `hasValue()` comes first. The equality keeps a
      // change of the status alone (a reload that starts) from replacing the local changes.
      const source = computed(
        () => ({ key: config.key(), value: _resource.hasValue() ? _resource.value() : undefined }),
        { equal: (a, b) => a.key === b.key && a.value === b.value },
      );
      const loaded = computed(() => {
        const { key, value } = source();
        const list = value === undefined ? null : untracked(() => config.toEntities(value));
        return { key, list };
      });
      return {
        entityMap: linkedToList<Entity, EntityMap<Entity>>(loaded, {}, (list) =>
          Object.fromEntries(list.map((entity) => [entity.id, entity])),
        ),
        ids: linkedToList<Entity, EntityId[]>(loaded, [], (list) => list.map(({ id }) => id)),
      };
    }),
    withComputed(({ entityMap, ids, _resource }) => ({
      entities: (): Entity[] => {
        const map = entityMap() as EntityMap<Entity>;
        return (ids() as EntityId[]).map((id) => map[id]);
      },
      isLoading: () => _resource.isLoading(),
      loadError: () => _resource.error(),
    })),
    withMethods(({ _resource, entityMap, ids }) => ({
      /** Loads the list again and keeps showing it meanwhile; does nothing during a load. */
      reload(): void {
        // A linked signal takes a load only when it is read. If nobody has read this list yet,
        // a reload that fails would leave nothing to keep.
        untracked(() => [entityMap(), ids()]);
        _resource.reload();
      },
    })),
  );
}

function keyedResource<Entity, Loaded>(config: LinkedEntitiesConfig<Entity, Loaded>) {
  return resource({
    params: () => config.key() ?? undefined,
    loader: async ({ params: key, abortSignal }) => {
      try {
        return await config.load(abortSignal);
      } catch (err) {
        if (!abortSignal.aborted && config.key() === key) config.onLoadError(err);
        throw err;
      }
    },
  });
}

/** Follows the loaded list. Without one it keeps what it had, unless that belongs to another key. */
function linkedToList<Entity, Value>(
  loaded: Signal<{ key: string | null; list: readonly Entity[] | null }>,
  empty: Value,
  toValue: (list: readonly Entity[]) => Value,
) {
  return linkedSignal<{ key: string | null; list: readonly Entity[] | null }, Value>({
    source: loaded,
    computation: ({ key, list }, previous) => {
      if (list) return toValue(list);
      return previous && previous.source.key === key ? previous.value : empty;
    },
  });
}
