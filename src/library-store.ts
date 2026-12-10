import type { SavedDocument } from './library.ts';

type Save = (documents: SavedDocument[]) => void;

/**
 * Owns the library array identity, debounced saves and mutate-or-rollback.
 * The array instance never changes; callers keep one reference.
 */
export class LibraryStore {
  readonly documents: SavedDocument[];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending: (() => void) | undefined;
  private save: Save;
  private onSaveError?: () => void;

  constructor(documents: SavedDocument[], save: Save, onSaveError?: () => void) {
    this.documents = documents;
    this.save = save;
    this.onSaveError = onSaveError;
  }

  setAll(next: SavedDocument[]): void {
    this.documents.splice(0, this.documents.length, ...next);
  }

  add(entry: SavedDocument): boolean {
    if (this.documents.includes(entry)) return false;
    this.documents.push(entry);
    return true;
  }

  remove(entry: SavedDocument): void {
    const index = this.documents.indexOf(entry);
    if (index >= 0) this.documents.splice(index, 1);
  }

  includes(entry: SavedDocument): boolean {
    return this.documents.includes(entry);
  }

  flush(): boolean {
    this.cancelScheduled();
    try {
      this.save(this.documents);
      return true;
    } catch (error) {
      console.error(error);
      this.onSaveError?.();
      return false;
    }
  }

  schedule(delayMs = 250, beforeSave?: () => void): void {
    this.cancelScheduled();
    this.pending = beforeSave;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const pending = this.pending;
      this.pending = undefined;
      if (pending) pending();
      else this.flush();
    }, delayMs);
  }

  cancelScheduled(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = undefined;
  }

  /** Applies a mutation and saves; rolls back via `rollback` when the save fails. */
  update(mutate: () => void, rollback: () => void): boolean {
    mutate();
    if (this.flush()) return true;
    rollback();
    return false;
  }
}
