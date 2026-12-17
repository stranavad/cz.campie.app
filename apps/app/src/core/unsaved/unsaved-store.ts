export interface UnsavedEntry {
  readonly id: string;
  readonly label?: string;
  readonly saveLabel?: string;
  readonly isDirty: boolean;
  readonly isSaving: boolean;
  readonly canSave: boolean;
  readonly hideBar: boolean;
  readonly onSave: () => void | Promise<unknown>;
  readonly onDiscard?: () => void;
}

type Listener = () => void;

function metadataEqual(a: UnsavedEntry | undefined, b: UnsavedEntry): boolean {
  if (a === undefined) {
    return false;
  }

  return (
    a.label === b.label &&
    a.saveLabel === b.saveLabel &&
    a.isDirty === b.isDirty &&
    a.isSaving === b.isSaving &&
    a.canSave === b.canSave &&
    a.hideBar === b.hideBar &&
    (a.onDiscard !== undefined) === (b.onDiscard !== undefined)
  );
}

// External store backing UnsavedProvider so registering or updating a form only re-renders UnsavedDock
// when visible dirty/saving state changes, never the whole page tree.
export class UnsavedStore {
  private readonly entries = new Map<string, UnsavedEntry>();
  private readonly listeners = new Set<Listener>();
  private snapshot: readonly UnsavedEntry[] = [];

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  upsert(entry: UnsavedEntry) {
    const previous = this.entries.get(entry.id);
    this.entries.set(entry.id, entry);

    if (!metadataEqual(previous, entry)) {
      this.emit();
    }
  }

  remove(id: string) {
    const previous = this.entries.get(id);

    if (previous === undefined) {
      return;
    }

    this.entries.delete(id);

    if (previous.isDirty) {
      this.emit();
    }
  }

  private emit() {
    this.snapshot = [...this.entries.values()];

    for (const listener of this.listeners) {
      listener();
    }
  }
}
