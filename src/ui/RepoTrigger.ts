/**
 * RepoTrigger component
 * Mounts either:
 * 1. Native GitHub Primer 32px Action Pill ("Switch ▾") inside:
 *    - Live GitHub React repo header: ul[data-testid="repo-header-actions"]
 *    - Classic GitHub repo header: ul.pagehead-actions
 *    - Live GitHub React blob file header: right action bar beside more-file-actions button
 * 2. Clean 32x32 Edge Capsule fallback anchored on the right edge (never occludes left file tree)
 */

import { getBrandIconSvg, UI_ICONS } from '@/lib/icons';
import type { ResolvedTheme, TriggerPlacement } from '@/lib/types';

const HEADER_WAIT_TIMEOUT_MS = 500;
const MIN_HEADER_VIEWPORT_WIDTH = 768;
const INTEGRITY_DEBOUNCE_MS = 60;
const RAPID_REMOUNT_WINDOW_MS = 2000;
const MAX_RAPID_HEADER_REMOUNTS = 6;

type HeaderAnchorMatch =
  | { kind: 'list'; list: HTMLUListElement }
  | { kind: 'blob-bar'; parent: HTMLElement; beforeEl: HTMLElement };

const TRIGGER_STYLES = `
  :host {
    all: initial;
    display: inline-flex;
    align-items: center;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  }

  * {
    box-sizing: border-box;
  }

  .gs-trigger {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 32px;
    padding: 0 11px;
    border-radius: 6px;
    font-family: inherit;
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.005em;
    cursor: pointer;
    user-select: none;
    white-space: nowrap;
    transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease, box-shadow 120ms ease;
  }

  /* Exact 32x32 Edge Capsule matching A06 spec */
  .gs-trigger--edge {
    width: 32px;
    height: 32px;
    padding: 0;
    border-radius: 8px;
  }

  .gs-trigger svg {
    display: block;
    flex-shrink: 0;
  }

  .gs-caret {
    display: inline-flex;
    align-items: center;
    opacity: 0.82;
    margin-left: -2px;
    transition: transform 140ms ease;
  }

  .gs-trigger[aria-expanded="true"] .gs-caret {
    transform: rotate(180deg);
  }

  /* Dark Primer tokens */
  :host([data-theme="dark"]) .gs-trigger {
    background: #21262D;
    border: 1px solid #30363D;
    color: #E6EDF3;
    box-shadow: 0 1px 0 rgba(1, 4, 9, 0.25);
  }

  :host([data-theme="dark"]) .gs-trigger--edge {
    background: #161B22;
    box-shadow: 0 6px 18px rgba(1, 4, 9, 0.5), 0 0 0 1px rgba(48, 54, 61, 0.5);
  }

  :host([data-theme="dark"]) .gs-trigger:hover {
    background: #262C36;
    border-color: #8B949E;
  }

  :host([data-theme="dark"]) .gs-trigger[aria-expanded="true"] {
    background: rgba(56, 139, 253, 0.16);
    border-color: #2F81F7;
    color: #58A6FF;
  }

  :host([data-theme="dark"]) .gs-trigger:focus-visible {
    outline: none;
    border-color: #2F81F7;
    box-shadow: 0 0 0 2px #0D1117, 0 0 0 4px #2F81F7;
  }

  /* Light Primer tokens */
  :host([data-theme="light"]) .gs-trigger {
    background: #F6F8FA;
    border: 1px solid #D0D7DE;
    color: #1F2328;
    box-shadow: 0 1px 0 rgba(31, 35, 40, 0.04);
  }

  :host([data-theme="light"]) .gs-trigger--edge {
    background: #FFFFFF;
    box-shadow: 0 6px 18px rgba(31, 35, 40, 0.16), 0 0 0 1px rgba(208, 215, 222, 0.6);
  }

  :host([data-theme="light"]) .gs-trigger:hover {
    background: #F3F4F6;
    border-color: #8C959F;
  }

  :host([data-theme="light"]) .gs-trigger[aria-expanded="true"] {
    background: #DDF4FF;
    border-color: #0969DA;
    color: #0969DA;
  }

  :host([data-theme="light"]) .gs-trigger:focus-visible {
    outline: none;
    border-color: #0969DA;
    box-shadow: 0 0 0 2px #FFFFFF, 0 0 0 4px #0969DA;
  }
`;

function isElementVisible(el: HTMLElement): boolean {
  if (el.hidden) return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
  }
  const rect = el.getBoundingClientRect();
  // In jsdom all rects are 0x0; in real browsers zero-area means hidden/collapsed
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
    return true;
  }
  return rect.width > 0 && rect.height > 0;
}

/**
 * Finds the best native GitHub header anchor across modern React repo headers,
 * classic repo headers, and React /blob/ file headers.
 */
export function findHeaderAnchor(doc: Document = document): HeaderAnchorMatch | null {
  // 1. Modern GitHub production repo header (verified on live github.com/vercel/next.js)
  const modernActions = doc.querySelector<HTMLUListElement>(
    'ul[data-testid="repo-header-actions"]'
  );
  if (modernActions && isElementVisible(modernActions)) {
    return { kind: 'list', list: modernActions };
  }

  // 2. Classic GitHub repo header
  const classicActions = doc.querySelector<HTMLUListElement>('ul.pagehead-actions');
  if (classicActions && isElementVisible(classicActions)) {
    return { kind: 'list', list: classicActions };
  }

  // 3. Modern GitHub React /blob/ file page right-aligned action bar (verified on live .ipynb)
  const blobCandidates = doc.querySelectorAll<HTMLElement>(
    'button[data-testid="more-file-actions-button-nav-menu-wide"], button[data-testid="more-file-actions-button"]'
  );
  for (const btn of Array.from(blobCandidates)) {
    if (btn.parentElement && isElementVisible(btn)) {
      return { kind: 'blob-bar', parent: btn.parentElement, beforeEl: btn };
    }
  }

  return null;
}

export class RepoTrigger {
  private wrapper: HTMLElement | null = null;
  private host: HTMLSpanElement | null = null;
  private button: HTMLButtonElement | null = null;
  private onToggleCallback: (() => void) | null = null;
  private onRemountCallback:
    | ((host: HTMLElement | null, placement: TriggerPlacement) => void)
    | null = null;
  private activePlacement: TriggerPlacement = 'header-pill';
  private preferredPlacement: TriggerPlacement = 'header-pill';
  private theme: ResolvedTheme = 'dark';
  private expanded = false;
  private mountVersion = 0;
  private pendingObserver: MutationObserver | null = null;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingResolve: ((anchor: HeaderAnchorMatch | null) => void) | null = null;
  private integrityObserver: MutationObserver | null = null;
  private integrityTimer: ReturnType<typeof setTimeout> | null = null;
  private isMutatingDom = false;
  private waitingForInitialAnchor = false;
  private initialMountCompleted = false;
  private recentHeaderRemounts: number[] = [];

  public onToggle(callback: () => void): void {
    this.onToggleCallback = callback;
  }

  public onRemount(
    callback: (host: HTMLElement | null, placement: TriggerPlacement) => void
  ): void {
    this.onRemountCallback = callback;
  }

  public getActivePlacement(): TriggerPlacement {
    return this.activePlacement;
  }

  public getPreferredPlacement(): TriggerPlacement {
    return this.preferredPlacement;
  }

  public getButtonElement(): HTMLButtonElement | null {
    return this.button;
  }

  public getAnchorRect(): DOMRect | null {
    return this.button ? this.button.getBoundingClientRect() : null;
  }

  public getHostElement(): HTMLElement | null {
    return this.host;
  }

  public isWaitingForInitialAnchor(): boolean {
    return this.waitingForInitialAnchor;
  }

  public hasCompletedInitialMount(): boolean {
    return this.initialMountCompleted;
  }

  public focus(): void {
    this.button?.focus();
  }

  public setTheme(theme: ResolvedTheme): void {
    this.theme = theme;
    if (this.host) {
      this.host.setAttribute('data-theme', theme);
    }
  }

  public setExpanded(expanded: boolean): void {
    this.expanded = expanded;
    if (this.button) {
      this.button.setAttribute('aria-expanded', String(expanded));
    }
  }

  public isMounted(): boolean {
    return Boolean(this.wrapper?.isConnected && this.host?.isConnected);
  }

  /**
   * Returns true if trigger is currently in edge fallback even though user prefers header-pill
   * and a native header anchor is now available at current viewport width.
   */
  public canUpgradeToHeader(): boolean {
    if (this.preferredPlacement !== 'header-pill' || this.activePlacement === 'header-pill') {
      return false;
    }
    if (typeof window !== 'undefined' && window.innerWidth < MIN_HEADER_VIEWPORT_WIDTH) {
      return false;
    }
    return findHeaderAnchor() !== null;
  }

  /**
   * Mounts the trigger according to user placement preference, viewport width,
   * and availability of native GitHub header anchors (500ms fallback to right-edge capsule).
   */
  public async mount(placement: TriggerPlacement, theme: ResolvedTheme): Promise<TriggerPlacement> {
    const version = ++this.mountVersion;
    this.preferredPlacement = placement;
    this.theme = theme;
    this.recentHeaderRemounts = [];
    this.stopIntegrityWatch();
    this.cancelPendingWait();
    this.unmountDomOnly();

    const shouldTryHeader =
      placement === 'header-pill' &&
      (typeof window === 'undefined' || window.innerWidth >= MIN_HEADER_VIEWPORT_WIDTH);

    if (shouldTryHeader) {
      this.waitingForInitialAnchor = true;
      const anchor = await this.waitForHeaderAnchor(HEADER_WAIT_TIMEOUT_MS);
      if (version !== this.mountVersion) {
        return this.activePlacement;
      }
      this.waitingForInitialAnchor = false;
      if (anchor) {
        this.mountInHeader(anchor);
        this.initialMountCompleted = true;
        this.startIntegrityWatch();
        this.onRemountCallback?.(this.host, 'header-pill');
        return 'header-pill';
      }
    }

    if (version !== this.mountVersion) {
      return this.activePlacement;
    }

    this.waitingForInitialAnchor = false;
    this.mountEdgeCapsule();
    this.initialMountCompleted = true;
    this.startIntegrityWatch();
    this.onRemountCallback?.(this.host, 'edge-capsule');
    return 'edge-capsule';
  }

  /**
   * Recovers immediately if GitHub React hydration detached/replaced our mounted trigger
   * on the same URL, or upgrades an edge fallback to native header-pill once the header arrives.
   */
  public async recoverIfDetached(): Promise<boolean> {
    if (this.isMutatingDom || this.waitingForInitialAnchor || !this.initialMountCompleted) {
      return false;
    }
    const version = this.mountVersion;

    // Case 1: Mounted in edge fallback, but native header anchor has now appeared
    if (this.isMounted() && this.canUpgradeToHeader()) {
      const anchor = findHeaderAnchor();
      if (anchor && version === this.mountVersion) {
        this.stopIntegrityWatch();
        this.unmountDomOnly();
        this.mountInHeader(anchor);
        this.startIntegrityWatch();
        this.onRemountCallback?.(this.host, 'header-pill');
        return true;
      }
      return false;
    }

    // Case 2: Already connected and healthy
    if (this.isMounted()) {
      return false;
    }

    // Case 3: Detached/removed by GitHub React hydration on the same URL
    const now = Date.now();
    this.recentHeaderRemounts = this.recentHeaderRemounts.filter(
      (ts) => now - ts < RAPID_REMOUNT_WINDOW_MS
    );

    const canUseHeader =
      this.preferredPlacement === 'header-pill' &&
      (typeof window === 'undefined' || window.innerWidth >= MIN_HEADER_VIEWPORT_WIDTH) &&
      this.recentHeaderRemounts.length < MAX_RAPID_HEADER_REMOUNTS;

    const anchor = canUseHeader ? findHeaderAnchor() : null;

    if (version !== this.mountVersion) {
      return false;
    }

    this.stopIntegrityWatch();
    this.unmountDomOnly();

    if (anchor) {
      this.recentHeaderRemounts.push(now);
      this.mountInHeader(anchor);
      this.startIntegrityWatch();
      this.onRemountCallback?.(this.host, 'header-pill');
      return true;
    }

    this.mountEdgeCapsule();
    this.startIntegrityWatch();
    this.onRemountCallback?.(this.host, 'edge-capsule');
    return true;
  }

  /**
   * Re-evaluates responsive fallback on viewport resize (< 768px <-> >= 768px)
   */
  public async handleViewportResize(): Promise<boolean> {
    if (this.preferredPlacement !== 'header-pill') {
      return false;
    }
    const narrow = window.innerWidth < MIN_HEADER_VIEWPORT_WIDTH;
    if (narrow && this.activePlacement === 'header-pill') {
      await this.mount('header-pill', this.theme);
      return true;
    }
    if (!narrow && this.activePlacement === 'edge-capsule' && findHeaderAnchor()) {
      await this.mount('header-pill', this.theme);
      return true;
    }
    return false;
  }

  public unmount(): void {
    this.mountVersion += 1;
    this.waitingForInitialAnchor = false;
    this.initialMountCompleted = false;
    this.stopIntegrityWatch();
    this.cancelPendingWait();
    this.unmountDomOnly();
  }

  private cancelPendingWait(): void {
    if (this.pendingObserver) {
      this.pendingObserver.disconnect();
      this.pendingObserver = null;
    }
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    if (this.pendingResolve) {
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      resolve(null);
    }
  }

  private stopIntegrityWatch(): void {
    if (this.integrityObserver) {
      this.integrityObserver.disconnect();
      this.integrityObserver = null;
    }
    if (this.integrityTimer) {
      clearTimeout(this.integrityTimer);
      this.integrityTimer = null;
    }
  }

  private scheduleIntegrityCheck(): void {
    if (this.integrityTimer) return;
    this.integrityTimer = setTimeout(() => {
      this.integrityTimer = null;
      if (!this.isMounted() || this.canUpgradeToHeader()) {
        void this.recoverIfDetached();
      }
    }, INTEGRITY_DEBOUNCE_MS);
  }

  /**
   * Lightweight, lifecycle-scoped DOM connectivity & late-header observer.
   * While mounted in header-pill, each mutation only runs O(1) isConnected checks
   * (zero DOM queries until detachment occurs). Disconnected 100% in unmount().
   */
  private startIntegrityWatch(): void {
    this.stopIntegrityWatch();
    if (typeof MutationObserver === 'undefined' || !document.body) {
      return;
    }

    this.integrityObserver = new MutationObserver(() => {
      if (this.isMutatingDom) return;
      if (!this.isMounted() || this.canUpgradeToHeader()) {
        this.scheduleIntegrityCheck();
      }
    });

    this.integrityObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  private unmountDomOnly(): void {
    this.isMutatingDom = true;
    try {
      if (this.wrapper?.parentNode) {
        this.wrapper.parentNode.removeChild(this.wrapper);
      }
    } finally {
      this.isMutatingDom = false;
    }
    this.wrapper = null;
    this.host = null;
    this.button = null;
  }

  private waitForHeaderAnchor(timeoutMs: number): Promise<HeaderAnchorMatch | null> {
    const existing = findHeaderAnchor();
    if (existing) {
      return Promise.resolve(existing);
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (anchor: HeaderAnchorMatch | null): void => {
        if (settled) return;
        settled = true;
        this.pendingResolve = null;
        if (this.pendingObserver) {
          this.pendingObserver.disconnect();
          this.pendingObserver = null;
        }
        if (this.pendingTimer) {
          clearTimeout(this.pendingTimer);
          this.pendingTimer = null;
        }
        resolve(anchor);
      };

      this.pendingResolve = finish;

      if (typeof MutationObserver !== 'undefined' && document.body) {
        this.pendingObserver = new MutationObserver(() => {
          const found = findHeaderAnchor();
          if (found) {
            finish(found);
          }
        });
        this.pendingObserver.observe(document.body, { childList: true, subtree: true });
      }

      this.pendingTimer = setTimeout(() => {
        finish(findHeaderAnchor());
      }, timeoutMs);
    });
  }

  private mountInHeader(anchor: HeaderAnchorMatch): void {
    this.isMutatingDom = true;
    try {
      // Remove any stale trigger nodes left behind by GitHub Turbo/React reconciliation
      for (const node of document.querySelectorAll(
        '[data-gs-trigger="header-pill"], [data-gs-trigger="edge-capsule"]'
      )) {
        node.remove();
      }

      const { host, button } = this.createShadowTrigger('header-pill');

      if (anchor.kind === 'list') {
        const li = document.createElement('li');
        li.setAttribute('data-gs-trigger', 'header-pill');
        li.style.display = 'inline-flex';
        li.style.alignItems = 'center';
        li.style.listStyle = 'none';
        li.appendChild(host);
        anchor.list.prepend(li);
        this.wrapper = li;
      } else {
        const slot = document.createElement('div');
        slot.setAttribute('data-gs-trigger', 'header-pill');
        slot.style.display = 'inline-flex';
        slot.style.alignItems = 'center';
        slot.appendChild(host);
        anchor.parent.insertBefore(slot, anchor.beforeEl);
        this.wrapper = slot;
      }

      this.host = host;
      this.button = button;
      this.activePlacement = 'header-pill';
    } finally {
      this.isMutatingDom = false;
    }
  }

  private mountEdgeCapsule(): void {
    this.isMutatingDom = true;
    try {
      for (const node of document.querySelectorAll(
        '[data-gs-trigger="header-pill"], [data-gs-trigger="edge-capsule"]'
      )) {
        node.remove();
      }

      const container = document.createElement('div');
      container.setAttribute('data-gs-trigger', 'edge-capsule');
      // Right-edge upper anchor keeps left file tree & center code 100% unobstructed
      container.style.position = 'fixed';
      container.style.right = '12px';
      container.style.top = '116px';
      container.style.zIndex = '2147482900';

      const { host, button } = this.createShadowTrigger('edge-capsule');
      container.appendChild(host);
      document.body.appendChild(container);

      this.wrapper = container;
      this.host = host;
      this.button = button;
      this.activePlacement = 'edge-capsule';
    } finally {
      this.isMutatingDom = false;
    }
  }

  private createShadowTrigger(mode: TriggerPlacement): {
    host: HTMLSpanElement;
    button: HTMLButtonElement;
  } {
    const host = document.createElement('span');
    host.id = '__github-switcher-trigger-host';
    host.setAttribute('data-theme', this.theme);

    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = TRIGGER_STYLES;
    shadow.appendChild(style);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = mode === 'edge-capsule' ? 'gs-trigger gs-trigger--edge' : 'gs-trigger';
    button.setAttribute('aria-label', 'Open GitHub Switcher tools menu (Alt+G)');
    button.setAttribute('aria-expanded', String(this.expanded));
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('title', 'GitHub Switcher (Alt+G)');

    if (mode === 'header-pill') {
      button.innerHTML = `${getBrandIconSvg(16)}<span>Switch</span><span class="gs-caret">${UI_ICONS.caretDown}</span>`;
    } else {
      button.innerHTML = getBrandIconSvg(16);
    }

    button.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onToggleCallback?.();
    });

    shadow.appendChild(button);
    return { host, button };
  }
}
