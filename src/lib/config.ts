/**
 * Global configuration, built-in tool metadata, and v1<->v2 mappings
 */

import type { BuiltinToolId, ToolEnableCondition, ToolGroup } from './types';

/**
 * Git commit hash for version tracking
 * Injected at build time, defaults to 'dev' in development
 */
export const COMMIT_HASH = process.env.PLASMO_PUBLIC_COMMIT_HASH || 'dev';

/**
 * Whether the extension is running in development mode
 */
export const IS_DEV = process.env.NODE_ENV === 'development';

/**
 * Extension semantic version
 */
export const EXTENSION_VERSION = '2.0.0';

/**
 * Configuration for a third-party tool (backwards-compatible shape)
 */
export interface ToolEntry {
  /** Stable string identifier for v2 schema */
  id?: BuiltinToolId;

  /** Display name in the launcher UI */
  name: string;

  /** Concise subtitle shown in popover rows and options */
  subtitle?: string;

  /** Ultra-compact subtitle shown in 3-col IDE tiles and 2x2 popup cards */
  compactSubtitle?: string;

  /** UI category group */
  group?: Exclude<ToolGroup, 'custom'>;

  /** URL template with {owner}, {repo}, optional {ref}, {filepath} placeholders */
  urlTemplate: string;

  /** Legacy v1 numeric display order (1-9) */
  order: number;

  /** Legacy icon path kept for backwards compatibility */
  iconPath: string;

  /** Optional usage note */
  note?: string;

  /** Short badge displayed when conditional */
  conditionBadge?: string;

  /** Enable condition: defines when tool is available */
  enableCondition?: ToolEnableCondition;
}

/**
 * Strongly-typed built-in tool configuration
 */
export interface BuiltinToolEntry extends ToolEntry {
  id: BuiltinToolId;
  subtitle: string;
  compactSubtitle: string;
  group: Exclude<ToolGroup, 'custom'>;
}

/**
 * Static configuration of supported built-in tools (9 tools)
 */
export const TOOLS: readonly BuiltinToolEntry[] = [
  {
    id: 'github-dev',
    name: 'GitHub.dev',
    subtitle: 'VS Code for the Web',
    compactSubtitle: 'VS Code Web',
    group: 'ide',
    urlTemplate: 'https://github.dev/{owner}/{repo}',
    order: 1,
    iconPath: 'logo/github.dev-16x16.png',
  },
  {
    id: 'deepwiki',
    name: 'DeepWiki',
    subtitle: 'AI repo docs & Q&A',
    compactSubtitle: 'AI Repo Docs',
    group: 'ai',
    urlTemplate: 'https://deepwiki.com/{owner}/{repo}',
    order: 2,
    iconPath: 'logo/deepwiki-16x16.png',
  },
  {
    id: 'codewiki',
    name: 'CodeWiki',
    subtitle: 'Google AI code explorer',
    compactSubtitle: 'Google AI explorer',
    group: 'ai',
    urlTemplate: 'https://codewiki.google/{owner}/{repo}',
    order: 3,
    iconPath: 'logo/codewiki-16x16.png',
  },
  {
    id: 'codesandbox',
    name: 'CodeSandbox',
    subtitle: 'Cloud IDE & live preview',
    compactSubtitle: 'Live preview',
    group: 'ide',
    urlTemplate: 'https://githubbox.com/{owner}/{repo}',
    order: 4,
    iconPath: 'logo/codesandbox-16x16.png',
  },
  {
    id: 'stackblitz',
    name: 'StackBlitz',
    subtitle: 'Instant WebContainers IDE',
    compactSubtitle: 'WebContainers',
    group: 'ide',
    urlTemplate: 'https://stackblitz.com/github/{owner}/{repo}',
    order: 5,
    iconPath: 'logo/stackblitz-16x16.png',
  },
  {
    id: 'nbviewer',
    name: 'nbviewer',
    subtitle: 'Jupyter notebook viewer',
    compactSubtitle: 'Jupyter notebooks',
    group: 'file',
    urlTemplate: 'https://nbviewer.org/github/{owner}/{repo}/blob/{ref}/{filepath}',
    order: 6,
    iconPath: 'logo/nbviewer.org-16x16.png',
    note: 'optimal for .ipynb files',
    conditionBadge: '.ipynb only',
    enableCondition: {
      requiresFilePath: true,
      fileExtensions: ['ipynb'],
    },
  },
  {
    id: 'gitdiagram',
    name: 'gitdiagram',
    subtitle: 'Interactive architecture graph',
    compactSubtitle: 'Arch Graph',
    group: 'ai',
    urlTemplate: 'https://gitdiagram.com/{owner}/{repo}',
    order: 7,
    iconPath: 'logo/gitdiagram.com-16x16.png',
  },
  {
    id: 'gitingest',
    name: 'gitingest',
    subtitle: 'Prompt-ready codebase digest',
    compactSubtitle: 'Prompt-ready digest',
    group: 'ai',
    urlTemplate: 'https://gitingest.com/{owner}/{repo}',
    order: 8,
    iconPath: 'logo/gitingest-16x16.png',
  },
  {
    id: 'githistory',
    name: 'githistory',
    subtitle: 'File commit timeline',
    compactSubtitle: 'File history viewer',
    group: 'file',
    urlTemplate: 'https://github.githistory.xyz/{owner}/{repo}/blob/{ref}/{filepath}',
    order: 9,
    iconPath: 'logo/githistory-16x16.png',
    note: 'optimal for file/folder paths',
    conditionBadge: 'File path only',
    enableCondition: {
      requiresFilePath: true,
      fileExtensions: [],
    },
  },
] as const;

/**
 * Default order of all 9 built-in tools (matches A05 Options order)
 */
export const DEFAULT_BUILTIN_ORDER: readonly BuiltinToolId[] = [
  'github-dev',
  'deepwiki',
  'codewiki',
  'codesandbox',
  'stackblitz',
  'gitdiagram',
  'gitingest',
  'nbviewer',
  'githistory',
] as const;

/**
 * Default 4 pinned tools for Popup 2x2 Quick Launch (matches A04)
 */
export const DEFAULT_PINNED_TOOL_IDS: readonly BuiltinToolId[] = [
  'github-dev',
  'deepwiki',
  'codesandbox',
  'gitdiagram',
] as const;

/**
 * Fast lookup map from BuiltinToolId to BuiltinToolEntry
 */
export const TOOL_BY_ID: Readonly<Record<BuiltinToolId, BuiltinToolEntry>> = TOOLS.reduce(
  (acc, tool) => {
    acc[tool.id] = tool;
    return acc;
  },
  {} as Record<BuiltinToolId, BuiltinToolEntry>
);

/**
 * Mapping from legacy v1 numeric order (1-9) to BuiltinToolId
 */
export const ORDER_TO_BUILTIN_ID: Readonly<Record<number, BuiltinToolId>> = TOOLS.reduce(
  (acc, tool) => {
    acc[tool.order] = tool.id;
    return acc;
  },
  {} as Record<number, BuiltinToolId>
);

/**
 * Mapping from BuiltinToolId to legacy v1 numeric order (1-9)
 */
export const BUILTIN_ID_TO_ORDER: Readonly<Record<BuiltinToolId, number>> = TOOLS.reduce(
  (acc, tool) => {
    acc[tool.id] = tool.order;
    return acc;
  },
  {} as Record<BuiltinToolId, number>
);

/**
 * Set of all valid BuiltinToolId values
 */
export const VALID_BUILTIN_IDS: ReadonlySet<string> = new Set<string>(TOOLS.map((tool) => tool.id));

/**
 * Tool descriptions for the options page (40-60 characters each)
 */
export const TOOL_DESCRIPTIONS: Record<number, string> = {
  1: "GitHub's official online code editor for quick edits",
  2: 'AI-powered documentation generator for code repositories',
  3: "Google's code visualization tool with interactive navigation",
  4: 'Online IDE with live preview for frontend projects',
  5: 'Quick dev environment launcher with framework templates',
  6: 'Render Jupyter notebooks with better viewing experience',
  7: 'Visualize Git repository branch relationships and history',
  8: 'Package entire codebase into single text file for sharing',
  9: 'Visualize complete file modification history and evolution',
};

/**
 * Gets the description for a tool by its order ID
 */
export function getToolDescription(toolOrder: number): string {
  const description = TOOL_DESCRIPTIONS[toolOrder];
  if (description) {
    return description;
  }

  return 'No description available';
}
