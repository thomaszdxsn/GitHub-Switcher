import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearBackgroundMutationCacheForTests, handleBackgroundMessage } from '@/background';
import { DEFAULT_BUILTIN_ORDER, DEFAULT_PINNED_TOOL_IDS } from '@/lib/config';
import {
  DEFAULT_PREFERENCES_V2,
  estimatePreferencesBytes,
  executeStorageMutation,
  loadPreferencesV2,
  MAX_CUSTOM_TOOLS,
  MAX_SYNC_STORAGE_BYTES,
  migratePreferences,
  runSerializedStorageMutationLocally,
  toLegacyPreferencesView,
  updatePreferencesV2,
  validateSyncStorageQuota,
} from '@/lib/storage';
import type { UserPreferencesV2 } from '@/lib/types';

function createMockSyncStorage(
  initial: Record<string, unknown> = {},
  options: { asyncDelayMs?: number; wireBackground?: boolean } = {}
) {
  let store: Record<string, unknown> = { ...initial };
  let localStore: Record<string, unknown> = {};
  const delay = () =>
    options.asyncDelayMs
      ? new Promise((resolve) => setTimeout(resolve, options.asyncDelayMs))
      : Promise.resolve();

  const get = vi.fn(async () => {
    await delay();
    return structuredClone(store);
  });
  const set = vi.fn(async (items: Record<string, unknown>) => {
    await delay();
    store = { ...store, ...structuredClone(items) };
  });
  const localGet = vi.fn(async (key?: string | string[] | null) => {
    if (typeof key === 'string') {
      return key in localStore ? { [key]: structuredClone(localStore[key]) } : {};
    }
    return structuredClone(localStore);
  });
  const localSet = vi.fn(async (items: Record<string, unknown>) => {
    localStore = { ...localStore, ...structuredClone(items) };
  });

  const openOptionsPage = vi.fn().mockResolvedValue(undefined);
  const sendMessage = options.wireBackground
    ? vi.fn((message: unknown, callback: (resp: unknown) => void) => {
        handleBackgroundMessage(message, {} as chrome.runtime.MessageSender, (resp) =>
          callback(resp)
        );
      })
    : undefined;

  Object.defineProperty(globalThis, 'chrome', {
    value: {
      storage: {
        sync: { get, set },
        local: { get: localGet, set: localSet },
      },
      runtime: {
        openOptionsPage,
        sendMessage,
        lastError: undefined,
      },
    },
    writable: true,
    configurable: true,
  });

  return {
    get,
    set,
    localGet,
    localSet,
    openOptionsPage,
    sendMessage,
    getStore: () => store,
    getLocalStore: () => localStore,
  };
}

describe('storage v2, serialized write queue, and lossless v1->v2 migration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearBackgroundMutationCacheForTests();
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

  it('blocks saving preferences that exceed chrome.storage.sync safe byte quota via serialized reducer', async () => {
    const hugeTools = Array.from({ length: 19 }, (_, i) => ({
      id: `custom:${i}`,
      name: `Tool ${i}`,
      subtitle: 'S'.repeat(60),
      urlTemplate: `https://example.com/${'a'.repeat(350)}/{owner}/{repo}`,
      enabled: true,
    }));

    const oversized: UserPreferencesV2 = {
      ...DEFAULT_PREFERENCES_V2,
      customTools: [
        ...hugeTools,
        {
          id: 'custom:19',
          name: 'Tool 19',
          subtitle: 'S'.repeat(60),
          urlTemplate: `https://example.com/${'a'.repeat(380)}/{owner}/{repo}`,
          enabled: true,
        },
      ],
    };

    expect(estimatePreferencesBytes(oversized)).toBeGreaterThan(MAX_SYNC_STORAGE_BYTES);
    expect(validateSyncStorageQuota(oversized).ok).toBe(false);

    createMockSyncStorage({ ...DEFAULT_PREFERENCES_V2, customTools: hugeTools });
    await expect(
      runSerializedStorageMutationLocally({
        op: 'add_custom_tool',
        input: {
          name: 'Tool 19',
          subtitle: 'S'.repeat(60),
          urlTemplate: `https://example.com/${'a'.repeat(380)}/{owner}/{repo}`,
        },
      })
    ).rejects.toThrow(/Storage quota exceeded/);
  });

  it('writes minimal field patches on updatePreferencesV2 and preserves legacy view helper', async () => {
    const mock = createMockSyncStorage({
      ...DEFAULT_PREFERENCES_V2,
      customTools: [
        {
          id: 'custom:existing',
          name: 'Existing',
          urlTemplate: 'https://example.com/{owner}/{repo}',
          enabled: true,
        },
      ],
    });
    const updated = await updatePreferencesV2({
      openInNewTab: false,
      triggerPlacement: 'edge-capsule',
      themeMode: 'dark',
    });

    expect(updated.openInNewTab).toBe(false);
    expect(updated.triggerPlacement).toBe('edge-capsule');
    expect(updated.themeMode).toBe('dark');
    expect(updated.customTools).toHaveLength(1);
    expect(toLegacyPreferencesView(updated).toolOrder).toHaveLength(9);

    // Patch should not include untouched customTools array
    const lastSetCall = mock.set.mock.calls[mock.set.mock.calls.length - 1]?.[0];
    expect(lastSetCall).toMatchObject({
      openInNewTab: false,
      triggerPlacement: 'edge-capsule',
      themeMode: 'dark',
    });
    expect(lastSetCall).not.toHaveProperty('customTools');
  });

  it('serializes concurrent mutations through Background SW without lost writes (P0-01)', async () => {
    const mock = createMockSyncStorage(
      { ...DEFAULT_PREFERENCES_V2 },
      { asyncDelayMs: 8, wireBackground: true }
    );

    const results = await Promise.all([
      executeStorageMutation({
        op: 'add_custom_tool',
        input: {
          name: 'Sourcegraph',
          urlTemplate: 'https://sourcegraph.com/github.com/{owner}/{repo}',
        },
      }),
      executeStorageMutation({
        op: 'add_custom_tool',
        input: {
          name: 'Gitpod',
          urlTemplate: 'https://gitpod.io/#https://github.com/{owner}/{repo}',
        },
      }),
      executeStorageMutation({
        op: 'update_general',
        patch: { openInNewTab: false, themeMode: 'dark' },
      }),
      executeStorageMutation({
        op: 'toggle_builtin',
        toolId: 'githistory',
        enabled: false,
      }),
      executeStorageMutation({
        op: 'add_custom_tool',
        input: {
          name: 'VSCode.dev',
          urlTemplate: 'https://vscode.dev/github/{owner}/{repo}',
        },
      }),
    ]);

    expect(results).toHaveLength(5);
    expect(mock.sendMessage).toHaveBeenCalledTimes(5);

    const finalState = await loadPreferencesV2();
    expect(finalState.preferences.customTools.map((t) => t.name)).toEqual([
      'Sourcegraph',
      'Gitpod',
      'VSCode.dev',
    ]);
    expect(finalState.preferences.openInNewTab).toBe(false);
    expect(finalState.preferences.themeMode).toBe('dark');
    expect(finalState.preferences.disabledBuiltins).toContain('githistory');
  });

  it('preserves disabled state when editing a disabled custom tool (P1-08)', async () => {
    createMockSyncStorage({ ...DEFAULT_PREFERENCES_V2 }, { wireBackground: true });

    const createdRes = await runSerializedStorageMutationLocally({
      op: 'add_custom_tool',
      input: {
        name: 'Disabled Tool',
        urlTemplate: 'https://example.com/{owner}/{repo}',
        enabled: false,
      },
    });
    const createdId = createdRes.meta?.created?.id;
    expect(createdId).toBeTruthy();

    const updatedRes = await runSerializedStorageMutationLocally({
      op: 'update_custom_tool',
      id: createdId as string,
      input: {
        name: 'Renamed Disabled Tool',
        urlTemplate: 'https://example.org/{owner}/{repo}',
      },
    });

    const edited = updatedRes.preferences.customTools.find((t) => t.id === createdId);
    expect(edited?.name).toBe('Renamed Disabled Tool');
    expect(edited?.enabled).toBe(false);
  });

  it('handles GS_OPEN_OPTIONS, errors, and unknown background messages safely', async () => {
    const mock = createMockSyncStorage({}, { wireBackground: true });
    const resp = vi.fn();
    expect(
      handleBackgroundMessage({ type: 'GS_OPEN_OPTIONS' }, {} as chrome.runtime.MessageSender, resp)
    ).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(mock.openOptionsPage).toHaveBeenCalledTimes(1);
    expect(resp).toHaveBeenCalledWith({ ok: true });

    // Rejected openOptionsPage
    mock.openOptionsPage.mockRejectedValueOnce(new Error('denied'));
    const errResp = vi.fn();
    handleBackgroundMessage(
      { type: 'GS_OPEN_OPTIONS' },
      {} as chrome.runtime.MessageSender,
      errResp
    );
    await new Promise((r) => setTimeout(r, 10));
    expect(errResp).toHaveBeenCalledWith({ ok: false, error: 'denied' });

    // Rejected GS_STORAGE_MUTATE
    const mutateErrResp = vi.fn();
    handleBackgroundMessage(
      {
        type: 'GS_STORAGE_MUTATE',
        mutation: {
          op: 'update_custom_tool',
          id: 'missing',
          input: { name: 'X', urlTemplate: 'https://x.dev/{owner}/{repo}' },
        },
      },
      {} as chrome.runtime.MessageSender,
      mutateErrResp
    );
    await new Promise((r) => setTimeout(r, 10));
    expect(mutateErrResp).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));

    expect(handleBackgroundMessage(null, {} as chrome.runtime.MessageSender, vi.fn())).toBe(false);
    expect(
      handleBackgroundMessage({ type: 'UNKNOWN' }, {} as chrome.runtime.MessageSender, vi.fn())
    ).toBe(false);
  });

  it('fails closed on runtime.sendMessage errors without writing locally and deduplicates idempotent SW retries (R2-P1-02)', async () => {
    const mock = createMockSyncStorage({ ...DEFAULT_PREFERENCES_V2 });
    // Simulate persistent SW messaging error -> MUST fail closed and NEVER touch chrome.storage.sync.set directly
    Object.defineProperty(chrome.runtime, 'sendMessage', {
      value: vi.fn((_msg: unknown, cb: (resp: unknown) => void) => {
        Object.defineProperty(chrome.runtime, 'lastError', {
          value: { message: 'Could not establish connection. Receiving end does not exist.' },
          configurable: true,
        });
        cb(undefined);
        Object.defineProperty(chrome.runtime, 'lastError', {
          value: undefined,
          configurable: true,
        });
      }),
      configurable: true,
    });

    await expect(
      executeStorageMutation({ op: 'update_general', patch: { themeMode: 'dark' } })
    ).rejects.toThrow(/Could not confirm save/);
    expect(mock.set).not.toHaveBeenCalled();

    // Cross-restart idempotent deduplication: even after SW memory cache clears (simulating SW/Chrome restart),
    // resending add_custom_tool with the same client-allocated ID returns the existing tool with ZERO duplicate!
    const stableId = 'custom:cross-restart-stable';
    const r1 = await runSerializedStorageMutationLocally({
      op: 'add_custom_tool',
      input: {
        id: stableId,
        name: 'OnceAcrossRestart',
        urlTemplate: 'https://once.example.com/{owner}/{repo}',
      },
    });
    clearBackgroundMutationCacheForTests();
    const r2 = await runSerializedStorageMutationLocally({
      op: 'add_custom_tool',
      input: {
        id: stableId,
        name: 'OnceAcrossRestart',
        urlTemplate: 'https://once.example.com/{owner}/{repo}',
      },
    });
    expect(r1.meta?.created?.id).toBe(stableId);
    expect(r2.meta?.created?.id).toBe(stableId);
    expect(r2.preferences.customTools.filter((t) => t.id === stableId)).toHaveLength(1);

    // Lost-ack reconciliation: SW commits the write then drops the ack -> executeStorageMutation
    // reconciles against committed sync storage and resolves as success instead of prompting blind retry!
    const lostAckId = 'custom:lost-ack-committed';
    Object.defineProperty(chrome.runtime, 'sendMessage', {
      value: vi.fn((msg: { mutation: unknown }, cb: (resp: unknown) => void) => {
        void runSerializedStorageMutationLocally(
          msg.mutation as Parameters<typeof runSerializedStorageMutationLocally>[0]
        ).then(() => {
          // Drop acknowledgement after commit succeeded
          cb(null);
        });
      }),
      configurable: true,
    });
    const reconciled = await executeStorageMutation({
      op: 'add_custom_tool',
      input: {
        id: lostAckId,
        name: 'LostAckCommitted',
        urlTemplate: 'https://lostack.example.com/{owner}/{repo}',
      },
    });
    expect(reconciled.meta?.created?.id).toBe(lostAckId);
    expect(reconciled.preferences.customTools.filter((t) => t.id === lostAckId)).toHaveLength(1);

    // Lost-ack reconciliation also covers update_general, toggle_builtin, toggle_custom_tool, toggle_pinned, delete_custom_tool
    const recGeneral = await executeStorageMutation({
      op: 'update_general',
      patch: { openInNewTab: false, triggerPlacement: 'edge-capsule', themeMode: 'dark' },
    });
    expect(recGeneral.preferences.openInNewTab).toBe(false);

    const recBuiltin = await executeStorageMutation({
      op: 'toggle_builtin',
      toolId: 'githistory',
      enabled: false,
    });
    expect(recBuiltin.preferences.disabledBuiltins).toContain('githistory');

    const recCustomToggle = await executeStorageMutation({
      op: 'toggle_custom_tool',
      id: lostAckId,
      enabled: false,
    });
    expect(recCustomToggle.preferences.customTools.find((t) => t.id === lostAckId)?.enabled).toBe(
      false
    );

    const recPin = await executeStorageMutation({
      op: 'toggle_pinned',
      toolId: 'gitdiagram',
      pinned: false,
    });
    expect(recPin.meta?.pinned).toBe(false);

    const recDelete = await executeStorageMutation({
      op: 'delete_custom_tool',
      id: lostAckId,
    });
    expect(recDelete.preferences.customTools.some((t) => t.id === lostAckId)).toBe(false);

    // Uncommitted lost-ack for add_custom_tool, delete_custom_tool, toggle_builtin, and default op fails closed!
    Object.defineProperty(chrome.runtime, 'sendMessage', {
      value: vi.fn((_msg: unknown, cb: (resp: unknown) => void) => cb(null)),
      configurable: true,
    });
    await expect(
      executeStorageMutation({
        op: 'add_custom_tool',
        input: {
          id: 'custom:never-committed',
          name: 'Uncommitted',
          urlTemplate: 'https://uncommitted.example.com/{owner}/{repo}',
        },
      })
    ).rejects.toThrow(/Could not confirm save/);
    await expect(
      executeStorageMutation({
        op: 'toggle_pinned',
        toolId: 'nbviewer',
        pinned: true,
      })
    ).rejects.toThrow(/Could not confirm save/);
    await expect(
      executeStorageMutation({
        op: 'move_builtin_tool',
        toolId: 'github-dev',
        direction: 'down',
      })
    ).rejects.toThrow(/Connection interrupted before save could be confirmed/);
    await expect(
      executeStorageMutation({
        op: 'move_builtin_tool',
        toolId: 'github-dev',
        direction: 'down',
      })
    ).rejects.not.toThrow(/safely retry/i);
    await expect(
      executeStorageMutation({
        op: 'update_general',
        patch: { openInNewTab: true, triggerPlacement: 'header-pill', themeMode: 'light' },
      })
    ).rejects.toThrow(/Could not confirm save/);
    await expect(
      executeStorageMutation({
        op: 'toggle_builtin',
        toolId: 'githistory',
        enabled: true,
      })
    ).rejects.toThrow(/Could not confirm save/);
    await expect(
      executeStorageMutation({
        op: 'toggle_custom_tool',
        id: 'custom:missing-id',
        enabled: true,
      })
    ).rejects.toThrow(/Could not confirm save/);
    await expect(
      executeStorageMutation({
        op: 'delete_custom_tool',
        id: stableId,
      })
    ).rejects.toThrow(/Could not confirm save/);
    await expect(
      executeStorageMutation({
        op: 'toggle_pinned',
        toolId: 'nbviewer',
      })
    ).rejects.toThrow(/Connection interrupted before save could be confirmed/);

    // Unknown built-in ID in reorder_builtin_relative throws cleanly
    await expect(
      runSerializedStorageMutationLocally({
        op: 'reorder_builtin_relative',
        toolId: 'invalid-id' as never,
        beforeId: null,
        afterId: null,
      })
    ).rejects.toThrow(/Unknown built-in tool/);

    // applyRelativeReorder edge branches: deleted beforeId + deleted afterId with fallbackIndex, and no anchors at all
    const relFallback = await runSerializedStorageMutationLocally({
      op: 'reorder_builtin_relative',
      toolId: 'githistory',
      beforeId: 'missing-before' as never,
      afterId: 'missing-after' as never,
      fallbackIndex: 0,
    });
    expect(relFallback.preferences.builtinOrder[0]).toBe('githistory');

    const relDeletedBeforeNoAfter = await runSerializedStorageMutationLocally({
      op: 'reorder_builtin_relative',
      toolId: 'githistory',
      beforeId: 'missing-before' as never,
      afterId: null,
      fallbackIndex: 2,
    });
    expect(relDeletedBeforeNoAfter.preferences.builtinOrder[2]).toBe('githistory');

    const relDeletedAfterFallback = await runSerializedStorageMutationLocally({
      op: 'reorder_builtin_relative',
      toolId: 'githistory',
      beforeId: null,
      afterId: 'missing-after' as never,
      fallbackIndex: 1,
    });
    expect(relDeletedAfterFallback.preferences.builtinOrder[1]).toBe('githistory');

    const relAppend = await runSerializedStorageMutationLocally({
      op: 'reorder_builtin_relative',
      toolId: 'githistory',
      beforeId: null,
      afterId: null,
    });
    expect(relAppend.preferences.builtinOrder[8]).toBe('githistory');

    // Explicit target pinned boolean is naturally idempotent
    const pinTrue1 = await runSerializedStorageMutationLocally({
      op: 'toggle_pinned',
      toolId: 'codewiki',
      pinned: true,
    });
    const pinTrue2 = await runSerializedStorageMutationLocally({
      op: 'toggle_pinned',
      toolId: 'codewiki',
      pinned: true,
    });
    expect(pinTrue1.meta?.pinned).toBe(true);
    expect(pinTrue2.meta?.pinned).toBe(true);

    // Simulate idempotent SW deduplication: same mutationId delivered twice adds custom tool ONLY ONCE
    const resp1 = vi.fn();
    const resp2 = vi.fn();
    const msg = {
      type: 'GS_STORAGE_MUTATE',
      mutationId: 'm-idempotent-1',
      mutation: {
        op: 'add_custom_tool' as const,
        input: { name: 'OnceOnly', urlTemplate: 'https://once.example.com/{owner}/{repo}' },
      },
    };
    handleBackgroundMessage(msg, {} as chrome.runtime.MessageSender, resp1);
    handleBackgroundMessage(msg, {} as chrome.runtime.MessageSender, resp2);
    await new Promise((r) => setTimeout(r, 20));
    expect(resp1).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
    expect(resp2).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
    const loaded = await loadPreferencesV2();
    expect(loaded.preferences.customTools.filter((t) => t.name === 'OnceOnly')).toHaveLength(1);

    // Simulate explicit { ok: false, error } from background SW -> throws directly
    Object.defineProperty(chrome.runtime, 'sendMessage', {
      value: vi.fn((_msg: unknown, cb: (resp: unknown) => void) => {
        cb({ ok: false, error: 'Background rejected mutation' });
      }),
      configurable: true,
    });
    await expect(
      executeStorageMutation({ op: 'update_general', patch: { themeMode: 'dark' } })
    ).rejects.toThrow('Background rejected mutation');
    // Empty response from SW fails closed without local write
    Object.defineProperty(chrome.runtime, 'sendMessage', {
      value: vi.fn((_msg: unknown, cb: (resp: unknown) => void) => {
        cb(null);
      }),
      configurable: true,
    });
    await expect(
      executeStorageMutation({ op: 'update_general', patch: { themeMode: 'light' } })
    ).rejects.toThrow(/Empty response/);

    // Thrown sendMessage fails closed without local write
    Object.defineProperty(chrome.runtime, 'sendMessage', {
      value: vi.fn(() => {
        throw new Error('Context invalidated');
      }),
      configurable: true,
    });
    await expect(
      executeStorageMutation({ op: 'update_general', patch: { themeMode: 'light' } })
    ).rejects.toThrow(/Context invalidated/);
  });

  it('applies atomic move_builtin_tool and move_custom_tool intents against latest SW state (R2-P1-02)', async () => {
    createMockSyncStorage({ ...DEFAULT_PREFERENCES_V2 }, { wireBackground: true });
    // Out-of-bounds move up on first item is a clean no-op
    const noopBuiltin = await executeStorageMutation({
      op: 'move_builtin_tool',
      toolId: 'github-dev',
      direction: 'up',
    });
    expect(noopBuiltin.preferences.builtinOrder[0]).toBe('github-dev');

    const movedBuiltin = await executeStorageMutation({
      op: 'move_builtin_tool',
      toolId: 'github-dev',
      direction: 'down',
    });
    expect(movedBuiltin.preferences.builtinOrder[1]).toBe('github-dev');

    const a = await executeStorageMutation({
      op: 'add_custom_tool',
      input: { name: 'First', urlTemplate: 'https://first.example.com/{owner}/{repo}' },
    });
    const b = await executeStorageMutation({
      op: 'add_custom_tool',
      input: { name: 'Second', urlTemplate: 'https://second.example.com/{owner}/{repo}' },
    });
    const noopCustom = await executeStorageMutation({
      op: 'move_custom_tool',
      id: a.meta?.created?.id as string,
      direction: 'up',
    });
    expect(noopCustom.preferences.customTools[0].id).toBe(a.meta?.created?.id);

    const movedCustom = await executeStorageMutation({
      op: 'move_custom_tool',
      id: b.meta?.created?.id as string,
      direction: 'up',
    });
    expect(movedCustom.preferences.customTools.map((t) => t.id)).toEqual([
      b.meta?.created?.id,
      a.meta?.created?.id,
    ]);

    // R3-P2-02: Relative anchor drag-reorder preserves concurrent unrelated moves!
    // Window A moves deepwiki to #1; Window B's delayed drag places stackblitz before codesandbox
    await executeStorageMutation({
      op: 'move_builtin_tool',
      toolId: 'deepwiki',
      direction: 'up',
    });
    const afterRelativeDrag = await executeStorageMutation({
      op: 'reorder_builtin_relative',
      toolId: 'stackblitz',
      beforeId: 'codesandbox',
      afterId: 'codewiki',
    });
    expect(afterRelativeDrag.preferences.builtinOrder[0]).toBe('deepwiki');
    const sbIdx = afterRelativeDrag.preferences.builtinOrder.indexOf('stackblitz');
    const csIdx = afterRelativeDrag.preferences.builtinOrder.indexOf('codesandbox');
    expect(sbIdx).toBe(csIdx - 1);

    // Custom relative reorder with deleted beforeId falls back cleanly to afterId / fallbackIndex
    const afterCustomRel = await executeStorageMutation({
      op: 'reorder_custom_relative',
      id: a.meta?.created?.id as string,
      beforeId: 'custom:deleted-anchor',
      afterId: b.meta?.created?.id as string,
      fallbackIndex: 0,
    });
    expect(afterCustomRel.preferences.customTools.map((t) => t.id)).toEqual([
      b.meta?.created?.id,
      a.meta?.created?.id,
    ]);

    // Relative reorder fallback branches: beforeId=null + afterId=null uses fallbackIndex; missing movedId is no-op
    const byFallback = await executeStorageMutation({
      op: 'reorder_custom_relative',
      id: a.meta?.created?.id as string,
      beforeId: null,
      afterId: null,
      fallbackIndex: 0,
    });
    expect(byFallback.preferences.customTools[0].id).toBe(a.meta?.created?.id);

    const byAfterOnly = await executeStorageMutation({
      op: 'reorder_custom_relative',
      id: a.meta?.created?.id as string,
      beforeId: null,
      afterId: b.meta?.created?.id as string,
    });
    expect(byAfterOnly.preferences.customTools[1].id).toBe(a.meta?.created?.id);

    const missingMoved = await executeStorageMutation({
      op: 'reorder_custom_relative',
      id: 'custom:nonexistent',
      beforeId: null,
      afterId: null,
    });
    expect(missingMoved.preferences.customTools).toHaveLength(2);
  });

  it('persists bounded local mutation receipts for cross-SW-restart move idempotency and lost-ack reconciliation (R4-P2-01)', async () => {
    const mock = createMockSyncStorage({ ...DEFAULT_PREFERENCES_V2 }, { wireBackground: true });

    // 1. Cross-SW-restart idempotency for move_builtin_tool with same mutationId:
    // commits 0 -> 1 once, clears in-memory SW cache, replays exact mutationId -> stays at index 1 (NOT 2!)
    const moveRes1 = await runSerializedStorageMutationLocally(
      { op: 'move_builtin_tool', toolId: 'github-dev', direction: 'down' },
      'm-move-restart-1'
    );
    expect(moveRes1.preferences.builtinOrder.indexOf('github-dev')).toBe(1);

    clearBackgroundMutationCacheForTests();
    const moveRes2 = await runSerializedStorageMutationLocally(
      { op: 'move_builtin_tool', toolId: 'github-dev', direction: 'down' },
      'm-move-restart-1'
    );
    expect(moveRes2.preferences.builtinOrder.indexOf('github-dev')).toBe(1);

    // 2. targetNeighborId idempotent guard prevents double-stepping even with a new mutationId
    const idempotentRepeat = await runSerializedStorageMutationLocally({
      op: 'move_builtin_tool',
      toolId: 'github-dev',
      direction: 'down',
      targetNeighborId: 'deepwiki',
    });
    expect(idempotentRepeat.preferences.builtinOrder.indexOf('github-dev')).toBe(1);

    // 3. Lost-ack reconciliation via chrome.storage.local receipt for move_builtin_tool
    Object.defineProperty(chrome.runtime, 'sendMessage', {
      value: vi.fn(
        (
          msg: {
            mutationId: string;
            mutation: Parameters<typeof runSerializedStorageMutationLocally>[0];
          },
          cb: (resp: unknown) => void
        ) => {
          void runSerializedStorageMutationLocally(msg.mutation, msg.mutationId).then(() => {
            // Simulate dropped ack after real SW committed sync + local receipt
            cb(null);
          });
        }
      ),
      configurable: true,
    });
    const reconciledMove = await executeStorageMutation({
      op: 'move_builtin_tool',
      toolId: 'github-dev',
      direction: 'down',
      targetNeighborId: 'codewiki',
    });
    expect(reconciledMove.meta?.reconciledFromStorage).toBe(true);
    expect(reconciledMove.preferences.builtinOrder.indexOf('github-dev')).toBe(2);

    // 4. Custom tool move with targetNeighborId guard + lost-ack sync reconciliation
    const c1 = await runSerializedStorageMutationLocally({
      op: 'add_custom_tool',
      input: { id: 'custom:c1', name: 'C1', urlTemplate: 'https://c1.dev/{owner}/{repo}' },
    });
    expect(c1.meta?.created?.id).toBe('custom:c1');
    await runSerializedStorageMutationLocally({
      op: 'add_custom_tool',
      input: { id: 'custom:c2', name: 'C2', urlTemplate: 'https://c2.dev/{owner}/{repo}' },
    });
    const customMoved = await runSerializedStorageMutationLocally({
      op: 'move_custom_tool',
      id: 'custom:c1',
      direction: 'down',
      targetNeighborId: 'custom:c2',
    });
    expect(customMoved.preferences.customTools.map((t) => t.id)).toEqual([
      'custom:c2',
      'custom:c1',
    ]);
    // Replaying with same targetNeighborId is an idempotent no-op
    const customMovedAgain = await runSerializedStorageMutationLocally({
      op: 'move_custom_tool',
      id: 'custom:c1',
      direction: 'down',
      targetNeighborId: 'custom:c2',
    });
    expect(customMovedAgain.preferences.customTools.map((t) => t.id)).toEqual([
      'custom:c2',
      'custom:c1',
    ]);

    // 5. Receipt log stays strictly bounded at 20 entries and never touches chrome.storage.sync
    for (let i = 0; i < 25; i++) {
      await runSerializedStorageMutationLocally(
        { op: 'update_general', patch: { openInNewTab: i % 2 === 0 } },
        `m-bound-${i}`
      );
    }
    const localSnapshot = mock.getLocalStore();
    const receipts = localSnapshot.gs_recent_mutation_receipts_v1 as Array<{ id: string }>;
    expect(receipts).toHaveLength(20);
    expect(receipts[0].id).toBe('m-bound-5');
    expect(receipts[19].id).toBe('m-bound-24');
    expect(mock.getStore()).not.toHaveProperty('gs_recent_mutation_receipts_v1');

    // 6. Sync-only lost-ack reconciliation for move_builtin_tool & move_custom_tool (up & down)
    // when chrome.storage.local has no receipt or throws
    mock.localGet.mockRejectedValueOnce(new Error('local read unavailable'));
    mock.localSet.mockRejectedValueOnce(new Error('local write unavailable'));
    const upMoved = await runSerializedStorageMutationLocally(
      {
        op: 'move_builtin_tool',
        toolId: 'github-dev',
        direction: 'up',
        targetNeighborId: 'codewiki',
      },
      'm-local-err-1'
    );
    expect(upMoved.preferences.builtinOrder.indexOf('github-dev')).toBe(1);
    // Repeat up with targetNeighborId -> idempotent no-op
    const upRepeat = await runSerializedStorageMutationLocally({
      op: 'move_builtin_tool',
      toolId: 'github-dev',
      direction: 'up',
      targetNeighborId: 'codewiki',
    });
    expect(upRepeat.preferences.builtinOrder.indexOf('github-dev')).toBe(1);

    // Custom tool move up + repeat guard
    const customUp = await runSerializedStorageMutationLocally({
      op: 'move_custom_tool',
      id: 'custom:c1',
      direction: 'up',
      targetNeighborId: 'custom:c2',
    });
    expect(customUp.preferences.customTools.map((t) => t.id)).toEqual(['custom:c1', 'custom:c2']);
    const customUpRepeat = await runSerializedStorageMutationLocally({
      op: 'move_custom_tool',
      id: 'custom:c1',
      direction: 'up',
      targetNeighborId: 'custom:c2',
    });
    expect(customUpRepeat.preferences.customTools.map((t) => t.id)).toEqual([
      'custom:c1',
      'custom:c2',
    ]);

    // Sync state reconciliation for move_builtin_tool & move_custom_tool when local receipt is absent
    mock.localGet.mockResolvedValue({ gs_recent_mutation_receipts_v1: 'corrupted-non-array' });
    Object.defineProperty(chrome.runtime, 'sendMessage', {
      value: vi.fn((_msg: unknown, cb: (resp: unknown) => void) => cb(null)),
      configurable: true,
    });
    const syncRecBuiltin = await executeStorageMutation({
      op: 'move_builtin_tool',
      toolId: 'github-dev',
      direction: 'up',
      targetNeighborId: 'codewiki',
    });
    expect(syncRecBuiltin.meta?.reconciledFromStorage).toBe(true);

    const syncRecCustom = await executeStorageMutation({
      op: 'move_custom_tool',
      id: 'custom:c1',
      direction: 'up',
      targetNeighborId: 'custom:c2',
    });
    expect(syncRecCustom.meta?.reconciledFromStorage).toBe(true);

    // Missing tool or unlanded move fails closed with connection-interrupted message
    await expect(
      executeStorageMutation({
        op: 'move_custom_tool',
        id: 'custom:missing',
        direction: 'down',
        targetNeighborId: 'custom:c2',
      })
    ).rejects.toThrow(/Connection interrupted before save could be confirmed/);
    await expect(
      executeStorageMutation({
        op: 'move_builtin_tool',
        toolId: 'githistory',
        direction: 'up',
        targetNeighborId: 'deepwiki',
      })
    ).rejects.toThrow(/Connection interrupted before save could be confirmed/);
  });

  it('rejects keyboard moves with conflict when targetNeighborId moved concurrently or is missing (R5-P2-01)', async () => {
    const mock = createMockSyncStorage(
      {
        ...DEFAULT_PREFERENCES_V2,
        builtinOrder: [
          'deepwiki',
          'github-dev',
          'codewiki',
          'codesandbox',
          'stackblitz',
          'nbviewer',
          'gitdiagram',
          'gitingest',
          'githistory',
        ],
        customTools: [
          { id: 'custom:a', name: 'A', urlTemplate: 'https://a.dev/{owner}/{repo}', enabled: true },
          { id: 'custom:b', name: 'B', urlTemplate: 'https://b.dev/{owner}/{repo}', enabled: true },
          { id: 'custom:c', name: 'C', urlTemplate: 'https://c.dev/{owner}/{repo}', enabled: true },
        ],
      },
      { wireBackground: true }
    );

    // 1. Simulate local.set throwing on the first move (sync commits github-dev 1 -> 2, no local receipt)
    mock.localSet.mockRejectedValueOnce(new Error('local quota/disk glitch'));
    const firstMove = await runSerializedStorageMutationLocally(
      {
        op: 'move_builtin_tool',
        toolId: 'github-dev',
        direction: 'down',
        targetNeighborId: 'codewiki',
      },
      'm-gap-replay-1'
    );
    expect(firstMove.preferences.builtinOrder.slice(0, 4)).toEqual([
      'deepwiki',
      'codewiki',
      'github-dev',
      'codesandbox',
    ]);

    // 2. Concurrent request moves codewiki to index 0 -> github-dev stays at index 2, codesandbox at 3
    await runSerializedStorageMutationLocally({
      op: 'move_builtin_tool',
      toolId: 'codewiki',
      direction: 'up',
      targetNeighborId: 'deepwiki',
    });
    expect((await loadPreferencesV2()).preferences.builtinOrder.slice(0, 4)).toEqual([
      'codewiki',
      'deepwiki',
      'github-dev',
      'codesandbox',
    ]);

    // 3. Simulate full SW restart (clear in-memory cache) and replay exact same mutationId + payload
    clearBackgroundMutationCacheForTests();
    const setCallsBeforeReplay = mock.set.mock.calls.length;
    const rawResp = await new Promise<Record<string, unknown>>((resolve) => {
      handleBackgroundMessage(
        {
          type: 'GS_STORAGE_MUTATE',
          mutationId: 'm-gap-replay-1',
          mutation: {
            op: 'move_builtin_tool',
            toolId: 'github-dev',
            direction: 'down',
            targetNeighborId: 'codewiki',
          },
        },
        {} as chrome.runtime.MessageSender,
        (resp) => resolve(resp as Record<string, unknown>)
      );
    });
    expect(rawResp.ok).toBe(false);
    expect(rawResp.conflict).toBe(true);
    // MUST NOT cross codesandbox (2 -> 3) and MUST NOT write chrome.storage.sync!
    expect(mock.set.mock.calls.length).toBe(setCallsBeforeReplay);
    expect((await loadPreferencesV2()).preferences.builtinOrder.slice(0, 4)).toEqual([
      'codewiki',
      'deepwiki',
      'github-dev',
      'codesandbox',
    ]);

    // 4. Via executeStorageMutation (Options client path): conflict surfaces cleanly with latest order
    const clientConflict = await executeStorageMutation({
      op: 'move_builtin_tool',
      toolId: 'github-dev',
      direction: 'down',
      targetNeighborId: 'codewiki',
    });
    expect(clientConflict.meta?.conflict).toBe(true);
    expect(clientConflict.preferences.builtinOrder.indexOf('github-dev')).toBe(2);

    // 5. Missing moved tool / moved custom neighbor also returns conflict without mutating
    const customConflict = await executeStorageMutation({
      op: 'move_custom_tool',
      id: 'custom:a',
      direction: 'down',
      targetNeighborId: 'custom:c',
    });
    expect(customConflict.meta?.conflict).toBe(true);
    expect(customConflict.preferences.customTools.map((t) => t.id)).toEqual([
      'custom:a',
      'custom:b',
      'custom:c',
    ]);

    const missingCustomConflict = await executeStorageMutation({
      op: 'move_custom_tool',
      id: 'custom:deleted',
      direction: 'down',
      targetNeighborId: 'custom:b',
    });
    expect(missingCustomConflict.meta?.conflict).toBe(true);

    const missingBuiltinConflict = await executeStorageMutation({
      op: 'move_builtin_tool',
      toolId: 'nonexistent' as never,
      direction: 'down',
      targetNeighborId: 'deepwiki',
    });
    expect(missingBuiltinConflict.meta?.conflict).toBe(true);

    // 6. Ambiguous "message port closed" reconciles from local receipt BEFORE retrying
    Object.defineProperty(chrome.runtime, 'sendMessage', {
      value: vi.fn(
        (
          msg: {
            mutationId: string;
            mutation: Parameters<typeof runSerializedStorageMutationLocally>[0];
          },
          cb: (resp: unknown) => void
        ) => {
          void runSerializedStorageMutationLocally(msg.mutation, msg.mutationId).then(() => {
            Object.defineProperty(chrome.runtime, 'lastError', {
              value: { message: 'The message port closed before a response was received.' },
              configurable: true,
            });
            cb(undefined);
            Object.defineProperty(chrome.runtime, 'lastError', {
              value: undefined,
              configurable: true,
            });
          });
        }
      ),
      configurable: true,
    });
    const portClosedReconciled = await executeStorageMutation({
      op: 'move_custom_tool',
      id: 'custom:a',
      direction: 'down',
      targetNeighborId: 'custom:b',
    });
    expect(portClosedReconciled.meta?.reconciledFromStorage).toBe(true);
    expect(portClosedReconciled.preferences.customTools.map((t) => t.id)).toEqual([
      'custom:b',
      'custom:a',
      'custom:c',
    ]);
    // Must have reconciled on first attempt without sending a second message!
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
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
  });
});
