/**
 * Options Page Controller & Primer Clean Renderer (920px single-column)
 * 1:1 fidelity to Direction A artboard A05.
 */

import Sortable from 'sortablejs';
import { EXTENSION_VERSION, TOOL_BY_ID } from '@/lib/config';
import { getBrandIconSvg, getToolIconSvg, UI_ICONS } from '@/lib/icons';
import {
  addCustomTool,
  deleteCustomTool,
  loadPreferencesForOptions,
  reorderCustomTools,
  resetBuiltinDefaults,
  saveBuiltinToolOrder,
  toggleBuiltinToolEnabled,
  toggleCustomToolEnabled,
  toggleToolPinned,
  updateCustomTool,
  updateGeneralPreferences,
} from '@/lib/optionsStateManager';
import { MAX_CUSTOM_TOOLS, MAX_PINNED_TOOLS } from '@/lib/storage';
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
  normalizeExtensions,
  PREVIEW_FILE_CONTEXT,
  validateCustomUrlTemplate,
} from '@/lib/urlValidator';

type ActivationMode = 'all' | 'file' | 'extensions';

interface CustomFormState {
  open: boolean;
  editingId: string | null;
  name: string;
  subtitle: string;
  urlTemplate: string;
  activationMode: ActivationMode;
  extensionsText: string;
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
  private preferences: UserPreferencesV2 | null = null;
  private hasWarning = false;
  private builtinSortable: Sortable | null = null;
  private customSortable: Sortable | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private formState: CustomFormState = {
    open: false,
    editingId: null,
    name: '',
    subtitle: '',
    urlTemplate: '',
    activationMode: 'all',
    extensionsText: '',
  };

  constructor(root: HTMLElement) {
    this.root = root;
  }

  public async mount(options?: { openCustomForm?: boolean }): Promise<void> {
    const result = await loadPreferencesForOptions();
    this.preferences = result.config;
    this.hasWarning = result.hasWarning;

    if (options?.openCustomForm || this.preferences.customTools.length === 0) {
      this.formState.open = true;
    }

    this.render();

    if (options?.openCustomForm) {
      const nameInput = this.root.querySelector<HTMLInputElement>('#gs-custom-name');
      nameInput?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      nameInput?.focus();
    }
  }

  public unmount(): void {
    this.destroySortables();
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  private destroySortables(): void {
    this.builtinSortable?.destroy();
    this.builtinSortable = null;
    this.customSortable?.destroy();
    this.customSortable = null;
  }

  private showToast(message: string, variant: 'success' | 'error' | 'warning' = 'success'): void {
    const toast = this.root.querySelector<HTMLDivElement>('#gs-opt-toast');
    if (!toast) return;
    toast.className = `gs-toast gs-toast--visible gs-alert--${variant}`;
    toast.textContent = message;

    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => {
      toast.classList.remove('gs-toast--visible');
    }, 3200);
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
      .map((id) => {
        const tool = TOOL_BY_ID[id];
        if (!tool) return '';
        const isEnabled = !disabledSet.has(id);
        const isLastEnabled = isEnabled && totalEnabled <= 1;
        const isPinned = pinnedSet.has(id);
        const badgeHtml = tool.conditionBadge
          ? `<span class="gs-badge gs-badge--amber">${escapeHtml(tool.conditionBadge)}</span>`
          : '';

        return `<div class="gs-tool-row" data-builtin-id="${escapeHtml(id)}" role="listitem">
          <div class="gs-drag-handle" aria-label="Drag to reorder ${escapeHtml(tool.name)}" title="Drag to reorder">⋮⋮</div>
          <div>${getToolIconSvg(id, { theme: resolvedTheme, size: 20 })}</div>
          <div class="gs-tool-name">${escapeHtml(tool.name)}</div>
          <div class="gs-tool-sub">${escapeHtml(tool.subtitle)}</div>
          <div class="gs-tool-template-cell">
            ${badgeHtml}
            <span class="gs-tool-template" title="${escapeHtml(tool.urlTemplate)}">${escapeHtml(tool.urlTemplate)}</span>
          </div>
          <div class="gs-row-controls">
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
            <label class="gs-switch" title="${isLastEnabled ? 'At least one tool must remain enabled' : `Toggle ${tool.name}`}">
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
            .map((tool) => {
              const isLastEnabled = tool.enabled && totalEnabled <= 1;
              const isPinned = pinnedSet.has(tool.id);
              const condBadge = formatConditionBadge(tool.requiresFilePath, tool.fileExtensions);
              const condHtml = condBadge
                ? `<span class="gs-badge gs-badge--amber">${escapeHtml(condBadge)}</span>`
                : '';

              return `<div class="gs-tool-row gs-tool-row--custom" data-custom-id="${escapeHtml(tool.id)}" role="listitem">
                <div class="gs-drag-handle" aria-label="Drag to reorder ${escapeHtml(tool.name)}" title="Drag to reorder">⋮⋮</div>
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
                  <label class="gs-switch" title="${isLastEnabled ? 'At least one tool must remain enabled' : `Toggle ${tool.name}`}">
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

    this.root.innerHTML = `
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
              <span class="gs-card-hint">Drag ⋮⋮ to reorder · Pin up to ${MAX_PINNED_TOOLS} for Popup Quick Launch (${prefs.pinnedToolIds.length}/${MAX_PINNED_TOOLS}) · Toggle visibility</span>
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
              <span class="gs-card-hint">Define your own URL launchers using {owner}, {repo}, {ref}, and {filepath} (max ${MAX_CUSTOM_TOOLS})</span>
            </div>
            <button type="button" class="gs-btn gs-btn--subtle-blue" data-action="open-add-form">+ Add Custom Tool</button>
          </div>
          <div id="gs-custom-list" class="gs-tool-table" role="list">
            ${customRowsHtml}
          </div>
          ${this.formState.open ? this.renderCustomFormHtml() : ''}
        </section>
      </main>
      <div id="gs-opt-toast" class="gs-toast" role="status" aria-live="polite"></div>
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
          <a id="gs-custom-test-link" class="gs-btn" target="_blank" rel="noopener noreferrer" aria-disabled="true" style="pointer-events:none;opacity:0.45;">Test Link ${UI_ICONS.arrowUpRight}</a>
          <div class="gs-author-footer-right">
            <button type="button" class="gs-btn" data-action="cancel-custom-form">Cancel</button>
            <button type="button" class="gs-btn gs-btn--primary" id="gs-custom-save-btn" disabled>${isEdit ? 'Update Tool' : 'Save Tool'}</button>
          </div>
        </div>
      </div>
    `;
  }

  private updateLivePreview(): void {
    const nameInput = this.root.querySelector<HTMLInputElement>('#gs-custom-name');
    const templateInput = this.root.querySelector<HTMLInputElement>('#gs-custom-template');
    const condSelect = this.root.querySelector<HTMLSelectElement>('#gs-custom-condition');
    const extInput = this.root.querySelector<HTMLInputElement>('#gs-custom-extensions');
    const previewPanel = this.root.querySelector<HTMLDivElement>('#gs-custom-preview');
    const statusBadge = this.root.querySelector<HTMLSpanElement>('#gs-preview-status');
    const previewUrlEl = this.root.querySelector<HTMLDivElement>('#gs-preview-url');
    const warningEl = this.root.querySelector<HTMLDivElement>('#gs-custom-warning');
    const testLink = this.root.querySelector<HTMLAnchorElement>('#gs-custom-test-link');
    const saveBtn = this.root.querySelector<HTMLButtonElement>('#gs-custom-save-btn');

    if (
      !nameInput ||
      !templateInput ||
      !condSelect ||
      !previewPanel ||
      !statusBadge ||
      !previewUrlEl ||
      !warningEl ||
      !testLink ||
      !saveBtn
    ) {
      return;
    }

    const name = nameInput.value.trim();
    const rawTemplate = templateInput.value.trim();
    const mode = condSelect.value as ActivationMode;
    const extensions = mode === 'extensions' ? normalizeExtensions(extInput?.value) : [];

    if (!rawTemplate) {
      previewPanel.className = 'gs-preview-panel';
      statusBadge.className = 'gs-badge gs-badge--neutral';
      statusBadge.textContent = 'Waiting for URL';
      previewUrlEl.textContent = 'Enter an https:// or http:// URL template above';
      warningEl.style.display = 'none';
      testLink.removeAttribute('href');
      testLink.style.pointerEvents = 'none';
      testLink.style.opacity = '0.45';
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
      testLink.removeAttribute('href');
      testLink.style.pointerEvents = 'none';
      testLink.style.opacity = '0.45';
      saveBtn.disabled = true;
      return;
    }

    if (mode === 'extensions' && extensions.length === 0) {
      previewPanel.className = 'gs-preview-panel gs-preview-panel--error';
      statusBadge.className = 'gs-badge gs-badge--red';
      statusBadge.textContent = 'Extensions required';
      previewUrlEl.textContent = 'Enter at least one file extension (e.g., ipynb, md).';
      warningEl.style.display = 'none';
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
          if (condSelect) condSelect.value = 'file';
          if (extInput) extInput.style.display = 'none';
          this.updateLivePreview();
        });
    } else {
      warningEl.style.display = 'none';
    }

    if (result.previewUrl) {
      testLink.href = result.previewUrl;
      testLink.style.pointerEvents = 'auto';
      testLink.style.opacity = '1';
    }

    saveBtn.disabled = name.length === 0 || name.length > 32;
  }

  private bindEvents(): void {
    // Dismiss warning
    this.root
      .querySelector<HTMLButtonElement>('[data-action="dismiss-warning"]')
      ?.addEventListener('click', () => {
        this.hasWarning = false;
        this.render();
      });

    // Opening Behavior
    this.root.querySelectorAll<HTMLButtonElement>('[data-action="set-open-tab"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const openInNewTab = btn.dataset.value === 'true';
        this.preferences = await updateGeneralPreferences({ openInNewTab });
        this.render();
        this.showToast(
          openInNewTab ? 'Tools will open in a new tab.' : 'Tools will open in the current tab.'
        );
      });
    });

    // Trigger Placement
    this.root
      .querySelectorAll<HTMLButtonElement>('[data-action="set-placement"]')
      .forEach((btn) => {
        btn.addEventListener('click', async () => {
          const triggerPlacement = btn.dataset.value as TriggerPlacement;
          this.preferences = await updateGeneralPreferences({ triggerPlacement });
          this.render();
          this.showToast(
            triggerPlacement === 'header-pill'
              ? 'Repo Header Pill enabled.'
              : 'Edge Capsule fallback enabled.'
          );
        });
      });

    // Appearance Theme (synced between top bar and Preferences card)
    this.root.querySelectorAll<HTMLButtonElement>('[data-action="set-theme"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const themeMode = btn.dataset.value as ThemeMode;
        this.preferences = await updateGeneralPreferences({ themeMode });
        this.render();
      });
    });

    // Built-in toggle switches
    this.root
      .querySelectorAll<HTMLInputElement>('[data-action="toggle-builtin"]')
      .forEach((input) => {
        input.addEventListener('change', async () => {
          const id = input.dataset.builtinId as BuiltinToolId;
          try {
            this.preferences = await toggleBuiltinToolEnabled(id, input.checked);
            this.render();
          } catch (err) {
            this.showToast(err instanceof Error ? err.message : 'Unable to update tool.', 'error');
            this.render();
          }
        });
      });

    // Pin / Unpin buttons (built-in + custom)
    this.root.querySelectorAll<HTMLButtonElement>('[data-action="pin-tool"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const toolId = btn.dataset.toolId;
        if (!toolId) return;
        const result = await toggleToolPinned(toolId);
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
      });
    });

    // Reset Built-in Defaults
    this.root
      .querySelector<HTMLButtonElement>('[data-action="reset-builtins"]')
      ?.addEventListener('click', async () => {
        const confirmed = window.confirm(
          'Reset built-in tools to their default order, visibility, and pinned defaults? Your custom tools will be kept.'
        );
        if (!confirmed) return;
        this.preferences = await resetBuiltinDefaults();
        this.render();
        this.showToast('Built-in tools restored to defaults.');
      });

    // Open Add Custom Tool form
    this.root
      .querySelector<HTMLButtonElement>('[data-action="open-add-form"]')
      ?.addEventListener('click', () => {
        this.formState = {
          open: true,
          editingId: null,
          name: '',
          subtitle: '',
          urlTemplate: '',
          activationMode: 'all',
          extensionsText: '',
        };
        this.render();
        this.root.querySelector<HTMLInputElement>('#gs-custom-name')?.focus();
      });

    // Edit Custom Tool
    this.root.querySelectorAll<HTMLButtonElement>('[data-action="edit-custom"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.customId;
        const found = this.preferences?.customTools.find((t) => t.id === id);
        if (!found) return;
        this.openEditForm(found);
      });
    });

    // Delete Custom Tool
    this.root
      .querySelectorAll<HTMLButtonElement>('[data-action="delete-custom"]')
      .forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.customId;
          if (!id) return;
          this.preferences = await deleteCustomTool(id);
          if (this.formState.editingId === id) {
            this.formState.open = false;
            this.formState.editingId = null;
          }
          this.render();
          this.showToast('Custom tool deleted.');
        });
      });

    // Toggle Custom Tool enabled
    this.root
      .querySelectorAll<HTMLInputElement>('[data-action="toggle-custom"]')
      .forEach((input) => {
        input.addEventListener('change', async () => {
          const id = input.dataset.customId;
          if (!id) return;
          try {
            this.preferences = await toggleCustomToolEnabled(id, input.checked);
            this.render();
          } catch (err) {
            this.showToast(
              err instanceof Error ? err.message : 'Unable to update custom tool.',
              'error'
            );
            this.render();
          }
        });
      });

    // Inline Custom Tool Form events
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
      name: tool.name,
      subtitle: tool.subtitle || '',
      urlTemplate: tool.urlTemplate,
      activationMode: mode,
      extensionsText: tool.fileExtensions?.join(', ') || '',
    };
    this.render();
    this.root.querySelector<HTMLInputElement>('#gs-custom-name')?.focus();
  }

  private bindCustomFormEvents(): void {
    const nameInput = this.root.querySelector<HTMLInputElement>('#gs-custom-name');
    const subtitleInput = this.root.querySelector<HTMLInputElement>('#gs-custom-subtitle');
    const templateInput = this.root.querySelector<HTMLInputElement>('#gs-custom-template');
    const condSelect = this.root.querySelector<HTMLSelectElement>('#gs-custom-condition');
    const extInput = this.root.querySelector<HTMLInputElement>('#gs-custom-extensions');
    const saveBtn = this.root.querySelector<HTMLButtonElement>('#gs-custom-save-btn');
    const cancelBtn = this.root.querySelector<HTMLButtonElement>(
      '[data-action="cancel-custom-form"]'
    );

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

    this.root.querySelectorAll<HTMLButtonElement>('[data-insert-token]').forEach((chip) => {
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
      this.render();
    });

    saveBtn?.addEventListener('click', async () => {
      const mode = this.formState.activationMode;
      const payload = {
        name: this.formState.name,
        subtitle: this.formState.subtitle,
        urlTemplate: this.formState.urlTemplate,
        requiresFilePath: mode !== 'all',
        fileExtensions:
          mode === 'extensions' ? normalizeExtensions(this.formState.extensionsText) : [],
      };

      try {
        if (this.formState.editingId) {
          this.preferences = await updateCustomTool(this.formState.editingId, payload);
          this.showToast(`Updated "${payload.name.trim()}".`);
        } else {
          const result = await addCustomTool(payload);
          this.preferences = result.preferences;
          this.showToast(`Added "${result.created.name}".`);
        }

        this.formState = {
          open: false,
          editingId: null,
          name: '',
          subtitle: '',
          urlTemplate: '',
          activationMode: 'all',
          extensionsText: '',
        };
        this.render();
      } catch (err) {
        this.showToast(err instanceof Error ? err.message : 'Failed to save custom tool.', 'error');
      }
    });
  }

  private initSortables(): void {
    const builtinList = this.root.querySelector<HTMLElement>('#gs-builtin-list');
    if (builtinList) {
      this.builtinSortable = new Sortable(builtinList, {
        handle: '.gs-drag-handle',
        animation: 150,
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        onEnd: async () => {
          const order: BuiltinToolId[] = [];
          builtinList
            .querySelectorAll<HTMLElement>('.gs-tool-row[data-builtin-id]')
            .forEach((el) => {
              const id = el.dataset.builtinId as BuiltinToolId | undefined;
              if (id) order.push(id);
            });
          if (order.length === 9) {
            try {
              this.preferences = await saveBuiltinToolOrder(order);
              this.showToast('Built-in tool order saved.');
            } catch (err) {
              this.showToast(
                err instanceof Error ? err.message : 'Failed to save tool order.',
                'error'
              );
              this.render();
            }
          }
        },
      });
    }

    const customList = this.root.querySelector<HTMLElement>('#gs-custom-list');
    if (customList && (this.preferences?.customTools.length ?? 0) > 1) {
      this.customSortable = new Sortable(customList, {
        handle: '.gs-drag-handle',
        animation: 150,
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        onEnd: async () => {
          const ids: string[] = [];
          customList.querySelectorAll<HTMLElement>('.gs-tool-row[data-custom-id]').forEach((el) => {
            const id = el.dataset.customId;
            if (id) ids.push(id);
          });
          if (ids.length > 0) {
            this.preferences = await reorderCustomTools(ids);
            this.showToast('Custom tool order saved.');
          }
        },
      });
    }
  }
}
