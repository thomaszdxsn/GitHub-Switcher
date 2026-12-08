# Implementation Summary — GitHub Switcher v2.0.0

**Release**: `v2.0.0` (Direction A: GitHub Primer Seamless)  
**Target**: Chrome Extension Manifest V3 (`Plasmo 0.90.5`, `TypeScript 5.9` strict mode)  
**Permissions**: `["storage"]` only · `content_scripts`: `https://github.com/*/*` (zero upgrade warning)

---

## Executive Summary

GitHub Switcher v2.0.0 delivers a full visual, architectural, and product redesign tailored seamlessly to GitHub Primer across Light and Dark themes:

1. **Brand Identity (`Prism Portal`)**: Replaced the legacy watermarked icon and `"GS"` SVG with pure vector `Prism Portal` assets (`assets/icon.svg`, `assets/icon-{16,32,48,64,128}.png`, `assets/icon.png`) and pure vector `20×20` SVG micro-icons for all 9 built-in tools + custom tools + monochrome Light/Dark disabled variants.
2. **Zero-Permission-Increase Upgrade**: Maintained `permissions: ["storage"]` and `https://github.com/*/*` exactly as in v1.1.0. Implemented zero-permission Toolbar Popup context detection via `chrome.tabs.query({ active: true, currentWindow: true })` + `chrome.tabs.sendMessage(tabId, { type: 'GS_GET_CONTEXT' })` with silent fallback on non-repo pages.
3. **Storage Schema v2 & Lossless Migration (`src/lib/storage.ts`)**: Added `UserPreferencesV2` (`openInNewTab`, `triggerPlacement`, `themeMode`, `builtinOrder`, `disabledBuiltins`, `pinnedToolIds`, `customTools` up to 20 items) with pre-write UTF-8 byte quota validation (< 7,600B safe ceiling below Chrome's 8,192B sync item limit) and automatic lossless migration from v1.1.0 preferences.
4. **Custom URL Template Security Engine (`src/lib/urlValidator.ts`, `src/lib/urlGenerator.ts`)**: Enforces strict `https://` / `http://` protocol whitelisting (blocking `javascript:`, `data:`, `vbscript:`, `file:`, protocol-relative `//`), strict `{owner}`, `{repo}`, `{ref}`, `{filepath}` placeholder validation, live sample URL resolution, and double-encoding prevention.
5. **DOM Guard, Dual-Theme Sync & Anti-Flicker SPA Engine (`src/lib/detectGithub.ts`, `src/lib/theme.ts`, `src/contents/index.ts`)**: Combines the 59 reserved GitHub namespaces and `new URL()` pathname cleanup with positive repository DOM signal verification, live `<html data-color-mode>` observation, and context-fingerprinted Turbo SPA navigation (`turbo:load`, `turbo:render`, `popstate`) to eliminate remount flicker.
6. **Three Cohesive UI Surfaces**:
   - **Repo Page (`src/ui/RepoTrigger.ts`, `src/ui/LauncherPopover.ts`)**: Native `32px` `Switch ▾` Action Pill inside `ul.pagehead-actions` (with automatic `32px` Edge Capsule fallback on `< 768px` or 500ms timeout), `Alt+G` shortcut, `336px` Shadow DOM grouped popover (`AI UNDERSTAND`, 3-col `INSTANT IDE`, contextual `FILE & HISTORY`, `CUSTOM`), live `Open in new tab` toggle, and inline `+ Add Custom Tool` drawer.
   - **Toolbar Popup (`src/popup.tsx`, `src/popup/popupView.ts`)**: `340px` adaptive Light/Dark popup with `2×2` Pinned Quick Launch grid, live contextual file unlocking, and a gentle privacy-first non-repo empty state.
   - **Options Page (`src/options.tsx`, `src/options/optionsView.ts`)**: `920px` single-column Primer Clean settings with `Preferences`, drag-sortable `Built-in Tools (9)` + pinning cap (4), and `Custom Tools` CRUD with inline live-validated URL builder.

---

## Verification & Quality Gates

- **Static & Unit Gates**: `pnpm typecheck`, `pnpm lint` (Biome), `pnpm format:check` (Prettier), `pnpm run test:coverage` (Vitest v8 coverage > 80% across statements, branches, functions, and lines), and `pnpm build`.
- **Real Chromium E2E**: Loaded `build/chrome-mv3-prod` into Chromium via `--load-extension`, verified `options.html`, `popup.html`, Dark repo root (`Alt+G`), Light `.ipynb` auto-unlock, `/copilot/c/...` zero injection, and zero-permission `GS_GET_CONTEXT` messaging with **0 `console.error`, 0 `pageerror`, and 0 `runtime.lastError`**.
- **Store Asset Suite**: Replaced legacy misnamed assets with 8 verified 24-bit RGB PNG store visuals (`assets/store/`).
