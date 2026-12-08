/**
 * LauncherPopover component (Responsive 336px Shadow DOM Grouped Popover)
 * Direction A (GitHub Primer Seamless):
 * - Non-modal accessible dialog with logical Tab flow, Up/Down keyboard navigation, and focus restoration
 * - WCAG AA contrast across Dark & Light tokens + 44px standard tool row height (A06)
 * - Focusable conditional rows with aria-describedby tooltips (WCAG 1.4.13)
 * - Viewport-clamped width & height for narrow/short viewports (e.g. 320x450)
 * - Inline Quick-Add drawer with clear Sample vs Live preview distinction
 */

import { getBrandIconSvg, getToolIconSvg, UI_ICONS } from '@/lib/icons';
import { addCustomTool } from '@/lib/optionsStateManager';
import { createCustomToolId } from '@/lib/storage';
import type {
  FileContext,
  RepositoryContext,
  ResolvedTheme,
  ResolvedToolItem,
  TriggerPlacement,
} from '@/lib/types';
import { generateSafeToolUrl } from '@/lib/urlGenerator';
import {
  ALLOWED_PLACEHOLDERS,
  hasControlCharacters,
  validateCustomUrlTemplate,
} from '@/lib/urlValidator';

export interface PopoverRenderData {
  repoContext: RepositoryContext;
  fileContext: FileContext | null;
  branchOrRef: string | null;
  theme: ResolvedTheme;
  openInNewTab: boolean;
  tools: ResolvedToolItem[];
}

export type PopoverCloseReason = 'keyboard' | 'outside' | 'launch' | 'programmatic';

export interface PopoverCallbacks {
  onClose: (reason: PopoverCloseReason) => void;
  onToggleNewTab: (openInNewTab: boolean) => void;
  onOpenOptions: () => void;
  onCustomToolAdded: () => void;
  /** Optional host lifecycle check (returns false if route/navGeneration/instance changed) */
  isContextActive?: (capturedHref: string) => boolean;
}

const POPOVER_MAX_WIDTH = 336;
const VIEWPORT_MARGIN = 12;

const POPOVER_STYLES = `
  :host {
    all: initial;
    position: fixed;
    z-index: 2147483000;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }

  * {
    box-sizing: border-box;
  }

  :host([data-theme="dark"]) {
    --gs-surface: #161B22;
    --gs-surface-raised: #1C2128;
    --gs-surface-hover: #21262D;
    --gs-surface-active: #262C36;
    --gs-footer-bg: #0D1117;
    --gs-canvas: #0D1117;
    --gs-border: #30363D;
    --gs-border-muted: #2B3138;
    --gs-text-primary: #E6EDF3;
    --gs-text-secondary: #A5B0BC;
    --gs-text-muted: #9DA7B3;
    --gs-disabled-name: #B1BAC4;
    --gs-disabled-sub: #9DA7B3;
    --gs-accent: #1F6FEB;
    --gs-accent-hover: #1858C7;
    --gs-accent-ring: #388BFD;
    --gs-accent-text: #79C0FF;
    --gs-accent-subtle: rgba(56, 139, 253, 0.16);
    --gs-accent-border: rgba(88, 166, 255, 0.5);
    --gs-green: #3FB950;
    --gs-green-text: #56D364;
    --gs-green-subtle: rgba(46, 160, 67, 0.16);
    --gs-green-border: rgba(63, 185, 80, 0.5);
    --gs-red: #FF7B72;
    --gs-red-subtle: rgba(248, 81, 73, 0.14);
    --gs-disabled-pill-bg: #21262D;
    --gs-disabled-pill-border: #484F58;
    --gs-disabled-pill-text: #C9D1D9;
    --gs-toggle-off: #3D444D;
    --gs-shadow: 0 16px 40px rgba(1, 4, 9, 0.72), 0 0 0 1px rgba(48, 54, 61, 0.95);
  }

  :host([data-theme="light"]) {
    --gs-surface: #FFFFFF;
    --gs-surface-raised: #F6F8FA;
    --gs-surface-hover: #F3F4F6;
    --gs-surface-active: #EAEEF2;
    --gs-footer-bg: #F6F8FA;
    --gs-canvas: #F6F8FA;
    --gs-border: #D0D7DE;
    --gs-border-muted: #D8DEE4;
    --gs-text-primary: #1F2328;
    --gs-text-secondary: #57606A;
    --gs-text-muted: #57606A;
    --gs-disabled-name: #424A53;
    --gs-disabled-sub: #57606A;
    --gs-accent: #0969DA;
    --gs-accent-hover: #0860CA;
    --gs-accent-ring: #0969DA;
    --gs-accent-text: #0969DA;
    --gs-accent-subtle: #DDF4FF;
    --gs-accent-border: #54AEFF;
    --gs-green: #1A7F37;
    --gs-green-text: #116329;
    --gs-green-subtle: #DAFBE1;
    --gs-green-border: #4AC26B;
    --gs-red: #CF222E;
    --gs-red-subtle: #FFEBE9;
    --gs-disabled-pill-bg: #F3F4F6;
    --gs-disabled-pill-border: #B8C1CC;
    --gs-disabled-pill-text: #424A53;
    --gs-toggle-off: #B8C1CC;
    --gs-shadow: 0 16px 36px rgba(31, 35, 40, 0.16), 0 0 0 1px rgba(208, 215, 222, 0.95);
  }

  .gs-popover {
    width: min(336px, calc(100vw - 24px));
    max-height: var(--gs-popover-max-height, calc(100vh - 24px));
    display: flex;
    flex-direction: column;
    background: var(--gs-surface);
    border-radius: 12px;
    box-shadow: var(--gs-shadow);
    color: var(--gs-text-primary);
    overflow: hidden;
    overscroll-behavior: contain;
    animation: gs-pop-in 120ms cubic-bezier(0.2, 0, 0, 1);
  }

  @keyframes gs-pop-in {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.985);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  /* Header */
  .gs-header {
    padding: 10px 12px 9px;
    border-bottom: 1px solid var(--gs-border);
    background: var(--gs-surface);
    flex-shrink: 0;
  }

  .gs-header-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .gs-repo-ident {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }

  .gs-repo-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--gs-text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gs-repo-owner {
    color: var(--gs-text-secondary);
    font-weight: 500;
  }

  .gs-branch-pill {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    border-radius: 999px;
    font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
    font-size: 10.5px;
    color: var(--gs-text-secondary);
    background: var(--gs-surface-raised);
    border: 1px solid var(--gs-border);
    max-width: 108px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex-shrink: 0;
  }

  .gs-file-pill {
    margin-top: 6px;
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    height: 22px;
    padding: 0 9px;
    border-radius: 999px;
    font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11px;
    font-weight: 500;
    color: var(--gs-green-text);
    background: var(--gs-green-subtle);
    border: 1px solid var(--gs-green-border);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gs-icon-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    border-radius: 6px;
    border: 1px solid var(--gs-border);
    background: var(--gs-surface-raised);
    color: var(--gs-text-secondary);
    cursor: pointer;
    flex-shrink: 0;
    transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
  }

  .gs-icon-btn:hover {
    background: var(--gs-surface-hover);
    color: var(--gs-text-primary);
  }

  .gs-icon-btn:focus-visible {
    outline: 2px solid var(--gs-accent-ring);
    outline-offset: 1px;
  }

  /* Inline status notice (e.g. after Save & Add on repo root) */
  .gs-notice {
    margin: 8px 10px 0;
    padding: 7px 10px;
    border-radius: 8px;
    font-size: 11.5px;
    font-weight: 500;
    color: var(--gs-green-text);
    background: var(--gs-green-subtle);
    border: 1px solid var(--gs-green-border);
  }

  /* Scrollable body */
  .gs-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    padding: 7px 10px 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .gs-group {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .gs-group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 2px 4px;
  }

  .gs-group-title {
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.055em;
    text-transform: uppercase;
    color: var(--gs-text-muted);
  }

  .gs-ready-count {
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 7px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--gs-green-text);
    background: var(--gs-green-subtle);
    border: 1px solid var(--gs-green-border);
  }

  /* Standard 44px tool rows (A06) */
  .gs-row-wrap {
    position: relative;
  }

  .gs-tool-row {
    appearance: none;
    width: 100%;
    text-align: left;
    font-family: inherit;
    background: transparent;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 6px 8px;
    border-radius: 8px;
    border: 1px solid transparent;
    text-decoration: none;
    color: var(--gs-text-primary);
    cursor: pointer;
    transition: background-color 110ms ease, border-color 110ms ease;
  }

  .gs-tool-row:hover {
    background: var(--gs-surface-hover);
    border-color: var(--gs-border);
  }

  .gs-tool-row:focus-visible {
    outline: none;
    background: var(--gs-surface-hover);
    border-color: var(--gs-accent-ring);
    box-shadow: 0 0 0 2px var(--gs-accent-subtle);
  }

  .gs-tool-row--unlocked {
    background: var(--gs-green-subtle);
    border-color: var(--gs-green-border);
  }

  .gs-tool-row--unlocked:hover {
    filter: brightness(1.03);
    border-color: var(--gs-green);
  }

  /* Accessible disabled state: no low-contrast opacity stacking; clear dashed outline & badge */
  .gs-tool-row--disabled {
    cursor: not-allowed;
    border: 1px dashed var(--gs-border-muted);
    background: transparent;
  }

  .gs-tool-row--disabled:hover {
    background: var(--gs-surface-raised);
    border-color: var(--gs-border);
  }

  .gs-tool-icon {
    width: 20px;
    height: 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .gs-tool-meta {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    flex: 1;
  }

  .gs-tool-name {
    font-size: 13px;
    font-weight: 600;
    line-height: 1.25;
    color: var(--gs-text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gs-tool-row--disabled .gs-tool-name {
    color: var(--gs-disabled-name);
    font-weight: 500;
  }

  .gs-tool-sub {
    font-size: 11.5px;
    line-height: 1.25;
    color: var(--gs-text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gs-tool-row--disabled .gs-tool-sub {
    color: var(--gs-disabled-sub);
  }

  .gs-tool-row--unlocked .gs-tool-sub {
    color: var(--gs-green-text);
  }

  .gs-tool-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .gs-arrow {
    color: var(--gs-text-muted);
    display: inline-flex;
    align-items: center;
  }

  .gs-tool-row:hover .gs-arrow {
    color: var(--gs-accent-text);
  }

  .gs-hover-chip {
    display: none;
    align-items: center;
    gap: 3px;
    height: 20px;
    padding: 0 7px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--gs-accent-text);
    background: var(--gs-accent-subtle);
    border: 1px solid var(--gs-accent-border);
  }

  .gs-tool-row:not(.gs-tool-row--disabled):not(.gs-tool-row--unlocked):hover .gs-hover-chip {
    display: inline-flex;
  }

  .gs-tool-row:not(.gs-tool-row--disabled):not(.gs-tool-row--unlocked):hover .gs-arrow--default {
    display: none;
  }

  .gs-pill {
    display: inline-flex;
    align-items: center;
    height: 19px;
    padding: 0 7px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 600;
    white-space: nowrap;
  }

  .gs-pill--condition {
    background: var(--gs-disabled-pill-bg);
    border: 1px solid var(--gs-disabled-pill-border);
    color: var(--gs-disabled-pill-text);
  }

  .gs-pill--custom {
    background: var(--gs-accent-subtle);
    border: 1px solid var(--gs-accent-border);
    color: var(--gs-accent-text);
  }

  .gs-pill--ready {
    background: var(--gs-green-subtle);
    border: 1px solid var(--gs-green-border);
    color: var(--gs-green-text);
  }

  /* Accessible hoverable & focusable tooltip (WCAG 1.4.13) */
  .gs-tooltip {
    display: none;
    position: absolute;
    left: 4px;
    right: 4px;
    bottom: calc(100% + 4px);
    padding: 9px 11px;
    border-radius: 8px;
    background: var(--gs-canvas);
    border: 1px solid var(--gs-accent-ring);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
    z-index: 20;
  }

  .gs-row-wrap--disabled:hover .gs-tooltip,
  .gs-row-wrap--disabled:focus-within .gs-tooltip {
    display: block;
  }

  .gs-row-wrap--disabled.gs-tooltip-dismissed .gs-tooltip {
    display: none;
  }

  .gs-tooltip-title {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--gs-accent-text);
    margin-bottom: 3px;
  }

  .gs-tooltip-body {
    font-size: 11px;
    line-height: 1.4;
    color: var(--gs-text-primary);
  }

  /* 3-col compact tiles for INSTANT IDE */
  .gs-ide-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 7px;
  }

  .gs-ide-tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 4px;
    padding: 8px 4px;
    border-radius: 8px;
    background: var(--gs-surface-raised);
    border: 1px solid var(--gs-border);
    text-decoration: none;
    color: var(--gs-text-primary);
    cursor: pointer;
    transition: background-color 110ms ease, border-color 110ms ease;
  }

  .gs-ide-tile:hover {
    background: var(--gs-surface-hover);
    border-color: var(--gs-accent-ring);
  }

  .gs-ide-tile:focus-visible {
    outline: none;
    border-color: var(--gs-accent-ring);
    box-shadow: 0 0 0 2px var(--gs-accent-subtle);
  }

  .gs-ide-name {
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.2;
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gs-ide-sub {
    font-size: 10.5px;
    line-height: 1.2;
    color: var(--gs-text-secondary);
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Footer */
  .gs-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 12px;
    border-top: 1px solid var(--gs-border);
    background: var(--gs-footer-bg);
    flex-shrink: 0;
  }

  .gs-toggle-label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--gs-text-secondary);
    cursor: pointer;
    user-select: none;
  }

  .gs-switch {
    position: relative;
    display: inline-block;
    width: 32px;
    height: 18px;
    flex-shrink: 0;
  }

  .gs-switch input {
    opacity: 0;
    width: 0;
    height: 0;
    position: absolute;
  }

  .gs-switch-track {
    position: absolute;
    inset: 0;
    border-radius: 999px;
    background: var(--gs-toggle-off);
    transition: background-color 140ms ease;
  }

  .gs-switch-track::after {
    content: "";
    position: absolute;
    width: 14px;
    height: 14px;
    left: 2px;
    top: 2px;
    border-radius: 50%;
    background: #FFFFFF;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
    transition: transform 140ms ease;
  }

  .gs-switch input:checked + .gs-switch-track {
    background: var(--gs-accent);
  }

  .gs-switch input:checked + .gs-switch-track::after {
    transform: translateX(14px);
  }

  .gs-switch input:focus-visible + .gs-switch-track {
    box-shadow: 0 0 0 2px var(--gs-accent-ring);
  }

  .gs-link-btn {
    appearance: none;
    background: none;
    border: none;
    padding: 4px 6px;
    border-radius: 6px;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    color: var(--gs-accent-text);
    cursor: pointer;
    transition: background-color 110ms ease;
  }

  .gs-link-btn:hover {
    background: var(--gs-accent-subtle);
  }

  .gs-link-btn:focus-visible {
    outline: 2px solid var(--gs-accent-ring);
    outline-offset: 1px;
  }

  /* Quick Add inline slide-over view (A06) */
  .gs-quick-add {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    animation: gs-slide-in 160ms ease-out;
  }

  @keyframes gs-slide-in {
    from {
      opacity: 0;
      transform: translateX(12px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }

  .gs-qa-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-bottom: 1px solid var(--gs-border);
    flex-shrink: 0;
  }

  .gs-qa-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--gs-text-primary);
  }

  .gs-qa-body {
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .gs-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .gs-field-label {
    font-size: 11.5px;
    font-weight: 500;
    color: var(--gs-text-secondary);
  }

  .gs-input {
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border-radius: 6px;
    border: 1px solid var(--gs-border);
    background: var(--gs-canvas);
    color: var(--gs-text-primary);
    font-family: inherit;
    font-size: 12.5px;
  }

  .gs-input--mono {
    font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11.5px;
  }

  .gs-input:focus {
    outline: none;
    border-color: var(--gs-accent-ring);
    box-shadow: 0 0 0 2px var(--gs-accent-subtle);
  }

  .gs-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .gs-chip {
    appearance: none;
    height: 22px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid var(--gs-accent-border);
    background: var(--gs-accent-subtle);
    color: var(--gs-accent-text);
    font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11px;
    cursor: pointer;
  }

  .gs-chip:hover {
    filter: brightness(1.08);
  }

  .gs-preview-box {
    padding: 8px 10px;
    border-radius: 6px;
    font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
    font-size: 11px;
    line-height: 1.4;
    word-break: break-all;
    border: 1px solid var(--gs-border);
    background: var(--gs-canvas);
    color: var(--gs-text-secondary);
  }

  .gs-preview-box--valid {
    border-color: var(--gs-green-border);
    background: var(--gs-green-subtle);
    color: var(--gs-green-text);
  }

  .gs-preview-box--sample {
    border-color: var(--gs-accent-border);
    background: var(--gs-accent-subtle);
    color: var(--gs-accent-text);
  }

  .gs-preview-box--error {
    border-color: var(--gs-red);
    background: var(--gs-red-subtle);
    color: var(--gs-red);
  }

  .gs-qa-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-top: 1px solid var(--gs-border);
    background: var(--gs-footer-bg);
    flex-shrink: 0;
  }

  .gs-primary-btn {
    appearance: none;
    height: 30px;
    padding: 0 12px;
    border-radius: 6px;
    border: none;
    background: var(--gs-accent);
    color: #FFFFFF;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: filter 120ms ease, opacity 120ms ease;
  }

  .gs-primary-btn:hover:not(:disabled) {
    background: var(--gs-accent-hover);
    box-shadow: inset 0 0 0 1px rgba(121, 192, 255, 0.45);
  }

  .gs-primary-btn:focus-visible {
    outline: 2px solid var(--gs-accent-ring);
    outline-offset: 2px;
  }

  .gs-primary-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .gs-empty-hint {
    padding: 14px 10px;
    text-align: center;
    font-size: 12px;
    color: var(--gs-text-secondary);
  }
`;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatFilePillText(fileContext: FileContext): string {
  let decoded = fileContext.filePath;
  try {
    decoded = decodeURIComponent(fileContext.filePath);
  } catch {
    decoded = fileContext.filePath;
  }
  const segments = decoded.split('/');
  if (segments.length <= 2) {
    return `${fileContext.ref}/${decoded}`;
  }
  return segments.slice(-2).join('/');
}

function computeDataSignature(data: PopoverRenderData): string {
  return JSON.stringify({
    r: `${data.repoContext.owner}/${data.repoContext.repo}`,
    f: data.fileContext ? `${data.fileContext.ref}/${data.fileContext.filePath}` : null,
    b: data.branchOrRef,
    t: data.theme,
    n: data.openInNewTab,
    tools: data.tools.map((tool) => [
      tool.id,
      tool.name,
      tool.subtitle,
      tool.available,
      tool.url,
      tool.conditionBadge,
    ]),
  });
}

export class LauncherPopover {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private callbacks: PopoverCallbacks | null = null;
  private currentData: PopoverRenderData | null = null;
  private lastSignature = '';
  private viewMode: 'list' | 'quick-add' = 'list';
  private inlineNotice: string | null = null;
  private quickAddDraftId: string | null = null;
  private outsideListenerBound = false;
  private triggerHostRef: HTMLElement | null = null;
  private openSessionId = 0;
  private activeOpenSessionId: number | null = null;
  private quickAddSessionId = 0;
  private activeQuickAddSessionId: number | null = null;

  public setCallbacks(callbacks: PopoverCallbacks): void {
    this.callbacks = callbacks;
  }

  public setTriggerHost(triggerHost: HTMLElement | null): void {
    this.triggerHostRef = triggerHost;
  }

  public isOpen(): boolean {
    return Boolean(this.host?.isConnected);
  }

  public getShadowRoot(): ShadowRoot | null {
    return this.shadow;
  }

  public show(
    data: PopoverRenderData,
    anchorRect: DOMRect,
    placement: TriggerPlacement,
    triggerHost: HTMLElement | null,
    options?: { focusInitial?: boolean }
  ): void {
    const sessionId = ++this.openSessionId;
    this.activeOpenSessionId = sessionId;
    this.quickAddSessionId += 1;
    this.activeQuickAddSessionId = null;
    this.quickAddDraftId = null;
    this.currentData = data;
    this.lastSignature = computeDataSignature(data);
    this.viewMode = 'list';
    this.inlineNotice = null;
    this.triggerHostRef = triggerHost;

    if (!this.host) {
      this.host = document.createElement('div');
      this.host.id = '__github-switcher-popover-host';
      this.shadow = this.host.attachShadow({ mode: 'open' });
      document.body.appendChild(this.host);
    }

    this.host.setAttribute('data-theme', data.theme);
    this.positionHost(anchorRect, placement);
    this.render();
    this.bindGlobalListeners();

    if (options?.focusInitial !== false) {
      this.focusFirstInteractive();
    }
  }

  public update(data: PopoverRenderData): void {
    const nextSig = computeDataSignature(data);
    this.currentData = data;
    if (!this.host || !this.host.isConnected) {
      return;
    }

    this.host.setAttribute('data-theme', data.theme);

    // Preserve active Quick-Add form draft without tearing down inputs
    if (this.viewMode === 'quick-add') {
      this.lastSignature = nextSig;
      return;
    }

    // Avoid redundant DOM teardown/focus loss on identical data refreshes
    if (nextSig === this.lastSignature) {
      return;
    }
    this.lastSignature = nextSig;

    // Preserve scroll position & active focus across live updates
    const prevScroll = this.shadow?.querySelector<HTMLElement>('.gs-body')?.scrollTop ?? 0;
    const activeEl = this.shadow?.activeElement as HTMLElement | null;
    const focusToolId = activeEl?.dataset.toolId ?? null;
    const focusAction = activeEl?.dataset.action ?? null;

    this.render();

    const body = this.shadow?.querySelector<HTMLElement>('.gs-body');
    if (body) {
      body.scrollTop = prevScroll;
    }
    const safeEscape = (val: string): string =>
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(val)
        : val.replace(/["\\]/g, '\\$&');

    if (focusToolId) {
      this.shadow
        ?.querySelector<HTMLElement>(`[data-tool-id="${safeEscape(focusToolId)}"]`)
        ?.focus();
    } else if (focusAction) {
      this.shadow
        ?.querySelector<HTMLElement>(`[data-action="${safeEscape(focusAction)}"]`)
        ?.focus();
    }
  }

  public reposition(anchorRect: DOMRect, placement: TriggerPlacement): void {
    if (!this.host || !this.host.isConnected) return;
    this.positionHost(anchorRect, placement);
  }

  public hide(): void {
    this.openSessionId += 1;
    this.activeOpenSessionId = null;
    this.quickAddSessionId += 1;
    this.activeQuickAddSessionId = null;
    this.unbindGlobalListeners();
    if (this.host?.parentNode) {
      this.host.parentNode.removeChild(this.host);
    }
    this.host = null;
    this.shadow = null;
    this.currentData = null;
    this.viewMode = 'list';
    this.inlineNotice = null;
    this.quickAddDraftId = null;
    this.lastSignature = '';
  }

  private isSessionStillActive(capturedSessionId: number, capturedHref: string): boolean {
    if (this.activeOpenSessionId !== capturedSessionId || !this.isOpen() || !this.currentData) {
      return false;
    }
    if (typeof window !== 'undefined' && window.location.href !== capturedHref) {
      return false;
    }
    if (this.callbacks?.isContextActive && !this.callbacks.isContextActive(capturedHref)) {
      return false;
    }
    return true;
  }

  private isQuickAddSessionStillActive(
    capturedOpenSessionId: number,
    capturedFormSessionId: number,
    capturedDraftId: string,
    capturedHref: string
  ): boolean {
    if (!this.isSessionStillActive(capturedOpenSessionId, capturedHref)) {
      return false;
    }
    return (
      this.viewMode === 'quick-add' &&
      this.activeQuickAddSessionId === capturedFormSessionId &&
      this.quickAddDraftId === capturedDraftId
    );
  }

  private focusFirstInteractive(): void {
    if (!this.shadow) return;
    const target =
      this.shadow.querySelector<HTMLElement>('[data-launch-link="true"]') ??
      this.shadow.querySelector<HTMLElement>('button, a[href], input');
    target?.focus();
  }

  private positionHost(anchorRect: DOMRect, placement: TriggerPlacement): void {
    if (!this.host) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popoverWidth = Math.min(POPOVER_MAX_WIDTH, Math.max(220, vw - VIEWPORT_MARGIN * 2));

    let top = anchorRect.bottom + 8;
    // Clamp top so narrow/short viewports (e.g. 320x450) always keep popover & footer inside viewport
    const minVisibleHeight = Math.min(260, vh - VIEWPORT_MARGIN * 2);
    if (vh - top - VIEWPORT_MARGIN < minVisibleHeight) {
      top = Math.max(VIEWPORT_MARGIN, vh - minVisibleHeight - VIEWPORT_MARGIN);
    }
    top = Math.max(VIEWPORT_MARGIN, top);

    let left: number;
    if (placement === 'edge-capsule') {
      // Right-anchored edge capsule -> popover expands cleanly leftward, never covering left file tree
      left = anchorRect.right - popoverWidth;
    } else {
      // Header pill -> prefer right-alignment under header actions so left file tree stays unobstructed
      const rightAligned = anchorRect.right - popoverWidth;
      const leftAligned = anchorRect.left;
      if (leftAligned + popoverWidth <= vw - VIEWPORT_MARGIN && leftAligned >= vw * 0.45) {
        left = leftAligned;
      } else {
        left = rightAligned;
      }
    }

    left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - popoverWidth - VIEWPORT_MARGIN));
    const maxHeight = Math.max(160, Math.min(720, Math.floor(vh - top - VIEWPORT_MARGIN)));

    this.host.style.left = `${Math.round(left)}px`;
    this.host.style.top = `${Math.round(top)}px`;
    this.host.style.setProperty('--gs-popover-max-height', `${maxHeight}px`);
  }

  private render(): void {
    if (!this.shadow || !this.currentData) return;

    this.shadow.innerHTML = `<style>${POPOVER_STYLES}</style><div class="gs-popover" role="dialog" aria-label="GitHub Switcher launcher">${
      this.viewMode === 'list' ? this.renderListMarkup() : this.renderQuickAddMarkup()
    }</div>`;

    if (this.viewMode === 'list') {
      this.bindListEvents();
    } else {
      this.bindQuickAddEvents();
    }
  }

  private renderListMarkup(): string {
    const data = this.currentData;
    if (!data) return '';

    const { repoContext, fileContext, branchOrRef, theme, openInNewTab, tools } = data;
    const aiTools = tools.filter((t) => t.group === 'ai');
    const ideTools = tools.filter((t) => t.group === 'ide');
    const fileTools = tools.filter((t) => t.group === 'file');
    const customTools = tools.filter((t) => t.group === 'custom');

    const unlockedFileCount = fileTools.filter((t) => t.available).length;
    const targetAttr = openInNewTab ? ' target="_blank" rel="noopener noreferrer"' : '';
    const hoverLabel = openInNewTab ? 'New Tab' : 'Current Tab';

    const renderStandardRow = (tool: ResolvedToolItem, highlightUnlocked = false): string => {
      const iconSvg = getToolIconSvg(tool.id, {
        disabled: !tool.available,
        theme,
        size: 20,
      });

      if (!tool.available || !tool.url) {
        const tipId = `gs-tip-${tool.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        const badgeHtml = tool.conditionBadge
          ? `<span class="gs-pill gs-pill--condition">${escapeHtml(tool.conditionBadge)}</span>`
          : '';
        const tooltipHtml = tool.disabledTooltip
          ? `<div id="${tipId}" class="gs-tooltip" role="tooltip">
              <div class="gs-tooltip-title">${escapeHtml(tool.disabledTitle || 'Unavailable on this page')}</div>
              <div class="gs-tooltip-body">${escapeHtml(tool.disabledTooltip)}</div>
            </div>`
          : '';

        return `<div class="gs-row-wrap gs-row-wrap--disabled">
          ${tooltipHtml}
          <button type="button" class="gs-tool-row gs-tool-row--disabled" aria-disabled="true" ${
            tool.disabledTooltip ? `aria-describedby="${tipId}"` : ''
          } data-tool-id="${escapeHtml(tool.id)}" data-nav-item="true">
            <span class="gs-tool-icon">${iconSvg}</span>
            <span class="gs-tool-meta">
              <span class="gs-tool-name">${escapeHtml(tool.name)}</span>
              <span class="gs-tool-sub">${escapeHtml(tool.disabledTitle || tool.subtitle)}</span>
            </span>
            <span class="gs-tool-right">${badgeHtml}</span>
          </button>
        </div>`;
      }

      const subtitleText = tool.unlockedSubtitle || tool.subtitle;
      const isHighlighted = highlightUnlocked && tool.isConditional && tool.available;
      const rowClass = isHighlighted ? 'gs-tool-row gs-tool-row--unlocked' : 'gs-tool-row';

      let rightBadges = '';
      if (tool.isCustom) {
        rightBadges += '<span class="gs-pill gs-pill--custom">Custom</span>';
      }
      if (isHighlighted) {
        rightBadges += '<span class="gs-pill gs-pill--ready">Ready</span>';
      } else {
        rightBadges += `<span class="gs-hover-chip">${hoverLabel} ${UI_ICONS.arrowUpRight}</span>`;
      }
      rightBadges += `<span class="gs-arrow gs-arrow--default">${UI_ICONS.arrowUpRight}</span>`;

      return `<div class="gs-row-wrap">
        <a class="${rowClass}" href="${escapeHtml(tool.url)}"${targetAttr} title="${escapeHtml(tool.url)}" data-tool-id="${escapeHtml(tool.id)}" data-launch-link="true" data-nav-item="true">
          <span class="gs-tool-icon">${iconSvg}</span>
          <span class="gs-tool-meta">
            <span class="gs-tool-name">${escapeHtml(tool.name)}</span>
            <span class="gs-tool-sub">${escapeHtml(subtitleText)}</span>
          </span>
          <span class="gs-tool-right">${rightBadges}</span>
        </a>
      </div>`;
    };

    const sections: string[] = [];

    if (aiTools.length > 0) {
      sections.push(`<section class="gs-group" aria-label="AI Understand">
        <div class="gs-group-header"><span class="gs-group-title">AI UNDERSTAND</span></div>
        ${aiTools.map((t) => renderStandardRow(t)).join('')}
      </section>`);
    }

    if (ideTools.length > 0) {
      const cols = Math.min(3, ideTools.length);
      sections.push(`<section class="gs-group" aria-label="Instant IDE">
        <div class="gs-group-header"><span class="gs-group-title">INSTANT IDE</span></div>
        <div class="gs-ide-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">
          ${ideTools
            .map((tool) => {
              const iconSvg = getToolIconSvg(tool.id, {
                disabled: !tool.available,
                theme,
                size: 20,
              });
              const href = tool.url ? ` href="${escapeHtml(tool.url)}"` : '';
              return `<a class="gs-ide-tile"${href}${targetAttr} title="${escapeHtml(tool.url || tool.name)}" data-tool-id="${escapeHtml(tool.id)}" data-launch-link="true" data-nav-item="true">
                <span class="gs-tool-icon">${iconSvg}</span>
                <span class="gs-ide-name">${escapeHtml(tool.name)}</span>
                <span class="gs-ide-sub">${escapeHtml(tool.compactSubtitle)}</span>
              </a>`;
            })
            .join('')}
        </div>
      </section>`);
    }

    if (fileTools.length > 0) {
      const titleSuffix = unlockedFileCount > 0 ? 'UNLOCKED' : 'CONTEXTUAL';
      const readyBadge =
        unlockedFileCount > 0
          ? `<span class="gs-ready-count">${unlockedFileCount} Ready</span>`
          : '';
      sections.push(`<section class="gs-group" aria-label="File and History">
        <div class="gs-group-header">
          <span class="gs-group-title">FILE &amp; HISTORY · ${titleSuffix}</span>
          ${readyBadge}
        </div>
        ${fileTools.map((t) => renderStandardRow(t, true)).join('')}
      </section>`);
    }

    if (customTools.length > 0) {
      sections.push(`<section class="gs-group" aria-label="Custom Tools">
        <div class="gs-group-header"><span class="gs-group-title">CUSTOM</span></div>
        ${customTools.map((t) => renderStandardRow(t, true)).join('')}
      </section>`);
    }

    const branchHtml =
      !fileContext && branchOrRef
        ? `<span class="gs-branch-pill" title="${escapeHtml(branchOrRef)}">${escapeHtml(branchOrRef)}</span>`
        : '';

    const filePillHtml = fileContext
      ? `<div class="gs-file-pill" title="${escapeHtml(`${fileContext.ref}/${fileContext.filePath}`)}">${escapeHtml(formatFilePillText(fileContext))}</div>`
      : '';

    const noticeHtml = this.inlineNotice
      ? `<div class="gs-notice" role="status" aria-live="polite">${escapeHtml(this.inlineNotice)}</div>`
      : '';

    return `
      <header class="gs-header">
        <div class="gs-header-top">
          <div class="gs-repo-ident">
            ${getBrandIconSvg(16)}
            <span class="gs-repo-title" title="${escapeHtml(`${repoContext.owner}/${repoContext.repo}`)}">
              <span class="gs-repo-owner">${escapeHtml(repoContext.owner)} /</span> ${escapeHtml(repoContext.repo)}
            </span>
            ${branchHtml}
          </div>
          <button type="button" class="gs-icon-btn" data-action="open-options" aria-label="Open GitHub Switcher settings" title="Settings">
            ${UI_ICONS.gear}
          </button>
        </div>
        ${filePillHtml}
      </header>
      ${noticeHtml}
      <div class="gs-body">
        ${sections.length > 0 ? sections.join('') : '<div class="gs-empty-hint">All tools are hidden. Open Settings to enable tools.</div>'}
      </div>
      <footer class="gs-footer">
        <label class="gs-toggle-label">
          <span class="gs-switch">
            <input type="checkbox" data-action="toggle-new-tab" ${openInNewTab ? 'checked' : ''} aria-label="Open in new tab" />
            <span class="gs-switch-track"></span>
          </span>
          <span>Open in new tab</span>
        </label>
        <button type="button" class="gs-link-btn" data-action="open-quick-add">+ Add Custom Tool</button>
      </footer>
    `;
  }

  private renderQuickAddMarkup(): string {
    const chipsHtml = ALLOWED_PLACEHOLDERS.map(
      (token) =>
        `<button type="button" class="gs-chip" data-insert-token="{${token}}">{${token}}</button>`
    ).join('');

    return `
      <div class="gs-quick-add">
        <header class="gs-qa-header">
          <button type="button" class="gs-link-btn" data-action="qa-back">← Back</button>
          <span class="gs-qa-title">Quick Add Custom Tool</span>
          <span style="width: 48px;"></span>
        </header>
        <div class="gs-qa-body">
          <div class="gs-field">
            <label class="gs-field-label" for="gs-qa-name">Tool name</label>
            <input id="gs-qa-name" class="gs-input" type="text" maxlength="32" placeholder="e.g. Sourcegraph" autocomplete="off" />
          </div>
          <div class="gs-field">
            <label class="gs-field-label" for="gs-qa-template">URL template</label>
            <input id="gs-qa-template" class="gs-input gs-input--mono" type="text" placeholder="https://sourcegraph.com/github.com/{owner}/{repo}" autocomplete="off" />
          </div>
          <div class="gs-chips">${chipsHtml}</div>
          <div id="gs-qa-preview" class="gs-preview-box">Enter an https:// or http:// URL template to preview</div>
        </div>
        <footer class="gs-qa-footer">
          <button type="button" class="gs-link-btn" data-action="open-options">Full Options ↗</button>
          <button type="button" class="gs-primary-btn" id="gs-qa-save" disabled>Save &amp; Launch</button>
        </footer>
      </div>
    `;
  }

  private bindListEvents(): void {
    if (!this.shadow) return;

    this.shadow.querySelectorAll<HTMLElement>('.gs-row-wrap--disabled').forEach((wrap) => {
      wrap.addEventListener('mouseleave', () => wrap.classList.remove('gs-tooltip-dismissed'));
      wrap.addEventListener('focusout', () => wrap.classList.remove('gs-tooltip-dismissed'));
    });

    this.shadow
      .querySelectorAll<HTMLButtonElement>('button.gs-tool-row--disabled')
      .forEach((el) => {
        el.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
        });
      });

    this.shadow.querySelectorAll<HTMLAnchorElement>('[data-launch-link="true"]').forEach((el) => {
      el.addEventListener('click', () => {
        this.callbacks?.onClose('launch');
      });
    });

    // Up/Down arrow keyboard navigation across tool items
    const navItems = Array.from(
      this.shadow.querySelectorAll<HTMLElement>('[data-nav-item="true"]')
    );
    navItems.forEach((item, idx) => {
      item.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          navItems[(idx + 1) % navItems.length]?.focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          navItems[(idx - 1 + navItems.length) % navItems.length]?.focus();
        }
      });
    });

    const toggleInput = this.shadow.querySelector<HTMLInputElement>(
      '[data-action="toggle-new-tab"]'
    );
    toggleInput?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.callbacks?.onToggleNewTab(checked);
    });

    const openOptionsBtn = this.shadow.querySelector<HTMLButtonElement>(
      '[data-action="open-options"]'
    );
    openOptionsBtn?.addEventListener('click', () => {
      this.callbacks?.onOpenOptions();
      this.callbacks?.onClose('launch');
    });

    const quickAddBtn = this.shadow.querySelector<HTMLButtonElement>(
      '[data-action="open-quick-add"]'
    );
    quickAddBtn?.addEventListener('click', () => {
      this.inlineNotice = null;
      this.quickAddDraftId = createCustomToolId();
      this.activeQuickAddSessionId = ++this.quickAddSessionId;
      this.viewMode = 'quick-add';
      this.render();
      this.shadow?.querySelector<HTMLInputElement>('#gs-qa-name')?.focus();
    });
  }

  private bindQuickAddEvents(): void {
    if (!this.shadow || !this.currentData) return;

    const nameInput = this.shadow.querySelector<HTMLInputElement>('#gs-qa-name');
    const templateInput = this.shadow.querySelector<HTMLInputElement>('#gs-qa-template');
    const previewBox = this.shadow.querySelector<HTMLDivElement>('#gs-qa-preview');
    const saveBtn = this.shadow.querySelector<HTMLButtonElement>('#gs-qa-save');

    const backBtn = this.shadow.querySelector<HTMLButtonElement>('[data-action="qa-back"]');
    backBtn?.addEventListener('click', () => {
      this.quickAddSessionId += 1;
      this.activeQuickAddSessionId = null;
      this.quickAddDraftId = null;
      this.viewMode = 'list';
      this.render();
      // Restore focus logically to "+ Add Custom Tool" trigger
      this.shadow?.querySelector<HTMLButtonElement>('[data-action="open-quick-add"]')?.focus();
    });

    const optionsBtn = this.shadow.querySelector<HTMLButtonElement>('[data-action="open-options"]');
    optionsBtn?.addEventListener('click', () => {
      this.callbacks?.onOpenOptions();
      this.callbacks?.onClose('launch');
    });

    const updateValidation = (): void => {
      if (!nameInput || !templateInput || !previewBox || !saveBtn || !this.currentData) return;

      const name = nameInput.value.trim();
      const rawTemplate = templateInput.value;

      if (!rawTemplate.trim() && !hasControlCharacters(rawTemplate)) {
        previewBox.className = 'gs-preview-box';
        previewBox.textContent = 'Enter an https:// or http:// URL template to preview';
        saveBtn.textContent = 'Save & Launch';
        saveBtn.disabled = true;
        return;
      }

      const result = validateCustomUrlTemplate(rawTemplate);
      if (!result.valid) {
        previewBox.className = 'gs-preview-box gs-preview-box--error';
        previewBox.textContent = result.error || 'Invalid URL template';
        saveBtn.disabled = true;
        return;
      }

      const cleanTemplate = rawTemplate.trim();
      const activeCtx = this.currentData.fileContext || this.currentData.repoContext;
      const canLaunchNow = !result.usesFilePlaceholders || Boolean(this.currentData.fileContext);

      if (canLaunchNow) {
        const liveUrl = generateSafeToolUrl({ urlTemplate: cleanTemplate }, activeCtx);
        previewBox.className = 'gs-preview-box gs-preview-box--valid';
        previewBox.textContent = `Live preview: ${(liveUrl || result.previewUrl || '').replace(/^https?:\/\//, '')}`;
        saveBtn.textContent = 'Save & Launch';
      } else {
        previewBox.className = 'gs-preview-box gs-preview-box--sample';
        previewBox.textContent = `Sample preview (requires a file page to launch): ${(result.previewUrl || '').replace(/^https?:\/\//, '')}`;
        saveBtn.textContent = 'Save & Add';
      }

      saveBtn.disabled = name.length === 0 || name.length > 32;
    };

    nameInput?.addEventListener('input', updateValidation);
    templateInput?.addEventListener('input', updateValidation);

    this.shadow.querySelectorAll<HTMLButtonElement>('[data-insert-token]').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (!templateInput) return;
        const token = chip.dataset.insertToken || '';
        const start = templateInput.selectionStart ?? templateInput.value.length;
        const end = templateInput.selectionEnd ?? templateInput.value.length;
        const val = templateInput.value;
        templateInput.value = val.slice(0, start) + token + val.slice(end);
        templateInput.focus();
        const cursor = start + token.length;
        templateInput.setSelectionRange(cursor, cursor);
        updateValidation();
      });
    });

    saveBtn?.addEventListener('click', async () => {
      if (!nameInput || !templateInput || !previewBox || !this.currentData) return;
      const capturedOpenSessionId = this.activeOpenSessionId;
      const capturedFormSessionId = this.activeQuickAddSessionId;
      if (capturedOpenSessionId === null || capturedFormSessionId === null) return;
      const capturedHref = typeof window !== 'undefined' ? window.location.href : '';
      const capturedData = this.currentData;

      const name = nameInput.value.trim();
      const rawTemplate = templateInput.value;
      const validation = validateCustomUrlTemplate(rawTemplate);
      if (!name || !validation.valid) {
        updateValidation();
        return;
      }
      const urlTemplate = rawTemplate.trim();

      if (!this.quickAddDraftId) {
        this.quickAddDraftId = createCustomToolId();
      }
      const capturedDraftId = this.quickAddDraftId;
      saveBtn.disabled = true;
      try {
        await addCustomTool({
          id: capturedDraftId,
          name,
          urlTemplate: rawTemplate,
          requiresFilePath: validation.usesFilePlaceholders,
          enabled: true,
        });

        // Storage write succeeded. Before ANY post-save draft clearing, UI mutation, navigation,
        // or popover close, verify this exact Popover session, Quick-Add form session, draftId,
        // viewMode, and route are still active (R5-P1-01 / R6-P1-01).
        if (
          !this.isQuickAddSessionStillActive(
            capturedOpenSessionId,
            capturedFormSessionId,
            capturedDraftId,
            capturedHref
          )
        ) {
          return;
        }

        this.quickAddSessionId += 1;
        this.activeQuickAddSessionId = null;
        this.quickAddDraftId = null;

        const activeData = this.currentData || capturedData;
        const canLaunchNow = !validation.usesFilePlaceholders || Boolean(activeData.fileContext);

        this.callbacks?.onCustomToolAdded();

        if (canLaunchNow) {
          const ctx = activeData.fileContext || activeData.repoContext;
          const launchUrl = generateSafeToolUrl({ urlTemplate }, ctx);
          if (launchUrl) {
            if (activeData.openInNewTab) {
              window.open(launchUrl, '_blank', 'noopener,noreferrer');
            } else {
              window.location.href = launchUrl;
            }
          }
          this.callbacks?.onClose('launch');
        } else {
          this.inlineNotice = `Saved "${name}" — available on matching file pages.`;
          this.viewMode = 'list';
          this.render();
          this.shadow?.querySelector<HTMLButtonElement>('[data-action="open-quick-add"]')?.focus();
        }
      } catch (err) {
        if (
          !this.isQuickAddSessionStillActive(
            capturedOpenSessionId,
            capturedFormSessionId,
            capturedDraftId,
            capturedHref
          )
        ) {
          return;
        }
        previewBox.className = 'gs-preview-box gs-preview-box--error';
        previewBox.textContent = err instanceof Error ? err.message : 'Failed to save custom tool.';
        saveBtn.disabled = false;
      }
    });
  }

  private handleDocumentClick = (e: MouseEvent): void => {
    if (!this.host) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    const clickedInsidePopover = path.includes(this.host);
    const clickedTrigger = this.triggerHostRef ? path.includes(this.triggerHostRef) : false;

    if (!clickedInsidePopover && !clickedTrigger) {
      this.callbacks?.onClose('outside');
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      // WCAG 1.4.13: if a disabled row tooltip is open via focus, dismiss tooltip first?
      // Still allow Escape to cleanly dismiss popover and restore trigger focus.
      e.preventDefault();
      e.stopPropagation();
      this.callbacks?.onClose('keyboard');
    }
  };

  private bindGlobalListeners(): void {
    if (this.outsideListenerBound) return;
    this.outsideListenerBound = true;
    setTimeout(() => {
      if (this.outsideListenerBound) {
        document.addEventListener('click', this.handleDocumentClick, true);
        document.addEventListener('keydown', this.handleKeyDown, true);
      }
    }, 0);
  }

  private unbindGlobalListeners(): void {
    if (!this.outsideListenerBound) return;
    this.outsideListenerBound = false;
    document.removeEventListener('click', this.handleDocumentClick, true);
    document.removeEventListener('keydown', this.handleKeyDown, true);
  }
}
