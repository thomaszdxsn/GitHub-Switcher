/**
 * Options Page Controller & Primer Clean Renderer (920px inner column)
 * - Escapes all interpolated HTML attributes (P1-02)
 * - Subscribes to chrome.storage.onChanged for bidirectional real-time sync while preserving
 *   active form drafts, focus, and scroll position (P1-05)
 * - Preserves disabled state on Custom Tool edit (P1-08)
 * - Single setTestLink(url|null) state manager (P2-04)
 * - Keyboard Up/Down reordering with focus preservation + persistent toast region (P2-06)
 */

import Sortable from 'sortablejs';
import { EXTENSION_VERSION, TOOL_BY_ID } from '@/lib/config';
import { getBrandIconSvg, getToolIconSvg, UI_ICONS } from '@/lib/icons';
import {
  addCustomTool,
  deleteCustomTool,
  loadPreferencesForOptions,
  moveBuiltinTool,
  moveCustomTool,
  reorderBuiltinRelative,
  reorderCustomRelative,
  resetBuiltinDefaults,
  toggleBuiltinToolEnabled,
  toggleCustomToolEnabled,
  toggleToolPinned,
  updateCustomTool,
  updateGeneralPreferences,
} from '@/lib/optionsStateManager';
import {
  createCustomToolId,
  estimatePreferencesBytes,
  MAX_CUSTOM_TOOLS,
  MAX_PINNED_TOOLS,
  MAX_SYNC_STORAGE_BYTES,
} from '@/lib/storage';
import { prefersDarkSystemTheme } from '@/lib/theme';
import { formatConditionBadge } from '@/lib/toolStateManager';
import type {
  BuiltinToolId,
  CustomToolEntry,
  ResolvedTheme,
  ThemeMode,
  TriggerPlacement,
  UserPreferencesV2,
} from '@/lib/types';
import {
  ALLOWED_PLACEHOLDERS,
  hasControlCharacters,
  normalizeExtensions,
  PREVIEW_FILE_CONTEXT,
  validateCustomUrlTemplate,
} from '@/lib/urlValidator';

type ActivationMode = 'all' | 'file' | 'extensions';

interface CustomFormState {
  open: boolean;
  editingId: string | null;
  draftId: string | null;
  name: string;
  subtitle: string;
  urlTemplate: string;
  activationMode: ActivationMode;
  extensionsText: string;
}

function safeCssEscape(value: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/["\\#.:[\]]/g, '\\$&');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveOptionsTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return prefersDarkSystemTheme() ? 'dark' : 'light';
}

export class OptionsController {
  private root: HTMLElement;
  private contentContainer: HTMLDivElement;
  private toastEl: HTMLDivElement;
  private preferences: UserPreferencesV2 | null = null;
  private hasWarning = false;
  private builtinSortable: Sortable | null = null;
  private customSortable: Sortable | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private storageListenerBound = false;
  private formState: CustomFormState = {
    open: false,
    editingId: null,
    draftId: null,
    name: '',
    subtitle: '',
    urlTemplate: '',
    activationMode: 'all',
    extensionsText: '',
  };

  constructor(root: HTMLElement) {
    this.root = root;
    this.root.innerHTML = '';

    this.contentContainer = document.createElement('div');
    this.contentContainer.id = 'gs-opt-content';
    this.root.appendChild(this.contentContainer);

    // Independent toast node never destroyed by content re-renders (P2-06)
    this.toastEl = document.createElement('div');
    this.toastEl.id = 'gs-opt-toast';
    this.toastEl.className = 'gs-toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.root.appendChild(this.toastEl);
  }

  public async mount(options?: { openCustomForm?: boolean }): Promise<void> {
    const result = await loadPreferencesForOptions();
    this.preferences = result.config;
    this.hasWarning = result.hasWarning;

    if (options?.openCustomForm || this.preferences.customTools.length === 0) {
      this.formState.open = true;
      if (!this.formState.editingId && !this.formState.draftId) {
        this.formState.draftId = createCustomToolId();
      }
    }

    this.render();
    this.bindStorageListener();

    if (options?.openCustomForm) {
      const nameInput = this.contentContainer.querySelector<HTMLInputElement>('#gs-custom-name');
      nameInput?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      nameInput?.focus();
    }
  }

  public unmount(): void {
    this.destroySortables();
    this.unbindStorageListener();
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  private handleStorageChanged = (
    _changes: { [key: string]: chrome.storage.StorageChange },
    areaName: string
  ): void => {
    if (areaName !== 'sync') return;
    void this.syncFromExternalStorage();
  };

  private bindStorageListener(): void {
    if (this.storageListenerBound) return;
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged?.addListener) {
      this.storageListenerBound = true;
      chrome.storage.onChanged.addListener(this.handleStorageChanged);
    }
  }

  private unbindStorageListener(): void {
    if (!this.storageListenerBound) return;
    this.storageListenerBound = false;
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged?.removeListener) {
      chrome.storage.onChanged.removeListener(this.handleStorageChanged);
    }
  }

  private async syncFromExternalStorage(): Promise<void> {
    const result = await loadPreferencesForOptions();
    if (JSON.stringify(result.config) === JSON.stringify(this.preferences)) {
      return;
    }

    // Preserve active scroll position, form inputs, and focused element (id or data-action control)
    const prevScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
    const active = document.activeElement as HTMLElement | null;
    const activeId = active?.id || null;
    const activeControlSelector =
      !activeId && active ? this.buildControlFocusSelector(active) : null;
    const selectionStart = active instanceof HTMLInputElement ? active.selectionStart : null;
    const selectionEnd = active instanceof HTMLInputElement ? active.selectionEnd : null;

    this.preferences = result.config;

    // If the currently edited custom tool was deleted externally, close edit mode cleanly
    if (
      this.formState.editingId &&
      !this.preferences.customTools.some((t) => t.id === this.formState.editingId)
    ) {
      this.formState.editingId = null;
    }

    this.render();

    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, prevScrollY);
    }

    if (activeId) {
      const restored = this.contentContainer.querySelector<HTMLElement>(
        `#${safeCssEscape(activeId)}`
      );
      restored?.focus();
      if (
        restored instanceof HTMLInputElement &&
        selectionStart !== null &&
        selectionEnd !== null
      ) {
        try {
          restored.setSelectionRange(selectionStart, selectionEnd);
        } catch {
          // Non-text inputs ignore selection ranges
        }
      }
    } else if (activeControlSelector) {
      const restoredControl =
        this.contentContainer.querySelector<HTMLElement>(activeControlSelector);
      if (restoredControl && !restoredControl.hasAttribute('disabled')) {
        restoredControl.focus({ preventScroll: true });
      }
    }
  }

  private buildControlFocusSelector(el: HTMLElement): string | null {
    if (!this.contentContainer.contains(el)) return null;
    const action = el.dataset.action;
    if (!action) return null;
    let selector = `[data-action="${safeCssEscape(action)}"]`;
    if (el.dataset.toolId) selector += `[data-tool-id="${safeCssEscape(el.dataset.toolId)}"]`;
    if (el.dataset.builtinId) {
      selector += `[data-builtin-id="${safeCssEscape(el.dataset.builtinId)}"]`;
    }
    if (el.dataset.customId) {
      selector += `[data-custom-id="${safeCssEscape(el.dataset.customId)}"]`;
    }
    if (el.dataset.dir) selector += `[data-dir="${safeCssEscape(el.dataset.dir)}"]`;
    if (el.dataset.value) selector += `[data-value="${safeCssEscape(el.dataset.value)}"]`;
    return selector;
  }

  private async reloadCommittedPreferencesOnError(): Promise<void> {
    try {
      const fresh = await loadPreferencesForOptions();
      this.preferences = fresh.config;
      this.render();
    } catch {
      this.render();
    }
  }

  /**
   * Restores keyboard focus after a built-in or custom reorder re-render (success, conflict, or error)
   * so focus never drops to document.body (R6-N-01).
   */
  private restoreMoveButtonFocus(
    kind: 'builtin' | 'custom',
    id: string,
    direction: 'up' | 'down'
  ): void {
    const action = kind === 'builtin' ? 'move-builtin' : 'move-custom';
    const idAttr = kind === 'builtin' ? 'data-builtin-id' : 'data-custom-id';
    const items =
      kind === 'builtin'
        ? (this.preferences?.builtinOrder ?? [])
        : (this.preferences?.customTools.map((t) => t.id) ?? []);

    const idx = items.indexOf(id);
    if (idx !== -1) {
      const preferredDir =
        (direction === 'up' && idx === 0) || (direction === 'down' && idx === items.length - 1)
          ? direction === 'up'
            ? 'down'
            : 'up'
          : direction;
      const altDir = preferredDir === 'up' ? 'down' : 'up';
      const preferredBtn = this.contentContainer.querySelector<HTMLButtonElement>(
        `[data-action="${action}"][${idAttr}="${safeCssEscape(id)}"][data-dir="${preferredDir}"]:not([disabled])`
      );
      if (preferredBtn) {
        preferredBtn.focus();
        return;
      }
      const altBtn = this.contentContainer.querySelector<HTMLButtonElement>(
        `[data-action="${action}"][${idAttr}="${safeCssEscape(id)}"][data-dir="${altDir}"]:not([disabled])`
      );
      if (altBtn) {
        altBtn.focus();
        return;
      }
    }

    // Fallback when item was removed in another window or only 1 item remains in section
    const fallbackBtn =
      this.contentContainer.querySelector<HTMLButtonElement>(
        `[data-action="${action}"]:not([disabled])`
      ) ??
      this.contentContainer.querySelector<HTMLButtonElement>(
        kind === 'custom' ? '[data-action="open-add-form"]' : '[data-action="reset-builtins"]'
      );
    fallbackBtn?.focus();
  }

  private destroySortables(): void {
    this.builtinSortable?.destroy();
    this.builtinSortable = null;
    this.customSortable?.destroy();
    this.customSortable = null;
  }

  private showToast(message: string, variant: 'success' | 'error' | 'warning' = 'success'): void {
    this.toastEl.className = `gs-toast gs-toast--visible gs-alert--${variant}`;
    this.toastEl.textContent = message;

    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.remove('gs-toast--visible');
    }, 3400);
  }

  private setTestLink(url: string | null): void {
    const testLink = this.contentContainer.querySelector<HTMLAnchorElement>('#gs-custom-test-link');
    if (!testLink) return;

    if (url) {
      testLink.href = url;
      testLink.removeAttribute('aria-disabled');
      testLink.tabIndex = 0;
    } else {
      testLink.removeAttribute('href');
      testLink.setAttribute('aria-disabled', 'true');
      testLink.tabIndex = -1;
    }
  }

  private render(): void {
    const prefs = this.preferences;
    if (!prefs) return;

    this.destroySortables();

    const resolvedTheme = resolveOptionsTheme(prefs.themeMode);
    document.documentElement.setAttribute('data-theme', resolvedTheme);

    const disabledSet = new Set<string>(prefs.disabledBuiltins);
    const pinnedSet = new Set<string>(prefs.pinnedToolIds);
    const totalEnabled =
      prefs.builtinOrder.length -
      prefs.disabledBuiltins.length +
      prefs.customTools.filter((t) => t.enabled).length;

    const builtinRowsHtml = prefs.builtinOrder
      .map((id, idx) => {
        const tool = TOOL_BY_ID[id];
        if (!tool) return '';
        const isEnabled = !disabledSet.has(id);
        const isLastEnabled = isEnabled && totalEnabled <= 1;
        const isPinned = pinnedSet.has(id);
        const badgeHtml = tool.conditionBadge
          ? `<span class="gs-badge gs-badge--amber">${escapeHtml(tool.conditionBadge)}</span>`
          : '';
        const toggleTitle = isLastEnabled
          ? 'At least one tool must remain enabled'
          : `Toggle ${tool.name}`;

        return `<div class="gs-tool-row" data-builtin-id="${escapeHtml(id)}" role="listitem">
          <div class="gs-drag-handle" aria-hidden="true" title="Drag to reorder">⋮⋮</div>
          <div>${getToolIconSvg(id, { theme: resolvedTheme, size: 20 })}</div>
          <div class="gs-tool-name">${escapeHtml(tool.name)}</div>
          <div class="gs-tool-sub">${escapeHtml(tool.subtitle)}</div>
          <div class="gs-tool-template-cell">
            ${badgeHtml}
            <span class="gs-tool-template" title="${escapeHtml(tool.urlTemplate)}">${escapeHtml(tool.urlTemplate)}</span>
          </div>
          <div class="gs-row-controls">
            <div class="gs-reorder-group" role="group" aria-label="Reorder ${escapeHtml(tool.name)}">
              <button type="button" class="gs-move-btn" data-action="move-builtin" data-builtin-id="${escapeHtml(id)}" data-dir="up" aria-label="Move ${escapeHtml(tool.name)} up" title="Move up" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="gs-move-btn" data-action="move-builtin" data-builtin-id="${escapeHtml(id)}" data-dir="down" aria-label="Move ${escapeHtml(tool.name)} down" title="Move down" ${idx === prefs.builtinOrder.length - 1 ? 'disabled' : ''}>↓</button>
            </div>
            <button
              type="button"
              class="gs-pin-btn ${isPinned ? 'gs-pin-btn--pinned' : ''}"
              data-action="pin-tool"
              data-tool-id="${escapeHtml(id)}"
              aria-pressed="${String(isPinned)}"
              title="${isPinned ? 'Unpin from Popup Quick Launch' : 'Pin to Popup Quick Launch (max 4)'}"
              ${!isEnabled ? 'disabled' : ''}
            >
              ${UI_ICONS.pin}<span>${isPinned ? 'Pinned' : 'Pin'}</span>
            </button>
            <label class="gs-switch" title="${escapeHtml(toggleTitle)}">
              <input
                type="checkbox"
                data-action="toggle-builtin"
                data-builtin-id="${escapeHtml(id)}"
                aria-label="Enable or disable ${escapeHtml(tool.name)}"
                ${isEnabled ? 'checked' : ''}
                ${isLastEnabled ? 'disabled' : ''}
              />
              <span class="gs-switch-track"></span>
            </label>
          </div>
        </div>`;
      })
      .join('');

    const customRowsHtml =
      prefs.customTools.length > 0
        ? prefs.customTools
            .map((tool, idx) => {
              const isLastEnabled = tool.enabled && totalEnabled <= 1;
              const isPinned = pinnedSet.has(tool.id);
              const condBadge = formatConditionBadge(tool.requiresFilePath, tool.fileExtensions);
              const condHtml = condBadge
                ? `<span class="gs-badge gs-badge--amber">${escapeHtml(condBadge)}</span>`
                : '';
              const toggleTitle = isLastEnabled
                ? 'At least one tool must remain enabled'
                : `Toggle ${tool.name}`;

              return `<div class="gs-tool-row gs-tool-row--custom" data-custom-id="${escapeHtml(tool.id)}" role="listitem">
                <div class="gs-drag-handle" aria-hidden="true" title="Drag to reorder">⋮⋮</div>
                <div>${getToolIconSvg('custom', { theme: resolvedTheme, size: 20 })}</div>
                <div class="gs-tool-name" title="${escapeHtml(tool.subtitle || tool.name)}">${escapeHtml(tool.name)}</div>
                <div style="display:flex;gap:6px;align-items:center;">
                  <span class="gs-badge gs-badge--blue">Custom</span>
                  ${condHtml}
                </div>
                <div class="gs-tool-template-cell">
                  <span class="gs-tool-template" title="${escapeHtml(tool.urlTemplate)}">${escapeHtml(tool.urlTemplate)}</span>
                </div>
                <div class="gs-row-controls">
                  <div class="gs-reorder-group" role="group" aria-label="Reorder ${escapeHtml(tool.name)}">
                    <button type="button" class="gs-move-btn" data-action="move-custom" data-custom-id="${escapeHtml(tool.id)}" data-dir="up" aria-label="Move ${escapeHtml(tool.name)} up" title="Move up" ${idx === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" class="gs-move-btn" data-action="move-custom" data-custom-id="${escapeHtml(tool.id)}" data-dir="down" aria-label="Move ${escapeHtml(tool.name)} down" title="Move down" ${idx === prefs.customTools.length - 1 ? 'disabled' : ''}>↓</button>
                  </div>
                  <button
                    type="button"
                    class="gs-pin-btn ${isPinned ? 'gs-pin-btn--pinned' : ''}"
                    data-action="pin-tool"
                    data-tool-id="${escapeHtml(tool.id)}"
                    aria-pressed="${String(isPinned)}"
                    ${!tool.enabled ? 'disabled' : ''}
                  >
                    ${UI_ICONS.pin}<span>${isPinned ? 'Pinned' : 'Pin'}</span>
                  </button>
                  <button type="button" class="gs-btn gs-btn--sm" data-action="edit-custom" data-custom-id="${escapeHtml(tool.id)}">Edit</button>
                  <button type="button" class="gs-btn gs-btn--sm gs-btn--danger" data-action="delete-custom" data-custom-id="${escapeHtml(tool.id)}">Delete</button>
                  <label class="gs-switch" title="${escapeHtml(toggleTitle)}">
                    <input
                      type="checkbox"
                      data-action="toggle-custom"
                      data-custom-id="${escapeHtml(tool.id)}"
                      aria-label="Enable or disable ${escapeHtml(tool.name)}"
                      ${tool.enabled ? 'checked' : ''}
                      ${isLastEnabled ? 'disabled' : ''}
                    />
                    <span class="gs-switch-track"></span>
                  </label>
                </div>
              </div>`;
            })
            .join('')
        : '<div class="gs-custom-empty">No custom tools yet. Add your own URL templates below (e.g., Sourcegraph, Gitpod, OpenGrok).</div>';

    const warningHtml = this.hasWarning
      ? `<div class="gs-alert gs-alert--warning" role="alert">
          <span>Data corruption detected in synced preferences. Settings were safely repaired with defaults.</span>
          <button type="button" class="gs-alert-close" data-action="dismiss-warning" aria-label="Dismiss warning">✕</button>
        </div>`
      : '';

    const usedBytes = estimatePreferencesBytes(prefs);

    this.contentContainer.innerHTML = `
      <header class="gs-opt-topbar">
        <div class="gs-opt-topbar-inner">
          <div class="gs-opt-brand">
            ${getBrandIconSvg(32)}
            <div>
              <div class="gs-opt-title-row">
                <h1 class="gs-opt-title">GitHub Switcher Settings</h1>
                <span class="gs-badge gs-badge--neutral">v${EXTENSION_VERSION.slice(0, 3)}</span>
                <span class="gs-badge gs-badge--green">✓ Storage only · No account access</span>
              </div>
              <p class="gs-opt-subtitle">Configure opening behavior, repo page placement, built-in tools, and custom URL templates</p>
            </div>
          </div>
          <div class="gs-segmented gs-segmented--compact" role="group" aria-label="Quick theme switcher">
            <button type="button" class="gs-seg-btn ${prefs.themeMode === 'match-github' ? 'gs-seg-btn--active' : ''}" data-action="set-theme" data-value="match-github">Auto</button>
            <button type="button" class="gs-seg-btn ${prefs.themeMode === 'light' ? 'gs-seg-btn--active' : ''}" data-action="set-theme" data-value="light">Light</button>
            <button type="button" class="gs-seg-btn ${prefs.themeMode === 'dark' ? 'gs-seg-btn--active' : ''}" data-action="set-theme" data-value="dark">Dark</button>
          </div>
        </div>
      </header>

      <main class="gs-opt-main">
        ${warningHtml}

        <!-- Card 1: Preferences -->
        <section class="gs-card" aria-labelledby="gs-prefs-heading">
          <div class="gs-card-header">
            <h2 id="gs-prefs-heading" class="gs-card-title">Preferences</h2>
            <span class="gs-card-hint">Synced automatically via chrome.storage.sync</span>
          </div>
          <div class="gs-card-body">
            <div class="gs-prefs-grid">
              <div class="gs-pref-col">
                <span class="gs-pref-label">Opening Behavior</span>
                <div class="gs-segmented" role="group" aria-label="Opening Behavior">
                  <button type="button" class="gs-seg-btn ${prefs.openInNewTab ? 'gs-seg-btn--active' : ''}" data-action="set-open-tab" data-value="true">New Tab</button>
                  <button type="button" class="gs-seg-btn ${!prefs.openInNewTab ? 'gs-seg-btn--active' : ''}" data-action="set-open-tab" data-value="false">Current Tab</button>
                </div>
                <span class="gs-pref-desc">Keep repository open when launching tools</span>
              </div>

              <div class="gs-pref-col">
                <span class="gs-pref-label">Repo Page Trigger Placement</span>
                <div class="gs-segmented" role="group" aria-label="Repo Page Trigger Placement">
                  <button type="button" class="gs-seg-btn ${prefs.triggerPlacement === 'header-pill' ? 'gs-seg-btn--active' : ''}" data-action="set-placement" data-value="header-pill">Repo Header Pill</button>
                  <button type="button" class="gs-seg-btn ${prefs.triggerPlacement === 'edge-capsule' ? 'gs-seg-btn--active' : ''}" data-action="set-placement" data-value="edge-capsule">Edge Capsule</button>
                </div>
                <span class="gs-pref-desc">Recommended · 32px native button next to Star</span>
              </div>

              <div class="gs-pref-col">
                <span class="gs-pref-label">Appearance Theme</span>
                <div class="gs-segmented" role="group" aria-label="Appearance Theme">
                  <button type="button" class="gs-seg-btn ${prefs.themeMode === 'match-github' ? 'gs-seg-btn--active' : ''}" data-action="set-theme" data-value="match-github">Match GitHub</button>
                  <button type="button" class="gs-seg-btn ${prefs.themeMode === 'light' ? 'gs-seg-btn--active' : ''}" data-action="set-theme" data-value="light">Light</button>
                  <button type="button" class="gs-seg-btn ${prefs.themeMode === 'dark' ? 'gs-seg-btn--active' : ''}" data-action="set-theme" data-value="dark">Dark</button>
                </div>
                <span class="gs-pref-desc">Syncs popover &amp; popup with active GitHub theme</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Card 2: Built-in Tools (9) -->
        <section class="gs-card" aria-labelledby="gs-builtin-heading">
          <div class="gs-card-header">
            <div class="gs-card-header-left">
              <h2 id="gs-builtin-heading" class="gs-card-title">Built-in Tools (9)</h2>
              <span class="gs-card-hint">Drag ⋮⋮ or use ↑/↓ to reorder · Pin up to ${MAX_PINNED_TOOLS} for Popup Quick Launch (${prefs.pinnedToolIds.length}/${MAX_PINNED_TOOLS})</span>
            </div>
            <button type="button" class="gs-link-btn" data-action="reset-builtins">Reset Built-in Defaults</button>
          </div>
          <div id="gs-builtin-list" class="gs-tool-table" role="list">
            ${builtinRowsHtml}
          </div>
        </section>

        <!-- Card 3: Custom Tools -->
        <section class="gs-card" aria-labelledby="gs-custom-heading">
          <div class="gs-card-header">
            <div class="gs-card-header-left">
              <h2 id="gs-custom-heading" class="gs-card-title">Custom Tools (${prefs.customTools.length})</h2>
              <span class="gs-card-hint">${prefs.customTools.length}/${MAX_CUSTOM_TOOLS} custom tools · ${usedBytes}B / ${MAX_SYNC_STORAGE_BYTES}B product sync limit</span>
            </div>
            <button type="button" class="gs-btn gs-btn--subtle-blue" data-action="open-add-form">+ Add Custom Tool</button>
          </div>
          <div id="gs-custom-list" class="gs-tool-table" role="list">
            ${customRowsHtml}
          </div>
          ${this.formState.open ? this.renderCustomFormHtml() : ''}
        </section>
      </main>
    `;

    this.bindEvents();
    this.initSortables();
    if (this.formState.open) {
      this.updateLivePreview();
    }
  }

  private renderCustomFormHtml(): string {
    const fs = this.formState;
    const isEdit = Boolean(fs.editingId);
    const chipsHtml = ALLOWED_PLACEHOLDERS.map(
      (token) =>
        `<button type="button" class="gs-chip" data-insert-token="{${token}}">+ {${token}}</button>`
    ).join('');

    return `
      <div class="gs-author-box" id="gs-custom-form">
        <div class="gs-author-header">
          <h3 class="gs-author-title">${isEdit ? 'Edit Custom Tool' : 'Add Custom Tool'}</h3>
          <span class="gs-card-hint">Supports GitHub repository, branch, and file path template variables</span>
        </div>

        <div class="gs-author-grid">
          <div class="gs-field">
            <label class="gs-field-label" for="gs-custom-name">Tool Name</label>
            <input id="gs-custom-name" class="gs-input" type="text" maxlength="32" placeholder="e.g. Sourcegraph" value="${escapeHtml(fs.name)}" autocomplete="off" />
          </div>
          <div class="gs-field">
            <label class="gs-field-label" for="gs-custom-template">URL Template</label>
            <input id="gs-custom-template" class="gs-input gs-input--mono" type="text" placeholder="https://sourcegraph.com/github.com/{owner}/{repo}" value="${escapeHtml(fs.urlTemplate)}" autocomplete="off" />
          </div>
        </div>

        <div class="gs-field">
          <label class="gs-field-label" for="gs-custom-subtitle">Category Subtitle <span class="gs-field-optional">(optional, max 60 chars)</span></label>
          <input id="gs-custom-subtitle" class="gs-input" type="text" maxlength="60" placeholder="Custom tool" value="${escapeHtml(fs.subtitle)}" autocomplete="off" />
        </div>

        <div class="gs-author-meta-row">
          <div class="gs-chips-row">
            <span class="gs-chips-label">Insert variable:</span>
            ${chipsHtml}
          </div>

          <div class="gs-cond-row">
            <label class="gs-chips-label" for="gs-custom-condition">Enable on:</label>
            <select id="gs-custom-condition" class="gs-select gs-cond-select">
              <option value="all" ${fs.activationMode === 'all' ? 'selected' : ''}>All repository pages</option>
              <option value="file" ${fs.activationMode === 'file' ? 'selected' : ''}>File pages only (/blob/...)</option>
              <option value="extensions" ${fs.activationMode === 'extensions' ? 'selected' : ''}>Specific extensions</option>
            </select>
            <input
              id="gs-custom-extensions"
              class="gs-input gs-input--mono gs-ext-input"
              type="text"
              placeholder="ipynb, md, py"
              value="${escapeHtml(fs.extensionsText)}"
              style="${fs.activationMode === 'extensions' ? '' : 'display:none;'}"
              aria-label="Allowed file extensions"
            />
          </div>
        </div>

        <div id="gs-custom-warning" class="gs-warning-hint" style="display:none;"></div>

        <div id="gs-custom-preview" class="gs-preview-panel">
          <div class="gs-preview-top">
            <span class="gs-preview-label">LIVE URL PREVIEW · ${PREVIEW_FILE_CONTEXT.owner}/${PREVIEW_FILE_CONTEXT.repo} @ ${PREVIEW_FILE_CONTEXT.ref} (${PREVIEW_FILE_CONTEXT.filePath})</span>
            <span id="gs-preview-status" class="gs-badge gs-badge--neutral">Enter template</span>
          </div>
          <div id="gs-preview-url" class="gs-preview-url">Enter an https:// or http:// URL template above</div>
        </div>

        <div class="gs-author-footer">
          <a id="gs-custom-test-link" class="gs-btn" target="_blank" rel="noopener noreferrer" aria-disabled="true" tabindex="-1">Test Link ${UI_ICONS.arrowUpRight}</a>
          <div class="gs-author-footer-right">
            <button type="button" class="gs-btn" data-action="cancel-custom-form">Cancel</button>
            <button type="button" class="gs-btn gs-btn--primary" id="gs-custom-save-btn" disabled>${isEdit ? 'Update Tool' : 'Save Tool'}</button>
          </div>
        </div>
      </div>
    `;
  }

  private updateLivePreview(): void {
    const nameInput = this.contentContainer.querySelector<HTMLInputElement>('#gs-custom-name');
    const templateInput =
      this.contentContainer.querySelector<HTMLInputElement>('#gs-custom-template');
    const condSelect =
      this.contentContainer.querySelector<HTMLSelectElement>('#gs-custom-condition');
    const extInput = this.contentContainer.querySelector<HTMLInputElement>('#gs-custom-extensions');
    const previewPanel = this.contentContainer.querySelector<HTMLDivElement>('#gs-custom-preview');
    const statusBadge = this.contentContainer.querySelector<HTMLSpanElement>('#gs-preview-status');
    const previewUrlEl = this.contentContainer.querySelector<HTMLDivElement>('#gs-preview-url');
    const warningEl = this.contentContainer.querySelector<HTMLDivElement>('#gs-custom-warning');
    const saveBtn = this.contentContainer.querySelector<HTMLButtonElement>('#gs-custom-save-btn');

    if (
      !nameInput ||
      !templateInput ||
      !condSelect ||
      !previewPanel ||
      !statusBadge ||
      !previewUrlEl ||
      !warningEl ||
      !saveBtn
    ) {
      return;
    }

    const name = nameInput.value.trim();
    const rawTemplate = templateInput.value;
    const mode = condSelect.value as ActivationMode;
    const extensions = mode === 'extensions' ? normalizeExtensions(extInput?.value) : [];

    if (!rawTemplate.trim() && !hasControlCharacters(rawTemplate)) {
      previewPanel.className = 'gs-preview-panel';
      statusBadge.className = 'gs-badge gs-badge--neutral';
      statusBadge.textContent = 'Waiting for URL';
      previewUrlEl.textContent = 'Enter an https:// or http:// URL template above';
      warningEl.style.display = 'none';
      this.setTestLink(null);
      saveBtn.disabled = true;
      return;
    }

    const result = validateCustomUrlTemplate(rawTemplate, {
      requiresFilePath: mode !== 'all',
      fileExtensions: extensions,
    });

    if (!result.valid) {
      previewPanel.className = 'gs-preview-panel gs-preview-panel--error';
      statusBadge.className = 'gs-badge gs-badge--red';
      statusBadge.textContent = '✕ Invalid URL';
      previewUrlEl.textContent = result.error || 'Invalid URL template.';
      warningEl.style.display = 'none';
      this.setTestLink(null);
      saveBtn.disabled = true;
      return;
    }

    if (mode === 'extensions' && extensions.length === 0) {
      previewPanel.className = 'gs-preview-panel gs-preview-panel--error';
      statusBadge.className = 'gs-badge gs-badge--red';
      statusBadge.textContent = 'Extensions required';
      previewUrlEl.textContent = 'Enter at least one file extension (e.g., ipynb, md).';
      warningEl.style.display = 'none';
      this.setTestLink(null);
      saveBtn.disabled = true;
      return;
    }

    previewPanel.className = 'gs-preview-panel gs-preview-panel--valid';
    statusBadge.className = 'gs-badge gs-badge--green';
    statusBadge.textContent = '✓ Valid URL';
    previewUrlEl.textContent = result.previewUrl || '';

    if (result.warning) {
      warningEl.style.display = 'flex';
      warningEl.innerHTML = `<span>${escapeHtml(result.warning)}</span><button type="button" class="gs-btn gs-btn--sm" data-action="switch-cond-file">Use File pages only</button>`;
      warningEl
        .querySelector<HTMLButtonElement>('[data-action="switch-cond-file"]')
        ?.addEventListener('click', () => {
          this.formState.activationMode = 'file';
          condSelect.value = 'file';
          if (extInput) extInput.style.display = 'none';
          this.updateLivePreview();
        });
    } else {
      warningEl.style.display = 'none';
    }

    this.setTestLink(result.previewUrl);
    saveBtn.disabled = name.length === 0 || name.length > 32;
  }

  private bindEvents(): void {
    const scope = this.contentContainer;

    scope
      .querySelector<HTMLButtonElement>('[data-action="dismiss-warning"]')
      ?.addEventListener('click', () => {
        this.hasWarning = false;
        this.render();
      });

    scope.querySelectorAll<HTMLButtonElement>('[data-action="set-open-tab"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const openInNewTab = btn.dataset.value === 'true';
        try {
          this.preferences = await updateGeneralPreferences({ openInNewTab });
          this.render();
          this.showToast(
            openInNewTab ? 'Tools will open in a new tab.' : 'Tools will open in the current tab.'
          );
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.showToast(
            err instanceof Error ? err.message : 'Failed to save opening preference.',
            'error'
          );
        }
      });
    });

    scope.querySelectorAll<HTMLButtonElement>('[data-action="set-placement"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const triggerPlacement = btn.dataset.value as TriggerPlacement;
        try {
          this.preferences = await updateGeneralPreferences({ triggerPlacement });
          this.render();
          this.showToast(
            triggerPlacement === 'header-pill'
              ? 'Repo Header Pill enabled.'
              : 'Edge Capsule fallback enabled.'
          );
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.showToast(
            err instanceof Error ? err.message : 'Failed to save placement preference.',
            'error'
          );
        }
      });
    });

    scope.querySelectorAll<HTMLButtonElement>('[data-action="set-theme"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const themeMode = btn.dataset.value as ThemeMode;
        try {
          this.preferences = await updateGeneralPreferences({ themeMode });
          this.render();
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.showToast(
            err instanceof Error ? err.message : 'Failed to save theme preference.',
            'error'
          );
        }
      });
    });

    // Keyboard Up/Down reordering for built-in tools via atomic SW move intent (R2-P1-02 / R4-P2-01 / R6-N-01)
    scope.querySelectorAll<HTMLButtonElement>('[data-action="move-builtin"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!this.preferences) return;
        const id = btn.dataset.builtinId as BuiltinToolId;
        const direction = btn.dataset.dir === 'up' ? 'up' : 'down';
        const currentOrder = this.preferences.builtinOrder;
        const currentIdx = currentOrder.indexOf(id);
        const neighborIdx = direction === 'up' ? currentIdx - 1 : currentIdx + 1;
        const targetNeighborId =
          neighborIdx >= 0 && neighborIdx < currentOrder.length
            ? currentOrder[neighborIdx]
            : undefined;

        try {
          const { preferences, reconciled, conflict } = await moveBuiltinTool(
            id,
            direction,
            targetNeighborId
          );
          this.preferences = preferences;
          this.render();
          this.restoreMoveButtonFocus('builtin', id, direction);
          if (conflict) {
            this.showToast(
              'Tool order was updated elsewhere — refreshed with the latest saved order.',
              'warning'
            );
            return;
          }
          this.showToast(
            reconciled
              ? 'Synced with latest saved built-in tool order.'
              : 'Built-in tool order saved.'
          );
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.restoreMoveButtonFocus('builtin', id, direction);
          this.showToast(
            err instanceof Error ? err.message : 'Failed to save tool order.',
            'error'
          );
        }
      });
    });

    // Keyboard Up/Down reordering for custom tools via atomic SW move intent (R2-P1-02 / R4-P2-01 / R6-N-01)
    scope.querySelectorAll<HTMLButtonElement>('[data-action="move-custom"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!this.preferences) return;
        const id = btn.dataset.customId;
        if (!id) return;
        const direction = btn.dataset.dir === 'up' ? 'up' : 'down';
        const currentTools = this.preferences.customTools;
        const currentIdx = currentTools.findIndex((t) => t.id === id);
        const neighborIdx = direction === 'up' ? currentIdx - 1 : currentIdx + 1;
        const targetNeighborId =
          neighborIdx >= 0 && neighborIdx < currentTools.length
            ? currentTools[neighborIdx].id
            : undefined;

        try {
          const { preferences, reconciled, conflict } = await moveCustomTool(
            id,
            direction,
            targetNeighborId
          );
          this.preferences = preferences;
          this.render();
          this.restoreMoveButtonFocus('custom', id, direction);
          if (conflict) {
            this.showToast(
              'Custom tool order was updated elsewhere — refreshed with the latest saved order.',
              'warning'
            );
            return;
          }
          this.showToast(
            reconciled ? 'Synced with latest saved custom tool order.' : 'Custom tool order saved.'
          );
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.restoreMoveButtonFocus('custom', id, direction);
          this.showToast(
            err instanceof Error ? err.message : 'Failed to save custom tool order.',
            'error'
          );
        }
      });
    });

    scope.querySelectorAll<HTMLInputElement>('[data-action="toggle-builtin"]').forEach((input) => {
      input.addEventListener('change', async () => {
        const id = input.dataset.builtinId as BuiltinToolId;
        try {
          this.preferences = await toggleBuiltinToolEnabled(id, input.checked);
          this.render();
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.showToast(err instanceof Error ? err.message : 'Unable to update tool.', 'error');
        }
      });
    });

    scope.querySelectorAll<HTMLButtonElement>('[data-action="pin-tool"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const toolId = btn.dataset.toolId;
        if (!toolId) return;
        const currentlyPinned = this.preferences?.pinnedToolIds.includes(toolId) ?? false;
        try {
          const result = await toggleToolPinned(toolId, !currentlyPinned);
          this.preferences = result.preferences;
          if (result.limitReached) {
            this.showToast(
              `Up to ${MAX_PINNED_TOOLS} tools can be pinned to Popup Quick Launch. Unpin one first.`,
              'warning'
            );
            return;
          }
          this.render();
          this.showToast(
            result.pinned ? 'Pinned to Popup Quick Launch.' : 'Removed from Popup Quick Launch.'
          );
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.showToast(err instanceof Error ? err.message : 'Failed to update pin.', 'error');
        }
      });
    });

    scope
      .querySelector<HTMLButtonElement>('[data-action="reset-builtins"]')
      ?.addEventListener('click', async () => {
        const confirmed = window.confirm(
          'Reset built-in tools to their default order, visibility, and pinned defaults? Your custom tools will be kept.'
        );
        if (!confirmed) return;
        try {
          this.preferences = await resetBuiltinDefaults();
          this.render();
          this.showToast('Built-in tools restored to defaults.');
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.showToast(err instanceof Error ? err.message : 'Failed to reset defaults.', 'error');
        }
      });

    scope
      .querySelector<HTMLButtonElement>('[data-action="open-add-form"]')
      ?.addEventListener('click', () => {
        this.formState = {
          open: true,
          editingId: null,
          draftId: createCustomToolId(),
          name: '',
          subtitle: '',
          urlTemplate: '',
          activationMode: 'all',
          extensionsText: '',
        };
        this.render();
        this.contentContainer.querySelector<HTMLInputElement>('#gs-custom-name')?.focus();
      });

    scope.querySelectorAll<HTMLButtonElement>('[data-action="edit-custom"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.customId;
        const found = this.preferences?.customTools.find((t) => t.id === id);
        if (!found) return;
        this.openEditForm(found);
      });
    });

    scope.querySelectorAll<HTMLButtonElement>('[data-action="delete-custom"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.customId;
        if (!id) return;
        try {
          this.preferences = await deleteCustomTool(id);
          if (this.formState.editingId === id) {
            this.formState.open = false;
            this.formState.editingId = null;
          }
          this.render();
          this.showToast('Custom tool deleted.');
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.showToast(
            err instanceof Error ? err.message : 'Failed to delete custom tool.',
            'error'
          );
        }
      });
    });

    scope.querySelectorAll<HTMLInputElement>('[data-action="toggle-custom"]').forEach((input) => {
      input.addEventListener('change', async () => {
        const id = input.dataset.customId;
        if (!id) return;
        try {
          this.preferences = await toggleCustomToolEnabled(id, input.checked);
          this.render();
        } catch (err) {
          await this.reloadCommittedPreferencesOnError();
          this.showToast(
            err instanceof Error ? err.message : 'Unable to update custom tool.',
            'error'
          );
        }
      });
    });

    if (this.formState.open) {
      this.bindCustomFormEvents();
    }
  }

  private openEditForm(tool: CustomToolEntry): void {
    const mode: ActivationMode =
      tool.fileExtensions && tool.fileExtensions.length > 0
        ? 'extensions'
        : tool.requiresFilePath
          ? 'file'
          : 'all';

    this.formState = {
      open: true,
      editingId: tool.id,
      draftId: null,
      name: tool.name,
      subtitle: tool.subtitle || '',
      urlTemplate: tool.urlTemplate,
      activationMode: mode,
      extensionsText: tool.fileExtensions?.join(', ') || '',
    };
    this.render();
    this.contentContainer.querySelector<HTMLInputElement>('#gs-custom-name')?.focus();
  }

  private bindCustomFormEvents(): void {
    const scope = this.contentContainer;
    const nameInput = scope.querySelector<HTMLInputElement>('#gs-custom-name');
    const subtitleInput = scope.querySelector<HTMLInputElement>('#gs-custom-subtitle');
    const templateInput = scope.querySelector<HTMLInputElement>('#gs-custom-template');
    const condSelect = scope.querySelector<HTMLSelectElement>('#gs-custom-condition');
    const extInput = scope.querySelector<HTMLInputElement>('#gs-custom-extensions');
    const testLink = scope.querySelector<HTMLAnchorElement>('#gs-custom-test-link');
    const saveBtn = scope.querySelector<HTMLButtonElement>('#gs-custom-save-btn');
    const cancelBtn = scope.querySelector<HTMLButtonElement>('[data-action="cancel-custom-form"]');

    testLink?.addEventListener('click', (e) => {
      if (testLink.getAttribute('aria-disabled') === 'true' || !testLink.getAttribute('href')) {
        e.preventDefault();
      }
    });

    nameInput?.addEventListener('input', () => {
      this.formState.name = nameInput.value;
      this.updateLivePreview();
    });

    subtitleInput?.addEventListener('input', () => {
      this.formState.subtitle = subtitleInput.value;
    });

    templateInput?.addEventListener('input', () => {
      this.formState.urlTemplate = templateInput.value;
      this.updateLivePreview();
    });

    condSelect?.addEventListener('change', () => {
      this.formState.activationMode = condSelect.value as ActivationMode;
      if (extInput) {
        extInput.style.display = this.formState.activationMode === 'extensions' ? '' : 'none';
      }
      this.updateLivePreview();
    });

    extInput?.addEventListener('input', () => {
      this.formState.extensionsText = extInput.value;
      this.updateLivePreview();
    });

    scope.querySelectorAll<HTMLButtonElement>('[data-insert-token]').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (!templateInput) return;
        const token = chip.dataset.insertToken || '';
        const start = templateInput.selectionStart ?? templateInput.value.length;
        const end = templateInput.selectionEnd ?? templateInput.value.length;
        const value = templateInput.value;
        templateInput.value = value.slice(0, start) + token + value.slice(end);
        this.formState.urlTemplate = templateInput.value;
        templateInput.focus();
        const cursor = start + token.length;
        templateInput.setSelectionRange(cursor, cursor);
        this.updateLivePreview();
      });
    });

    cancelBtn?.addEventListener('click', () => {
      this.formState.open = false;
      this.formState.editingId = null;
      this.formState.draftId = null;
      this.render();
    });

    saveBtn?.addEventListener('click', async () => {
      const mode = this.formState.activationMode;
      if (!this.formState.editingId && !this.formState.draftId) {
        this.formState.draftId = createCustomToolId();
      }
      const payload = {
        id: this.formState.editingId ? undefined : (this.formState.draftId ?? undefined),
        name: this.formState.name,
        subtitle: this.formState.subtitle,
        urlTemplate: this.formState.urlTemplate,
        requiresFilePath: mode !== 'all',
        fileExtensions:
          mode === 'extensions' ? normalizeExtensions(this.formState.extensionsText) : [],
      };

      try {
        let toastMsg: string;
        if (this.formState.editingId) {
          this.preferences = await updateCustomTool(this.formState.editingId, payload);
          toastMsg = `Updated "${payload.name.trim()}".`;
        } else {
          const result = await addCustomTool(payload);
          this.preferences = result.preferences;
          toastMsg = `Added "${result.created.name}".`;
        }

        this.formState = {
          open: false,
          editingId: null,
          draftId: null,
          name: '',
          subtitle: '',
          urlTemplate: '',
          activationMode: 'all',
          extensionsText: '',
        };
        this.render();
        this.showToast(toastMsg);
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Failed to save custom tool.', 'error');
      }
    });
  }

  private initSortables(): void {
    const builtinList = this.contentContainer.querySelector<HTMLElement>('#gs-builtin-list');
    if (builtinList) {
      this.builtinSortable = new Sortable(builtinList, {
        handle: '.gs-drag-handle',
        animation: 150,
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        onEnd: async (evt) => {
          const rows = Array.from(
            builtinList.querySelectorAll<HTMLElement>('.gs-tool-row[data-builtin-id]')
          );
          const movedId = evt.item.dataset.builtinId as BuiltinToolId | undefined;
          const idx = movedId ? rows.findIndex((el) => el.dataset.builtinId === movedId) : -1;
          if (!movedId || idx === -1) return;

          const afterId = (
            idx > 0 ? rows[idx - 1].dataset.builtinId : null
          ) as BuiltinToolId | null;
          const beforeId = (
            idx < rows.length - 1 ? rows[idx + 1].dataset.builtinId : null
          ) as BuiltinToolId | null;

          try {
            this.preferences = await reorderBuiltinRelative(movedId, {
              beforeId,
              afterId,
              fallbackIndex: evt.newIndex ?? idx,
            });
            this.render();
            this.showToast('Built-in tool order saved.');
          } catch (err) {
            await this.reloadCommittedPreferencesOnError();
            this.showToast(
              err instanceof Error ? err.message : 'Failed to save tool order.',
              'error'
            );
          }
        },
      });
    }

    const customList = this.contentContainer.querySelector<HTMLElement>('#gs-custom-list');
    if (customList && (this.preferences?.customTools.length ?? 0) > 1) {
      this.customSortable = new Sortable(customList, {
        handle: '.gs-drag-handle',
        animation: 150,
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        onEnd: async (evt) => {
          const rows = Array.from(
            customList.querySelectorAll<HTMLElement>('.gs-tool-row[data-custom-id]')
          );
          const movedId = evt.item.dataset.customId;
          const idx = movedId ? rows.findIndex((el) => el.dataset.customId === movedId) : -1;
          if (!movedId || idx === -1) return;

          const afterId = idx > 0 ? (rows[idx - 1].dataset.customId ?? null) : null;
          const beforeId = idx < rows.length - 1 ? (rows[idx + 1].dataset.customId ?? null) : null;

          try {
            this.preferences = await reorderCustomRelative(movedId, {
              beforeId,
              afterId,
              fallbackIndex: evt.newIndex ?? idx,
            });
            this.render();
            this.showToast('Custom tool order saved.');
          } catch (err) {
            await this.reloadCommittedPreferencesOnError();
            this.showToast(
              err instanceof Error ? err.message : 'Failed to save custom tool order.',
              'error'
            );
          }
        },
      });
    }
  }
}
