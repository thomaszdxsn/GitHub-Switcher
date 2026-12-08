import { afterEach, describe, expect, it, vi } from 'vitest';
import { getColorLuminance, observeGitHubTheme, resolveGitHubTheme } from '@/lib/theme';

function mockMatchMedia(matches: boolean) {
  let listener: ((e: MediaQueryListEvent) => void) | null = null;
  const mql = {
    matches,
    media: '(prefers-color-scheme: dark)',
    addEventListener: vi.fn((_ev: string, cb: (e: MediaQueryListEvent) => void) => {
      listener = cb;
    }),
    removeEventListener: vi.fn(),
  };

  Object.defineProperty(window, 'matchMedia', {
    value: vi.fn(() => mql),
    writable: true,
    configurable: true,
  });

  return {
    mql,
    trigger: (nextMatches: boolean) => {
      mql.matches = nextMatches;
      listener?.({ matches: nextMatches } as MediaQueryListEvent);
    },
  };
}

describe('theme resolution and observation', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-color-mode');
    document.documentElement.removeAttribute('data-dark-theme');
    document.documentElement.removeAttribute('data-light-theme');
    document.body.style.backgroundColor = '';
    vi.restoreAllMocks();
  });

  it('respects explicit light and dark overrides regardless of GitHub attributes', () => {
    document.documentElement.setAttribute('data-color-mode', 'dark');
    expect(resolveGitHubTheme('light')).toBe('light');

    document.documentElement.setAttribute('data-color-mode', 'light');
    expect(resolveGitHubTheme('dark')).toBe('dark');
  });

  it('resolves match-github from <html data-color-mode>', () => {
    document.documentElement.setAttribute('data-color-mode', 'dark');
    expect(resolveGitHubTheme('match-github')).toBe('dark');

    document.documentElement.setAttribute('data-color-mode', 'light');
    expect(resolveGitHubTheme('match-github')).toBe('light');
  });

  it('resolves data-color-mode="auto" via prefers-color-scheme and GitHub theme attributes', () => {
    document.documentElement.setAttribute('data-color-mode', 'auto');
    document.documentElement.setAttribute('data-dark-theme', 'dark_dimmed');
    document.documentElement.setAttribute('data-light-theme', 'light');

    const media = mockMatchMedia(true);
    expect(resolveGitHubTheme('match-github')).toBe('dark');

    // Light theme forced inside dark_theme attr edge case
    document.documentElement.setAttribute('data-dark-theme', 'light_high_contrast');
    expect(resolveGitHubTheme('match-github')).toBe('light');

    // No theme attr in auto mode falls back directly to matchMedia
    document.documentElement.removeAttribute('data-dark-theme');
    expect(resolveGitHubTheme('match-github')).toBe('dark');

    const onChange = vi.fn();
    const stop = observeGitHubTheme(onChange, () => 'match-github');
    media.trigger(false);
    expect(onChange).toHaveBeenCalledWith('light');
    stop();
  });

  it('falls back to computed body background luminance when data-color-mode is absent', () => {
    mockMatchMedia(false);
    document.body.style.backgroundColor = 'rgb(13, 17, 23)';
    expect(resolveGitHubTheme('match-github')).toBe('dark');

    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    expect(resolveGitHubTheme('match-github')).toBe('light');
  });

  it('computes relative luminance accurately and ignores transparent colors', () => {
    expect(getColorLuminance('rgb(0, 0, 0)')).toBe(0);
    expect(getColorLuminance('rgb(255, 255, 255)')).toBeCloseTo(1, 3);
    expect(getColorLuminance('rgba(0, 0, 0, 0)')).toBeNull();
    expect(getColorLuminance('not-a-color')).toBeNull();
  });

  it('observes <html data-color-mode> mutations and stops after cleanup', async () => {
    mockMatchMedia(false);
    document.documentElement.setAttribute('data-color-mode', 'light');

    const onChange = vi.fn();
    const stop = observeGitHubTheme(onChange, () => 'match-github');

    document.documentElement.setAttribute('data-color-mode', 'dark');
    await Promise.resolve();
    expect(onChange).toHaveBeenCalledWith('dark');

    stop();
    document.documentElement.setAttribute('data-color-mode', 'light');
    await Promise.resolve();
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
