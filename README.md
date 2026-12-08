# GitHub Switcher

**Developer & AI Tools Launcher for GitHub Repositories** — launch 9 built-in developer & AI tools plus your own custom URL templates right from any GitHub repository header or Chrome toolbar popup.

> **Privacy First**: GitHub Switcher launches external developer tools using client-side URL templates. It uses **`storage`-only** permission and **never** accesses cookies, GitHub tokens, or switches GitHub accounts.

## What's New in v2.0.0 (GitHub Primer Seamless)

- **Native GitHub Primer Repo Header Entry (`Switch ▾`)**: Sits natively at 32px height inside GitHub's modern `ul[data-testid="repo-header-actions"]`, `ul.pagehead-actions`, or `/blob/` right file action bar (with an optional right-anchored 32px **Edge Capsule** fallback selectable in Settings or auto-enabled below 768px so the left file tree is never occluded).
- **Grouped Non-Occluding Shadow DOM Popover (`336px`)**: Organized into **AI UNDERSTAND**, **INSTANT IDE** (3-column compact tiles), **FILE & HISTORY** (contextual unlock with hover/focus tooltips), and **CUSTOM** — anchored cleanly beneath the trigger so your file tree and code preview remain 100% unobstructed.
- **Keyboard Shortcut (`Alt+G`) & Full Accessibility**: Toggle the launcher popover anywhere on a GitHub repository page (automatically ignored inside editable inputs and Shadow DOM form controls), navigate items with `ArrowUp`/`ArrowDown`/`Home`/`End`, and press `Esc` to restore trigger focus.
- **Chrome Toolbar Popup (`340px`)**: `2×2` Pinned/Suggested Quick Launch grid + remaining tools + automatic GitHub Dark/Light theme sync + gentle privacy-reassuring empty state on non-repository tabs — built with **zero extra permissions** via `GS_GET_CONTEXT` tab messaging.
- **Custom URL Templates**: Quick-add repo or file URL templates inline from the popover's **+ Add Custom Tool** drawer, and manage full ordering, editing, extension filters, and live test links in Settings using `{owner}`, `{repo}`, `{ref}`, and `{filepath}` placeholders with strict `https://` / `http://` security validation.
- **Wired Open-in-New-Tab Switch**: Live New Tab vs. Current Tab control synced across the popover, toolbar popup, and Settings page.
- **Automatic Dark & Light Theme Sync**: Reads GitHub's `<html data-color-mode>` attribute in real time (or override to Light / Dark in Settings).
- **Smarter Route & DOM Filtering**: Excludes non-repository GitHub routes (`/copilot/c/...`, `/settings/...`, `/orgs/...`, `/education/...`, `/skills/...`, `/mcp/...`, etc.), cleans query/hash segments via `new URL()`, and verifies positive repository DOM markers.
- **Lossless v1 → v2 Upgrade**: Existing v1.1.0 users keep their exact tool ordering, disabled tools, and opening preference with zero Chrome permission upgrade warnings.

## Built-in Tools (9)

### AI Understand
- **DeepWiki** (`https://deepwiki.com/{owner}/{repo}`) — AI-powered repository documentation and Q&A
- **CodeWiki** (`https://codewiki.google/{owner}/{repo}`) — Google AI interactive code & documentation explorer
- **gitdiagram** (`https://gitdiagram.com/{owner}/{repo}`) — Interactive architecture & dependency diagrams
- **gitingest** (`https://gitingest.com/{owner}/{repo}`) — Prompt-ready codebase digest for LLMs

### Instant IDE
- **GitHub.dev** (`https://github.dev/{owner}/{repo}`) — VS Code for the Web
- **CodeSandbox** (`https://githubbox.com/{owner}/{repo}`) — Cloud IDE with live preview
- **StackBlitz** (`https://stackblitz.com/github/{owner}/{repo}`) — Instant WebContainers dev environment

### File & History (Context-Aware)
- **nbviewer** (`https://nbviewer.org/github/{owner}/{repo}/blob/{ref}/{filepath}`) — Clean Jupyter Notebook rendering (auto-unlocks on `.ipynb` files)
- **githistory** (`https://github.githistory.xyz/{owner}/{repo}/blob/{ref}/{filepath}`) — Interactive file commit timeline (auto-unlocks on `/blob/` file pages)

## Permissions Explained

GitHub Switcher enforces a strict minimal-permission contract:

- **`storage`**: Stores and syncs your tool order, disabled tools, pinned quick-launch items, trigger placement, theme mode, opening behavior, and custom URL templates via `chrome.storage.sync`.
- **`https://github.com/*/*`** (content script match): Parses `{owner}`, `{repo}`, `{ref}`, and `{filepath}` from repository URLs, reads GitHub's theme attribute, mounts the `Switch ▾` trigger, and replies to the toolbar popup's `GS_GET_CONTEXT` query.

Zero `tabs`, zero `cookies`, zero `<all_urls>`, zero analytics, zero external telemetry. See [Privacy Policy](./docs/PRIVACY_POLICY.md).

## Development

### Prerequisites
- Node.js 20+
- pnpm 9.5+
- Chrome / Chromium (Manifest V3)

### Commands

```bash
pnpm install            # Install dependencies
pnpm dev                # Start Plasmo dev server with hot reload
pnpm build              # Build production bundle -> build/chrome-mv3-prod/
pnpm typecheck          # TypeScript strict type checking
pnpm lint               # Biome linter
pnpm format:check       # Prettier formatting check
pnpm test               # Run Vitest unit test suite
pnpm run test:coverage  # Run tests with v8 coverage thresholds (80%+)
```

### Load Unpacked in Chrome

1. Run `pnpm build`.
2. Open `chrome://extensions/` and enable **Developer mode**.
3. Click **Load unpacked** and select `build/chrome-mv3-prod/`.
4. Open any GitHub repository (e.g. `https://github.com/vercel/next.js`) to see the native `Switch ▾` button next to `Watch / Fork / Star`, or click the extension icon in Chrome's toolbar.

## Project Structure

```text
GitHub-Switcher/
├── assets/
│   ├── icon.svg / icon-{16,32,48,64,128}.png   # Pure vector Prism Portal brand icons
│   └── store/                                  # 24-bit RGB Chrome Web Store visuals
├── docs/
│   ├── PRIVACY_POLICY.md
│   ├── STORE_LISTING.md
│   ├── PUBLISHING_CHECKLIST.md
│   └── RELEASE_GUIDE.md
├── src/
│   ├── background.ts                           # MV3 service worker (serialized storage write queue & openOptionsPage)
│   ├── contents/index.ts                       # Repo detection, late-hydration & SPA observer, theme sync & messaging
│   ├── lib/
│   │   ├── config.ts                           # Built-in tools metadata & v1<->v2 maps
│   │   ├── detectGithub.ts                     # URL parser, multi-segment ref disambiguation & DOM guard
│   │   ├── icons.ts                            # Pure vector 20x20 tool & Prism Portal SVGs
│   │   ├── optionsStateManager.ts              # Preferences, pinning & custom tool CRUD
│   │   ├── storage.ts                          # Schema v2 storage, serialized mutations, v1->v2 migration & quota check
│   │   ├── theme.ts                            # GitHub color-mode resolver & MutationObserver
│   │   ├── toolStateManager.ts                 # Contextual tool state & pinned/suggested selector
│   │   ├── types.ts                            # Strict TypeScript contracts
│   │   ├── urlGenerator.ts                     # Single-encode placeholder replacement & URL component merging
│   │   └── urlValidator.ts                     # Strict http(s), credentials, control-char & placeholder validator
│   ├── options/                                # 920px Primer Clean Options controller & CSS
│   ├── options.tsx                             # Plasmo Options page entry
│   ├── popup/                                  # 340px Toolbar Popup view & CSS
│   ├── popup.tsx                               # Plasmo Popup page entry
│   ├── ui/
│   │   ├── LauncherPopover.ts                  # 336px Shadow DOM grouped popover + Quick-Add
│   │   └── RepoTrigger.ts                      # Native Header/Blob Pill + right-edge Capsule fallback
│   └── utils/                                  # Logger utility
└── tests/unit/                                 # Comprehensive Vitest unit test suites
```

## License

MIT — see [LICENSE](./LICENSE).
