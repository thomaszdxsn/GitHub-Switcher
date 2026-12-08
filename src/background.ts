/**
 * MV3 Background Service Worker
 * - Owns the single serialized Promise mutex for all chrome.storage.sync mutations
 *   (prevents lost updates across concurrent Options tabs, Popup, and Quick-Add).
 * - Handles opening the Options page on behalf of content scripts.
 * - Requires zero additional manifest permissions.
 */

import { runSerializedStorageMutationLocally, type StorageMutation } from '@/lib/storage';

export interface BackgroundMessageHandlerResult {
  handled: boolean;
}

export function handleBackgroundMessage(
  message: unknown,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void
): boolean {
  if (!message || typeof message !== 'object') {
    return false;
  }

  const msg = message as { type?: string; mutation?: StorageMutation };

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
    runSerializedStorageMutationLocally(msg.mutation)
      .then((result) => {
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
