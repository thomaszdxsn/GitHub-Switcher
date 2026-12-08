import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BUILTIN_ORDER, DEFAULT_PINNED_TOOL_IDS } from '@/lib/config';
import {
  DEFAULT_PREFERENCES_V2,
  estimatePreferencesBytes,
  loadPreferences,
  loadPreferencesV2,
  MAX_CUSTOM_TOOLS,
  MAX_SYNC_STORAGE_BYTES,
  migratePreferences,
  savePreferencesV2,
  toLegacyPreferencesView,
  updatePreferencesV2,
  validateSyncStorageQuota,
} from '@/lib/storage';
import type { UserPreferencesV2 } from '@/lib/types';

function createMockSyncStorage(initial: Record<string, unknown> = {}) {
  let store: Record<string, unknown> = { ...initial };
  const get = vi.fn(async (key: unknown) => {
    if (key === null || key === undefined) {
      return { ...store };
    }
    return { ...store };
  });
  const set = vi.fn(async (items: Record<string, unknown>) => {
    store = { ...store, ...items };
  });

  Object.defineProperty(globalThis, 'chrome', {
    value: {
      storage: {
        sync: { get, set },
      },
    },
    writable: true,
    configurable: true,
  });

  return { get, set, getStore: () => store };
}

describe('storage v2 and lossless v1->v2 migration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns fresh v2 defaults for empty storage', () => {
    const result = migratePreferences({});
    expect(result.migrated).toBe(false);
    expect(result.repaired).toBe(false);
    expect(result.preferences).toEqual(DEFAULT_PREFERENCES_V2);
    expect(result.preferences.builtinOrder).toEqual([...DEFAULT_BUILTIN_ORDER]);
    expect(result.preferences.pinnedToolIds).toEqual([...DEFAULT_PINNED_TOOL_IDS]);
  });

  it('losslessly migrates v1.1.0 ordering, disabled tools, and openInNewTab', () => {
    // v1 order: 9=githistory, 2=deepwiki, 1=github-dev, 3=codewiki, 4=codesandbox, 5=stackblitz, 6=nbviewer, 7=gitdiagram, 8=gitingest
    // v1 disabled: 4 (codesandbox) and 6 (nbviewer)
    const rawV1 = {
      openInNewTab: false,
      enabledTools: [1, 2, 3, 5, 7, 8, 9],
      toolOrder: [9, 2, 1, 3, 4, 5, 6, 7, 8],
    };

    const result = migratePreferences(rawV1);

    expect(result.migrated).toBe(true);
    expect(result.repaired).toBe(false);
    expect(result.preferences.schemaVersion).toBe(2);
    expect(result.preferences.openInNewTab).toBe(false);
    expect(result.preferences.triggerPlacement).toBe('header-pill');
    expect(result.preferences.themeMode).toBe('match-github');
    expect(result.preferences.builtinOrder).toEqual([
      'githistory',
      'deepwiki',
      'github-dev',
      'codewiki',
      'codesandbox',
      'stackblitz',
      'nbviewer',
      'gitdiagram',
      'gitingest',
    ]);
    expect(result.preferences.disabledBuiltins).toEqual(['codesandbox', 'nbviewer']);
    // Pinned should exclude disabled codesandbox and still fill 4 slots
    expect(result.preferences.pinnedToolIds).toHaveLength(4);
    expect(result.preferences.pinnedToolIds).not.toContain('codesandbox');
    expect(result.preferences.pinnedToolIds).toContain('github-dev');
    expect(result.preferences.pinnedToolIds).toContain('deepwiki');
  });

  it('persists migrated v2 preferences plus legacy compatible view on first loadPreferencesV2', async () => {
    const mock = createMockSyncStorage({
      openInNewTab: false,
      enabledTools: [1, 2, 7],
      toolOrder: [7, 2, 1, 3, 4, 5, 6, 8, 9],
    });

    const loaded = await loadPreferencesV2();

    expect(loaded.migrated).toBe(true);
    expect(loaded.preferences.openInNewTab).toBe(false);
    expect(loaded.preferences.builtinOrder[0]).toBe('gitdiagram');
    expect(mock.set).toHaveBeenCalledTimes(1);

    const persisted = mock.getStore();
    expect(persisted.schemaVersion).toBe(2);
    expect(persisted.enabledTools).toEqual([7, 2, 1]);
    expect(persisted.toolOrder).toEqual([7, 2, 1, 3, 4, 5, 6, 8, 9]);
  });

  it('repairs corrupted v2 preferences safely without crashing', () => {
    const corrupted: Record<string, unknown> = {
      schemaVersion: 2,
      openInNewTab: 'invalid',
      triggerPlacement: 'floating-dock',
      themeMode: 'neon',
      builtinOrder: ['github-dev', 'github-dev', 'unknown-id'],
      disabledBuiltins: [...DEFAULT_BUILTIN_ORDER, 'bogus'],
      pinnedToolIds: ['github-dev', 'deepwiki', 'codewiki', 'codesandbox', 'stackblitz'],
      customTools: [
        {
          id: 'custom:bad-xss',
          name: 'Evil',
          urlTemplate: 'javascript:alert(1)',
          enabled: true,
        },
        {
          id: 'custom:good',
          name: 'Sourcegraph',
          urlTemplate: 'https://sourcegraph.com/github.com/{owner}/{repo}',
          enabled: true,
        },
      ],
    };

    const result = migratePreferences(corrupted);
    expect(result.repaired).toBe(true);
    expect(result.preferences.openInNewTab).toBe(true);
    expect(result.preferences.triggerPlacement).toBe('header-pill');
    expect(result.preferences.themeMode).toBe('match-github');
    expect(result.preferences.builtinOrder).toHaveLength(9);
    expect(result.preferences.pinnedToolIds).toHaveLength(4);
    expect(result.preferences.customTools).toHaveLength(1);
    expect(result.preferences.customTools[0].id).toBe('custom:good');
  });

  it('enforces max 20 custom tools during sanitization', () => {
    const manyTools = Array.from({ length: 25 }, (_, i) => ({
      id: `custom:${i}`,
      name: `Tool ${i}`,
      urlTemplate: `https://example.com/${i}/{owner}/{repo}`,
      enabled: true,
    }));

    const result = migratePreferences({
      ...DEFAULT_PREFERENCES_V2,
      customTools: manyTools,
    });

    expect(result.repaired).toBe(true);
    expect(result.preferences.customTools).toHaveLength(MAX_CUSTOM_TOOLS);
  });

  it('blocks saving preferences that exceed chrome.storage.sync safe byte quota', async () => {
    createMockSyncStorage();
    const hugeTools = Array.from({ length: 20 }, (_, i) => ({
      id: `custom:${i}`,
      name: `Tool ${i}`,
      subtitle: 'S'.repeat(60),
      urlTemplate: `https://example.com/${'a'.repeat(380)}/{owner}/{repo}`,
      enabled: true,
    }));

    const oversized: UserPreferencesV2 = {
      ...DEFAULT_PREFERENCES_V2,
      customTools: hugeTools,
    };

    expect(estimatePreferencesBytes(oversized)).toBeGreaterThan(MAX_SYNC_STORAGE_BYTES);
    expect(validateSyncStorageQuota(oversized).ok).toBe(false);
    await expect(savePreferencesV2(oversized)).rejects.toThrow(/Storage quota exceeded/);
  });

  it('supports updatePreferencesV2 and backwards-compatible loadPreferences', async () => {
    createMockSyncStorage();
    const updated = await updatePreferencesV2({
      openInNewTab: false,
      triggerPlacement: 'edge-capsule',
      themeMode: 'dark',
    });

    expect(updated.openInNewTab).toBe(false);
    expect(updated.triggerPlacement).toBe('edge-capsule');
    expect(updated.themeMode).toBe('dark');

    const legacy = await loadPreferences();
    expect(legacy.openInNewTab).toBe(false);
    expect(legacy.enabledTools).toHaveLength(9);
    expect(toLegacyPreferencesView(updated).toolOrder).toHaveLength(9);
  });

  it('gracefully falls back to defaults when chrome.storage.sync throws', async () => {
    Object.defineProperty(globalThis, 'chrome', {
      value: {
        storage: {
          sync: {
            get: vi.fn(async () => {
              throw new Error('storage offline');
            }),
            set: vi.fn(async () => {
              throw new Error('storage offline');
            }),
          },
        },
      },
      writable: true,
      configurable: true,
    });

    const v2 = await loadPreferencesV2();
    expect(v2.preferences).toEqual(DEFAULT_PREFERENCES_V2);
    expect(v2.migrated).toBe(false);

    const v1 = await loadPreferences();
    expect(v1.openInNewTab).toBe(true);
    expect(v1.enabledTools).toHaveLength(9);
  });
});
