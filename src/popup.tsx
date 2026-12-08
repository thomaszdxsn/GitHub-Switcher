/**
 * Chrome Toolbar Popup Entry Point (340px)
 * - Zero-permission active tab detection via chrome.tabs.query + chrome.tabs.sendMessage
 * - Bounded deadlines so Popup never hangs blank when a sender fails to respond (P2-01)
 * - Live bidirectional chrome.storage.onChanged subscription (P1-05)
 * - Explicit error banner without swallowing Promise or Chrome API failures (P2-01)
 */

import { loadPreferencesV2, updatePreferencesV2 } from './lib/storage';
import { prefersDarkSystemTheme } from './lib/theme';
import { resolveToolsForContext } from './lib/toolStateManager';
import type { PageContextResponse, ResolvedTheme, UserPreferencesV2 } from './lib/types';
import { mountPopupView } from './popup/popupView';
import './popup/styles/popup.css';

const CONTEXT_QUERY_TIMEOUT_MS = 600;

let activeTabId: number | null = null;
let currentPreferences: UserPreferencesV2 | null = null;
let currentContext: PageContextResponse | null = null;
let currentError: string | null = null;
let rootEl: HTMLElement | null = null;
let stateSyncVersion = 0;

function resolveFallbackTheme(prefs: UserPreferencesV2): ResolvedTheme {
  if (prefs.themeMode === 'dark') return 'dark';
  if (prefs.themeMode === 'light') return 'light';
  return prefersDarkSystemTheme() ? 'dark' : 'light';
}

export function queryActiveTabId(timeoutMs = CONTEXT_QUERY_TIMEOUT_MS): Promise<number | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: number | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const lastError = chrome.runtime.lastError;
        if (lastError || !tabs || tabs.length === 0) {
          finish(null);
          return;
        }
        finish(tabs[0].id ?? null);
      });
    } catch {
      finish(null);
    }
  });
}

export function requestTabContext(
  tabId: number,
  timeoutMs = CONTEXT_QUERY_TIMEOUT_MS
): Promise<PageContextResponse | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: PageContextResponse | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      chrome.tabs.sendMessage(tabId, { type: 'GS_GET_CONTEXT' }, (response) => {
        // Always consume runtime.lastError even on late callbacks after timeout
        const lastError = chrome.runtime.lastError;
        if (lastError || !response) {
          finish(null);
          return;
        }
        finish(response as PageContextResponse);
      });
    } catch {
      finish(null);
    }
  });
}

function openTabSafe(url: string, openInNewTab: boolean, tabId: number | null): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      if (openInNewTab || tabId === null) {
        chrome.tabs.create({ url }, () => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve();
        });
      } else {
        chrome.tabs.update(tabId, { url }, () => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve();
        });
      }
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Failed to navigate tab.'));
    }
  });
}

async function openOptions(focusCustomForm = false): Promise<void> {
  currentError = null;
  try {
    if (focusCustomForm) {
      const url = chrome.runtime.getURL('options.html#add-custom');
      await openTabSafe(url, true, null);
      window.close();
      return;
    }

    await new Promise<void>((resolve, reject) => {
      chrome.runtime.openOptionsPage(() => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
    window.close();
  } catch (err) {
    currentError = err instanceof Error ? err.message : 'Unable to open Settings.';
    renderCurrentState();
  }
}

async function launchToolUrl(url: string): Promise<void> {
  currentError = null;
  const openInNewTab = currentPreferences?.openInNewTab ?? true;
  try {
    await openTabSafe(url, openInNewTab, activeTabId);
    window.close();
  } catch (err) {
    currentError = err instanceof Error ? err.message : 'Unable to launch tool URL.';
    renderCurrentState();
  }
}

function recomputeContextTools(prefs: UserPreferencesV2): void {
  if (!currentContext?.repoContext) return;
  currentContext = {
    ...currentContext,
    toolStates: resolveToolsForContext(
      prefs,
      currentContext.repoContext,
      currentContext.fileContext
    ),
  };
}

function renderCurrentState(): void {
  if (!rootEl || !currentPreferences) return;

  const theme =
    currentContext?.repoContext && currentPreferences.themeMode === 'match-github'
      ? currentContext.resolvedTheme
      : resolveFallbackTheme(currentPreferences);

  mountPopupView(
    rootEl,
    {
      preferences: currentPreferences,
      context: currentContext,
      theme,
      errorMessage: currentError,
    },
    {
      onLaunchTool: (url) => {
        void launchToolUrl(url);
      },
      onToggleNewTab: async (openInNewTab) => {
        currentError = null;
        try {
          currentPreferences = await updatePreferencesV2({ openInNewTab });
          renderCurrentState();
        } catch (err) {
          currentError = err instanceof Error ? err.message : 'Failed to save tab preference.';
          const { preferences } = await loadPreferencesV2();
          currentPreferences = preferences;
          recomputeContextTools(preferences);
          renderCurrentState();
        }
      },
      onOpenOptions: (focusCustomForm) => {
        void openOptions(focusCustomForm);
      },
      onOpenGitHub: async () => {
        currentError = null;
        try {
          await openTabSafe('https://github.com', true, null);
          window.close();
        } catch (err) {
          currentError = err instanceof Error ? err.message : 'Unable to open github.com.';
          renderCurrentState();
        }
      },
    }
  );
}

const handleStorageChange = (
  _changes: { [key: string]: chrome.storage.StorageChange },
  areaName: string
): void => {
  if (areaName !== 'sync') return;
  const syncVer = ++stateSyncVersion;
  void (async () => {
    const { preferences } = await loadPreferencesV2();
    if (syncVer !== stateSyncVersion) return;
    currentPreferences = preferences;

    // When switching back to 'match-github', re-query the active tab so we never reuse
    // an outdated explicit theme cached when the Popup initially opened (R2-P2-01)
    if (preferences.themeMode === 'match-github') {
      const targetTabId = activeTabId ?? (await queryActiveTabId());
      if (syncVer !== stateSyncVersion) return;
      if (targetTabId !== null) {
        activeTabId = targetTabId;
        const freshCtx = await requestTabContext(targetTabId);
        if (syncVer !== stateSyncVersion) return;
        if (freshCtx) {
          currentContext = freshCtx;
        }
      }
    }

    recomputeContextTools(preferences);
    renderCurrentState();
  })();
};

export async function initPopup(): Promise<void> {
  document.title = 'GitHub Switcher';
  rootEl = document.getElementById('__github-switcher-popup-root');
  if (!rootEl) {
    rootEl = document.createElement('div');
    rootEl.id = '__github-switcher-popup-root';
    document.body.innerHTML = '';
    document.body.appendChild(rootEl);
  }

  const { preferences } = await loadPreferencesV2();
  currentPreferences = preferences;

  // Render immediately so Popup is never stuck blank while querying active tab (P2-01)
  renderCurrentState();

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged?.addListener) {
    chrome.storage.onChanged.addListener(handleStorageChange);
    window.addEventListener(
      'beforeunload',
      () => {
        chrome.storage.onChanged.removeListener(handleStorageChange);
      },
      { once: true }
    );
  }

  activeTabId = await queryActiveTabId();
  if (activeTabId !== null) {
    const response = await requestTabContext(activeTabId);
    if (response) {
      currentContext = response;
      if (currentPreferences) {
        recomputeContextTools(currentPreferences);
      }
      renderCurrentState();
    }
  }
}

if (typeof document !== 'undefined' && !/jsdom/i.test(navigator?.userAgent || '')) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      void initPopup();
    });
  } else {
    void initPopup();
  }
}

export default function PopupPage() {
  return null;
}
