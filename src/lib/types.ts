/**
 * Type definitions for GitHub Switcher v2.0.0
 */

/**
 * Built-in tool stable string identifiers
 */
export type BuiltinToolId =
  | 'github-dev'
  | 'deepwiki'
  | 'codewiki'
  | 'codesandbox'
  | 'stackblitz'
  | 'nbviewer'
  | 'gitdiagram'
  | 'gitingest'
  | 'githistory';

/**
 * Popover / Popup display group identifiers
 */
export type ToolGroup = 'ai' | 'ide' | 'file' | 'custom';

/**
 * Repo page trigger placement preference
 */
export type TriggerPlacement = 'header-pill' | 'edge-capsule';

/**
 * Appearance theme preference
 */
export type ThemeMode = 'match-github' | 'light' | 'dark';

/**
 * Effective resolved color theme
 */
export type ResolvedTheme = 'light' | 'dark';

/**
 * Result of GitHub page detection
 */
export interface GitHubDetectionResult {
  /** Whether the current page is a GitHub page */
  isGitHub: boolean;
  /** Current page hostname */
  hostname: string;
  /** Current page pathname */
  pathname: string;
}

/**
 * Repository context extracted from GitHub URL
 */
export interface RepositoryContext {
  /** GitHub username or organization name (max 39 chars, no slashes) */
  owner: string;

  /** Repository name (max 100 chars, no slashes) */
  repo: string;

  /** Full URL of the current GitHub page */
  currentUrl: string;
}

/**
 * File context parsed from GitHub blob URL
 */
export interface FileContext {
  /** Repository owner (username or organization) */
  owner: string;

  /** Repository name */
  repo: string;

  /** Git reference (branch/tag/commit) */
  ref: string;

  /** File path relative to repo root (URL-encoded) */
  filePath: string;

  /** File extension (lowercase, without dot) */
  extension: string;

  /** URL query string (with ?) */
  query: string | null;

  /** URL hash fragment (with #) */
  hash: string | null;

  /** Full GitHub URL */
  currentUrl: string;
}

/**
 * Tool enable condition: declarative definition of tool availability
 */
export interface ToolEnableCondition {
  /** Whether file path is required (file pages vs repo root) */
  requiresFilePath?: boolean;

  /** Supported file extensions (lowercase, no dot); empty = all extensions */
  fileExtensions?: string[];
}

/**
 * User-defined custom URL tool entry
 */
export interface CustomToolEntry {
  /** Unique identifier, e.g. 'custom:1733640000-a1b2' */
  id: string;

  /** Display name (1-32 chars) */
  name: string;

  /** Optional short subtitle (0-60 chars) */
  subtitle?: string;

  /** URL template starting with https:// or http:// */
  urlTemplate: string;

  /** Whether enabled in launcher menus */
  enabled: boolean;

  /** Whether this tool requires a file page (/blob/...) */
  requiresFilePath?: boolean;

  /** Normalized lowercase extensions without leading dot */
  fileExtensions?: string[];
}

/**
 * Schema v2 user preferences stored in chrome.storage.sync
 */
export interface UserPreferencesV2 {
  /** Schema version marker */
  schemaVersion: 2;

  /** Open tool links in new tab vs current tab (default: true) */
  openInNewTab: boolean;

  /** Repo page trigger placement (default: 'header-pill') */
  triggerPlacement: TriggerPlacement;

  /** Appearance theme mode (default: 'match-github') */
  themeMode: ThemeMode;

  /** Ordered list of all 9 built-in tool IDs */
  builtinOrder: BuiltinToolId[];

  /** Built-in tool IDs hidden by user */
  disabledBuiltins: BuiltinToolId[];

  /** Pinned tool IDs for Popup 2x2 Quick Launch (max 4) */
  pinnedToolIds: string[];

  /** User-defined custom tools (max 20) */
  customTools: CustomToolEntry[];
}

/**
 * Legacy v1.1.0 user preferences shape (for upgrade-safe migration & backwards compatibility)
 */
export interface UserPreferences {
  /** Whether to open tool links in new tab (default: true) */
  openInNewTab: boolean;

  /** List of enabled tool order numbers (1-9) */
  enabledTools: number[];

  /** Custom tool order (optional, defaults to TOOLS array order 1-9) */
  toolOrder?: number[];
}

/**
 * UI state for the popover / dropdown menu
 */
export interface MenuState {
  /** Whether the menu is currently visible */
  isOpen: boolean;

  /** Menu positioning strategy */
  position: 'bottom-right' | 'top-right';

  /** Current keyboard navigation index (-1 = no focus) */
  focusedItemIndex: number;
}

/**
 * Calculated menu position with coordinates
 */
export interface MenuPosition {
  /** Absolute top position in pixels */
  top: number;

  /** Absolute left position in pixels */
  left: number;

  /** Positioning strategy used */
  position: 'bottom-right' | 'top-right';
}

/**
 * Tool with generated URL for current repository
 */
export interface GeneratedToolLink {
  /** Tool configuration */
  tool: import('./config').ToolEntry;

  /** Generated absolute URL */
  url: string;

  /** Whether this tool is enabled in user preferences */
  enabled: boolean;
}

/**
 * Log message structure
 */
export interface LogMessage {
  /** Log level */
  level: 'info' | 'warn' | 'error';
  /** Log message content */
  message: string;
  /** Timestamp when message was created */
  timestamp: number;
}

/**
 * Tool state: enabled/disabled status for a tool in specific file context
 */
export interface ToolState {
  /** Tool name (unique identifier) */
  toolName: string;

  /** Whether the tool is enabled */
  enabled: boolean;

  /** Generated target URL (only when enabled) */
  url: string | null;

  /** Reason for being disabled (only when disabled) */
  disabledReason: string | null;
}

/**
 * Unified resolved tool view model for Popover & Toolbar Popup
 */
export interface ResolvedToolItem {
  /** BuiltinToolId or CustomToolEntry.id */
  id: string;

  /** Display name */
  name: string;

  /** Full subtitle for rows & options */
  subtitle: string;

  /** Short subtitle for compact tiles */
  compactSubtitle: string;

  /** Raw URL template */
  urlTemplate: string;

  /** UI group */
  group: ToolGroup;

  /** Whether this is a user-defined custom tool */
  isCustom: boolean;

  /** Whether available on the current page context */
  available: boolean;

  /** Resolved safe target URL when available */
  url: string | null;

  /** Short badge when conditionally locked, e.g. '.ipynb only' or 'File path only' */
  conditionBadge: string | null;

  /** Human-readable tooltip explanation when locked */
  disabledTooltip: string | null;

  /** Short headline for tooltip when locked */
  disabledTitle: string | null;

  /** Dynamic subtitle when unlocked on file pages */
  unlockedSubtitle: string | null;

  /** Whether tool is conditional (requires file path or extensions) */
  isConditional: boolean;
}

/**
 * Popup -> Content script message payload
 */
export interface GetContextMessage {
  type: 'GS_GET_CONTEXT';
}

/**
 * Content script -> Popup context response
 */
export interface PageContextResponse {
  repoContext: RepositoryContext | null;
  fileContext: FileContext | null;
  branchOrRef: string | null;
  resolvedTheme: ResolvedTheme;
  toolStates: ResolvedToolItem[];
}
