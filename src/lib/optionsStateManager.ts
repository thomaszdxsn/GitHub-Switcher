import { DEFAULT_BUILTIN_ORDER, DEFAULT_PINNED_TOOL_IDS, TOOLS, VALID_BUILTIN_IDS } from './config';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  loadPreferencesV2,
  MAX_CUSTOM_TOOLS,
  MAX_PINNED_TOOLS,
  savePreferences,
  savePreferencesV2,
} from './storage';
import type {
  BuiltinToolId,
  CustomToolEntry,
  ThemeMode,
  TriggerPlacement,
  UserPreferences,
  UserPreferencesV2,
} from './types';
import { normalizeExtensions, validateCustomUrlTemplate } from './urlValidator';

/**
 * Input payload for creating or updating a custom URL tool
 */
export interface CustomToolInput {
  name: string;
  subtitle?: string;
  urlTemplate: string;
  requiresFilePath?: boolean;
  fileExtensions?: string[];
  enabled?: boolean;
}

/**
 * Generates a collision-resistant custom tool ID
 */
export function createCustomToolId(): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return `custom:${Date.now()}-${rand}`;
}

/**
 * Validates and sanitizes custom tool form input
 */
export function validateCustomToolInput(input: CustomToolInput): {
  valid: boolean;
  error: string | null;
  warning: string | null;
  normalized?: Omit<CustomToolEntry, 'id'>;
} {
  const name = input.name.trim();
  if (!name) {
    return { valid: false, error: 'Tool name is required.', warning: null };
  }
  if (name.length > 32) {
    return {
      valid: false,
      error: 'Tool name must be 32 characters or fewer.',
      warning: null,
    };
  }

  const subtitle = input.subtitle?.trim() || undefined;
  if (subtitle && subtitle.length > 60) {
    return {
      valid: false,
      error: 'Subtitle must be 60 characters or fewer.',
      warning: null,
    };
  }

  const fileExtensions = normalizeExtensions(input.fileExtensions);
  const urlValidation = validateCustomUrlTemplate(input.urlTemplate, {
    requiresFilePath: input.requiresFilePath,
    fileExtensions,
  });

  if (!urlValidation.valid) {
    return {
      valid: false,
      error: urlValidation.error || 'Invalid URL template.',
      warning: null,
    };
  }

  const requiresFilePath =
    Boolean(input.requiresFilePath) ||
    fileExtensions.length > 0 ||
    urlValidation.usesFilePlaceholders;

  return {
    valid: true,
    error: null,
    warning: urlValidation.warning,
    normalized: {
      name,
      subtitle,
      urlTemplate: input.urlTemplate.trim(),
      enabled: input.enabled ?? true,
      requiresFilePath: requiresFilePath || undefined,
      fileExtensions: fileExtensions.length > 0 ? fileExtensions : undefined,
    },
  };
}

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
 * Updates top-level Preferences (Opening Behavior, Trigger Placement, Appearance Theme)
 */
export async function updateGeneralPreferences(
  patch: Partial<{
    openInNewTab: boolean;
    triggerPlacement: TriggerPlacement;
    themeMode: ThemeMode;
  }>
): Promise<UserPreferencesV2> {
  const { preferences: current } = await loadPreferencesV2();
  const next: UserPreferencesV2 = {
    ...current,
    ...patch,
    schemaVersion: 2,
  };
  await savePreferencesV2(next);
  return next;
}

/**
 * Saves reordered built-in tool IDs (must contain all 9 unique BuiltinToolId values)
 */
export async function saveBuiltinToolOrder(order: BuiltinToolId[]): Promise<UserPreferencesV2> {
  const unique = Array.from(new Set(order));
  if (
    unique.length !== DEFAULT_BUILTIN_ORDER.length ||
    !unique.every((id) => VALID_BUILTIN_IDS.has(id))
  ) {
    throw new Error('Invalid built-in tool order: must contain all 9 unique tool IDs.');
  }

  const { preferences: current } = await loadPreferencesV2();
  const next: UserPreferencesV2 = {
    ...current,
    builtinOrder: unique,
  };
  await savePreferencesV2(next);
  return next;
}

/**
 * Enables or disables a built-in tool, guaranteeing at least 1 tool remains enabled
 */
export async function toggleBuiltinToolEnabled(
  toolId: BuiltinToolId,
  enabled: boolean
): Promise<UserPreferencesV2> {
  if (!VALID_BUILTIN_IDS.has(toolId)) {
    throw new Error(`Unknown built-in tool: ${toolId}`);
  }

  const { preferences: current } = await loadPreferencesV2();
  const disabledSet = new Set<BuiltinToolId>(current.disabledBuiltins);

  if (enabled) {
    disabledSet.delete(toolId);
  } else {
    disabledSet.add(toolId);
    const remainingBuiltins = current.builtinOrder.length - disabledSet.size;
    const remainingCustom = current.customTools.filter((t) => t.enabled).length;
    if (remainingBuiltins + remainingCustom === 0) {
      throw new Error('At least one tool must remain enabled.');
    }
  }

  const next: UserPreferencesV2 = {
    ...current,
    disabledBuiltins: Array.from(disabledSet),
    pinnedToolIds: enabled
      ? current.pinnedToolIds
      : current.pinnedToolIds.filter((id) => id !== toolId),
  };
  await savePreferencesV2(next);
  return next;
}

/**
 * Pins or unpins a tool for the Popup 2x2 Quick Launch grid (max 4 pinned tools)
 */
export async function toggleToolPinned(toolId: string): Promise<{
  preferences: UserPreferencesV2;
  pinned: boolean;
  limitReached: boolean;
}> {
  const { preferences: current } = await loadPreferencesV2();
  const isPinned = current.pinnedToolIds.includes(toolId);

  if (isPinned) {
    const next: UserPreferencesV2 = {
      ...current,
      pinnedToolIds: current.pinnedToolIds.filter((id) => id !== toolId),
    };
    await savePreferencesV2(next);
    return { preferences: next, pinned: false, limitReached: false };
  }

  if (current.pinnedToolIds.length >= MAX_PINNED_TOOLS) {
    return { preferences: current, pinned: false, limitReached: true };
  }

  const next: UserPreferencesV2 = {
    ...current,
    pinnedToolIds: [...current.pinnedToolIds, toolId],
  };
  await savePreferencesV2(next);
  return { preferences: next, pinned: true, limitReached: false };
}

/**
 * Resets built-in tools order, visibility, and default pins while preserving custom tools
 */
export async function resetBuiltinDefaults(): Promise<UserPreferencesV2> {
  const { preferences: current } = await loadPreferencesV2();
  const next: UserPreferencesV2 = {
    ...current,
    builtinOrder: [...DEFAULT_BUILTIN_ORDER],
    disabledBuiltins: [],
    pinnedToolIds: [...DEFAULT_PINNED_TOOL_IDS],
  };
  await savePreferencesV2(next);
  return next;
}

/**
 * Adds a new custom URL tool with full security validation and quota check
 */
export async function addCustomTool(input: CustomToolInput): Promise<{
  preferences: UserPreferencesV2;
  created: CustomToolEntry;
}> {
  const { preferences: current } = await loadPreferencesV2();
  if (current.customTools.length >= MAX_CUSTOM_TOOLS) {
    throw new Error(`Maximum of ${MAX_CUSTOM_TOOLS} custom tools reached.`);
  }

  const validation = validateCustomToolInput(input);
  if (!validation.valid || !validation.normalized) {
    throw new Error(validation.error || 'Invalid custom tool.');
  }

  const created: CustomToolEntry = {
    id: createCustomToolId(),
    ...validation.normalized,
  };

  const next: UserPreferencesV2 = {
    ...current,
    customTools: [...current.customTools, created],
  };
  await savePreferencesV2(next);
  return { preferences: next, created };
}

/**
 * Updates an existing custom URL tool
 */
export async function updateCustomTool(
  id: string,
  input: CustomToolInput
): Promise<UserPreferencesV2> {
  const { preferences: current } = await loadPreferencesV2();
  const index = current.customTools.findIndex((t) => t.id === id);
  if (index === -1) {
    throw new Error('Custom tool not found.');
  }

  const validation = validateCustomToolInput(input);
  if (!validation.valid || !validation.normalized) {
    throw new Error(validation.error || 'Invalid custom tool.');
  }

  const updatedTools = [...current.customTools];
  updatedTools[index] = {
    id,
    ...validation.normalized,
  };

  const next: UserPreferencesV2 = {
    ...current,
    customTools: updatedTools,
  };
  await savePreferencesV2(next);
  return next;
}

/**
 * Deletes a custom tool and removes it from pinnedToolIds if pinned
 */
export async function deleteCustomTool(id: string): Promise<UserPreferencesV2> {
  const { preferences: current } = await loadPreferencesV2();
  const nextCustom = current.customTools.filter((t) => t.id !== id);
  const enabledBuiltins = current.builtinOrder.length - current.disabledBuiltins.length;
  const enabledCustom = nextCustom.filter((t) => t.enabled).length;

  const next: UserPreferencesV2 = {
    ...current,
    customTools: nextCustom,
    disabledBuiltins: enabledBuiltins + enabledCustom === 0 ? [] : current.disabledBuiltins,
    pinnedToolIds: current.pinnedToolIds.filter((pid) => pid !== id),
  };
  await savePreferencesV2(next);
  return next;
}

/**
 * Enables or disables a custom tool
 */
export async function toggleCustomToolEnabled(
  id: string,
  enabled: boolean
): Promise<UserPreferencesV2> {
  const { preferences: current } = await loadPreferencesV2();
  const nextCustom = current.customTools.map((tool) =>
    tool.id === id ? { ...tool, enabled } : tool
  );

  if (!enabled) {
    const enabledBuiltins = current.builtinOrder.length - current.disabledBuiltins.length;
    const enabledCustom = nextCustom.filter((t) => t.enabled).length;
    if (enabledBuiltins + enabledCustom === 0) {
      throw new Error('At least one tool must remain enabled.');
    }
  }

  const next: UserPreferencesV2 = {
    ...current,
    customTools: nextCustom,
    pinnedToolIds: enabled ? current.pinnedToolIds : current.pinnedToolIds.filter((p) => p !== id),
  };
  await savePreferencesV2(next);
  return next;
}

/**
 * Reorders custom tools by their IDs
 */
export async function reorderCustomTools(orderedIds: string[]): Promise<UserPreferencesV2> {
  const { preferences: current } = await loadPreferencesV2();
  const map = new Map(current.customTools.map((t) => [t.id, t]));
  const reordered: CustomToolEntry[] = [];

  for (const id of orderedIds) {
    const tool = map.get(id);
    if (tool) {
      reordered.push(tool);
      map.delete(id);
    }
  }
  for (const remaining of map.values()) {
    reordered.push(remaining);
  }

  const next: UserPreferencesV2 = {
    ...current,
    customTools: reordered,
  };
  await savePreferencesV2(next);
  return next;
}

/* ============================================================================
 * Backwards-compatible v1 Options State Helpers (preserved for legacy tests)
 * ========================================================================== */

export function validateToolConfiguration(config: UserPreferences): UserPreferences {
  const validEnabledTools = Array.from(
    new Set(config.enabledTools.filter((id) => id >= 1 && id <= 9))
  );

  if (validEnabledTools.length === 0) {
    return DEFAULT_PREFERENCES;
  }

  let validToolOrder: number[] | undefined = config.toolOrder;
  if (config.toolOrder) {
    const uniqueOrder = Array.from(new Set(config.toolOrder));
    const validOrder = uniqueOrder.filter((id) => id >= 1 && id <= 9);

    if (validOrder.length !== 9) {
      validToolOrder = undefined;
    } else {
      validToolOrder = validOrder;
    }
  }

  return {
    ...config,
    enabledTools: validEnabledTools,
    toolOrder: validToolOrder,
  };
}

export async function loadToolConfigurationForOptions(): Promise<{
  config: UserPreferences;
  hasWarning: boolean;
}> {
  const rawConfig = await loadPreferences();
  const validatedConfig = validateToolConfiguration(rawConfig);

  const configChanged = JSON.stringify(rawConfig) !== JSON.stringify(validatedConfig);
  const hasWarning = configChanged && rawConfig.enabledTools.length > 0;

  return {
    config: validatedConfig,
    hasWarning,
  };
}

export async function saveToolOrder(toolOrder: number[]): Promise<void> {
  const uniqueIds = Array.from(new Set(toolOrder));
  if (uniqueIds.length !== 9 || !uniqueIds.every((id) => id >= 1 && id <= 9)) {
    throw new Error('Invalid tool order: must contain all 9 unique tool IDs (1-9)');
  }

  const currentPrefs = await loadPreferences();
  await savePreferences({
    ...currentPrefs,
    toolOrder,
  });
}

export async function toggleToolEnabled(toolId: number, enabled: boolean): Promise<void> {
  const currentPrefs = await loadPreferences();

  let newEnabledTools: number[];
  if (enabled) {
    newEnabledTools = currentPrefs.enabledTools.includes(toolId)
      ? currentPrefs.enabledTools
      : [...currentPrefs.enabledTools, toolId];
  } else {
    newEnabledTools = currentPrefs.enabledTools.filter((id) => id !== toolId);

    if (newEnabledTools.length === 0) {
      throw new Error('至少需要保留一个工具启用');
    }
  }

  await savePreferences({
    ...currentPrefs,
    enabledTools: newEnabledTools,
  });
}

export async function resetToDefault(): Promise<void> {
  await savePreferences(DEFAULT_PREFERENCES);
}

export function getToolOrder(preferences: UserPreferences): number[] {
  return preferences.toolOrder || TOOLS.map((tool) => tool.order);
}
