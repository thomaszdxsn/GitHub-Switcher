# Privacy Policy for GitHub Switcher

**Last updated**: December 9, 2026

## Overview

GitHub Switcher is committed to protecting your privacy. The extension processes GitHub URLs, template validation, theme detection, and link generation directly in your browser. We operate **no backend servers** and do **NOT** collect, sell, track, or transmit personal data, browser cookies, credentials, GitHub tokens, or browsing history to any developer-operated server.

> **Important Clarification**: GitHub Switcher is a **Developer & AI Tools Launcher** for GitHub repositories. It does **not** access Chrome cookies, read GitHub authentication sessions, or switch GitHub accounts.

## Data Collection & Processing

**We do NOT collect any user data.**

- All URL parsing (`{owner}`, `{repo}`, `{ref}`, `{filepath}`), custom template validation, and theme matching run client-side inside your browser.
- When you explicitly navigate to a destination tool (by clicking a launcher item or clicking **Save & Launch** in the Quick-Add drawer), your browser opens that destination URL directly:
  - For repository-level tools (`{owner}`, `{repo}`), only `{owner}` and `{repo}` are substituted—query strings and URL fragments from the current GitHub page are **not** forwarded.
  - For file-aware tools (`{ref}`, `{filepath}`), unless the template uses an embedded hash wrapper (e.g. `#https://...`), non-conflicting `query` parameters from the current GitHub file URL (with the tool template's own query parameters taking precedence on key conflicts) and the current `#fragment` (only when the template defines no `#fragment` of its own) may also be merged into the destination URL. Note that `#fragment` values are processed client-side by the destination page's browser scripts rather than sent in the HTTP request itself.
- In Options (**Test Link**) and non-file Quick-Add sample previews, the extension uses a static public sample repository (`vercel/next.js`) strictly for URL format previewing—it never reads your private repositories or account credentials.

## Permissions Explained

### `https://github.com/*/*` (Content Script Host Match)

**Why we need it**: To detect GitHub repository and file pages, match GitHub's Light/Dark theme, inject the native `Switch ▾` launcher button, and answer context queries from the extension's toolbar popup.

**What we access in the page**:
- The current GitHub page URL to extract `{owner}`, `{repo}`, `{ref}`, and `{filepath}` (and optional file query/hash parameters for file-aware tools)
- GitHub's `<html data-color-mode>` attribute to match your active Light/Dark theme
- Repository header and metadata DOM landmarks (`meta[name="octolytics-dimension-repository_nwo"]`, `script[data-target="react-app.embeddedData"]` for active branch name disambiguation, `ul[data-testid="repo-header-actions"]`, `ul.pagehead-actions`, `button[data-testid="more-file-actions-button-nav-menu-wide"]`, `#repository-container-header`) to verify genuine repository pages and place the launcher cleanly without obstructing code
- **No repository source code, credentials, cookies, or browsing history are collected, stored, or transmitted to us**

### `storage` (Storage Permission)

**Why we need it**: To persist your extension settings via `chrome.storage.sync`.

**What we store**:
- Opening behavior (`New Tab` vs. `Current Tab`)
- Trigger placement preference (`Repo Header Pill` vs. `Edge Capsule`)
- Appearance theme preference (`Match GitHub`, `Light`, or `Dark`)
- Built-in tool ordering, visibility toggles, and pinned quick-launch items
- User-defined custom `https://` / `http://` URL templates

**Chrome Sync behavior**:
- Preferences are saved using `chrome.storage.sync`.
- When you are signed into Chrome with Chrome Sync enabled, Chrome synchronizes these preferences across your own signed-in Chrome instances using Google's Chrome Sync infrastructure.
- When Chrome Sync is disabled, preferences remain stored locally on your device. We operate no servers and never have access to your synced preferences.

## Custom URL Templates

Users can define custom URL templates (such as Sourcegraph, Gitpod, OpenGrok, or internal documentation portals) using `{owner}`, `{repo}`, `{ref}`, and `{filepath}` placeholders.

- Custom templates are stored in `chrome.storage.sync` and validated strictly to allow only `https://` and `http://` protocols (rejecting `javascript:`, `data:`, `vbscript:`, `file:`, credentials, and control characters).
- Target URLs are never fetched or opened in the background; navigation occurs only when you explicitly click a launcher item, click **Save & Launch** in Quick-Add, or click **Test Link** in Options (which opens a preview built from the static sample repository `vercel/next.js`, never your active private repository).

## Third-Party Services

When you click a built-in tool link, your browser navigates directly to that third-party developer service with the repository/file URL parameters you selected. Each service is governed by its own privacy policy:

- **GitHub.dev**: [Microsoft Privacy Statement](https://privacy.microsoft.com/en-us/privacystatement)
- **DeepWiki**: [DeepWiki Privacy Policy](https://deepwiki.com/privacy)
- **CodeWiki**: [Google Privacy Policy](https://policies.google.com/privacy)
- **CodeSandbox**: [CodeSandbox Privacy Policy](https://codesandbox.io/legal/privacy)
- **StackBlitz**: [StackBlitz Privacy Policy](https://stackblitz.com/privacy-policy)
- **nbviewer**: [Jupyter nbviewer Repository](https://github.com/jupyter/nbviewer)
- **gitdiagram**: [gitdiagram Privacy Policy](https://gitdiagram.com/privacy)
- **gitingest**: [gitingest Privacy Policy](https://gitingest.com/privacy)
- **githistory**: [githistory Privacy Policy](https://github.githistory.xyz/privacy)

We do not control these third-party services. Please review their privacy policies before using them, especially when working with private repository names or URLs.

## Open Source & Contact

GitHub Switcher is open source under the MIT License:
- **Source Code**: [https://github.com/thomaszdxsn/GitHub-Switcher](https://github.com/thomaszdxsn/GitHub-Switcher)
- **Issue Tracker**: [https://github.com/thomaszdxsn/GitHub-Switcher/issues](https://github.com/thomaszdxsn/GitHub-Switcher/issues)
- **Contact**: thomaszdxsn@gmail.com
