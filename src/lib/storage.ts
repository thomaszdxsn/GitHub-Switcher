import {
  BUILTIN_ID_TO_ORDER,
  DEFAULT_BUILTIN_ORDER,
  DEFAULT_PINNED_TOOL_IDS,
  ORDER_TO_BUILTIN_ID,
  VALID_BUILTIN_IDS,
} from './config';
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
 * Maximum number of user-defined custom tools
 */
export const MAX_CUSTOM_TOOLS = 20;

/**
 * Maximum pinned tools in Toolbar Popup 2x2 Quick Launch
 */
export const MAX_PINNED_TOOLS = 4;

/**
 * Safe byte ceiling below chrome.storage.sync QUOTA_BYTES_PER_ITEM (8192 bytes)
 */
export const MAX_SYNC_STORAGE_BYTES = 7600;

/**
 * Legacy v1 default preferences (kept for backwards compatibility)
 */
export const DEFAULT_PREFERENCES: UserPreferences = {
  openInNewTab: true,
  enabledTools: [1, 2, 3, 4, 5, 6, 7, 8, 9],
};

/**
 * Schema v2 default preferences
 */
export const DEFAULT_PREFERENCES_V2: UserPreferencesV2 = {
  schemaVersion: 2,
  openInNewTab: true,
  triggerPlacement: 'header-pill',
  themeMode: 'match-github',
  builtinOrder: [...DEFAULT_BUILTIN_ORDER],
  disabledBuiltins: [],
  pinnedToolIds: [...DEFAULT_PINNED_TOOL_IDS],
  customTools: [],
};

/**
 * Creates a fresh deep copy of DEFAULT_PREFERENCES_V2
 */
export function cloneDefaultPreferencesV2(): UserPreferencesV2 {
  return {
    schemaVersion: 2,
    openInNewTab: true,
    triggerPlacement: 'header-pill',
    themeMode: 'match-github',
    builtinOrder: [...DEFAULT_BUILTIN_ORDER],
    disabledBuiltins: [],
    pinnedToolIds: [...DEFAULT_PINNED_TOOL_IDS],
    customTools: [],
  };
}

/**
 * Computes UTF-8 byte length of a JSON-serialized value
 */
export function getUtf8ByteLength(input: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input).length;
  }
  return Buffer.byteLength(input, 'utf8');
}

/**
 * Estimates serialized chrome.storage.sync byte footprint for a preferences object
 */
export function estimatePreferencesBytes(prefs: UserPreferencesV2): number {
  return getUtf8ByteLength(JSON.stringify(prefs));
}

/**
 * Checks whether a single storage key+value pair fits safely under Chrome's 8192B item limit
 */
export function validateSyncStorageQuota(prefs: UserPreferencesV2): {
  ok: boolean;
  bytes: number;
  customToolsBytes: number;
} {
  const bytes = estimatePreferencesBytes(prefs);
  const customToolsBytes = getUtf8ByteLength(`customTools${JSON.stringify(prefs.customTools)}`);
  return {
    ok: bytes <= MAX_SYNC_STORAGE_BYTES && customToolsBytes <= MAX_SYNC_STORAGE_BYTES,
    bytes,
    customToolsBytes,
  };
}

function isValidTriggerPlacement(value: unknown): value is TriggerPlacement {
  return value === 'header-pill' || value === 'edge-capsule';
}

function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'match-github' || value === 'light' || value === 'dark';
}

function sanitizeCustomTools(raw: unknown): { tools: CustomToolEntry[]; repaired: boolean } {
  if (!Array.isArray(raw)) {
    return { tools: [], repaired: raw !== undefined };
  }

  const tools: CustomToolEntry[] = [];
  const seenIds = new Set<string>();
  let repaired = false;

  for (const item of raw) {
    if (tools.length >= MAX_CUSTOM_TOOLS) {
      repaired = true;
      break;
    }

    if (!item || typeof item !== 'object') {
      repaired = true;
      continue;
    }

    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' && record.id.trim() ? record.id.trim() : '';
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    const urlTemplate = typeof record.urlTemplate === 'string' ? record.urlTemplate.trim() : '';

    if (!id || seenIds.has(id) || name.length === 0 || name.length > 32) {
      repaired = true;
      continue;
    }

    const validation = validateCustomUrlTemplate(urlTemplate);
    if (!validation.valid) {
      repaired = true;
      continue;
    }

    const subtitle =
      typeof record.subtitle === 'string' && record.subtitle.trim()
        ? record.subtitle.trim().slice(0, 60)
        : undefined;

    const fileExtensions = normalizeExtensions(
      Array.isArray(record.fileExtensions)
        ? (record.fileExtensions.filter((x): x is string => typeof x === 'string') as string[])
        : undefined
    );

    const requiresFilePath =
      Boolean(record.requiresFilePath) ||
      fileExtensions.length > 0 ||
      validation.usesFilePlaceholders;

    seenIds.add(id);
    tools.push({
      id,
      name,
      subtitle,
      urlTemplate,
      enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
      requiresFilePath: requiresFilePath || undefined,
      fileExtensions: fileExtensions.length > 0 ? fileExtensions : undefined,
    });
  }

  return { tools, repaired };
}

function buildDefaultPinnedIds(
  builtinOrder: BuiltinToolId[],
  disabledBuiltins: BuiltinToolId[]
): string[] {
  const disabledSet = new Set<string>(disabledBuiltins);
  const pinned: string[] = [];

  for (const id of DEFAULT_PINNED_TOOL_IDS) {
    if (!disabledSet.has(id) && pinned.length < MAX_PINNED_TOOLS) {
      pinned.push(id);
    }
  }

  for (const id of builtinOrder) {
    if (!disabledSet.has(id) && !pinned.includes(id) && pinned.length < MAX_PINNED_TOOLS) {
      pinned.push(id);
    }
  }

  return pinned;
}

/**
 * Migrates raw storage data (v1.1.0 or v2) into a clean, validated UserPreferencesV2.
 * Never drops legacy v1 ordering or disabled tool preferences.
 */
export function migratePreferences(raw: Record<string, unknown> | null | undefined): {
  preferences: UserPreferencesV2;
  migrated: boolean;
  repaired: boolean;
} {
  if (!raw || Object.keys(raw).length === 0) {
    return {
      preferences: cloneDefaultPreferencesV2(),
      migrated: false,
      repaired: false,
    };
  }

  // Case 1: Already Schema v2
  if (raw.schemaVersion === 2) {
    let repaired = false;

    let openInNewTab = true;
    if (typeof raw.openInNewTab === 'boolean') {
      openInNewTab = raw.openInNewTab;
    } else {
      repaired = true;
    }

    let triggerPlacement: TriggerPlacement = 'header-pill';
    if (isValidTriggerPlacement(raw.triggerPlacement)) {
      triggerPlacement = raw.triggerPlacement;
    } else {
      repaired = true;
    }

    let themeMode: ThemeMode = 'match-github';
    if (isValidThemeMode(raw.themeMode)) {
      themeMode = raw.themeMode;
    } else {
      repaired = true;
    }

    // Sanitize builtinOrder: preserve valid unique IDs, append missing defaults
    const builtinOrder: BuiltinToolId[] = [];
    const seenOrder = new Set<string>();
    if (Array.isArray(raw.builtinOrder)) {
      for (const item of raw.builtinOrder) {
        if (typeof item === 'string' && VALID_BUILTIN_IDS.has(item) && !seenOrder.has(item)) {
          seenOrder.add(item);
          builtinOrder.push(item as BuiltinToolId);
        } else {
          repaired = true;
        }
      }
    } else {
      repaired = true;
    }

    if (builtinOrder.length !== DEFAULT_BUILTIN_ORDER.length) {
      repaired = true;
      for (const id of DEFAULT_BUILTIN_ORDER) {
        if (!seenOrder.has(id)) {
          seenOrder.add(id);
          builtinOrder.push(id);
        }
      }
    }

    // Sanitize disabledBuiltins
    const disabledBuiltins: BuiltinToolId[] = [];
    const seenDisabled = new Set<string>();
    if (Array.isArray(raw.disabledBuiltins)) {
      for (const item of raw.disabledBuiltins) {
        if (typeof item === 'string' && VALID_BUILTIN_IDS.has(item) && !seenDisabled.has(item)) {
          seenDisabled.add(item);
          disabledBuiltins.push(item as BuiltinToolId);
        } else {
          repaired = true;
        }
      }
    } else if (raw.disabledBuiltins !== undefined) {
      repaired = true;
    }

    // Sanitize customTools
    const { tools: customTools, repaired: customRepaired } = sanitizeCustomTools(raw.customTools);
    if (customRepaired) {
      repaired = true;
    }

    // Guarantee at least 1 tool (built-in or custom) remains enabled
    const enabledBuiltinCount = builtinOrder.length - disabledBuiltins.length;
    const enabledCustomCount = customTools.filter((t) => t.enabled).length;
    if (enabledBuiltinCount + enabledCustomCount === 0) {
      disabledBuiltins.length = 0;
      repaired = true;
    }

    // Sanitize pinnedToolIds (max 4, must exist)
    const validCustomIds = new Set(customTools.map((t) => t.id));
    const pinnedToolIds: string[] = [];
    if (Array.isArray(raw.pinnedToolIds)) {
      for (const id of raw.pinnedToolIds) {
        if (
          typeof id === 'string' &&
          (VALID_BUILTIN_IDS.has(id) || validCustomIds.has(id)) &&
          !pinnedToolIds.includes(id)
        ) {
          if (pinnedToolIds.length < MAX_PINNED_TOOLS) {
            pinnedToolIds.push(id);
          } else {
            repaired = true;
          }
        } else {
          repaired = true;
        }
      }
    } else {
      repaired = true;
      pinnedToolIds.push(...buildDefaultPinnedIds(builtinOrder, disabledBuiltins));
    }

    return {
      preferences: {
        schemaVersion: 2,
        openInNewTab,
        triggerPlacement,
        themeMode,
        builtinOrder,
        disabledBuiltins,
        pinnedToolIds,
        customTools,
      },
      migrated: false,
      repaired,
    };
  }

  // Case 2: Legacy v1.1.0 migration (lossless mapping of order, disabled tools, openInNewTab)
  const hasV1Shape =
    Array.isArray(raw.enabledTools) ||
    Array.isArray(raw.toolOrder) ||
    typeof raw.openInNewTab === 'boolean';

  if (!hasV1Shape) {
    return {
      preferences: cloneDefaultPreferencesV2(),
      migrated: false,
      repaired: true,
    };
  }

  const openInNewTab = typeof raw.openInNewTab === 'boolean' ? raw.openInNewTab : true;

  // Map v1 numeric toolOrder (1..9) to BuiltinToolId[]
  const builtinOrder: BuiltinToolId[] = [];
  const seenOrder = new Set<string>();
  if (Array.isArray(raw.toolOrder)) {
    for (const num of raw.toolOrder) {
      if (typeof num === 'number') {
        const mapped = ORDER_TO_BUILTIN_ID[num];
        if (mapped && !seenOrder.has(mapped)) {
          seenOrder.add(mapped);
          builtinOrder.push(mapped);
        }
      }
    }
  }
  for (const id of DEFAULT_BUILTIN_ORDER) {
    if (!seenOrder.has(id)) {
      seenOrder.add(id);
      builtinOrder.push(id);
    }
  }

  // Map v1 enabledTools (1..9) -> disabledBuiltins diff
  const disabledBuiltins: BuiltinToolId[] = [];
  if (Array.isArray(raw.enabledTools)) {
    const enabledSet = new Set<BuiltinToolId>();
    for (const num of raw.enabledTools) {
      if (typeof num === 'number') {
        const mapped = ORDER_TO_BUILTIN_ID[num];
        if (mapped) {
          enabledSet.add(mapped);
        }
      }
    }

    // Only apply disabled diff if at least 1 valid tool was enabled in v1
    if (enabledSet.size > 0) {
      for (const id of builtinOrder) {
        if (!enabledSet.has(id)) {
          disabledBuiltins.push(id);
        }
      }
    }
  }

  const pinnedToolIds = buildDefaultPinnedIds(builtinOrder, disabledBuiltins);

  return {
    preferences: {
      schemaVersion: 2,
      openInNewTab,
      triggerPlacement: 'header-pill',
      themeMode: 'match-github',
      builtinOrder,
      disabledBuiltins,
      pinnedToolIds,
      customTools: [],
    },
    migrated: true,
    repaired: false,
  };
}

/**
 * Derives legacy v1 compatibility fields from UserPreferencesV2
 */
export function toLegacyPreferencesView(prefs: UserPreferencesV2): UserPreferences {
  const disabledSet = new Set<string>(prefs.disabledBuiltins);
  const toolOrder = prefs.builtinOrder.map((id) => BUILTIN_ID_TO_ORDER[id]);
  const enabledTools = prefs.builtinOrder
    .filter((id) => !disabledSet.has(id))
    .map((id) => BUILTIN_ID_TO_ORDER[id]);

  return {
    openInNewTab: prefs.openInNewTab,
    enabledTools: enabledTools.length > 0 ? enabledTools : [...DEFAULT_PREFERENCES.enabledTools],
    toolOrder,
  };
}

/**
 * Loads UserPreferencesV2 from chrome.storage.sync with automatic lossless v1->v2 migration.
 */
export async function loadPreferencesV2(): Promise<{
  preferences: UserPreferencesV2;
  migrated: boolean;
  repaired: boolean;
}> {
  try {
    const raw = (await chrome.storage.sync.get(null)) as Record<string, unknown>;
    const result = migratePreferences(raw);

    // Persist migrated v2 preferences + compatible view on first read
    if (result.migrated) {
      try {
        await savePreferencesV2(result.preferences);
      } catch {
        // Non-fatal if storage write fails during read migration
      }
    }

    return result;
  } catch {
    return {
      preferences: cloneDefaultPreferencesV2(),
      migrated: false,
      repaired: false,
    };
  }
}

/**
 * Saves UserPreferencesV2 to chrome.storage.sync with pre-write byte quota check
 * and synchronized v1 compatibility view.
 */
export async function savePreferencesV2(preferences: UserPreferencesV2): Promise<void> {
  const quota = validateSyncStorageQuota(preferences);
  if (!quota.ok) {
    throw new Error(
      `Storage quota exceeded (${quota.bytes}B / ${MAX_SYNC_STORAGE_BYTES}B). Please shorten or remove some custom tools.`
    );
  }

  const legacyView = toLegacyPreferencesView(preferences);
  await chrome.storage.sync.set({
    ...preferences,
    enabledTools: legacyView.enabledTools,
    toolOrder: legacyView.toolOrder,
  });
}

/**
 * Partially updates UserPreferencesV2 and persists to chrome.storage.sync
 */
export async function updatePreferencesV2(
  patch: Partial<Omit<UserPreferencesV2, 'schemaVersion'>>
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
 * Backwards-compatible v1 loadPreferences wrapper
 */
export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const result = await chrome.storage.sync.get(null);
    if (result && (result as Record<string, unknown>).schemaVersion === 2) {
      const { preferences } = migratePreferences(result as Record<string, unknown>);
      return toLegacyPreferencesView(preferences);
    }
    return {
      ...DEFAULT_PREFERENCES,
      ...result,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/**
 * Backwards-compatible v1 savePreferences wrapper
 */
export async function savePreferences(preferences: UserPreferences): Promise<void> {
  await chrome.storage.sync.set(preferences);
}
