import type { SyncedTableName } from './schema';

// In-process change notifications. Every write goes through write.ts (and,
// from week 3, the sync pull), which calls notifyChanged after commit.
// useLocalQuery listens so screens re-read the tables they depend on.

export type ChangedTable = SyncedTableName | 'outbox' | 'attachment_files';
type Listener = (tables: ReadonlySet<ChangedTable>) => void;

const listeners = new Set<Listener>();

export function onTablesChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

let batch: Set<ChangedTable> | null = null;

/** Runs several writes with one notification at the end, so screens re-read once instead of once per row. */
export function batchChanges<T>(write: () => T): T {
  if (batch) return write();
  const changed = (batch = new Set<ChangedTable>());
  try {
    return write();
  } finally {
    batch = null;
    if (changed.size > 0) notifyChanged(...changed);
  }
}

export function notifyChanged(...tables: ChangedTable[]) {
  if (batch) {
    for (const table of tables) batch.add(table);
    return;
  }
  const set = new Set(tables);
  listeners.forEach((l) => l(set));
}
