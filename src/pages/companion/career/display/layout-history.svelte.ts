const MAX_STEPS = 60;

/** Undo and redo for a draft, kept as JSON so a later edit cannot change an earlier step. */
export class LayoutHistory {
  #steps = $state.raw<string[]>([]);
  #index = $state(-1);

  readonly canUndo = $derived(this.#index > 0);
  readonly canRedo = $derived(this.#index < this.#steps.length - 1);

  start(step: string) {
    this.#steps = [step];
    this.#index = 0;
  }

  changed(current: string) {
    return this.canUndo || this.#steps[this.#index] !== current;
  }

  record(step: string) {
    if (this.#steps[this.#index] === step) return;

    const kept = this.#steps.slice(0, this.#index + 1);
    this.#steps = [...kept, step].slice(-MAX_STEPS);
    this.#index = this.#steps.length - 1;
  }

  /** `current` counts as a step first, so a change that was not recorded yet can be undone. */
  undo(current: string): string | undefined {
    this.record(current);
    if (!this.canUndo) return;

    this.#index -= 1;
    return this.#steps[this.#index];
  }

  redo(): string | undefined {
    if (!this.canRedo) return;

    this.#index += 1;
    return this.#steps[this.#index];
  }
}
