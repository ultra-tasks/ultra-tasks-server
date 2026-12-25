import { afterEach, describe, expect, it, vi } from 'vitest';
import { EncryptedSyncStorage } from '../src/sync-storage';
import { canonical, randomKey } from '../src/encoding';
import { seal, type Envelope } from '../src/vault';
import type { SyncState } from '../src/sync-types';

const identity = { serverId: 'server', accountId: 'account' };
const aad = canonical({ ...identity, purpose: 'native-sync-state-v2' });
const transient = (): DOMException =>
  new DOMException('Failed to read large IndexedDB value', 'UnknownError');

// A fresh read request on every attempt, with no fake storage writes or clears.
// Crypto is real AES-GCM, including its authenticated failure behavior.
const mockReads = (responses: (Envelope | DOMException | undefined)[]) => {
  let index = 0;
  const close = vi.fn();
  const get = vi.fn(() => {
    const value = responses[Math.min(index++, responses.length - 1)];
    const req: Partial<IDBRequest> = {};
    queueMicrotask(() => {
      if (value instanceof DOMException) {
        Object.defineProperty(req, 'error', { value });
        req.onerror?.call(req as IDBRequest, new Event('error'));
      } else {
        Object.defineProperty(req, 'result', { value });
        req.onsuccess?.call(req as IDBRequest, new Event('success'));
      }
    });
    return req;
  });
  const open = vi.fn(() => {
    const req: Partial<IDBOpenDBRequest> = {};
    queueMicrotask(() => {
      Object.defineProperty(req, 'result', {
        value: {
          transaction: () => ({ objectStore: () => ({ get }) }),
          close,
        },
      });
      req.onsuccess?.call(req as IDBOpenDBRequest, new Event('success'));
    });
    return req;
  });
  vi.stubGlobal('indexedDB', { open });
  return { get, open, close };
};

describe('encrypted native outbox large value reads', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reopens the database and returns the exact authenticated state after the transient read failure', async () => {
    const key = randomKey();
    const state = {
      v: 2,
      device: { id: 'device' },
      scopes: { personal: { uncertain: { mutationId: 'saved-attempt' } } },
      pins: {},
      migrations: {},
    } as unknown as SyncState;
    const envelope = await seal(key, JSON.stringify(state), aad);
    const reads = mockReads([transient(), envelope]);
    expect(await new EncryptedSyncStorage(key, identity).load()).toEqual(state);
    expect(reads.get).toHaveBeenCalledTimes(2);
    expect(reads.open).toHaveBeenCalledTimes(2);
    expect(reads.close).toHaveBeenCalledTimes(2);
  });

  it('never treats a failed read followed by a missing row as a new account', async () => {
    const reads = mockReads([transient(), undefined]);
    await expect(new EncryptedSyncStorage(randomKey(), identity).load()).rejects.toThrow(
      'Failed to read large IndexedDB value',
    );
    expect(reads.get).toHaveBeenCalledTimes(4);
  });

  it('propagates irrecoverable and authentication errors without retrying', async () => {
    const failed = mockReads([
      new DOMException('Data lost due to missing file', 'NotReadableError'),
    ]);
    await expect(new EncryptedSyncStorage(randomKey(), identity).load()).rejects.toThrow(
      'Data lost',
    );
    expect(failed.get).toHaveBeenCalledTimes(1);
    const envelope = await seal(randomKey(), '{"v":2}', aad);
    const wrongKey = mockReads([envelope]);
    await expect(
      new EncryptedSyncStorage(randomKey(), identity).load(),
    ).rejects.toThrow();
    expect(wrongKey.get).toHaveBeenCalledTimes(1);
  });

  it('returns null only for a clean absent row', async () => {
    const reads = mockReads([undefined]);
    expect(await new EncryptedSyncStorage(randomKey(), identity).load()).toBeNull();
    expect(reads.get).toHaveBeenCalledTimes(1);
  });
});
