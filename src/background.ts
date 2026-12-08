/**
 * Minimal MV3 background service worker.
 * Handles opening the Options page on behalf of content scripts
 * (chrome.runtime.openOptionsPage is unavailable in content scripts).
 * Requires zero additional manifest permissions.
 */

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (
    message &&
    typeof message === 'object' &&
    (message as { type?: string }).type === 'GS_OPEN_OPTIONS'
  ) {
    chrome.runtime
      .openOptionsPage()
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  return false;
});
