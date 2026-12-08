/**
 * GitHub Dual-Theme Detection & Live Synchronization
 * Supports 'match-github' (default), explicit 'light', and explicit 'dark'.
 */

import type { ResolvedTheme, ThemeMode } from './types';

/**
 * Parses an rgb/rgba CSS color string and computes relative luminance (0..1).
 * Returns null if transparent or unparseable.
 */
export function getColorLuminance(color: string): number | null {
  const match = color.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([\d.]+))?\s*\)$/i
  );
  if (!match) {
    return null;
  }

  const alpha = match[4] !== undefined ? Number.parseFloat(match[4]) : 1;
  if (Number.isNaN(alpha) || alpha === 0) {
    return null;
  }

  const r = Number.parseInt(match[1], 10) / 255;
  const g = Number.parseInt(match[2], 10) / 255;
  const b = Number.parseInt(match[3], 10) / 255;

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Checks system prefers-color-scheme: dark safely across environments (including jsdom)
 */
export function prefersDarkSystemTheme(win: Window = window): boolean {
  if (typeof win.matchMedia !== 'function') {
    return false;
  }
  return win.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Resolves the effective Light/Dark theme for a given ThemeMode preference.
 * In 'match-github' mode:
 * 1. Inspects <html data-color-mode="dark" | "light" | "auto">
 * 2. In "auto", checks prefers-color-scheme + GitHub data-dark-theme / data-light-theme
 * 3. Falls back to computed background luminance of body/html, then system preference
 */
export function resolveGitHubTheme(
  themeMode: ThemeMode,
  doc: Document = document,
  win: Window = window
): ResolvedTheme {
  if (themeMode === 'dark') {
    return 'dark';
  }
  if (themeMode === 'light') {
    return 'light';
  }

  const root = doc.documentElement;
  const colorMode = root?.getAttribute('data-color-mode')?.toLowerCase();

  if (colorMode === 'dark') {
    return 'dark';
  }

  if (colorMode === 'light') {
    return 'light';
  }

  if (colorMode === 'auto') {
    const isSystemDark = prefersDarkSystemTheme(win);
    const activeThemeAttr = isSystemDark
      ? root?.getAttribute('data-dark-theme')
      : root?.getAttribute('data-light-theme');

    if (activeThemeAttr) {
      const normalized = activeThemeAttr.toLowerCase();
      if (normalized.includes('light')) {
        return 'light';
      }
      if (normalized.includes('dark')) {
        return 'dark';
      }
    }

    return isSystemDark ? 'dark' : 'light';
  }

  // Fallback: inspect computed page background luminance
  if (typeof win.getComputedStyle === 'function') {
    const targets = [doc.body, root].filter(Boolean) as Element[];
    for (const el of targets) {
      const bg = win.getComputedStyle(el).backgroundColor;
      const lum = getColorLuminance(bg);
      if (lum !== null) {
        return lum < 0.5 ? 'dark' : 'light';
      }
    }
  }

  return prefersDarkSystemTheme(win) ? 'dark' : 'light';
}

/**
 * Watches GitHub's <html> theme attributes and OS color-scheme media query.
 * Returns a cleanup unsubscribe function.
 */
export function observeGitHubTheme(
  onThemeChange: (theme: ResolvedTheme) => void,
  getThemeMode: () => ThemeMode,
  doc: Document = document,
  win: Window = window
): () => void {
  let lastTheme = resolveGitHubTheme(getThemeMode(), doc, win);

  const notifyIfChanged = (): void => {
    const nextTheme = resolveGitHubTheme(getThemeMode(), doc, win);
    if (nextTheme !== lastTheme) {
      lastTheme = nextTheme;
      onThemeChange(nextTheme);
    }
  };

  let observer: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined' && doc.documentElement) {
    observer = new MutationObserver(notifyIfChanged);
    observer.observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ['data-color-mode', 'data-dark-theme', 'data-light-theme', 'class'],
    });
  }

  const mediaQuery =
    typeof win.matchMedia === 'function' ? win.matchMedia('(prefers-color-scheme: dark)') : null;
  const handleMediaChange = (): void => notifyIfChanged();

  if (mediaQuery?.addEventListener) {
    mediaQuery.addEventListener('change', handleMediaChange);
  }

  return () => {
    observer?.disconnect();
    if (mediaQuery?.removeEventListener) {
      mediaQuery.removeEventListener('change', handleMediaChange);
    }
  };
}
