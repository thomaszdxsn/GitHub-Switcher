/**
 * RepoTrigger component
 * Renders either:
 * 1. Native GitHub Primer 32px Action Pill ("Switch ▾") inside ul.pagehead-actions
 * 2. Clean 32px Edge Capsule fallback (when selected in Options, viewport < 768px, or header anchor timeout)
 * Uses Shadow DOM for style isolation against GitHub page CSS.
 */

import { getBrandIconSvg, UI_ICONS } from '@/lib/icons';
import type { ResolvedTheme, TriggerPlacement } from '@/lib/types';

const HEADER_WAIT_TIMEOUT_MS = 500;
const MIN_HEADER_VIEWPORT_WIDTH = 768;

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

  .gs-trigger--edge {
    width: 34px;
    height: 34px;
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
    opacity: 0.78;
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
    box-shadow: 0 6px 18px rgba(1, 4, 9, 0.48), 0 0 0 1px rgba(48, 54, 61, 0.4);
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
    box-shadow: 0 6px 18px rgba(31, 35, 40, 0.14), 0 0 0 1px rgba(208, 215, 222, 0.5);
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

export class RepoTrigger {
  private wrapper: HTMLElement | null = null;
  private host: HTMLSpanElement | null = null;
  private button: HTMLButtonElement | null = null;
  private onToggleCallback: (() => void) | null = null;
  private activePlacement: TriggerPlacement = 'header-pill';
  private preferredPlacement: TriggerPlacement = 'header-pill';
  private theme: ResolvedTheme = 'dark';
  private expanded = false;
  private mountVersion = 0;

  public onToggle(callback: () => void): void {
    this.onToggleCallback = callback;
  }

  public getActivePlacement(): TriggerPlacement {
    return this.activePlacement;
  }

  public getAnchorRect(): DOMRect | null {
    return this.button ? this.button.getBoundingClientRect() : null;
  }

  public getHostElement(): HTMLElement | null {
    return this.host;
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
    return Boolean(this.wrapper?.isConnected);
  }

  /**
   * Mounts the trigger according to user placement preference, viewport width,
   * and availability of GitHub's ul.pagehead-actions anchor (500ms fallback).
   */
  public async mount(placement: TriggerPlacement, theme: ResolvedTheme): Promise<TriggerPlacement> {
    const version = ++this.mountVersion;
    this.preferredPlacement = placement;
    this.theme = theme;
    this.unmountDomOnly();

    const shouldTryHeader =
      placement === 'header-pill' &&
      (typeof window === 'undefined' || window.innerWidth >= MIN_HEADER_VIEWPORT_WIDTH);

    if (shouldTryHeader) {
      const headerList = await this.waitForPageheadActions(HEADER_WAIT_TIMEOUT_MS);
      if (version !== this.mountVersion) {
        return this.activePlacement;
      }
      if (headerList) {
        this.mountInHeader(headerList);
        return 'header-pill';
      }
    }

    if (version !== this.mountVersion) {
      return this.activePlacement;
    }

    this.mountEdgeCapsule();
    return 'edge-capsule';
  }

  /**
   * Re-evaluates responsive fallback on viewport resize (e.g., < 768px -> Edge Capsule)
   */
  public async handleViewportResize(): Promise<void> {
    if (this.preferredPlacement !== 'header-pill') {
      return;
    }
    const narrow = window.innerWidth < MIN_HEADER_VIEWPORT_WIDTH;
    if (narrow && this.activePlacement === 'header-pill') {
      await this.mount('header-pill', this.theme);
    } else if (!narrow && this.activePlacement === 'edge-capsule') {
      const headerList = document.querySelector<HTMLUListElement>('ul.pagehead-actions');
      if (headerList) {
        await this.mount('header-pill', this.theme);
      }
    }
  }

  public unmount(): void {
    this.mountVersion += 1;
    this.unmountDomOnly();
  }

  private unmountDomOnly(): void {
    if (this.wrapper?.parentNode) {
      this.wrapper.parentNode.removeChild(this.wrapper);
    }
    this.wrapper = null;
    this.host = null;
    this.button = null;
  }

  private waitForPageheadActions(timeoutMs: number): Promise<HTMLUListElement | null> {
    const existing = document.querySelector<HTMLUListElement>('ul.pagehead-actions');
    if (existing) {
      return Promise.resolve(existing);
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (el: HTMLUListElement | null): void => {
        if (settled) return;
        settled = true;
        observer?.disconnect();
        clearTimeout(timer);
        resolve(el);
      };

      const observer =
        typeof MutationObserver !== 'undefined'
          ? new MutationObserver(() => {
              const found = document.querySelector<HTMLUListElement>('ul.pagehead-actions');
              if (found) {
                finish(found);
              }
            })
          : null;

      if (observer && document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
      }

      const timer = setTimeout(() => {
        finish(document.querySelector<HTMLUListElement>('ul.pagehead-actions'));
      }, timeoutMs);
    });
  }

  private mountInHeader(pageheadActions: HTMLUListElement): void {
    // Clean any stale node left behind by GitHub Turbo morphing
    const existing = pageheadActions.querySelector('[data-gs-trigger="header-pill"]');
    if (existing) {
      existing.remove();
    }

    const li = document.createElement('li');
    li.setAttribute('data-gs-trigger', 'header-pill');
    li.style.display = 'inline-flex';
    li.style.alignItems = 'center';
    li.style.listStyle = 'none';

    const { host, button } = this.createShadowTrigger('header-pill');
    li.appendChild(host);
    pageheadActions.prepend(li);

    this.wrapper = li;
    this.host = host;
    this.button = button;
    this.activePlacement = 'header-pill';
  }

  private mountEdgeCapsule(): void {
    const existing = document.querySelector('[data-gs-trigger="edge-capsule"]');
    if (existing) {
      existing.remove();
    }

    const container = document.createElement('div');
    container.setAttribute('data-gs-trigger', 'edge-capsule');
    container.style.position = 'fixed';
    container.style.left = '12px';
    container.style.top = '50%';
    container.style.transform = 'translateY(-50%)';
    container.style.zIndex = '2147482900';

    const { host, button } = this.createShadowTrigger('edge-capsule');
    container.appendChild(host);
    document.body.appendChild(container);

    this.wrapper = container;
    this.host = host;
    this.button = button;
    this.activePlacement = 'edge-capsule';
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
      button.innerHTML = getBrandIconSvg(18);
    }

    button.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onToggleCallback?.();
    });

    shadow.appendChild(button);
    return { host, button };
  }
}
