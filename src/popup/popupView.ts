/**
 * Popup View Renderer & State Controller
 * - Distinct QUICK LAUNCH · PINNED vs QUICK LAUNCH · SUGGESTED headers (P2-05)
 * - Explicit condition / Ready badges on pinned conditional tiles (P2-05)
 * - Inline error banner for failed storage/navigation operations (P2-01)
 */

import { getBrandIconSvg, getToolIconSvg, UI_ICONS } from '@/lib/icons';
import { resolvePopupQuickLaunch } from '@/lib/toolStateManager';
import type {
  FileContext,
  PageContextResponse,
  ResolvedTheme,
  ResolvedToolItem,
  UserPreferencesV2,
} from '@/lib/types';

export interface PopupViewState {
  preferences: UserPreferencesV2;
  context: PageContextResponse | null;
  theme: ResolvedTheme;
  errorMessage?: string | null;
}

export interface PopupViewHandlers {
  onLaunchTool: (url: string) => void;
  onToggleNewTab: (openInNewTab: boolean) => void;
  onOpenOptions: (focusCustomForm?: boolean) => void;
  onOpenGitHub: () => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatFilePathPill(fileContext: FileContext): string {
  let decoded = fileContext.filePath;
  try {
    decoded = decodeURIComponent(fileContext.filePath);
  } catch {
    decoded = fileContext.filePath;
  }
  const parts = decoded.split('/');
  if (parts.length <= 2) {
    return `${fileContext.ref}/${decoded}`;
  }
  return parts.slice(-2).join('/');
}

export function renderPopupHtml(state: PopupViewState): string {
  const { preferences, context, theme, errorMessage } = state;

  if (context?.repoContext) {
    return renderRepoDetectedHtml(preferences, context, theme, errorMessage ?? null);
  }

  return renderEmptyStateHtml(preferences, theme, errorMessage ?? null);
}

function renderRepoDetectedHtml(
  preferences: UserPreferencesV2,
  context: PageContextResponse,
  theme: ResolvedTheme,
  errorMessage: string | null
): string {
  const repo = context.repoContext;
  if (!repo) return '';

  const tools = context.toolStates;
  const quickLaunch = resolvePopupQuickLaunch(tools, preferences.pinnedToolIds);
  const quickIds = new Set(quickLaunch.items.map((t) => t.id));
  const remaining = tools.filter((t) => !quickIds.has(t.id));

  const subPill = context.fileContext
    ? `<div class="gs-file-pill" title="${escapeHtml(`${context.fileContext.ref}/${context.fileContext.filePath}`)}">${escapeHtml(formatFilePathPill(context.fileContext))}</div>`
    : context.branchOrRef
      ? `<div class="gs-branch-pill">${escapeHtml(context.branchOrRef)}</div>`
      : '';

  const quickLabel =
    quickLaunch.mode === 'pinned' ? 'QUICK LAUNCH · PINNED' : 'QUICK LAUNCH · SUGGESTED';

  const pinnedMarkup = quickLaunch.items
    .map((tool) => {
      const iconSvg = getToolIconSvg(tool.id, { disabled: !tool.available, theme, size: 20 });
      const isDisabled = !tool.available || !tool.url;
      const isUnlockedConditional = tool.isConditional && tool.available;
      const urlAttr = !isDisabled && tool.url ? ` data-launch-url="${escapeHtml(tool.url)}"` : '';

      const cardClasses = [
        'gs-pinned-card',
        isUnlockedConditional ? 'gs-pinned-card--unlocked' : '',
        isDisabled ? 'gs-pinned-card--disabled' : '',
      ]
        .filter(Boolean)
        .join(' ');

      let badgeHtml = '';
      if (isDisabled && tool.conditionBadge) {
        badgeHtml = `<span class="gs-pill gs-pill--condition gs-pinned-badge">${escapeHtml(tool.conditionBadge)}</span>`;
      } else if (isUnlockedConditional) {
        badgeHtml = '<span class="gs-pill gs-pill--ready gs-pinned-badge">Ready</span>';
      }

      return `<button type="button" class="${cardClasses}" data-focus-key="tool:${escapeHtml(tool.id)}" data-tool-id="${escapeHtml(tool.id)}"${urlAttr}${isDisabled ? ' disabled' : ''} title="${escapeHtml(tool.url || tool.disabledTooltip || tool.name)}">
        <span>${iconSvg}</span>
        <span class="gs-pinned-meta">
          <span class="gs-pinned-name">${escapeHtml(tool.name)}</span>
          ${badgeHtml || `<span class="gs-pinned-sub">${escapeHtml(tool.compactSubtitle)}</span>`}
        </span>
      </button>`;
    })
    .join('');

  const renderRow = (tool: ResolvedToolItem): string => {
    const iconSvg = getToolIconSvg(tool.id, { disabled: !tool.available, theme, size: 20 });
    const isUnlockedConditional = tool.isConditional && tool.available;
    const isDisabled = !tool.available || !tool.url;

    const rowClasses = [
      'gs-row',
      isUnlockedConditional ? 'gs-row--unlocked' : '',
      isDisabled ? 'gs-row--disabled' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const subtitle = isDisabled
      ? tool.disabledTitle || tool.subtitle
      : tool.unlockedSubtitle || tool.subtitle;

    let rightHtml = '';
    if (isDisabled) {
      if (tool.conditionBadge) {
        rightHtml += `<span class="gs-pill gs-pill--condition">${escapeHtml(tool.conditionBadge)}</span>`;
      }
    } else {
      if (tool.isCustom) {
        rightHtml += '<span class="gs-pill gs-pill--custom">Custom</span>';
      }
      if (isUnlockedConditional) {
        rightHtml += '<span class="gs-pill gs-pill--ready">Ready</span>';
      }
      rightHtml += `<span class="gs-arrow">${UI_ICONS.arrowUpRight}</span>`;
    }

    const urlAttr = tool.url && !isDisabled ? ` data-launch-url="${escapeHtml(tool.url)}"` : '';

    return `<button type="button" class="${rowClasses}" data-focus-key="tool:${escapeHtml(tool.id)}" data-tool-id="${escapeHtml(tool.id)}"${urlAttr}${isDisabled ? ' disabled' : ''} title="${escapeHtml(tool.url || tool.disabledTooltip || tool.name)}">
      <span>${iconSvg}</span>
      <span class="gs-row-meta">
        <span class="gs-row-name">${escapeHtml(tool.name)}</span>
        <span class="gs-row-sub">${escapeHtml(subtitle)}</span>
      </span>
      <span class="gs-row-right">${rightHtml}</span>
    </button>`;
  };

  const themeBadgeLabel = theme === 'dark' ? '☾ Dark' : '☀ Light';
  const errorHtml = errorMessage
    ? `<div class="gs-popup-error" role="alert">${escapeHtml(errorMessage)}</div>`
    : '';

  return `
    <div class="gs-popup" data-state="repo">
      <header class="gs-popup-header">
        <div class="gs-popup-header-top">
          <div class="gs-popup-brand">
            ${getBrandIconSvg(16)}
            <span class="gs-status-dot" aria-hidden="true"></span>
            <span class="gs-popup-title" title="${escapeHtml(`${repo.owner}/${repo.repo}`)}">
              <span class="gs-popup-owner">${escapeHtml(repo.owner)} /</span> ${escapeHtml(repo.repo)}
            </span>
          </div>
          <button type="button" class="gs-icon-btn" data-action="open-options" data-focus-key="header-options" aria-label="Open GitHub Switcher settings" title="Settings">
            ${UI_ICONS.gear}
          </button>
        </div>
        ${subPill}
      </header>
      ${errorHtml}
      <main class="gs-popup-body">
        ${
          quickLaunch.items.length > 0
            ? `<section aria-label="${quickLabel}">
                <div class="gs-section-label">${quickLabel}</div>
                <div class="gs-pinned-grid">${pinnedMarkup}</div>
              </section>`
            : ''
        }
        ${
          remaining.length > 0
            ? `<section aria-label="All Tools">
                <div class="gs-section-label">ALL TOOLS (${remaining.length} MORE)</div>
                <div class="gs-list">${remaining.map(renderRow).join('')}</div>
              </section>`
            : ''
        }
      </main>
      <footer class="gs-popup-footer">
        <label class="gs-toggle-label">
          <span class="gs-switch">
            <input type="checkbox" data-action="toggle-new-tab" data-focus-key="toggle-new-tab" ${preferences.openInNewTab ? 'checked' : ''} aria-label="Open in new tab" />
            <span class="gs-switch-track"></span>
          </span>
          <span>New tab</span>
        </label>
        <span class="gs-theme-badge">${themeBadgeLabel}</span>
        <span class="gs-footer-actions">
          <button type="button" class="gs-footer-link" data-action="open-add-custom" data-focus-key="open-add-custom">+ Add</button>
          <button type="button" class="gs-footer-link gs-footer-link--muted" data-action="open-options" data-focus-key="footer-options">Settings</button>
        </span>
      </footer>
    </div>
  `;
}

function renderEmptyStateHtml(
  preferences: UserPreferencesV2,
  theme: ResolvedTheme,
  errorMessage: string | null
): string {
  const disabledSet = new Set<string>(preferences.disabledBuiltins);
  const enabledBuiltinIds = preferences.builtinOrder.filter((id) => !disabledSet.has(id));
  const enabledCustomTools = preferences.customTools.filter((t) => t.enabled);

  const allPreviewIds = [...enabledBuiltinIds, ...enabledCustomTools.map(() => 'custom')];
  const totalEnabled = allPreviewIds.length;
  const shownIcons = allPreviewIds.slice(0, 7);
  const extraCount = Math.max(0, totalEnabled - shownIcons.length);

  const summaryDetail = `${enabledBuiltinIds.length} built-in · ${enabledCustomTools.length} custom`;
  const errorHtml = errorMessage
    ? `<div class="gs-popup-error" role="alert">${escapeHtml(errorMessage)}</div>`
    : '';

  return `
    <div class="gs-popup" data-state="empty">
      <header class="gs-popup-header">
        <div class="gs-popup-header-top">
          <div class="gs-popup-brand">
            ${getBrandIconSvg(16)}
            <span class="gs-popup-title">GitHub Switcher</span>
            <span class="gs-version-pill">v2.0</span>
          </div>
          <button type="button" class="gs-icon-btn" data-action="open-options" data-focus-key="header-options" aria-label="Open GitHub Switcher settings" title="Settings">
            ${UI_ICONS.gear}
          </button>
        </div>
      </header>
      ${errorHtml}
      <main class="gs-empty-body">
        <div class="gs-empty-emblem">${getBrandIconSvg(36)}</div>
        <h1 class="gs-empty-title">Open any GitHub repository</h1>
        <p class="gs-empty-desc">
          Visit a github.com/{owner}/{repo} page to launch AI docs, cloud IDEs, and file history tools in one click.
        </p>
        <div class="gs-empty-pill">No GitHub repository detected on this tab</div>
        <div class="gs-empty-actions">
          <button type="button" class="gs-btn-primary" data-action="open-github" data-focus-key="open-github">
            Open github.com ${UI_ICONS.arrowUpRight}
          </button>
          <button type="button" class="gs-btn-secondary" data-action="open-add-custom" data-focus-key="open-add-custom">
            Manage &amp; Add Custom Tools
          </button>
        </div>
        <div class="gs-summary-card">
          <div class="gs-summary-title">${totalEnabled} tools enabled (${summaryDetail})</div>
          <div class="gs-summary-icons">
            ${shownIcons.map((id) => getToolIconSvg(id, { theme, size: 20 })).join('')}
            ${extraCount > 0 ? `<span class="gs-summary-more">+${extraCount}</span>` : ''}
          </div>
        </div>
      </main>
      <footer class="gs-privacy-footer">
        <span class="gs-privacy-note">✓ Storage only · No account access</span>
        <button type="button" class="gs-footer-link" data-action="open-options" data-focus-key="footer-options">Settings</button>
      </footer>
    </div>
  `;
}

function escapeAttrSelector(value: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/["\\]/g, '\\$&');
}

export function mountPopupView(
  container: HTMLElement,
  state: PopupViewState,
  handlers: PopupViewHandlers
): void {
  // Capture scroll position and active control focus before DOM replacement (R2-P2-01)
  const prevScrollTop = container.querySelector<HTMLElement>('.gs-popup-body')?.scrollTop ?? 0;
  const activeEl = document.activeElement as HTMLElement | null;
  const activeFocusKey =
    activeEl && container.contains(activeEl) ? activeEl.dataset.focusKey || null : null;
  const activeAction =
    activeEl && container.contains(activeEl) ? activeEl.dataset.action || null : null;

  document.documentElement.setAttribute('data-theme', state.theme);
  container.innerHTML = renderPopupHtml(state);

  const nextBody = container.querySelector<HTMLElement>('.gs-popup-body');
  if (nextBody && prevScrollTop > 0) {
    nextBody.scrollTop = prevScrollTop;
  }

  container.querySelectorAll<HTMLButtonElement>('[data-launch-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const url = btn.dataset.launchUrl;
      if (url) {
        handlers.onLaunchTool(url);
      }
    });
  });

  const toggle = container.querySelector<HTMLInputElement>('[data-action="toggle-new-tab"]');
  toggle?.addEventListener('change', (e) => {
    handlers.onToggleNewTab((e.target as HTMLInputElement).checked);
  });

  container.querySelectorAll<HTMLButtonElement>('[data-action="open-options"]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onOpenOptions(false));
  });

  container
    .querySelectorAll<HTMLButtonElement>('[data-action="open-add-custom"]')
    .forEach((btn) => {
      btn.addEventListener('click', () => handlers.onOpenOptions(true));
    });

  const openGithubBtn = container.querySelector<HTMLButtonElement>('[data-action="open-github"]');
  openGithubBtn?.addEventListener('click', () => handlers.onOpenGitHub());

  // Restore focus cleanly without jumping scroll position
  if (activeFocusKey) {
    const target = container.querySelector<HTMLElement>(
      `[data-focus-key="${escapeAttrSelector(activeFocusKey)}"]`
    );
    if (target && !target.hasAttribute('disabled')) {
      target.focus({ preventScroll: true });
      return;
    }
  }
  if (activeAction) {
    const fallback = container.querySelector<HTMLElement>(
      `[data-action="${escapeAttrSelector(activeAction)}"]`
    );
    if (fallback && !fallback.hasAttribute('disabled')) {
      fallback.focus({ preventScroll: true });
    }
  }
}
