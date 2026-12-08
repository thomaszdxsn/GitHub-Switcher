/**
 * MV3 Background Service Worker
 * - Owns the single serialized Promise mutex for all chrome.storage.sync mutations
 *   (prevents lost updates across concurrent Options tabs, Popup, and Quick-Add).
 * - Deduplicates idempotent retry messages via bounded mutationId cache.
 * - Handles opening the Options page on behalf of content scripts.
 * - Requires zero additional manifest permissions.
 */

import {
  runSerializedStorageMutationLocally,
  type StorageMutation,
  type StorageMutationResult,
} from '@/lib/storage';

const MAX_IDEMPOTENCY_ENTRIES = 128;
const recentMutations = new Map<string, Promise<StorageMutationResult>>();

function executeIdempotentMutation(
  mutation: StorageMutation,
  mutationId?: string
): Promise<StorageMutationResult> {
  if (mutationId && recentMutations.has(mutationId)) {
    const existing = recentMutations.get(mutationId);
    if (existing) {
      return existing;
    }
  }

  const promise = runSerializedStorageMutationLocally(mutation, mutationId);

  if (mutationId) {
    recentMutations.set(mutationId, promise);
    if (recentMutations.size > MAX_IDEMPOTENCY_ENTRIES) {
      const oldestKey = recentMutations.keys().next().value;
      if (oldestKey) {
        recentMutations.delete(oldestKey);
      }
    }
    // Remove rejected or precondition-conflicted entries from in-memory cache
    void promise
      .then((res) => {
        if (res.meta?.conflict) {
          recentMutations.delete(mutationId);
        }
      })
      .catch(() => {
        recentMutations.delete(mutationId);
      });
  }

  return promise;
}

export function clearBackgroundMutationCacheForTests(): void {
  recentMutations.clear();
}

export function handleBackgroundMessage(
  message: unknown,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void
): boolean {
  if (!message || typeof message !== 'object') {
    return false;
  }

  const msg = message as {
    type?: string;
    mutationId?: string;
    mutation?: StorageMutation;
  };

  if (msg.type === 'GS_OPEN_OPTIONS') {
    chrome.runtime
      .openOptionsPage()
      .then(() => sendResponse({ ok: true }))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to open options page.',
        })
      );
    return true;
  }

  if (msg.type === 'GS_STORAGE_MUTATE' && msg.mutation) {
    executeIdempotentMutation(msg.mutation, msg.mutationId)
      .then((result) => {
        if (result.meta?.conflict) {
          sendResponse({
            ok: false,
            conflict: true,
            error:
              'Tool order was changed in another window. Refreshed with the latest saved order.',
            preferences: result.preferences,
            meta: result.meta,
          });
          return;
        }
        sendResponse({
          ok: true,
          preferences: result.preferences,
          meta: result.meta,
        });
      })
      .catch((err) => {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to persist preferences.',
        });
      });
    return true;
  }

  return false;
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage?.addListener) {
  chrome.runtime.onMessage.addListener(handleBackgroundMessage);
}
