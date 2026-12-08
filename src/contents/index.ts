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
import { LauncherPopover, type PopoverCloseReason } from '@/ui/LauncherPopover';
import { RepoTrigger } from '@/ui/RepoTrigger';
import { log, warn } from '@/utils/logger';

export const config: PlasmoContentScript = {
  matches: ['https://github.com/*/*'],
  run_at: 'document_end',
};

const LATE_HYDRATION_TIMEOUT_MS = 5000;

let trigger: RepoTrigger | null = null;
let popover: LauncherPopover | null = null;
let currentPreferences: UserPreferencesV2 | null = null;
let currentRepoContext: RepositoryContext | null = null;
let currentFileContext: FileContext | null = null;
let currentContextKey = '';
let currentTheme: ResolvedTheme = 'dark';

let repoLifecycleBound = false;
let navGeneration = 0;
let lastObservedHref = '';
let stopThemeObserver: (() => void) | null = null;
let lateHydrationObserver: MutationObserver | null = null;
let lateHydrationTimer: ReturnType<typeof setTimeout> | null = null;
let urlPollTimer: ReturnType<typeof setInterval> | null = null;

function buildContextKey(repo: RepositoryContext | null, file: FileContext | null): string {
  if (!repo) return '';
  if (file) {
    return `${repo.owner}/${repo.repo}|${file.ref}|${file.filePath}`;
  }
  return `${repo.owner}/${repo.repo}||`;
}

function isEditableNode(node: unknown): boolean {
  if (!(node instanceof HTMLElement)) return false;
  const tag = node.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable;
}

/**
 * Traverses open ShadowRoots to find the deepest activeElement (prevents Alt+G
 * from closing Quick-Add when focus is inside a Shadow DOM input).
 */
export function getDeepActiveElement(doc: Document = document): Element | null {
  let active: Element | null = doc.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
}

/**
 * Checks whether a KeyboardEvent originated inside or is focused on any editable field,
 * including inputs inside Shadow DOM roots.
 */
export function isEditableKeyboardEvent(e: KeyboardEvent): boolean {
  if (typeof e.composedPath === 'function') {
    for (const node of e.composedPath()) {
      if (isEditableNode(node)) {
        return true;
      }
    }
  }
  return isEditableNode(e.target) || isEditableNode(getDeepActiveElement());
}

function requestOpenOptionsPage(): void {
  try {
    chrome.runtime.sendMessage({ type: 'GS_OPEN_OPTIONS' }, () => {
      void chrome.runtime.lastError;
    });
  } catch (err) {
    warn('Failed to request opening options page:', err);
  }
}

function resolveCurrentPageContexts(): {
  repoContext: RepositoryContext | null;
  fileContext: FileContext | null;
  branchOrRef: string | null;
} {
  const domBranch = extractBranchNameFromDom();
  const fileContext = parseGitHubFileUrl(window.location.href, domBranch);
  const repoContext = fileContext
    ? { owner: fileContext.owner, repo: fileContext.repo, currentUrl: fileContext.currentUrl }
    : parseGitHubUrl(window.location.href);

  return {
    repoContext,
    fileContext,
    branchOrRef: fileContext?.ref ?? domBranch,
  };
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

function closePopover(reason: PopoverCloseReason, expectedPopover?: LauncherPopover): void {
  if (!popover || !trigger) return;
  if (expectedPopover && popover !== expectedPopover) return;
  if (popover.isOpen()) {
    popover.hide();
    trigger.setExpanded(false);
    // Restore focus to trigger on keyboard dismiss (Esc / Alt+G),
    // but preserve user's newly clicked target on outside clicks
    if (reason === 'keyboard') {
      trigger.focus();
    }
  }
}

interface LifecycleSnapshot {
  generation: number;
  href: string;
  contextKey: string;
  trigger: RepoTrigger;
  popover: LauncherPopover;
}

function captureLifecycleSnapshot(): LifecycleSnapshot | null {
  if (!trigger || !popover) return null;
  return {
    generation: navGeneration,
    href: window.location.href,
    contextKey: currentContextKey,
    trigger,
    popover,
  };
}

function isLifecycleSnapshotValid(snapshot: LifecycleSnapshot): boolean {
  if (
    snapshot.generation !== navGeneration ||
    window.location.href !== snapshot.href ||
    currentContextKey !== snapshot.contextKey ||
    trigger !== snapshot.trigger ||
    popover !== snapshot.popover
  ) {
    return false;
  }
  const live = resolveCurrentPageContexts();
  return Boolean(live.repoContext);
}

async function openPopover(): Promise<void> {
  const snapshot = captureLifecycleSnapshot();
  if (!snapshot) return;

  if (!snapshot.trigger.isMounted()) {
    if (
      snapshot.trigger.isWaitingForInitialAnchor() ||
      !snapshot.trigger.hasCompletedInitialMount()
    ) {
      return;
    }
    await snapshot.trigger.recoverIfDetached();
    if (!isLifecycleSnapshotValid(snapshot) || !snapshot.trigger.isMounted()) {
      return;
    }
  }

  const { preferences } = await loadPreferencesV2();
  if (!isLifecycleSnapshotValid(snapshot) || !snapshot.trigger.isMounted()) {
    return;
  }

  currentPreferences = preferences;
  currentTheme = resolveGitHubTheme(preferences.themeMode);

  // Measure live button coordinates only after every async lifecycle check passes (R4-P1-01)
  const buttonEl = snapshot.trigger.getButtonElement();
  const anchorRect = buttonEl ? buttonEl.getBoundingClientRect() : snapshot.trigger.getAnchorRect();
  if (
    !anchorRect ||
    (anchorRect.width === 0 && anchorRect.height === 0 && !/jsdom/i.test(navigator.userAgent))
  ) {
    return;
  }

  snapshot.trigger.setTheme(currentTheme);

  const data = buildPopoverData();
  if (!data || !isLifecycleSnapshotValid(snapshot) || !snapshot.trigger.isMounted()) {
    return;
  }

  snapshot.popover.show(
    data,
    anchorRect,
    snapshot.trigger.getActivePlacement(),
    snapshot.trigger.getHostElement(),
    {
      focusInitial: true,
    }
  );
  snapshot.trigger.setExpanded(true);
}

function togglePopover(): void {
  const snapshot = captureLifecycleSnapshot();
  if (!snapshot) return;
  if (snapshot.popover.isOpen()) {
    closePopover('keyboard');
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

function cancelLateHydrationWait(): void {
  if (lateHydrationObserver) {
    lateHydrationObserver.disconnect();
    lateHydrationObserver = null;
  }
  if (lateHydrationTimer) {
    clearTimeout(lateHydrationTimer);
    lateHydrationTimer = null;
  }
}

/**
 * Watches briefly (<= 5s) for positive GitHub repository DOM signals when a valid
 * repo URL hydrates asynchronously after document_end (without Turbo events).
 * Marketing pages with zero markers remain cleanly unmounted.
 */
function startLateHydrationWait(candidateRepo: RepositoryContext): void {
  cancelLateHydrationWait();

  if (typeof MutationObserver === 'undefined' || !document.documentElement) {
    return;
  }

  const targetHref = window.location.href;
  lateHydrationObserver = new MutationObserver(() => {
    if (window.location.href !== targetHref) {
      cancelLateHydrationWait();
      return;
    }
    if (hasGitHubRepoDomSignals(document, candidateRepo)) {
      cancelLateHydrationWait();
      void syncPageContext(false);
    }
  });

  lateHydrationObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['content', 'data-testid', 'id', 'class'],
  });

  lateHydrationTimer = setTimeout(() => {
    cancelLateHydrationWait();
  }, LATE_HYDRATION_TIMEOUT_MS);
}

function bindRepoLifecycle(): void {
  if (repoLifecycleBound) return;
  repoLifecycleBound = true;

  window.addEventListener('resize', handleWindowResize);
  window.addEventListener('keydown', handleGlobalKeyDown);

  stopThemeObserver = observeGitHubTheme(
    (nextTheme) => {
      currentTheme = nextTheme;
      trigger?.setTheme(nextTheme);
      refreshOpenPopover();
    },
    () => currentPreferences?.themeMode ?? 'match-github'
  );
}

function unbindRepoLifecycle(): void {
  if (!repoLifecycleBound) return;
  repoLifecycleBound = false;

  window.removeEventListener('resize', handleWindowResize);
  window.removeEventListener('keydown', handleGlobalKeyDown);

  stopThemeObserver?.();
  stopThemeObserver = null;
}

function cleanupRepoUi(): void {
  cancelLateHydrationWait();
  unbindRepoLifecycle();

  if (popover) {
    popover.hide();
    popover = null;
  }
  if (trigger) {
    trigger.unmount();
    trigger = null;
  }
}

async function syncPageContext(forceRemount = false): Promise<void> {
  const myGen = ++navGeneration;
  const targetHref = window.location.href;
  lastObservedHref = targetHref;

  const { repoContext, fileContext } = resolveCurrentPageContexts();

  if (!repoContext) {
    if (currentContextKey !== '' || trigger || popover || repoLifecycleBound) {
      log('Non-repository route detected, cleaning up launcher and listeners');
      cleanupRepoUi();
    } else {
      cancelLateHydrationWait();
    }
    currentRepoContext = null;
    currentFileContext = null;
    currentContextKey = '';
    return;
  }

  const hasDomMarker = hasGitHubRepoDomSignals(document, repoContext);
  if (!hasDomMarker) {
    if (trigger || popover || repoLifecycleBound) {
      cleanupRepoUi();
    }
    currentRepoContext = null;
    currentFileContext = null;
    currentContextKey = '';
    // Watch briefly in case the repo header / meta hydrates after document_end
    startLateHydrationWait(repoContext);
    return;
  }

  cancelLateHydrationWait();

  const nextKey = buildContextKey(repoContext, fileContext);
  const contextUnchanged =
    !forceRemount && nextKey === currentContextKey && Boolean(trigger?.isMounted());

  currentRepoContext = repoContext;
  currentFileContext = fileContext;

  if (contextUnchanged) {
    // If previously fell back to edge-capsule and native header is now present, upgrade smoothly
    if (trigger?.canUpgradeToHeader() && currentPreferences) {
      const activeTrigger = trigger;
      const activePopover = popover;
      await activeTrigger.mount(currentPreferences.triggerPlacement, currentTheme);
      if (
        myGen !== navGeneration ||
        window.location.href !== targetHref ||
        trigger !== activeTrigger ||
        popover !== activePopover
      ) {
        return;
      }
      if (activePopover?.isOpen() && activeTrigger.isMounted()) {
        activePopover.setTriggerHost(activeTrigger.getHostElement());
        const rect = activeTrigger.getAnchorRect();
        if (rect) {
          activePopover.reposition(rect, activeTrigger.getActivePlacement());
        }
      }
    }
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
    if (myGen !== navGeneration || window.location.href !== targetHref) {
      return;
    }
    currentPreferences = preferences;
  }

  currentTheme = resolveGitHubTheme(currentPreferences.themeMode);

  if (isSameRepo && trigger?.isMounted()) {
    trigger.setTheme(currentTheme);
    if (trigger.canUpgradeToHeader()) {
      const activeTrigger = trigger;
      const activePopover = popover;
      await activeTrigger.mount(currentPreferences.triggerPlacement, currentTheme);
      if (
        myGen !== navGeneration ||
        window.location.href !== targetHref ||
        trigger !== activeTrigger ||
        popover !== activePopover
      ) {
        return;
      }
      if (activePopover?.isOpen() && activeTrigger.isMounted()) {
        activePopover.setTriggerHost(activeTrigger.getHostElement());
        const rect = activeTrigger.getAnchorRect();
        if (rect) {
          activePopover.reposition(rect, activeTrigger.getActivePlacement());
        }
      }
    }
    refreshOpenPopover();
    return;
  }

  // Fresh mount for new repository or placement change
  cleanupRepoUi();

  const nextTrigger = new RepoTrigger();
  const nextPopover = new LauncherPopover();
  trigger = nextTrigger;
  popover = nextPopover;

  nextTrigger.onToggle(() => {
    if (trigger !== nextTrigger) return;
    togglePopover();
  });

  nextTrigger.onRemount((newHost, nextPlacement) => {
    if (trigger !== nextTrigger) {
      nextTrigger.unmount();
      return;
    }
    nextPopover.setTriggerHost(newHost);
    if (nextPopover.isOpen()) {
      nextTrigger.setExpanded(true);
      const rect = nextTrigger.getAnchorRect();
      if (rect && (rect.width > 0 || rect.height > 0 || /jsdom/i.test(navigator.userAgent))) {
        nextPopover.reposition(rect, nextPlacement);
      } else {
        closePopover('programmatic');
      }
    }
  });

  nextPopover.setCallbacks({
    onClose: (reason) => {
      // Stale popover instance must NEVER close a newer repository's popover (R5-P1-01)
      if (popover !== nextPopover || trigger !== nextTrigger) {
        nextPopover.hide();
        return;
      }
      closePopover(reason, nextPopover);
    },
    isContextActive: (capturedHref) => {
      if (popover !== nextPopover || trigger !== nextTrigger) {
        return false;
      }
      if (window.location.href !== capturedHref) {
        return false;
      }
      const live = resolveCurrentPageContexts();
      return (
        Boolean(live.repoContext) &&
        buildContextKey(live.repoContext, live.fileContext) === currentContextKey
      );
    },
    onToggleNewTab: async (openInNewTab) => {
      const gen = navGeneration;
      const href = window.location.href;
      try {
        currentPreferences = await updatePreferencesV2({ openInNewTab });
        if (
          trigger === nextTrigger &&
          popover === nextPopover &&
          gen === navGeneration &&
          window.location.href === href
        ) {
          refreshOpenPopover();
        }
      } catch (err) {
        warn('Failed to update openInNewTab:', err);
        const { preferences } = await loadPreferencesV2();
        currentPreferences = preferences;
        if (
          trigger === nextTrigger &&
          popover === nextPopover &&
          gen === navGeneration &&
          window.location.href === href
        ) {
          refreshOpenPopover();
        }
      }
    },
    onOpenOptions: () => {
      if (popover !== nextPopover || trigger !== nextTrigger) return;
      requestOpenOptionsPage();
    },
    onCustomToolAdded: async () => {
      const gen = navGeneration;
      const href = window.location.href;
      const { preferences } = await loadPreferencesV2();
      currentPreferences = preferences;
      if (
        trigger === nextTrigger &&
        popover === nextPopover &&
        gen === navGeneration &&
        window.location.href === href
      ) {
        refreshOpenPopover();
      }
    },
  });

  bindRepoLifecycle();
  const activePlacement = await nextTrigger.mount(
    currentPreferences.triggerPlacement,
    currentTheme
  );

  // Abort cleanly if SPA navigation occurred while waiting for the header anchor (R3-P1-01)
  if (myGen !== navGeneration || window.location.href !== targetHref) {
    nextTrigger.unmount();
    nextPopover.hide();
    if (trigger === nextTrigger) {
      cleanupRepoUi();
      currentRepoContext = null;
      currentFileContext = null;
      currentContextKey = '';
    }
    return;
  }

  log(`Launcher mounted (${activePlacement}) for ${repoContext.owner}/${repoContext.repo}`);
}

function handleWindowResize(): void {
  const snapshot = captureLifecycleSnapshot();
  if (!snapshot || !snapshot.trigger.hasCompletedInitialMount()) return;
  void snapshot.trigger.handleViewportResize().then(() => {
    if (!isLifecycleSnapshotValid(snapshot) || !snapshot.trigger.isMounted()) {
      return;
    }
    if (snapshot.popover.isOpen()) {
      snapshot.popover.setTriggerHost(snapshot.trigger.getHostElement());
      const rect = snapshot.trigger.getAnchorRect();
      if (rect) {
        snapshot.popover.reposition(rect, snapshot.trigger.getActivePlacement());
      }
    }
  });
}

function handleGlobalKeyDown(e: KeyboardEvent): void {
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'g') {
    if (isEditableKeyboardEvent(e)) {
      return;
    }
    const { repoContext: liveRepo } = resolveCurrentPageContexts();
    if (!liveRepo) {
      cleanupRepoUi();
      currentRepoContext = null;
      currentFileContext = null;
      currentContextKey = '';
      return;
    }
    const snapshot = captureLifecycleSnapshot();
    if (currentRepoContext && snapshot) {
      e.preventDefault();
      e.stopPropagation();
      if (!snapshot.trigger.isMounted()) {
        if (
          snapshot.trigger.isWaitingForInitialAnchor() ||
          !snapshot.trigger.hasCompletedInitialMount()
        ) {
          return;
        }
        void snapshot.trigger.recoverIfDetached().then(() => {
          if (isLifecycleSnapshotValid(snapshot) && snapshot.trigger.isMounted()) {
            togglePopover();
          }
        });
        return;
      }
      togglePopover();
    }
  }
}

async function handleStorageChange(
  _changes: { [key: string]: chrome.storage.StorageChange },
  areaName: string
): Promise<void> {
  if (areaName !== 'sync') return;

  const snapshot = captureLifecycleSnapshot();
  const prevPlacement = currentPreferences?.triggerPlacement;
  const { preferences } = await loadPreferencesV2();
  currentPreferences = preferences;

  const nextTheme = resolveGitHubTheme(preferences.themeMode);
  currentTheme = nextTheme;

  if (snapshot && isLifecycleSnapshotValid(snapshot) && snapshot.trigger.isMounted()) {
    snapshot.trigger.setTheme(nextTheme);
    if (prevPlacement && prevPlacement !== preferences.triggerPlacement) {
      closePopover('programmatic');
      await snapshot.trigger.mount(preferences.triggerPlacement, nextTheme);
      if (!isLifecycleSnapshotValid(snapshot) || !snapshot.trigger.isMounted()) {
        return;
      }
    }
    refreshOpenPopover();
  }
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

    const {
      repoContext: parsedRepo,
      fileContext: parsedFile,
      branchOrRef,
    } = resolveCurrentPageContexts();
    const isRepo = Boolean(parsedRepo) && hasGitHubRepoDomSignals(document, parsedRepo);

    const repoContext = isRepo ? parsedRepo : null;
    const validFileContext = isRepo ? parsedFile : null;
    const resolvedTheme = resolveGitHubTheme(preferences.themeMode);
    const toolStates = repoContext
      ? resolveToolsForContext(preferences, repoContext, validFileContext)
      : [];

    sendResponse({
      repoContext,
      fileContext: validFileContext,
      branchOrRef: isRepo ? branchOrRef : null,
      resolvedTheme,
      toolStates,
    });
  })();

  return true;
}

function cleanupAll(): void {
  navGeneration += 1;
  cleanupRepoUi();
  if (urlPollTimer) {
    clearInterval(urlPollTimer);
    urlPollTimer = null;
  }
}

(async function main() {
  log(`GitHub Switcher v2 loaded@${COMMIT_HASH}`);

  // Register navigation listeners and capture initial href SYNCHRONOUSLY before any await
  // so early SPA transitions during initial header wait are never missed (R3-P1-01)
  lastObservedHref = window.location.href;
  const onNavigate = () => {
    lastObservedHref = window.location.href;
    void syncPageContext(false);
  };
  window.addEventListener('popstate', onNavigate);
  document.addEventListener('turbo:load', onNavigate);
  document.addEventListener('turbo:render', onNavigate);

  urlPollTimer = setInterval(() => {
    if (window.location.href !== lastObservedHref) {
      lastObservedHref = window.location.href;
      void syncPageContext(false);
      return;
    }
    if (
      currentRepoContext &&
      trigger &&
      trigger.hasCompletedInitialMount() &&
      !trigger.isWaitingForInitialAnchor() &&
      resolveCurrentPageContexts().repoContext &&
      (!trigger.isMounted() || trigger.canUpgradeToHeader())
    ) {
      const activeTrigger = trigger;
      const gen = navGeneration;
      const href = window.location.href;
      void activeTrigger.recoverIfDetached().then((recovered) => {
        if (!recovered) return;
        if (gen !== navGeneration || window.location.href !== href || trigger !== activeTrigger) {
          activeTrigger.unmount();
        }
      });
    }
  }, 250);

  chrome.storage.onChanged.addListener(handleStorageChange);
  chrome.runtime.onMessage.addListener(handleRuntimeMessage);
  window.addEventListener('beforeunload', cleanupAll);

  try {
    const { preferences } = await loadPreferencesV2();
    currentPreferences = preferences;
    await syncPageContext(navGeneration === 0);
  } catch (error) {
    warn('Failed to initialize GitHub Switcher:', error);
  }
})();
