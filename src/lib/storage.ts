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
 * Conservative product byte limit below chrome.storage.sync QUOTA_BYTES_PER_ITEM (8192 bytes)
 */
export const MAX_SYNC_STORAGE_BYTES = 7600;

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
 * Discriminated union of all atomic serialized storage mutations
 */
export type StorageMutation =
  | { op: 'ensure_migrated' }
  | {
      op: 'update_general';
      patch: Partial<{
        openInNewTab: boolean;
        triggerPlacement: TriggerPlacement;
        themeMode: ThemeMode;
      }>;
    }
  | { op: 'save_builtin_order'; order: BuiltinToolId[] }
  | { op: 'toggle_builtin'; toolId: BuiltinToolId; enabled: boolean }
  | { op: 'toggle_pinned'; toolId: string }
  | { op: 'reset_builtins' }
  | { op: 'add_custom_tool'; input: CustomToolInput }
  | { op: 'update_custom_tool'; id: string; input: CustomToolInput }
  | { op: 'delete_custom_tool'; id: string }
  | { op: 'toggle_custom_tool'; id: string; enabled: boolean }
  | { op: 'reorder_custom_tools'; orderedIds: string[] };

export interface StorageMutationMeta {
  created?: CustomToolEntry;
  pinned?: boolean;
  limitReached?: boolean;
}

export interface StorageMutationResult {
  preferences: UserPreferencesV2;
  meta?: StorageMutationMeta;
}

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
 * Computes UTF-8 byte length of a string
 */
export function getUtf8ByteLength(input: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input).length;
  }
  return Buffer.byteLength(input, 'utf8');
}

/**
 * Estimates serialized UTF-8 byte footprint of preferences
 */
export function estimatePreferencesBytes(prefs: UserPreferencesV2): number {
  return getUtf8ByteLength(JSON.stringify(prefs));
}

/**
 * Checks whether preferences and the customTools sync key fit under the 7600B product ceiling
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

/**
 * Generates a collision-resistant custom tool ID
 */
export function createCustomToolId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `custom:${Date.now()}-${rand}`;
}

/**
 * Validates and normalizes custom tool form input
 */
export function validateCustomToolInput(
  input: CustomToolInput,
  fallbackEnabled = true
): {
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
      enabled: input.enabled !== undefined ? input.enabled : fallbackEnabled,
      requiresFilePath: requiresFilePath || undefined,
      fileExtensions: fileExtensions.length > 0 ? fileExtensions : undefined,
    },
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

    const { tools: customTools, repaired: customRepaired } = sanitizeCustomTools(raw.customTools);
    if (customRepaired) {
      repaired = true;
    }

    const enabledBuiltinCount = builtinOrder.length - disabledBuiltins.length;
    const enabledCustomCount = customTools.filter((t) => t.enabled).length;
    if (enabledBuiltinCount + enabledCustomCount === 0) {
      disabledBuiltins.length = 0;
      repaired = true;
    }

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

  // Case 2: Legacy v1.1.0 migration (lossless mapping)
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
export function toLegacyPreferencesView(prefs: UserPreferencesV2): {
  openInNewTab: boolean;
  enabledTools: number[];
  toolOrder: number[];
} {
  const disabledSet = new Set<string>(prefs.disabledBuiltins);
  const toolOrder = prefs.builtinOrder.map((id) => BUILTIN_ID_TO_ORDER[id]);
  const enabledTools = prefs.builtinOrder
    .filter((id) => !disabledSet.has(id))
    .map((id) => BUILTIN_ID_TO_ORDER[id]);

  return {
    openInNewTab: prefs.openInNewTab,
    enabledTools: enabledTools.length > 0 ? enabledTools : [1, 2, 3, 4, 5, 6, 7, 8, 9],
    toolOrder,
  };
}

/**
 * Pure domain reducer applying an atomic StorageMutation against the latest preferences.
 * Returns both the next full preferences and the minimal changed storage keys to write.
 */
export function applyStorageMutation(
  current: UserPreferencesV2,
  mutation: StorageMutation,
  mustWriteFullSnapshot = false
): {
  next: UserPreferencesV2;
  patchToWrite: Record<string, unknown>;
  meta?: StorageMutationMeta;
} {
  let next: UserPreferencesV2 = current;
  let meta: StorageMutationMeta | undefined;
  const patch: Record<string, unknown> = {};

  switch (mutation.op) {
    case 'ensure_migrated': {
      next = current;
      break;
    }

    case 'update_general': {
      next = {
        ...current,
        ...mutation.patch,
        schemaVersion: 2,
      };
      if (mutation.patch.openInNewTab !== undefined) {
        patch.openInNewTab = next.openInNewTab;
      }
      if (mutation.patch.triggerPlacement !== undefined) {
        patch.triggerPlacement = next.triggerPlacement;
      }
      if (mutation.patch.themeMode !== undefined) {
        patch.themeMode = next.themeMode;
      }
      break;
    }

    case 'save_builtin_order': {
      const unique = Array.from(new Set(mutation.order));
      if (
        unique.length !== DEFAULT_BUILTIN_ORDER.length ||
        !unique.every((id) => VALID_BUILTIN_IDS.has(id))
      ) {
        throw new Error('Invalid built-in tool order: must contain all 9 unique tool IDs.');
      }
      next = { ...current, builtinOrder: unique };
      patch.builtinOrder = next.builtinOrder;
      patch.toolOrder = toLegacyPreferencesView(next).toolOrder;
      break;
    }

    case 'toggle_builtin': {
      if (!VALID_BUILTIN_IDS.has(mutation.toolId)) {
        throw new Error(`Unknown built-in tool: ${mutation.toolId}`);
      }
      const disabledSet = new Set<BuiltinToolId>(current.disabledBuiltins);
      if (mutation.enabled) {
        disabledSet.delete(mutation.toolId);
      } else {
        disabledSet.add(mutation.toolId);
        const remainingBuiltins = current.builtinOrder.length - disabledSet.size;
        const remainingCustom = current.customTools.filter((t) => t.enabled).length;
        if (remainingBuiltins + remainingCustom === 0) {
          throw new Error('At least one tool must remain enabled.');
        }
      }
      next = {
        ...current,
        disabledBuiltins: Array.from(disabledSet),
        pinnedToolIds: mutation.enabled
          ? current.pinnedToolIds
          : current.pinnedToolIds.filter((id) => id !== mutation.toolId),
      };
      patch.disabledBuiltins = next.disabledBuiltins;
      patch.pinnedToolIds = next.pinnedToolIds;
      patch.enabledTools = toLegacyPreferencesView(next).enabledTools;
      break;
    }

    case 'toggle_pinned': {
      const isPinned = current.pinnedToolIds.includes(mutation.toolId);
      if (isPinned) {
        next = {
          ...current,
          pinnedToolIds: current.pinnedToolIds.filter((id) => id !== mutation.toolId),
        };
        patch.pinnedToolIds = next.pinnedToolIds;
        meta = { pinned: false, limitReached: false };
      } else if (current.pinnedToolIds.length >= MAX_PINNED_TOOLS) {
        next = current;
        meta = { pinned: false, limitReached: true };
      } else {
        next = {
          ...current,
          pinnedToolIds: [...current.pinnedToolIds, mutation.toolId],
        };
        patch.pinnedToolIds = next.pinnedToolIds;
        meta = { pinned: true, limitReached: false };
      }
      break;
    }

    case 'reset_builtins': {
      next = {
        ...current,
        builtinOrder: [...DEFAULT_BUILTIN_ORDER],
        disabledBuiltins: [],
        pinnedToolIds: [...DEFAULT_PINNED_TOOL_IDS],
      };
      const legacy = toLegacyPreferencesView(next);
      patch.builtinOrder = next.builtinOrder;
      patch.disabledBuiltins = next.disabledBuiltins;
      patch.pinnedToolIds = next.pinnedToolIds;
      patch.enabledTools = legacy.enabledTools;
      patch.toolOrder = legacy.toolOrder;
      break;
    }

    case 'add_custom_tool': {
      if (current.customTools.length >= MAX_CUSTOM_TOOLS) {
        throw new Error(`Maximum of ${MAX_CUSTOM_TOOLS} custom tools reached.`);
      }
      const validation = validateCustomToolInput(mutation.input, true);
      if (!validation.valid || !validation.normalized) {
        throw new Error(validation.error || 'Invalid custom tool.');
      }
      const created: CustomToolEntry = {
        id: createCustomToolId(),
        ...validation.normalized,
      };
      next = {
        ...current,
        customTools: [...current.customTools, created],
      };
      patch.customTools = next.customTools;
      meta = { created };
      break;
    }

    case 'update_custom_tool': {
      const idx = current.customTools.findIndex((t) => t.id === mutation.id);
      if (idx === -1) {
        throw new Error('Custom tool not found.');
      }
      const existing = current.customTools[idx];
      // Preserve existing enabled state unless caller explicitly specifies enabled
      const validation = validateCustomToolInput(mutation.input, existing.enabled);
      if (!validation.valid || !validation.normalized) {
        throw new Error(validation.error || 'Invalid custom tool.');
      }
      const updatedTools = [...current.customTools];
      updatedTools[idx] = {
        id: mutation.id,
        ...validation.normalized,
      };
      next = {
        ...current,
        customTools: updatedTools,
      };
      patch.customTools = next.customTools;
      break;
    }

    case 'delete_custom_tool': {
      const nextCustom = current.customTools.filter((t) => t.id !== mutation.id);
      const enabledBuiltins = current.builtinOrder.length - current.disabledBuiltins.length;
      const enabledCustom = nextCustom.filter((t) => t.enabled).length;
      const disabledBuiltins =
        enabledBuiltins + enabledCustom === 0 ? [] : current.disabledBuiltins;
      const pinnedToolIds = current.pinnedToolIds.filter((pid) => pid !== mutation.id);

      next = {
        ...current,
        customTools: nextCustom,
        disabledBuiltins,
        pinnedToolIds,
      };
      patch.customTools = next.customTools;
      patch.pinnedToolIds = next.pinnedToolIds;
      if (disabledBuiltins !== current.disabledBuiltins) {
        patch.disabledBuiltins = next.disabledBuiltins;
        patch.enabledTools = toLegacyPreferencesView(next).enabledTools;
      }
      break;
    }

    case 'toggle_custom_tool': {
      const nextCustom = current.customTools.map((tool) =>
        tool.id === mutation.id ? { ...tool, enabled: mutation.enabled } : tool
      );
      if (!mutation.enabled) {
        const enabledBuiltins = current.builtinOrder.length - current.disabledBuiltins.length;
        const enabledCustom = nextCustom.filter((t) => t.enabled).length;
        if (enabledBuiltins + enabledCustom === 0) {
          throw new Error('At least one tool must remain enabled.');
        }
      }
      next = {
        ...current,
        customTools: nextCustom,
        pinnedToolIds: mutation.enabled
          ? current.pinnedToolIds
          : current.pinnedToolIds.filter((p) => p !== mutation.id),
      };
      patch.customTools = next.customTools;
      patch.pinnedToolIds = next.pinnedToolIds;
      break;
    }

    case 'reorder_custom_tools': {
      const map = new Map(current.customTools.map((t) => [t.id, t]));
      const reordered: CustomToolEntry[] = [];
      for (const id of mutation.orderedIds) {
        const tool = map.get(id);
        if (tool) {
          reordered.push(tool);
          map.delete(id);
        }
      }
      for (const remaining of map.values()) {
        reordered.push(remaining);
      }
      next = {
        ...current,
        customTools: reordered,
      };
      patch.customTools = next.customTools;
      break;
    }
  }

  if (mustWriteFullSnapshot) {
    const legacy = toLegacyPreferencesView(next);
    return {
      next,
      patchToWrite: {
        ...next,
        enabledTools: legacy.enabledTools,
        toolOrder: legacy.toolOrder,
      },
      meta,
    };
  }

  return { next, patchToWrite: patch, meta };
}

/**
 * Process-local FIFO promise mutex.
 * Used as the single authoritative serializer inside the MV3 Background Service Worker,
 * and as the fallback serializer in unit tests where no background worker is attached.
 */
let localMutationTail: Promise<unknown> = Promise.resolve();

export function runSerializedStorageMutationLocally(
  mutation: StorageMutation
): Promise<StorageMutationResult> {
  const task = localMutationTail.then(async (): Promise<StorageMutationResult> => {
    const raw = (await chrome.storage.sync.get(null)) as Record<string, unknown>;
    const hasV2 = raw && raw.schemaVersion === 2;
    const { preferences: current, migrated } = migratePreferences(raw);

    const needsFullSnapshot = !hasV2 && (migrated || mutation.op !== 'ensure_migrated');

    if (mutation.op === 'ensure_migrated' && !migrated) {
      return { preferences: current };
    }

    const { next, patchToWrite, meta } = applyStorageMutation(current, mutation, needsFullSnapshot);

    if (Object.keys(patchToWrite).length === 0) {
      return { preferences: next, meta };
    }

    const quota = validateSyncStorageQuota(next);
    if (!quota.ok) {
      throw new Error(
        `Storage quota exceeded (${quota.bytes}B / ${MAX_SYNC_STORAGE_BYTES}B product sync limit). Please shorten or remove some custom tools.`
      );
    }

    await chrome.storage.sync.set(patchToWrite);
    return { preferences: next, meta };
  });

  // Keep the mutex chain alive even if an individual mutation throws validation errors
  localMutationTail = task.catch(() => undefined);
  return task;
}

function isServiceWorkerContext(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof (globalThis as { ServiceWorkerGlobalScope?: unknown }).ServiceWorkerGlobalScope !==
      'undefined' &&
    globalThis instanceof
      (globalThis as unknown as { ServiceWorkerGlobalScope: new () => unknown })
        .ServiceWorkerGlobalScope
  );
}

/**
 * Executes a storage mutation through the single Background Service Worker mutex
 * when running in an extension page or content script, preventing cross-tab lost updates.
 */
export async function executeStorageMutation(
  mutation: StorageMutation
): Promise<StorageMutationResult> {
  if (
    !isServiceWorkerContext() &&
    typeof chrome !== 'undefined' &&
    typeof chrome.runtime?.sendMessage === 'function'
  ) {
    try {
      const response = await new Promise<{
        ok: boolean;
        preferences?: UserPreferencesV2;
        meta?: StorageMutationMeta;
        error?: string;
      } | null>((resolve) => {
        chrome.runtime.sendMessage({ type: 'GS_STORAGE_MUTATE', mutation }, (res) => {
          if (chrome.runtime.lastError || !res) {
            resolve(null);
            return;
          }
          resolve(
            res as {
              ok: boolean;
              preferences?: UserPreferencesV2;
              meta?: StorageMutationMeta;
              error?: string;
            }
          );
        });
      });

      if (response !== null) {
        if (!response.ok || !response.preferences) {
          throw new Error(response.error || 'Failed to save preferences.');
        }
        return {
          preferences: response.preferences,
          meta: response.meta,
        };
      }
    } catch (err) {
      // Rethrow explicit validation/quota errors from background; only fall back if messaging itself failed
      if (err instanceof Error && !/Extension context invalidated/i.test(err.message)) {
        throw err;
      }
    }
  }

  return runSerializedStorageMutationLocally(mutation);
}

/**
 * Loads UserPreferencesV2 from chrome.storage.sync with automatic serialized v1->v2 migration.
 */
export async function loadPreferencesV2(): Promise<{
  preferences: UserPreferencesV2;
  migrated: boolean;
  repaired: boolean;
}> {
  try {
    const raw = (await chrome.storage.sync.get(null)) as Record<string, unknown>;
    const result = migratePreferences(raw);

    if (result.migrated) {
      try {
        const persisted = await executeStorageMutation({ op: 'ensure_migrated' });
        return {
          preferences: persisted.preferences,
          migrated: true,
          repaired: result.repaired,
        };
      } catch {
        // Non-fatal if migration write fails during read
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
 * Saves a full UserPreferencesV2 snapshot directly (validated against product sync quota).
 */
export async function savePreferencesV2(preferences: UserPreferencesV2): Promise<void> {
  const quota = validateSyncStorageQuota(preferences);
  if (!quota.ok) {
    throw new Error(
      `Storage quota exceeded (${quota.bytes}B / ${MAX_SYNC_STORAGE_BYTES}B product sync limit). Please shorten or remove some custom tools.`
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
 * Partially updates general preferences via the serialized background write queue.
 */
export async function updatePreferencesV2(
  patch: Partial<{
    openInNewTab: boolean;
    triggerPlacement: TriggerPlacement;
    themeMode: ThemeMode;
  }>
): Promise<UserPreferencesV2> {
  const result = await executeStorageMutation({ op: 'update_general', patch });
  return result.preferences;
}
