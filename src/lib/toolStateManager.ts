import { type BuiltinToolEntry, TOOL_BY_ID, type ToolEntry } from './config';
import type {
  CustomToolEntry,
  FileContext,
  RepositoryContext,
  ResolvedToolItem,
  ToolState,
  UserPreferencesV2,
} from './types';
import { generateSafeToolUrl, generateToolUrl } from './urlGenerator';

/**
 * Tool State Manager
 * - Keeps legacy computeToolState / computeAllToolStates for backwards compatibility
 * - Adds v2 resolveToolsForContext & getPinnedTools for grouped Popover & Toolbar Popup
 */

const stateCache = new Map<string, ToolState>();
const MAX_CACHE_SIZE = 100;

function getCacheKey(toolName: string, context: FileContext | RepositoryContext | null): string {
  const url = context?.currentUrl || 'null';
  return `${toolName}:${url}`;
}

export function clearCache(): void {
  stateCache.clear();
}

export function computeToolState(
  tool: ToolEntry,
  context: FileContext | RepositoryContext | null
): ToolState {
  const cacheKey = getCacheKey(tool.name, context);
  const cached = stateCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const state = computeToolStateInternal(tool, context);

  if (stateCache.size >= MAX_CACHE_SIZE) {
    const firstKey = stateCache.keys().next().value;
    if (firstKey) {
      stateCache.delete(firstKey);
    }
  }
  stateCache.set(cacheKey, state);

  return state;
}

function computeToolStateInternal(
  tool: ToolEntry,
  context: FileContext | RepositoryContext | null
): ToolState {
  const toolName = tool.name;

  if (!tool.enableCondition) {
    const url = context ? generateToolUrl(tool, context) : null;
    return {
      toolName,
      enabled: true,
      url,
      disabledReason: null,
    };
  }

  const isFileContext = context && 'filePath' in context;
  if (tool.enableCondition.requiresFilePath && !isFileContext) {
    return {
      toolName,
      enabled: false,
      url: null,
      disabledReason: '仅适用于文件页面',
    };
  }

  if (tool.enableCondition.fileExtensions && tool.enableCondition.fileExtensions.length > 0) {
    if (!isFileContext) {
      return {
        toolName,
        enabled: false,
        url: null,
        disabledReason: '仅适用于文件页面',
      };
    }

    const allowedExtensions = tool.enableCondition.fileExtensions;
    const fileExtension = (context as FileContext).extension;

    if (!allowedExtensions.includes(fileExtension)) {
      const extensionList = allowedExtensions.map((ext) => `.${ext}`).join(', ');
      return {
        toolName,
        enabled: false,
        url: null,
        disabledReason: `仅适用于 ${extensionList} 文件`,
      };
    }
  }

  const url = context ? generateToolUrl(tool, context) : null;
  return {
    toolName,
    enabled: true,
    url,
    disabledReason: null,
  };
}

export function computeAllToolStates(
  tools: readonly ToolEntry[],
  context: FileContext | RepositoryContext | null
): Map<string, ToolState> {
  const result = new Map<string, ToolState>();

  for (const tool of tools) {
    const state = computeToolState(tool, context);
    result.set(tool.name, state);
  }

  return result;
}

/**
 * Formats an extension list as a concise condition pill label
 */
export function formatConditionBadge(
  requiresFilePath?: boolean,
  fileExtensions?: string[]
): string | null {
  if (fileExtensions && fileExtensions.length > 0) {
    if (fileExtensions.length === 1) {
      return `.${fileExtensions[0]} only`;
    }
    if (fileExtensions.length === 2) {
      return `.${fileExtensions[0]}, .${fileExtensions[1]}`;
    }
    return `.${fileExtensions[0]} +${fileExtensions.length - 1}`;
  }

  if (requiresFilePath) {
    return 'File path only';
  }

  return null;
}

function getFileDisplayName(fileContext: FileContext | null): string {
  if (!fileContext) return '';
  const rawName = fileContext.filePath.split('/').pop() || fileContext.filePath;
  try {
    return decodeURIComponent(rawName);
  } catch {
    return rawName;
  }
}

function evaluateAvailability(
  toolName: string,
  urlTemplate: string,
  requiresFilePath: boolean,
  fileExtensions: string[],
  repoContext: RepositoryContext | null,
  fileContext: FileContext | null
): {
  available: boolean;
  url: string | null;
  disabledTitle: string | null;
  disabledTooltip: string | null;
} {
  const repoLabel = repoContext ? `${repoContext.owner}/${repoContext.repo}` : 'this repository';
  const needsFile =
    requiresFilePath ||
    fileExtensions.length > 0 ||
    urlTemplate.includes('{ref}') ||
    urlTemplate.includes('{filepath}');

  if (!repoContext && !fileContext) {
    return {
      available: false,
      url: null,
      disabledTitle: 'Open a GitHub repository',
      disabledTooltip: `Navigate to a GitHub repository to launch ${toolName}.`,
    };
  }

  if (needsFile && !fileContext) {
    if (fileExtensions.length > 0) {
      const extLabel = fileExtensions.map((e) => `.${e}`).join(', ');
      const friendlyTarget =
        fileExtensions.length === 1 && fileExtensions[0] === 'ipynb'
          ? 'any Jupyter Notebook'
          : `a matching ${extLabel} file`;
      return {
        available: false,
        url: null,
        disabledTitle: `Requires a ${extLabel} file path`,
        disabledTooltip: `Current page is repository root (${repoLabel}). Open ${friendlyTarget} to activate ${toolName}.`,
      };
    }

    return {
      available: false,
      url: null,
      disabledTitle: 'Requires a file path',
      disabledTooltip: `Current page is repository root (${repoLabel}). Open any file (/blob/...) to activate ${toolName}.`,
    };
  }

  if (fileExtensions.length > 0 && fileContext) {
    if (!fileExtensions.includes(fileContext.extension.toLowerCase())) {
      const extLabel = fileExtensions.map((e) => `.${e}`).join(', ');
      const fileName = getFileDisplayName(fileContext);
      return {
        available: false,
        url: null,
        disabledTitle: `Requires a ${extLabel} file path`,
        disabledTooltip: `Current file (${fileName}) is not a ${extLabel} file. Open a matching file to activate ${toolName}.`,
      };
    }
  }

  const activeContext = fileContext || repoContext;
  if (!activeContext) {
    return {
      available: false,
      url: null,
      disabledTitle: 'Unavailable',
      disabledTooltip: `Unable to resolve URL for ${toolName}.`,
    };
  }

  const safeUrl = generateSafeToolUrl({ urlTemplate }, activeContext);
  if (!safeUrl) {
    return {
      available: false,
      url: null,
      disabledTitle: 'Invalid URL template',
      disabledTooltip: `The URL template for ${toolName} did not resolve to a safe http(s) URL.`,
    };
  }

  return {
    available: true,
    url: safeUrl,
    disabledTitle: null,
    disabledTooltip: null,
  };
}

function resolveBuiltinTool(
  tool: BuiltinToolEntry,
  repoContext: RepositoryContext | null,
  fileContext: FileContext | null
): ResolvedToolItem {
  const requiresFilePath = Boolean(tool.enableCondition?.requiresFilePath);
  const fileExtensions = tool.enableCondition?.fileExtensions ?? [];
  const isConditional = requiresFilePath || fileExtensions.length > 0;

  const evalResult = evaluateAvailability(
    tool.name,
    tool.urlTemplate,
    requiresFilePath,
    fileExtensions,
    repoContext,
    fileContext
  );

  let unlockedSubtitle: string | null = null;
  if (isConditional && evalResult.available && fileContext) {
    const fileName = getFileDisplayName(fileContext);
    if (tool.id === 'nbviewer') {
      unlockedSubtitle = `Render ${fileName} cleanly`;
    } else if (tool.id === 'githistory') {
      unlockedSubtitle = 'Browse file commit evolution';
    }
  }

  return {
    id: tool.id,
    name: tool.name,
    subtitle: tool.subtitle,
    compactSubtitle: tool.compactSubtitle,
    urlTemplate: tool.urlTemplate,
    group: tool.group,
    isCustom: false,
    available: evalResult.available,
    url: evalResult.url,
    conditionBadge: tool.conditionBadge ?? formatConditionBadge(requiresFilePath, fileExtensions),
    disabledTitle: evalResult.disabledTitle,
    disabledTooltip: evalResult.disabledTooltip,
    unlockedSubtitle,
    isConditional,
  };
}

function resolveCustomTool(
  tool: CustomToolEntry,
  repoContext: RepositoryContext | null,
  fileContext: FileContext | null
): ResolvedToolItem {
  const fileExtensions = tool.fileExtensions ?? [];
  const requiresFilePath =
    Boolean(tool.requiresFilePath) ||
    fileExtensions.length > 0 ||
    tool.urlTemplate.includes('{ref}') ||
    tool.urlTemplate.includes('{filepath}');
  const isConditional = requiresFilePath || fileExtensions.length > 0;

  const evalResult = evaluateAvailability(
    tool.name,
    tool.urlTemplate,
    requiresFilePath,
    fileExtensions,
    repoContext,
    fileContext
  );

  const subtitle = tool.subtitle?.trim() || tool.urlTemplate;

  return {
    id: tool.id,
    name: tool.name,
    subtitle,
    compactSubtitle: tool.subtitle?.trim() || 'Custom tool',
    urlTemplate: tool.urlTemplate,
    group: 'custom',
    isCustom: true,
    available: evalResult.available,
    url: evalResult.url,
    conditionBadge: formatConditionBadge(requiresFilePath, fileExtensions),
    disabledTitle: evalResult.disabledTitle,
    disabledTooltip: evalResult.disabledTooltip,
    unlockedSubtitle: isConditional && evalResult.available ? subtitle : null,
    isConditional,
  };
}

/**
 * Resolves all user-enabled built-in and custom tools for the current page context.
 * Strictly preserves user-configured ordering.
 */
export function resolveToolsForContext(
  preferences: UserPreferencesV2,
  repoContext: RepositoryContext | null,
  fileContext: FileContext | null
): ResolvedToolItem[] {
  const disabledSet = new Set<string>(preferences.disabledBuiltins);
  const resolved: ResolvedToolItem[] = [];

  for (const id of preferences.builtinOrder) {
    if (disabledSet.has(id)) continue;
    const tool = TOOL_BY_ID[id];
    if (!tool) continue;
    resolved.push(resolveBuiltinTool(tool, repoContext, fileContext));
  }

  for (const customTool of preferences.customTools) {
    if (!customTool.enabled) continue;
    resolved.push(resolveCustomTool(customTool, repoContext, fileContext));
  }

  return resolved;
}

/**
 * Selects up to 4 pinned tools for the Toolbar Popup 2x2 Quick Launch grid.
 * Falls back to first available non-conditional enabled tools if fewer than 4 are pinned.
 */
export function getPinnedTools(
  resolvedTools: readonly ResolvedToolItem[],
  pinnedToolIds: readonly string[]
): ResolvedToolItem[] {
  const byId = new Map(resolvedTools.map((tool) => [tool.id, tool]));
  const result: ResolvedToolItem[] = [];

  for (const id of pinnedToolIds) {
    const found = byId.get(id);
    if (found && result.length < 4) {
      result.push(found);
    }
  }

  if (result.length < 4) {
    const selectedIds = new Set(result.map((t) => t.id));
    for (const tool of resolvedTools) {
      if (!selectedIds.has(tool.id) && !tool.isConditional && result.length < 4) {
        selectedIds.add(tool.id);
        result.push(tool);
      }
    }
  }

  if (result.length < 4) {
    const selectedIds = new Set(result.map((t) => t.id));
    for (const tool of resolvedTools) {
      if (!selectedIds.has(tool.id) && result.length < 4) {
        selectedIds.add(tool.id);
        result.push(tool);
      }
    }
  }

  return result;
}
