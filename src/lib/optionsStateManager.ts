import {
  type CustomToolInput,
  executeStorageMutation,
  loadPreferencesV2,
  validateCustomToolInput,
} from './storage';
import type {
  BuiltinToolId,
  CustomToolEntry,
  ThemeMode,
  TriggerPlacement,
  UserPreferencesV2,
} from './types';

export type { CustomToolInput };
export { validateCustomToolInput };

/**
 * Loads v2 preferences for the Options page with corruption warning flag
 */
export async function loadPreferencesForOptions(): Promise<{
  config: UserPreferencesV2;
  hasWarning: boolean;
}> {
  const { preferences, repaired } = await loadPreferencesV2();
  return {
    config: preferences,
    hasWarning: repaired,
  };
}

/**
 * Updates top-level Preferences via serialized background write queue
 */
export async function updateGeneralPreferences(
  patch: Partial<{
    openInNewTab: boolean;
    triggerPlacement: TriggerPlacement;
    themeMode: ThemeMode;
  }>
): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({ op: 'update_general', patch });
  return result.preferences;
}

/**
 * Saves reordered built-in tool IDs via serialized background write queue
 */
export async function saveBuiltinToolOrder(order: BuiltinToolId[]): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({ op: 'save_builtin_order', order });
  return result.preferences;
}

/**
 * Atomically moves a built-in tool up or down against the SW's latest committed order.
 * Accepts optional targetNeighborId so retries or lost-ack reconciliation remain idempotent.
 */
export async function moveBuiltinTool(
  toolId: BuiltinToolId,
  direction: 'up' | 'down',
  targetNeighborId?: BuiltinToolId
): Promise<{ preferences: UserPreferencesV2; reconciled: boolean; conflict: boolean }> {
  const result = await executeStorageMutation({
    op: 'move_builtin_tool',
    toolId,
    direction,
    targetNeighborId,
  });
  return {
    preferences: result.preferences,
    reconciled: Boolean(result.meta?.reconciledFromStorage),
    conflict: Boolean(result.meta?.conflict),
  };
}

/**
 * Atomically repositions a built-in tool relative to its neighbor anchors on the SW's latest list
 */
export async function reorderBuiltinRelative(
  toolId: BuiltinToolId,
  anchors: {
    beforeId: BuiltinToolId | null;
    afterId: BuiltinToolId | null;
    fallbackIndex?: number;
  }
): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({
    op: 'reorder_builtin_relative',
    toolId,
    beforeId: anchors.beforeId,
    afterId: anchors.afterId,
    fallbackIndex: anchors.fallbackIndex,
  });
  return result.preferences;
}

/**
 * Enables or disables a built-in tool via serialized background write queue
 */
export async function toggleBuiltinToolEnabled(
  toolId: BuiltinToolId,
  enabled: boolean
): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({ op: 'toggle_builtin', toolId, enabled });
  return result.preferences;
}

/**
 * Pins or unpins a tool for the Popup 2x2 Quick Launch grid (max 4).
 * Accepts an explicit target boolean for idempotent retries.
 */
export async function toggleToolPinned(
  toolId: string,
  pinned?: boolean
): Promise<{
  preferences: UserPreferencesV2;
  pinned: boolean;
  limitReached: boolean;
}> {
  const result = await executeStorageMutation({ op: 'toggle_pinned', toolId, pinned });
  return {
    preferences: result.preferences,
    pinned: Boolean(result.meta?.pinned),
    limitReached: Boolean(result.meta?.limitReached),
  };
}

/**
 * Resets built-in tools order, visibility, and default pins while preserving custom tools
 */
export async function resetBuiltinDefaults(): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({ op: 'reset_builtins' });
  return result.preferences;
}

/**
 * Adds a new custom URL tool atomically via serialized background write queue
 */
export async function addCustomTool(input: CustomToolInput): Promise<{
  preferences: UserPreferencesV2;
  created: CustomToolEntry;
}> {
  const result = await executeStorageMutation({ op: 'add_custom_tool', input });
  if (!result.meta?.created) {
    throw new Error('Failed to create custom tool.');
  }
  return {
    preferences: result.preferences,
    created: result.meta.created,
  };
}

/**
 * Updates an existing custom URL tool while preserving its enabled state unless explicitly changed
 */
export async function updateCustomTool(
  id: string,
  input: CustomToolInput
): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({ op: 'update_custom_tool', id, input });
  return result.preferences;
}

/**
 * Deletes a custom tool and removes it from pinnedToolIds if pinned
 */
export async function deleteCustomTool(id: string): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({ op: 'delete_custom_tool', id });
  return result.preferences;
}

/**
 * Enables or disables a custom tool
 */
export async function toggleCustomToolEnabled(
  id: string,
  enabled: boolean
): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({ op: 'toggle_custom_tool', id, enabled });
  return result.preferences;
}

/**
 * Reorders custom tools by their IDs
 */
export async function reorderCustomTools(orderedIds: string[]): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({ op: 'reorder_custom_tools', orderedIds });
  return result.preferences;
}

/**
 * Atomically moves a custom tool up or down against the SW's latest committed list.
 * Accepts optional targetNeighborId so retries or lost-ack reconciliation remain idempotent.
 */
export async function moveCustomTool(
  id: string,
  direction: 'up' | 'down',
  targetNeighborId?: string
): Promise<{ preferences: UserPreferencesV2; reconciled: boolean; conflict: boolean }> {
  const result = await executeStorageMutation({
    op: 'move_custom_tool',
    id,
    direction,
    targetNeighborId,
  });
  return {
    preferences: result.preferences,
    reconciled: Boolean(result.meta?.reconciledFromStorage),
    conflict: Boolean(result.meta?.conflict),
  };
}

/**
 * Atomically repositions a custom tool relative to its neighbor anchors on the SW's latest list
 */
export async function reorderCustomRelative(
  id: string,
  anchors: {
    beforeId: string | null;
    afterId: string | null;
    fallbackIndex?: number;
  }
): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({
    op: 'reorder_custom_relative',
    id,
    beforeId: anchors.beforeId,
    afterId: anchors.afterId,
    fallbackIndex: anchors.fallbackIndex,
  });
  return result.preferences;
}
