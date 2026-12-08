/**
 * Content script entry point (v2.0.0 — Direction A: GitHub Primer Seamless)
 * Injected on GitHub repository pages with zero extra permissions.
 */

import type { PlasmoContentScript } from 'plasmo';
import { COMMIT_HASH } from '@/lib/config';
import {
  extractBranchNameFromDom,
  hasGitHubRepoDomSignals,
  parseGitHubFileUrl,
  parseGitHubUrl,
} from '@/lib/detectGithub';
import { loadPreferencesV2, updatePreferencesV2 } from '@/lib/storage';
import { observeGitHubTheme, resolveGitHubTheme } from '@/lib/theme';
import { resolveToolsForContext } from '@/lib/toolStateManager';
import type {
  FileContext,
  PageContextResponse,
  RepositoryContext,
  ResolvedTheme,
  UserPreferencesV2,
} from '@/lib/types';
import { LauncherPopover } from '@/ui/LauncherPopover';
import { RepoTrigger } from '@/ui/RepoTrigger';
import { log, warn } from '@/utils/logger';

export const config: PlasmoContentScript = {
  matches: ['https://github.com/*/*'],
  run_at: 'document_end',
};

let trigger: RepoTrigger | null = null;
let popover: LauncherPopover | null = null;
let currentPreferences: UserPreferencesV2 | null = null;
let currentRepoContext: RepositoryContext | null = null;
let currentFileContext: FileContext | null = null;
let currentContextKey = '';
let currentTheme: ResolvedTheme = 'dark';
let stopThemeObserver: (() => void) | null = null;
let urlPollTimer: ReturnType<typeof setInterval> | null = null;

function buildContextKey(repo: RepositoryContext | null, file: FileContext | null): string {
  if (!repo) return '';
  if (file) {
    return `${repo.owner}/${repo.repo}|${file.ref}|${file.filePath}`;
  }
  return `${repo.owner}/${repo.repo}||`;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function requestOpenOptionsPage(): void {
  try {
    chrome.runtime.sendMessage({ type: 'GS_OPEN_OPTIONS' }, () => {
      // Consume runtime.lastError silently if background worker is reloading
      void chrome.runtime.lastError;
    });
  } catch (err) {
    warn('Failed to request opening options page:', err);
  }
}

function buildPopoverData() {
  if (!currentRepoContext || !currentPreferences) return null;
  const tools = resolveToolsForContext(currentPreferences, currentRepoContext, currentFileContext);
  const branchOrRef = currentFileContext?.ref ?? extractBranchNameFromDom();

  return {
    repoContext: currentRepoContext,
    fileContext: currentFileContext,
    branchOrRef,
    theme: currentTheme,
    openInNewTab: currentPreferences.openInNewTab,
    tools,
  };
}

function closePopover(restoreFocus = false): void {
  if (!popover || !trigger) return;
  if (popover.isOpen()) {
    popover.hide();
    trigger.setExpanded(false);
    if (restoreFocus) {
      trigger.focus();
    }
  }
}

async function openPopover(): Promise<void> {
  if (!trigger || !popover) return;
  const anchorRect = trigger.getAnchorRect();
  if (!anchorRect) return;

  const { preferences } = await loadPreferencesV2();
  currentPreferences = preferences;
  currentTheme = resolveGitHubTheme(preferences.themeMode);
  trigger.setTheme(currentTheme);

  const data = buildPopoverData();
  if (!data) return;

  popover.show(data, anchorRect, trigger.getActivePlacement(), trigger.getHostElement());
  trigger.setExpanded(true);
}

function togglePopover(): void {
  if (!popover) return;
  if (popover.isOpen()) {
    closePopover(true);
  } else {
    void openPopover();
  }
}

function refreshOpenPopover(): void {
  if (!popover || !popover.isOpen()) return;
  const data = buildPopoverData();
  if (data) {
    popover.update(data);
  }
}

async function syncPageContext(forceRemount = false): Promise<void> {
  const fileContext = parseGitHubFileUrl();
  const repoContext = fileContext
    ? { owner: fileContext.owner, repo: fileContext.repo, currentUrl: fileContext.currentUrl }
    : parseGitHubUrl();

  // Require both valid repo URL and authoritative GitHub repository DOM marker
  const hasDomMarker = Boolean(repoContext) && hasGitHubRepoDomSignals();

  if (!repoContext || !hasDomMarker) {
    if (currentContextKey !== '' || trigger) {
      log('Non-repository page detected, cleaning up launcher');
      cleanupUi();
    }
    currentRepoContext = null;
    currentFileContext = null;
    currentContextKey = '';
    return;
  }

  const nextKey = buildContextKey(repoContext, fileContext);
  const contextUnchanged =
    !forceRemount && nextKey === currentContextKey && Boolean(trigger?.isMounted());

  currentRepoContext = repoContext;
  currentFileContext = fileContext;

  // Avoid needless destroy/rebuild flicker on anchor/hash/pagination changes
  if (contextUnchanged) {
    refreshOpenPopover();
    return;
  }

  const isSameRepo =
    Boolean(trigger?.isMounted()) &&
    !forceRemount &&
    currentContextKey.startsWith(`${repoContext.owner}/${repoContext.repo}|`);

  currentContextKey = nextKey;

  if (!currentPreferences) {
    const { preferences } = await loadPreferencesV2();
    currentPreferences = preferences;
  }

  currentTheme = resolveGitHubTheme(currentPreferences.themeMode);

  if (isSameRepo && trigger?.isMounted()) {
    // Same repo (e.g., repo root -> .ipynb blob): keep trigger mounted with zero flicker
    trigger.setTheme(currentTheme);
    refreshOpenPopover();
    return;
  }

  // Fresh mount for new repository or placement change
  cleanupUi();

  trigger = new RepoTrigger();
  popover = new LauncherPopover();

  trigger.onToggle(() => {
    togglePopover();
  });

  popover.setCallbacks({
    onClose: () => closePopover(true),
    onToggleNewTab: async (openInNewTab) => {
      try {
        currentPreferences = await updatePreferencesV2({ openInNewTab });
        refreshOpenPopover();
      } catch (err) {
        warn('Failed to update openInNewTab:', err);
      }
    },
    onOpenOptions: () => requestOpenOptionsPage(),
    onCustomToolAdded: async () => {
      const { preferences } = await loadPreferencesV2();
      currentPreferences = preferences;
      refreshOpenPopover();
    },
  });

  const activePlacement = await trigger.mount(currentPreferences.triggerPlacement, currentTheme);
  log(`Launcher mounted (${activePlacement}) for ${repoContext.owner}/${repoContext.repo}`);
}

function handleWindowResize(): void {
  if (!trigger) return;
  void trigger.handleViewportResize().then(() => {
    if (popover?.isOpen() && trigger) {
      const rect = trigger.getAnchorRect();
      if (rect) {
        popover.reposition(rect, trigger.getActivePlacement());
      }
    }
  });
}

function handleGlobalKeyDown(e: KeyboardEvent): void {
  // Alt+G shortcut toggles launcher popover on repo pages (ignored inside form inputs)
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'g') {
    if (isEditableElement(e.target) || isEditableElement(document.activeElement)) {
      return;
    }
    if (currentRepoContext && trigger?.isMounted()) {
      e.preventDefault();
      e.stopPropagation();
      togglePopover();
    }
  }
}

async function handleStorageChange(
  _changes: { [key: string]: chrome.storage.StorageChange },
  areaName: string
): Promise<void> {
  if (areaName !== 'sync') return;

  const prevPlacement = currentPreferences?.triggerPlacement;
  const { preferences } = await loadPreferencesV2();
  currentPreferences = preferences;

  const nextTheme = resolveGitHubTheme(preferences.themeMode);
  currentTheme = nextTheme;

  if (trigger?.isMounted()) {
    trigger.setTheme(nextTheme);
    if (prevPlacement && prevPlacement !== preferences.triggerPlacement) {
      closePopover(false);
      await trigger.mount(preferences.triggerPlacement, nextTheme);
    }
  }

  refreshOpenPopover();
}

function handleRuntimeMessage(
  message: unknown,
  _sender: chrome.runtime.MessageSender,
  sendResponse: (response: PageContextResponse) => void
): boolean {
  if (
    !message ||
    typeof message !== 'object' ||
    (message as { type?: string }).type !== 'GS_GET_CONTEXT'
  ) {
    return false;
  }

  void (async () => {
    const { preferences } = await loadPreferencesV2();
    currentPreferences = preferences;

    const fileContext = parseGitHubFileUrl();
    const parsedRepo = fileContext
      ? { owner: fileContext.owner, repo: fileContext.repo, currentUrl: fileContext.currentUrl }
      : parseGitHubUrl();
    const isRepo = Boolean(parsedRepo) && hasGitHubRepoDomSignals();

    const repoContext = isRepo ? parsedRepo : null;
    const validFileContext = isRepo ? fileContext : null;
    const resolvedTheme = resolveGitHubTheme(preferences.themeMode);
    const toolStates = repoContext
      ? resolveToolsForContext(preferences, repoContext, validFileContext)
      : [];

    sendResponse({
      repoContext,
      fileContext: validFileContext,
      branchOrRef: validFileContext?.ref ?? (isRepo ? extractBranchNameFromDom() : null),
      resolvedTheme,
      toolStates,
    });
  })();

  return true;
}

function cleanupUi(): void {
  if (popover) {
    popover.hide();
    popover = null;
  }
  if (trigger) {
    trigger.unmount();
    trigger = null;
  }
}

function cleanupAll(): void {
  cleanupUi();
  stopThemeObserver?.();
  stopThemeObserver = null;
  if (urlPollTimer) {
    clearInterval(urlPollTimer);
    urlPollTimer = null;
  }
}

(async function main() {
  log(`GitHub Switcher v2 loaded@${COMMIT_HASH}`);

  try {
    const { preferences } = await loadPreferencesV2();
    currentPreferences = preferences;

    await syncPageContext(true);

    // Live GitHub theme observer
    stopThemeObserver = observeGitHubTheme(
      (nextTheme) => {
        currentTheme = nextTheme;
        trigger?.setTheme(nextTheme);
        refreshOpenPopover();
      },
      () => currentPreferences?.themeMode ?? 'match-github'
    );

    // GitHub Turbo SPA + browser history + lightweight URL change check
    const onNavigate = () => {
      void syncPageContext(false);
    };
    window.addEventListener('popstate', onNavigate);
    document.addEventListener('turbo:load', onNavigate);
    document.addEventListener('turbo:render', onNavigate);

    let lastHref = window.location.href;
    urlPollTimer = setInterval(() => {
      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
        void syncPageContext(false);
      }
    }, 600);

    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('keydown', handleGlobalKeyDown);
    chrome.storage.onChanged.addListener(handleStorageChange);
    chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    window.addEventListener('beforeunload', cleanupAll);
  } catch (error) {
    warn('Failed to initialize GitHub Switcher:', error);
  }
})();
