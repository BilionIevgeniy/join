import {
  ApplicationRef,
  ComponentRef,
  EffectRef,
  EnvironmentInjector,
  InputSignal,
  Injectable,
  Signal,
  Type,
  createComponent,
  effect,
  inject,
  runInInjectionContext,
  signal,
} from '@angular/core';

const CLOSE_ANIMATION_MS = 300;

/**
 * Extracts only @input() signal keys from a component class and maps them to their value types.
 *
 * How it works:
 *   1. `keyof T`              — all property names of the component class
 *   2. `as ... ? K : never`   — keep only keys whose value is InputSignal<...> (i.e. @input() fields)
 *   3. `InputSignal<infer V>` — extract the inner type V from InputSignal<V>
 *   4. `Partial<{...}>`       — make all inputs optional
 *
 * Example: `mode = input<'add'|'edit'>()` → ModalInputs has `mode?: 'add'|'edit'`
 */
type ModalInputs<T> = Partial<{
  [K in keyof T as T[K] extends InputSignal<unknown> ? K : never]: T[K] extends InputSignal<infer V>
    ? V
    : never;
}>;

/**
 * Same as ModalInputs but each value is a Signal<V> instead of V.
 * Pass these to keep the input in sync reactively while the modal is open.
 * The service creates an internal effect that calls ref.setInput(key, signal()) on every change.
 *
 * Example: `syncInputs: { isLoading: this.tasksStore.isLoading }` — the signal itself, not its value.
 */
type ModalSignalInputs<T> = Partial<{
  [K in keyof T as T[K] extends InputSignal<unknown> ? K : never]: T[K] extends InputSignal<infer V>
    ? Signal<V>
    : never;
}>;

/**
 * Maps each @output() field to a typed callback.
 * Filters to only keys whose value has a .subscribe() method (i.e. output() fields).
 *
 * Example: `save = output<TaskDraft>()` → ModalActions has `save?: (value: TaskDraft) => void`
 */
type ModalActions<T> = Partial<{
  [
    K in keyof T as T[K] extends { subscribe(cb: (...args: never[]) => void): unknown } ? K : never
  ]: T[K] extends { subscribe(cb: (v: infer V) => void): unknown } ? (value: V) => void : never;
}>;

/**
 * Configuration object passed to ModalService.open().
 *
 * @example
 * const modal = this.modalService.open(TaskForm, {
 *   inputs:      { initialStatus: status, isModal: true },
 *   syncInputs:  { isLoading: this.tasksStore.isLoading },   // pass the Signal, not its value
 *   actions: {
 *     save:   (draft)  => this.saveTask(draft),
 *     cancelled: ()  => modal.close(),
 *   },
 * });
 */
interface ModalConfig<T> {
  /** One-time static inputs set at open time. */
  inputs?: ModalInputs<T>;
  /**
   * Reactive signals kept in sync while the modal is open.
   * Pass the signal reference (e.g. `this.service.isLoading`), not its current value.
   * The service creates an effect that pushes updates automatically and destroys it on close.
   */
  syncInputs?: ModalSignalInputs<T>;
  /** Handlers for the component's @output() events, subscribed at open time. */
  actions?: ModalActions<T>;
}

/** One opened modal; closing it does nothing once another one has replaced it. */
export interface ModalRef {
  /** False once the user has closed it, or another modal has replaced it. */
  isOpen(): boolean;
  /**
   * @returns A promise that resolves once the modal has left the screen, however that happens:
   * after the animation, replaced by another modal, or dismissed with the page.
   */
  close(): Promise<void>;
}

/**
 * ModalService — the single source of truth for the app-wide modal.
 *
 * Only one modal can be open at a time. Opening a new one destroys the previous.
 *
 * --- HOW TO USE ---
 *
 * Open a modal with typed inputs, reactive sync, and output handlers — all in one call:
 *
 *   const modal = this.modalService.open(MyComponent, {
 *     inputs:     { mode: 'add' },
 *     syncInputs: { isLoading: this.service.isLoading },
 *     actions:    { save: (data) => this.save(data), cancelled: () => modal.close() },
 *   });
 *
 * Close from anywhere:
 *   this.modalService.close();
 *
 * --- HOW IT WORKS INTERNALLY ---
 *
 * open() creates the component outside of any template using createComponent(),
 * stores its DOM node in the `hostElement` signal, and returns a handle to close it.
 * The Modal shell (app-modal in main-layout) watches `hostElement` and appends the node
 * into its #host container, making it visible.
 *
 * syncInputs creates an effect via runInInjectionContext so it can run outside a constructor.
 * That effect is destroyed when the modal closes or a new one opens.
 *
 * close() triggers the CSS close animation (isClosing = true), waits CLOSE_ANIMATION_MS,
 * then destroys the component and resets all state.
 */
@Injectable({ providedIn: 'root' })
export class ModalService {
  // ─── DEPENDENCIES ───────────────────────────────────────────

  /**
   * ApplicationRef — a handle to the running Angular app.
   * Needed to register dynamically created components for change detection.
   */
  private appRef = inject(ApplicationRef);

  /**
   * EnvironmentInjector — the root DI context.
   * Passed to createComponent() and runInInjectionContext() so dynamic code
   * can inject services and create effects outside of a component constructor.
   */
  private envInjector = inject(EnvironmentInjector);

  // ─── STATE ────────────────────────────────────────────────

  private componentRef: ComponentRef<unknown> | null = null;

  /** Resolves the promise of the current modal's {@link ModalRef.close}. */
  private resolveClosed: (() => void) | null = null;

  /** What had the focus before the first dialog opened; it gets it back. */
  private trigger: Element | null = null;

  /** Runs while the close animation plays. */
  private closeTimer: ReturnType<typeof setTimeout> | undefined;

  /** Ref to the reactive sync effect — destroyed on close or when a new modal opens. */
  private syncEffectRef: EffectRef | null = null;

  /** True while the modal is visible (including during close animation). */
  isOpen = signal(false);

  /** True during the close animation (300ms). Drives the CSS --closing modifier. */
  isClosing = signal(false);

  /**
   * The raw DOM node of the dynamically created component (e.g. <app-task-form>).
   * The Modal shell watches this signal and appends/removes the node from the page.
   */
  hostElement = signal<HTMLElement | null>(null);

  // ─── PUBLIC API ───────────────────────────────────────────

  /**
   * Creates a component dynamically, wires inputs/syncInputs/actions, and makes it visible.
   *
   * @param component - The Angular component class to render inside the modal.
   * @param config    - Inputs, reactive sync inputs, and output handlers.
   * @returns A handle that closes this modal only: after a request, use it instead of
   * {@link close}, or a late answer closes a modal the user has opened since.
   */
  open<T>(component: Type<T>, config: ModalConfig<T> = {}): ModalRef {
    // A dialog that replaces another one goes back to where the first was opened.
    if (!this.isOpen()) this.trigger = document.activeElement;
    this.destroyCurrent();

    const {
      inputs = {} as ModalInputs<T>,
      syncInputs = {} as ModalSignalInputs<T>,
      actions = {} as ModalActions<T>,
    } = config;

    // Create the component in memory — no template or HTML tag needed.
    const ref = createComponent(component, { environmentInjector: this.envInjector });
    this.applyInputs(ref, inputs);
    this.subscribeActions(ref, actions);

    // Register the component with Angular so it participates in change detection.
    this.appRef.attachView(ref.hostView);

    const closed = new Promise<void>((resolve) => (this.resolveClosed = resolve));
    this.componentRef = ref;
    this.hostElement.set(ref.location.nativeElement);
    this.isClosing.set(false);
    this.isOpen.set(true);
    this.lockScroll();

    this.setupSyncEffect(ref, syncInputs);
    return {
      isOpen: () => this.componentRef === ref && !this.isClosing(),
      close: () => {
        if (this.componentRef === ref) this.close();
        return closed;
      },
    };
  }

  /**
   * Starts the close animation, then destroys the component after it completes.
   * Safe to call multiple times — ignored if already closing or already closed.
   */
  close(): void {
    if (!this.isOpen() || this.isClosing()) return;
    this.isClosing.set(true);

    this.closeTimer = setTimeout(() => this.dismiss(), CLOSE_ANIMATION_MS);
  }

  /**
   * Removes the modal at once, without the animation. MainLayout calls it when it is destroyed:
   * this service outlives the shell that shows the modal, so the page would stay locked behind
   * an invisible dialog.
   */
  dismiss(): void {
    this.destroyCurrent();
    this.isOpen.set(false);
    this.isClosing.set(false);
    this.unlockScroll();
    this.restoreFocus();
  }

  // ─── PRIVATE ──────────────────────────────────────────────

  /** Sets one-time static inputs — same as `[myInput]="value"` in a template. */
  private applyInputs<T>(ref: ComponentRef<T>, inputs: ModalInputs<T>): void {
    for (const key in inputs) {
      ref.setInput(key, inputs[key as keyof ModalInputs<T>]);
    }
  }

  /** Subscribes to @output() events — same as `(myOutput)="handler($event)"` in a template. */
  private subscribeActions<T>(ref: ComponentRef<T>, actions: ModalActions<T>): void {
    for (const key in actions) {
      const output = (
        ref.instance as Record<string, { subscribe(cb: (v: unknown) => void): unknown }>
      )[key];
      output?.subscribe((actions as Record<string, (v: unknown) => void>)[key]);
    }
  }

  /**
   * If any syncInputs were provided, creates a reactive effect that keeps them in sync.
   * runInInjectionContext lets us call effect() outside of a component constructor.
   */
  private setupSyncEffect<T>(ref: ComponentRef<T>, syncInputs: ModalSignalInputs<T>): void {
    if (Object.keys(syncInputs as object).length === 0) return;
    this.syncEffectRef = runInInjectionContext(this.envInjector, () =>
      effect(() => {
        if (!this.isOpen()) {
          this.syncEffectRef?.destroy();
          return;
        }
        for (const key in syncInputs) {
          const sig = (syncInputs as Record<string, Signal<unknown>>)[key];
          ref.setInput(key, sig());
        }
      }),
    );
  }

  /** Destroys the current component, its sync effect, and clears all references. */
  private destroyCurrent(): void {
    clearTimeout(this.closeTimer);
    this.syncEffectRef?.destroy();
    this.syncEffectRef = null;
    this.componentRef?.destroy();
    this.componentRef = null;
    this.hostElement.set(null);
    this.resolveClosed?.();
    this.resolveClosed = null;
  }

  /** Without it a keyboard user starts again at the top of the page. */
  private restoreFocus(): void {
    const isLost = !document.activeElement || document.activeElement === document.body;
    if (isLost && this.trigger instanceof HTMLElement) this.trigger.focus();
    this.trigger = null;
  }

  private lockScroll(): void {
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    document.body.style.paddingRight = `${scrollbarWidth}px`;
  }

  private unlockScroll(): void {
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
  }
}
