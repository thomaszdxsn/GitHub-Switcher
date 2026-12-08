# Implementation Summary — GitHub Switcher v2.0.0

**Release**: `v2.0.0` (Direction A: GitHub Primer Seamless)  
**Target**: Chrome Extension Manifest V3 (`Plasmo 0.90.5`, `TypeScript 5.9` strict mode)  
**Permissions**: `["storage"]` only · `content_scripts`: `https://github.com/*/*` (zero upgrade warning)

---

## Executive Summary

GitHub Switcher v2.0.0 delivers a full visual, architectural, and product redesign tailored seamlessly to GitHub Primer across Light and Dark themes:

1. **Brand Identity (`Prism Portal`)**: Replaced the legacy watermarked icon and `"GS"` SVG with pure vector `Prism Portal` assets (`assets/icon.svg`, `assets/icon-{16,32,48,64,128}.png`, `assets/icon.png`) and pure vector `20×20` SVG micro-icons for all 9 built-in tools + custom tools + monochrome Light/Dark disabled variants.
2. **Zero-Permission-Increase Upgrade**: Maintained `permissions: ["storage"]` and `https://github.com/*/*` exactly as in v1.1.0. Implemented zero-permission Toolbar Popup context detection via `chrome.tabs.query({ active: true, currentWindow: true })` + `chrome.tabs.sendMessage(tabId, { type: 'GS_GET_CONTEXT' })` with silent fallback on non-repo pages.
3. **Storage Schema v2, Serialized Write Queue & Lossless Migration (`src/background.ts`, `src/lib/storage.ts`)**: Added `UserPreferencesV2` with all mutations routed through a single Background Service Worker Promise mutex (`GS_STORAGE_MUTATE`) and minimal field-level patches to prevent lost concurrent writes, pre-write UTF-8 byte quota validation (< 7,600B safe ceiling below Chrome's 8,192B sync item limit), and lossless migration from v1.1.0 preferences.
4. **Custom URL Template Security Engine (`src/lib/urlValidator.ts`, `src/lib/urlGenerator.ts`)**: Enforces strict `https://` / `http://` protocol whitelisting (blocking `javascript:`, `data:`, `vbscript:`, `file:`, credentials, ASCII control characters, and protocol-relative `//`), strict `{owner}`, `{repo}`, `{ref}`, `{filepath}` placeholder validation, multi-segment branch ref disambiguation via `react-app.embeddedData`, single-encode boundary (`encodeOnce`), and component-wise query/hash merging.
5. **DOM Guard, Late-Hydration & Anti-Flicker SPA Engine (`src/lib/detectGithub.ts`, `src/lib/theme.ts`, `src/contents/index.ts`)**: Combines the 59 reserved GitHub namespaces and `new URL()` pathname cleanup with `octolytics-dimension-repository_nwo` verification, cancellable post-`document_end` late-hydration observation, live `<html data-color-mode>` observation, and context-fingerprinted Turbo SPA navigation (`turbo:load`, `turbo:render`, `popstate`) with full listener cleanup on non-repo navigation.
6. **Three Cohesive UI Surfaces**:
   - **Repo Page (`src/ui/RepoTrigger.ts`, `src/ui/LauncherPopover.ts`)**: Native `32px` `Switch ▾` Action Pill inside modern `ul[data-testid="repo-header-actions"]`, `ul.pagehead-actions`, or `/blob/` right file action bar (with right-anchored `32px` Edge Capsule fallback that never occludes the left file tree), `Alt+G` shortcut with Shadow-DOM-aware input shielding, `336px` responsive Shadow DOM grouped popover with full keyboard/ARIA dialog focus management and WCAG AA contrast, live `Open in new tab` toggle, and inline `+ Add Custom Tool` drawer (`Sample preview` vs `Live preview`).
   - **Toolbar Popup (`src/popup.tsx`, `src/popup/popupView.ts`)**: `340px` adaptive Light/Dark popup with 600ms bounded messaging timeouts, bidirectional `chrome.storage.onChanged` sync, honest `PINNED` vs `SUGGESTED` 2×2 Quick Launch grid, live contextual file unlocking, inline error feedback, and a gentle privacy-first non-repo empty state.
   - **Options Page (`src/options.tsx`, `src/options/optionsView.ts`)**: `920px` single-column Primer Clean settings with `Preferences`, drag + keyboard (`↑`/`↓`) sortable `Built-in Tools (9)` + pinning cap (4), bidirectional storage sync preserving form drafts/scroll/focus, persistent toast notifications, and `Custom Tools` CRUD with inline live-validated URL builder and HTML-escaped attributes.

---

## Verification & Quality Gates

- **Static & Unit Gates**: `pnpm typecheck`, `pnpm lint` (Biome), `pnpm format:check` (Prettier), `pnpm run test:coverage` (Vitest v8 coverage > 80% across statements, branches, functions, and lines), and `pnpm build`.
- **Real Chromium E2E**: Loaded `build/chrome-mv3-prod` into Chromium via `--load-extension`, verified live production GitHub (`vercel/next.js` Dark + `jupyter/notebook/.../Running%20Code.ipynb` Light), concurrent dual-Options custom tool writes, late-hydration fixture, narrow `320×450` viewport, bidirectional Options/Popup/Popover sync, keyboard reordering, `/copilot/c/...` zero injection, and zero-permission `GS_GET_CONTEXT` messaging with **0 `console.error`, 0 `pageerror`, and 0 `runtime.lastError`**.
- **Store Asset Suite**: `assets/store/store-icon-128.png` (`128×128` RGBA with `16px` transparent padding) plus 8 verified 24-bit RGB PNG store visuals (`assets/store/`).
