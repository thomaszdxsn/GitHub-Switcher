import { type BuiltinToolEntry, TOOL_BY_ID } from './config';
import type {
  CustomToolEntry,
  FileContext,
  RepositoryContext,
  ResolvedToolItem,
  UserPreferencesV2,
} from './types';
import { generateSafeToolUrl } from './urlGenerator';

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

export interface PopupQuickLaunchResult {
  /** 'pinned' when showing explicit user pins, 'suggested' when user has 0 active pins */
  mode: 'pinned' | 'suggested';
  /** Tools rendered in the Quick Launch 2x2 grid */
  items: ResolvedToolItem[];
  /** Set of tool IDs explicitly pinned by the user */
  explicitPinnedIds: Set<string>;
}

/**
 * Selects Quick Launch tools for Toolbar Popup with honest Pinned vs Suggested semantics (P2-05):
 * - If the user has 1..4 enabled pinned tools, returns ONLY those explicitly pinned tools under 'pinned'.
 * - If the user has unpinned everything (0 active pins), returns up to 4 recommended tools under 'suggested'.
 */
export function resolvePopupQuickLaunch(
  resolvedTools: readonly ResolvedToolItem[],
  pinnedToolIds: readonly string[]
): PopupQuickLaunchResult {
  const byId = new Map(resolvedTools.map((tool) => [tool.id, tool]));
  const explicitPinned: ResolvedToolItem[] = [];
  const explicitPinnedIds = new Set<string>();

  for (const id of pinnedToolIds) {
    const found = byId.get(id);
    if (found && explicitPinned.length < 4 && !explicitPinnedIds.has(found.id)) {
      explicitPinnedIds.add(found.id);
      explicitPinned.push(found);
    }
  }

  if (explicitPinned.length > 0) {
    return {
      mode: 'pinned',
      items: explicitPinned,
      explicitPinnedIds,
    };
  }

  const suggested: ResolvedToolItem[] = [];
  const selectedIds = new Set<string>();
  for (const tool of resolvedTools) {
    if (!selectedIds.has(tool.id) && !tool.isConditional && suggested.length < 4) {
      selectedIds.add(tool.id);
      suggested.push(tool);
    }
  }
  for (const tool of resolvedTools) {
    if (!selectedIds.has(tool.id) && suggested.length < 4) {
      selectedIds.add(tool.id);
      suggested.push(tool);
    }
  }

  return {
    mode: 'suggested',
    items: suggested,
    explicitPinnedIds,
  };
}
