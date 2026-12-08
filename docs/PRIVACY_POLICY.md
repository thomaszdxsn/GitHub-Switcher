# Privacy Policy for GitHub Switcher

**Last updated**: December 9, 2026

## Overview

GitHub Switcher is committed to protecting your privacy. This extension operates entirely locally within your browser and does **NOT** collect, transmit, sell, or share any personal data, cookies, credentials, or GitHub tokens with any external server.

> **Important Clarification**: GitHub Switcher is a **Developer & AI Tools Launcher** for GitHub repositories. It does **not** access Chrome cookies, read GitHub authentication sessions, or switch GitHub accounts.

## Data Collection

**We do NOT collect any user data.** All URL parsing, template validation, theme matching, and link generation happen 100% locally in your browser.

## Permissions Explained

### `https://github.com/*/*` (Content Script Host Match)

**Why we need it**: To detect GitHub repository and file pages, match GitHub's Light/Dark theme, inject the native `Switch ▾` launcher button, and answer context queries from the extension's toolbar popup.

**What we access**:
- The current GitHub page URL to extract `{owner}`, `{repo}`, `{ref}`, and `{filepath}`
- GitHub's `<html data-color-mode>` attribute to match your active Light/Dark theme
- Standard repository header DOM landmarks (`ul.pagehead-actions`, `#repository-container-header`) to place the launcher cleanly without obstructing code
- **No repository source code, credentials, cookies, or browsing history are collected or transmitted**

### `storage` (Storage Permission)

**Why we need it**: To persist your extension settings locally via `chrome.storage.sync`.

**What we store**:
- Opening behavior (`New Tab` vs. `Current Tab`)
- Trigger placement preference (`Repo Header Pill` vs. `Edge Capsule`)
- Appearance theme preference (`Match GitHub`, `Light`, or `Dark`)
- Built-in tool ordering, visibility toggles, and pinned quick-launch items
- User-defined custom `https://` / `http://` URL templates (stored and evaluated strictly locally on your device)

**Sync behavior**:
- If Chrome Sync is enabled in your browser, Chrome synchronizes these preferences across your signed-in Chrome instances
- Sync is handled entirely by Chrome; we operate no backend servers

## Custom URL Templates

Users can define custom URL templates (such as Sourcegraph, Gitpod, OpenGrok, or internal documentation portals) using `{owner}`, `{repo}`, `{ref}`, and `{filepath}` placeholders.

- Custom templates are stored locally in `chrome.storage.sync` and validated strictly to allow only `https://` and `http://` protocols
- Target URLs are only opened when you explicitly click a launcher item

## Third-Party Services

When you click a built-in tool link, your browser navigates to that third-party developer service. Each service has its own privacy policy:

- **GitHub.dev**: [Microsoft Privacy Statement](https://privacy.microsoft.com/en-us/privacystatement)
- **DeepWiki**: [DeepWiki Privacy Policy](https://deepwiki.com/privacy)
- **CodeWiki**: [Google Privacy Policy](https://policies.google.com/privacy)
- **CodeSandbox**: [CodeSandbox Privacy Policy](https://codesandbox.io/legal/privacy)
- **StackBlitz**: [StackBlitz Privacy Policy](https://stackblitz.com/privacy-policy)
- **nbviewer**: [Jupyter nbviewer Repository](https://github.com/jupyter/nbviewer)
- **gitdiagram**: [gitdiagram Privacy Policy](https://gitdiagram.com/privacy)
- **gitingest**: [gitingest Privacy Policy](https://gitingest.com/privacy)
- **githistory**: [githistory Privacy Policy](https://github.githistory.xyz/privacy)

We do not control these third-party services. Please review their privacy policies before using them.

## Open Source & Contact

GitHub Switcher is open source under the MIT License:
- **Source Code**: [https://github.com/thomaszdxsn/GitHub-Switcher](https://github.com/thomaszdxsn/GitHub-Switcher)
- **Issue Tracker**: [https://github.com/thomaszdxsn/GitHub-Switcher/issues](https://github.com/thomaszdxsn/GitHub-Switcher/issues)
- **Contact**: thomaszdxsn@gmail.com
