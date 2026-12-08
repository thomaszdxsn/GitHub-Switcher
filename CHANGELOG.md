# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] - 2026-12-09

### Added
- **Direction A — GitHub Primer Seamless Redesign**: Complete visual and UX overhaul matching GitHub Primer Light & Dark themes
- **Pure Vector `Prism Portal` Brand Identity**: Replaced legacy watermarked icon and `"GS"` SVG with pure vector `Prism Portal` icons (`16/32/48/64/128px` + `assets/icon.svg`) and `20×20` pure vector SVG micro-icons for all 9 built-in tools, custom tools, and monochrome Light/Dark disabled states
- **Native Repo Header Trigger (`Switch ▾`) + Edge Capsule Fallback**: 32px native Primer button mounted beside `Pin / Watch / Fork / Star` in `ul.pagehead-actions`, with automatic fallback to a clean 32px Edge Capsule on `< 768px` viewports, anchor timeout (500ms), or user preference
- **Keyboard Shortcut (`Alt+G`)**: Toggle the launcher popover anywhere on a repository page (automatically suppressed inside editable fields)
- **`336px` Shadow DOM Grouped Popover**: Four semantic sections (`AI UNDERSTAND`, 3-column `INSTANT IDE` tiles, contextual `FILE & HISTORY` with hover tooltips & auto-unlock `Ready` badges, and `CUSTOM`), wired `Open in new tab` switch, and inline `+ Add Custom Tool` slide-over drawer
- **`340px` Chrome Toolbar Popup**: `2×2` Pinned Quick Launch grid, remaining tools list, Dark/Light theme sync, and a gentle privacy-first non-repo empty state powered by zero-permission `GS_GET_CONTEXT` tab messaging
- **`920px` Primer Clean Options Page**: `Preferences` (Opening Behavior, Trigger Placement, Appearance Theme), drag-sortable `Built-in Tools (9)` with Popup pinning (up to 4), and `Custom Tools` CRUD with inline variable chips (`{owner}`, `{repo}`, `{ref}`, `{filepath}`) and live URL preview
- **Strict Custom URL Security Validator**: Enforces `https://` / `http://` protocol whitelist (blocks `javascript:`, `data:`, `vbscript:`, `file:`, and protocol-relative `//`), placeholder validation, and `chrome.storage.sync` byte-quota safety checks
- **Schema v2 & Lossless v1 → v2 Migration**: Preserves existing v1.1.0 tool ordering, disabled tools, and `openInNewTab` preferences automatically on upgrade
- **Positive Repository DOM Signal Guard & Anti-Flicker SPA Observer**: Verifies repository DOM markers before mounting, observes `<html data-color-mode>` live, and avoids redundant DOM rebuilds on unchanged repo/file contexts
- **Refreshed Chrome Web Store Visual Suite**: 8 verified 24-bit RGB PNG store screenshots and promo tiles (`440×280`, `920×680`, `1400×560`)

### Security & Permissions
- Strictly maintained `permissions: ["storage"]` and `content_scripts: ["https://github.com/*/*"]` — zero upgrade warnings for existing users

## [1.1.0] - 2025-11-17

### Added
- **Tool Management Settings Page**: New options page for customizing tool visibility and order
  - **Enable/Disable Individual Tools**: Toggle any of the 9 tools on/off via checkbox switches
    - At least 1 tool must remain enabled (safety constraint - FR-011)
    - Changes sync instantly across all open GitHub tabs
    - Real-time updates to the sidebar menu without page refresh
  - **Drag-and-Drop Reordering**: Rearrange tools in the sidebar menu via drag handles
    - Powered by SortableJS library (8KB gzipped)
    - Visual feedback with smooth animations (150ms, opacity 0.4 ghost effect)
    - New order persists in `chrome.storage.sync` and syncs across devices
  - **Reset to Defaults Button**: One-click restoration of original settings
    - Confirmation dialog (bilingual: Chinese + English) prevents accidental resets
    - Restores all 9 tools to enabled state with default order [1-9]
  - **Data Validation & Error Recovery**: Automatic detection and repair of corrupted settings
    - Warning banner displays when invalid data detected
    - Auto-recovery to default configuration if `toolOrder` or `enabledTools` invalid
    - User can dismiss warning banner after reading
- **Settings Access Points**:
  - Right-click extension icon → "Options" context menu
  - `chrome://extensions/` → "GitHub-Switcher" → "Options" button
- **Real-Time Synchronization** (via `chrome.storage.sync`):
  - Preferences sync across all Chrome instances signed in to same Google account
  - Changes propagate within 5-10 seconds (Chrome's built-in sync delay)
  - Works across Windows, macOS, Linux, and ChromeOS
  - Sidebar menu updates automatically when settings changed in options page
- **Storage Optimization**: Efficient data model
  - Total storage size: ~100 bytes (enabledTools: ~40B, toolOrder: ~40B, openInNewTab: ~5B)
  - Far below chrome.storage.sync 5KB limit (NFR-004 compliance)
- **Accessibility Enhancements**:
  - ARIA labels for drag handles ("拖拽以调整顺序")
  - ARIA labels for toggle switches ("启用/禁用 {toolName}")
  - ARIA label for reset button ("重置为默认配置 / Reset to defaults")
  - Full keyboard navigation support (Tab, Enter, Space keys)
  - Screen reader announcements for state changes
- **Tool Descriptions**: 40-60 character English descriptions for each tool
  - Displayed in settings page below tool name
  - Helps users understand tool purpose before enabling/disabling
- **Manual Testing Documentation**:
  - PHASE2_MANUAL_TEST.md: 12 test cases for enable/disable, reset, data validation
  - PHASE3_MANUAL_TEST.md: 10 test cases for drag-drop, ordering, performance

### Added (Smart Tool Enabling - Context-Aware Menu)
- **Smart Tool Enabling (Context-Aware Menu)**: Tools automatically enable/disable based on page type
  - File-aware tools (githistory, nbviewer) only enabled on file pages (`blob/` URLs)
  - Extension-specific filtering: nbviewer only enabled for `.ipynb` files
  - Visual feedback: disabled tools shown with 50% opacity and cursor:not-allowed
  - Click interception: disabled tools cannot be accidentally activated
  - Preserves URL query parameters and hashes in generated tool links
- **File URL Parsing**: New `parseGitHubFileUrl()` function extracts file context
  - Parses owner, repo, ref (branch/tag), file path, extension from GitHub blob URLs
  - Supports special characters (spaces, Chinese characters, etc.) with proper encoding
  - Returns `null` for non-file pages (repository home, directories, PRs, issues)
- **Tool State Management**: New `toolStateManager` module for conditional tool availability
  - LRU cache (max 100 entries) to optimize repeated state computations
  - Declarative `enableCondition` configuration per tool
  - `computeToolState()` and `computeAllToolStates()` functions for state calculation
- **Enhanced URL Generation**: Extended `generateToolUrl()` to support file-specific placeholders
  - New placeholders: `{ref}` (branch/tag), `{filepath}` (file path)
  - Backward compatible with existing repository-only tools
  - Query and hash preservation for file URLs
- **CodeWiki Integration**: New third-party tool for AI-enhanced code and documentation browsing
  - Accessible at `https://codewiki.google/{owner}/{repo}`
  - Positioned below DeepWiki in the tool menu (3rd position)
  - Includes dedicated unit tests for URL generation and special character handling

### Changed
- ToolDropdown 组件支持自定义工具顺序（`toolOrder` 参数）
- 数据模型扩展 `toolOrder?: number[]` 字段存储自定义顺序
- 工具配置新增 `enableCondition` 字段（文件类型过滤）
- URL 模板更新支持文件特定占位符（`{ref}`, `{filepath}`）
- 工具数量从 8 个增加到 9 个
- 默认启用工具列表更新为 `[1, 2, 3, 4, 5, 6, 7, 8, 9]`

### Fixed
- 修复工具状态管理器在仓库主页上的处理逻辑
  - GitHub.dev、DeepWiki、CodeWiki 现在在仓库页面正常工作
  - 文件工具（githistory、nbviewer）在非文件页面正确禁用
- 修复上下文检测逻辑，仓库页面传递 `RepositoryContext` 而非 `null`

### Testing & Performance
- **测试覆盖率**：97.01% 语句覆盖率，127/127 测试通过
- **手动测试**：22 个测试用例（启用/禁用 12 个，拖拽排序 10 个）
- **构建体积**：
  - SortableJS: +8KB gzipped
  - 设置页面: ~15KB 未压缩（首次加载）
  - Content Script: 4.4KB gzipped（无变化）
- **性能指标**：
  - 设置持久化延迟 <500ms (P95)
  - 无新增权限需求
  - 无网络请求（纯本地运行）

## [1.0.0] - 2025-11-13

### Added
- **Sidebar Tool Menu**: Fixed-position sidebar button on GitHub repository pages
  - Quick access to 9 third-party developer tools (GitHub.dev, DeepWiki, CodeWiki, CodeSandbox, StackBlitz, nbviewer, gitdiagram, gitingest, githistory)
  - Smart menu positioning that adapts to viewport constraints (bottom-right preferred, top-right fallback)
  - Automatic window resize handling for repositioning open menus
- **Repository Context Support**: Works on all repository pages including sub-paths (files, PRs, issues, folders)
  - Automatically extracts owner/repo from any GitHub URL
  - Always uses repository root URL when opening tools
- **User Interaction**: Intuitive menu dismissal
  - Click outside menu to close
  - Re-click sidebar button to toggle
  - Automatic cleanup on page navigation
- **GitHub SPA Navigation**: Seamless integration with GitHub's single-page app architecture
  - Handles Turbo/PJAX navigation events
  - Updates button visibility when navigating between repository and non-repository pages
  - Supports browser back/forward navigation
- **Accessibility**: Full keyboard and screen reader support
  - ARIA attributes (aria-label, aria-expanded, aria-controls, aria-haspopup)
  - Menu role semantics (role="menu", role="menuitem")
  - Keyboard navigation with Tab key
  - Focus management for screen readers
- **Performance**: Optimized bundle size
  - Content script: 14KB uncompressed, 4.4KB gzipped
  - Native DOM implementation (no React/framework overhead)
  - Fast initialization (<100ms button injection)
  - Smooth dropdown rendering (<500ms)
- **Code Quality**: 100% test coverage for core utilities
  - URL generator tests (8/8 passing)
  - Positioning logic tests (8/8 passing)
  - GitHub URL parser tests (15/15 passing)
  - Logger utility tests (8/8 passing)
  - Total: 39 unit tests passing

### Technical Details
- TypeScript 5.x with strict mode enforcement
- Plasmo 0.90.5 (Manifest V3 framework)
- Native DOM manipulation (no React/Vue/frameworks)
- CSS isolation using `__github-switcher` class prefix
- chrome.storage.sync for user preferences
- Biome linter and Prettier formatter integration
- Vitest testing framework with v8 coverage

## [0.1.0] - 2025-11-11

### Added
- Project initialization with browser extension skeleton
- Chrome Manifest V3 support
- TypeScript with strict type checking
- Development workflow with hot reload
- Linting and formatting tools
- Test infrastructure setup
