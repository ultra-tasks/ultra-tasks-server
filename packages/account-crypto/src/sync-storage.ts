import { canonical } from './encoding';
import { open, seal, type Envelope, type VaultContext } from './vault';
import type { StateStorage, SyncState } from './sync-types';

/** One encrypted atomic document per server/account. IndexedDB commits before resolving. */
export class EncryptedSyncStorage implements StateStorage {
  constructor(
    private readonly key: string,
    private readonly context: VaultContext,
    private readonly databaseName = 'ultra-native-sync-v2',
  ) {}

  private async db(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('accounts');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }

  private identity(): string {
    return canonical({ ...this.context, purpose: 'native-sync-state-v2' });
  }

  private async readEnvelope(): Promise<Envelope | undefined> {
    const db = await this.db();
    try {
      return await new Promise<Envelope | undefined>((resolve, reject) => {
        const request = db
          .transaction('accounts')
          .objectStore('accounts')
          .get(this.identity());
        request.onsuccess = () => resolve(request.result as Envelope | undefined);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }

  async load(): Promise<SyncState | null> {
    let envelope: Envelope | undefined;
    let firstReadError: unknown;
    // Chromium wraps large values as blobs. The renderer can report a transient
    // internal read failure after a page restart. Retry a fresh connection and
    // transaction; never delete, replace or reset state on an unreadable value.
    for (const delay of [0, 100, 500, 1500]) {
      if (delay) await new Promise<void>((resolve) => setTimeout(resolve, delay));
      try {
        envelope = await this.readEnvelope();
        // An absent row after a failed read is not proof that no outbox exists.
        if (!envelope && firstReadError) throw firstReadError;
        break;
      } catch (error) {
        if (
          !(error instanceof DOMException) ||
          (error.name !== 'UnknownError' && error.name !== 'DataError') ||
          error.message !== 'Failed to read large IndexedDB value'
        )
          throw error;
        firstReadError ??= error;
      }
    }
    if (!envelope) {
      if (firstReadError) throw firstReadError;
      return null;
    }
    const state = JSON.parse(
      await open(this.key, envelope, this.identity()),
    ) as SyncState;
    if (state.v !== 2) throw new Error('Unsupported native sync state');
    return state;
  }

  async save(state: SyncState): Promise<void> {
    const envelope = await seal(this.key, JSON.stringify(state), this.identity());
    const db = await this.db();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('accounts', 'readwrite');
        tx.objectStore('accounts').put(envelope, this.identity());
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Sync storage aborted'));
      });
    } finally {
      db.close();
    }
  }
  async clear(): Promise<void> {
    const db = await this.db();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('accounts', 'readwrite');
        tx.objectStore('accounts').delete(this.identity());
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Sync storage aborted'));
      });
    } finally {
      db.close();
    }
  }
}
