/**
 * Unit tests for v2 optionsStateManager
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BUILTIN_ORDER } from '@/lib/config';
import * as optionsStateManager from '@/lib/optionsStateManager';
import { cloneDefaultPreferencesV2 } from '@/lib/storage';
import type { UserPreferencesV2 } from '@/lib/types';

function setupMockSyncStorage(initial?: Partial<UserPreferencesV2>) {
  let store: Record<string, unknown> = {
    ...cloneDefaultPreferencesV2(),
    ...(initial || {}),
  };

  Object.defineProperty(globalThis, 'chrome', {
    value: {
      storage: {
        sync: {
          get: vi.fn(async () => structuredClone(store)),
          set: vi.fn(async (items: Record<string, unknown>) => {
            store = { ...store, ...structuredClone(items) };
          }),
        },
      },
    },
    writable: true,
    configurable: true,
  });

  return { getStore: () => store };
}

describe('optionsStateManager (v2)', () => {
  beforeEach(() => {
    setupMockSyncStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads v2 preferences and updates general settings', async () => {
    const initial = await optionsStateManager.loadPreferencesForOptions();
    expect(initial.config.openInNewTab).toBe(true);
    expect(initial.config.triggerPlacement).toBe('header-pill');
    expect(initial.config.themeMode).toBe('match-github');
    expect(initial.hasWarning).toBe(false);

    const updated = await optionsStateManager.updateGeneralPreferences({
      openInNewTab: false,
      triggerPlacement: 'edge-capsule',
      themeMode: 'dark',
    });
    expect(updated.openInNewTab).toBe(false);
    expect(updated.triggerPlacement).toBe('edge-capsule');
    expect(updated.themeMode).toBe('dark');
  });

  it('toggles built-in tools and blocks disabling the last enabled tool', async () => {
    const afterDisable = await optionsStateManager.toggleBuiltinToolEnabled('deepwiki', false);
    expect(afterDisable.disabledBuiltins).toContain('deepwiki');

    const afterEnable = await optionsStateManager.toggleBuiltinToolEnabled('deepwiki', true);
    expect(afterEnable.disabledBuiltins).not.toContain('deepwiki');

    // Disable 8 of 9 built-ins with no custom tools
    setupMockSyncStorage({
      disabledBuiltins: [
        'deepwiki',
        'codewiki',
        'codesandbox',
        'stackblitz',
        'nbviewer',
        'gitdiagram',
        'gitingest',
        'githistory',
      ],
      customTools: [],
    });

    await expect(optionsStateManager.toggleBuiltinToolEnabled('github-dev', false)).rejects.toThrow(
      /At least one tool/
    );
  });

  it('saves valid built-in order, rejects invalid order, and resets defaults while keeping custom tools', async () => {
    const reversed = [...DEFAULT_BUILTIN_ORDER].reverse();
    const reordered = await optionsStateManager.saveBuiltinToolOrder(reversed);
    expect(reordered.builtinOrder).toEqual(reversed);

    await expect(optionsStateManager.saveBuiltinToolOrder(['github-dev'])).rejects.toThrow(
      /9 unique/
    );

    const { created } = await optionsStateManager.addCustomTool({
      name: 'Sourcegraph',
      urlTemplate: 'https://sourcegraph.com/github.com/{owner}/{repo}',
    });
    expect(created.name).toBe('Sourcegraph');

    const reset = await optionsStateManager.resetBuiltinDefaults();
    expect(reset.builtinOrder).toEqual([...DEFAULT_BUILTIN_ORDER]);
    expect(reset.disabledBuiltins).toEqual([]);
    expect(reset.customTools).toHaveLength(1);
    expect(reset.customTools[0].id).toBe(created.id);
  });

  it('enforces max 4 pinned tools and allows unpin + pin swap', async () => {
    const limitResult = await optionsStateManager.toggleToolPinned('stackblitz');
    expect(limitResult.limitReached).toBe(true);
    expect(limitResult.pinned).toBe(false);

    const unpinned = await optionsStateManager.toggleToolPinned('gitdiagram');
    expect(unpinned.limitReached).toBe(false);
    expect(unpinned.pinned).toBe(false);

    const pinned = await optionsStateManager.toggleToolPinned('stackblitz');
    expect(pinned.limitReached).toBe(false);
    expect(pinned.pinned).toBe(true);
    expect(pinned.preferences.pinnedToolIds).toContain('stackblitz');
  });

  it('supports full custom tool CRUD, reordering, and preserves disabled state on edit', async () => {
    const { created: first } = await optionsStateManager.addCustomTool({
      name: 'Sourcegraph',
      subtitle: 'Code search',
      urlTemplate: 'https://sourcegraph.com/github.com/{owner}/{repo}',
    });
    const { created: second } = await optionsStateManager.addCustomTool({
      name: 'Gitpod',
      urlTemplate: 'https://gitpod.io/#https://github.com/{owner}/{repo}',
      requiresFilePath: true,
      fileExtensions: ['.ts', 'TSX'],
    });
    expect(second.fileExtensions).toEqual(['ts', 'tsx']);

    // Disable second tool, then edit its name — enabled must remain false
    await optionsStateManager.toggleCustomToolEnabled(second.id, false);
    const edited = await optionsStateManager.updateCustomTool(second.id, {
      name: 'Gitpod Cloud',
      urlTemplate: 'https://gitpod.io/#https://github.com/{owner}/{repo}',
      requiresFilePath: true,
      fileExtensions: ['ts'],
    });
    const editedTool = edited.customTools.find((t) => t.id === second.id);
    expect(editedTool?.name).toBe('Gitpod Cloud');
    expect(editedTool?.enabled).toBe(false);

    // Reorder custom tools (full + relative anchor)
    const reordered = await optionsStateManager.reorderCustomTools([second.id, first.id]);
    expect(reordered.customTools.map((t) => t.id)).toEqual([second.id, first.id]);

    const relCustom = await optionsStateManager.reorderCustomRelative(first.id, {
      beforeId: second.id,
      afterId: null,
      fallbackIndex: 0,
    });
    expect(relCustom.customTools.map((t) => t.id)).toEqual([first.id, second.id]);

    const relBuiltin = await optionsStateManager.reorderBuiltinRelative('stackblitz', {
      beforeId: 'github-dev',
      afterId: null,
      fallbackIndex: 0,
    });
    expect(relBuiltin.builtinOrder[0]).toBe('stackblitz');

    // Keyboard atomic move helpers with targetNeighborId
    const movedB = await optionsStateManager.moveBuiltinTool('stackblitz', 'down', 'github-dev');
    expect(movedB.preferences.builtinOrder[1]).toBe('stackblitz');
    expect(movedB.reconciled).toBe(false);

    const movedC = await optionsStateManager.moveCustomTool(first.id, 'down', second.id);
    expect(movedC.preferences.customTools.map((t) => t.id)).toEqual([second.id, first.id]);
    expect(movedC.reconciled).toBe(false);

    // Delete first tool
    const afterDelete = await optionsStateManager.deleteCustomTool(first.id);
    expect(afterDelete.customTools).toHaveLength(1);
  });

  it('rejects disabling the last enabled custom tool when all built-ins are disabled', async () => {
    setupMockSyncStorage({
      disabledBuiltins: [...DEFAULT_BUILTIN_ORDER],
      customTools: [
        {
          id: 'custom:only-one',
          name: 'Only Tool',
          urlTemplate: 'https://example.com/{owner}/{repo}',
          enabled: true,
        },
      ],
    });

    await expect(
      optionsStateManager.toggleCustomToolEnabled('custom:only-one', false)
    ).rejects.toThrow(/At least one tool/);
  });
});
