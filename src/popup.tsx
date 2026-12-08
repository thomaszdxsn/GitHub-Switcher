/**
 * Chrome Toolbar Popup Entry Point (340px)
 * Zero-permission active tab detection via chrome.tabs.query + chrome.tabs.sendMessage.
 */

import { loadPreferencesV2, updatePreferencesV2 } from './lib/storage';
import { prefersDarkSystemTheme } from './lib/theme';
import type { PageContextResponse, ResolvedTheme, UserPreferencesV2 } from './lib/types';
import { mountPopupView } from './popup/popupView';
import './popup/styles/popup.css';

let activeTabId: number | null = null;
let currentPreferences: UserPreferencesV2 | null = null;
let currentContext: PageContextResponse | null = null;
let rootEl: HTMLElement | null = null;

function resolveFallbackTheme(prefs: UserPreferencesV2): ResolvedTheme {
  if (prefs.themeMode === 'dark') return 'dark';
  if (prefs.themeMode === 'light') return 'light';
  return prefersDarkSystemTheme() ? 'dark' : 'light';
}

function queryActiveTabId(): Promise<number | null> {
  return new Promise((resolve) => {
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime.lastError || !tabs || tabs.length === 0) {
          resolve(null);
          return;
        }
        resolve(tabs[0].id ?? null);
      });
    } catch {
      resolve(null);
    }
  });
}

function requestTabContext(tabId: number): Promise<PageContextResponse | null> {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, { type: 'GS_GET_CONTEXT' }, (response) => {
        // Silently swallow connection errors on non-GitHub / chrome:// / new-tab pages
        if (chrome.runtime.lastError || !response) {
          resolve(null);
          return;
        }
        resolve(response as PageContextResponse);
      });
    } catch {
      resolve(null);
    }
  });
}

function openOptions(focusCustomForm = false): void {
  if (focusCustomForm) {
    const url = chrome.runtime.getURL('options.html#add-custom');
    chrome.tabs.create({ url });
    window.close();
    return;
  }

  chrome.runtime.openOptionsPage(() => {
    void chrome.runtime.lastError;
    window.close();
  });
}

function launchToolUrl(url: string): void {
  const openInNewTab = currentPreferences?.openInNewTab ?? true;
  if (openInNewTab || activeTabId === null) {
    chrome.tabs.create({ url });
  } else {
    chrome.tabs.update(activeTabId, { url });
  }
  window.close();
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
    },
    {
      onLaunchTool: launchToolUrl,
      onToggleNewTab: async (openInNewTab) => {
        currentPreferences = await updatePreferencesV2({ openInNewTab });
        renderCurrentState();
      },
      onOpenOptions: openOptions,
      onOpenGitHub: () => {
        chrome.tabs.create({ url: 'https://github.com' });
        window.close();
      },
    }
  );
}

async function initPopup(): Promise<void> {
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

  activeTabId = await queryActiveTabId();
  if (activeTabId !== null) {
    currentContext = await requestTabContext(activeTabId);
  }

  renderCurrentState();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    void initPopup();
  });
} else {
  void initPopup();
}

export default function PopupPage() {
  return null;
}
