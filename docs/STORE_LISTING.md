# Chrome Web Store Listing Content — GitHub Switcher v2.0.0

## Primary Listing (English)

### Store Listing Name (40 / 45 chars)
```text
GitHub Switcher - Repo Dev & AI Launcher
```

### Manifest Extension Name
```text
GitHub Switcher
```

### Short Description (126 / 132 chars)
```text
Launch GitHub.dev, DeepWiki, CodeWiki, StackBlitz & custom URLs right from any repo header or popup. Dark/Light, storage-only.
```

### Detailed Description
```markdown
GitHub Switcher adds a native Switch button right next to Watch, Fork, and Star on GitHub repository pages—plus a Chrome toolbar popup—so you can launch 9 built-in developer & AI tools or your own custom URL templates in one click.

⚠️ Note: GitHub Switcher launches external developer tools for repositories; it does NOT access Chrome cookies, GitHub tokens, or switch GitHub accounts.

🚀 BUILT-IN TOOLS (ORGANIZED FOR SPEED)
• AI Understand:
  - DeepWiki — AI-powered repository documentation and Q&A
  - CodeWiki — Google AI interactive code & documentation explorer
  - gitdiagram — Interactive architecture & dependency diagrams
  - gitingest — Turn an entire repository into prompt-ready text for LLMs
• Instant IDE:
  - GitHub.dev — Edit code immediately in VS Code for the Web
  - CodeSandbox — Cloud development sandbox with live preview
  - StackBlitz — Instant WebContainers dev environment
• File & History (Context-Aware):
  - nbviewer — Clean Jupyter Notebook rendering (auto-unlocks on .ipynb files)
  - githistory — Interactive Git timeline & blame history (auto-unlocks on file pages)

✨ WHAT'S NEW IN v2.0.0
• Native GitHub Primer Entry: Fits natively beside Pin/Watch/Fork/Star (`Switch ▾`) with an optional Edge Capsule placement in Options.
• Automatic Dark & Light Theme Sync: Matches your GitHub color mode seamlessly.
• Chrome Toolbar Popup: Quick-launch your 2×2 pinned favorites or check repository status anytime from the browser toolbar.
• Custom URL Templates: Add your own tools using `{owner}`, `{repo}`, `{ref}`, and `{filepath}` placeholders with live URL validation (e.g., Sourcegraph, OpenGrok, internal mirrors).
• Open in New Tab / Current Tab Switch: Fully wired across the repo popover, toolbar popup, and Options page.
• Smarter Route Filtering: Automatically ignores non-repository GitHub pages (such as `/copilot/c/...`, `/settings/...`, `/orgs/...`, `/education/...`, `/skills/...`, `/mcp/...`) and strips query/hash clutter cleanly.

🔒 PRIVACY & MINIMAL PERMISSIONS
• Storage only (`storage`): Saves your tool order, pinned items, theme preference, and custom templates locally via `chrome.storage.sync`.
• GitHub repository match (`https://github.com/*/*`): Strictly parses the repository `{owner}`, `{repo}`, `{ref}`, and `{filepath}` from the current page URL to build launch links.
• Zero analytics, zero ads, zero cookies read, zero external telemetry servers.
```

---

## Chinese Reference Listing (`zh_CN`)

- **商店名称**（32 字符）：`GitHub Switcher - 仓库开发与 AI 工具启动器`
- **一句话简介**（85 字符）：`在 GitHub 仓库页与插件弹窗一键打开 GitHub.dev、DeepWiki、CodeWiki 等 9 款工具与自定义 URL 模板。原生融合、深浅自适应、零追踪。`

---

## Chrome Web Store Privacy Practices & Review Disclosures

- **Category**: `Developer Tools`
- **Single Purpose Description**:
  ```text
  Provides a quick launcher menu on GitHub repository pages and the extension popup to open the current repository or file in developer and AI analysis tools using client-side URL templates.
  ```
- **`storage` Permission Justification**:
  ```text
  Used solely to persist and sync user preferences locally via chrome.storage.sync, including tool enable/disable toggles, custom display order, pinned quick-launch tools, opening behavior (new vs. current tab), theme mode, and user-defined https/http URL templates.
  ```
- **Host Access (`https://github.com/*/*`) Justification**:
  ```text
  Used solely by the content script on GitHub repository pages to parse {owner}, {repo}, {ref}, and {filepath} from the current repository URL, detect GitHub's light/dark theme attribute, inject the native launcher button cleanly into the repository page header, and provide active repository context to the toolbar popup via in-page messaging. No page content or user credentials are collected or transmitted.
  ```
- **Data Usage Disclosures**: No user data collected / Does not sell or transfer user data.
- **Privacy Policy URL**: `https://thomaszdxsn.github.io/GitHub-Switcher/PRIVACY_POLICY.html` *(requires GitHub Pages enabled on `main` / `/docs` before CWS submission; static `docs/PRIVACY_POLICY.html` is included in this repo)*
- **Support URL**: `https://github.com/thomaszdxsn/GitHub-Switcher/issues`
- **Homepage URL**: `https://github.com/thomaszdxsn/GitHub-Switcher`

---

## Store Visual Assets (`assets/store/`)

- **Store Icon (`RGBA` PNG with 16px transparent padding)**: `assets/store/store-icon-128.png` (`128×128` RGBA, `96×96` Prism Portal artwork centered)
- **Screenshots & Promo Tiles (`24-bit RGB` PNG, no alpha channel)**:

| Asset | File | Dimensions | CWS Slot / Notes |
|---|---|---|---|
| Store Icon | `assets/store/store-icon-128.png` | `128×128` RGBA | Chrome Web Store icon (96×96 graphic + 16px transparent margin) |
| Screenshot 1 | `assets/store/screenshot-1-repo-dark.png` | `1280×800` RGB | Live GitHub Dark repo header `Switch ▾` + grouped 336px Shadow DOM popover |
| Screenshot 2 | `assets/store/screenshot-2-ipynb-unlocked.png` | `1280×800` RGB | Live GitHub Light `.ipynb` view with `nbviewer` & `githistory` unlocked (`2 Ready`) |
| Screenshot 3 | `assets/store/screenshot-3-toolbar-popup.png` | `1280×800` RGB | 340px Chrome Toolbar Popup in Dark Repo, Light `.ipynb`, and Empty states |
| Screenshot 4 | `assets/store/screenshot-4-options-custom-tools.png` | `1280×800` RGB | 920px Primer Clean Options with Built-in Tools & Custom URL Builder live preview |
| Screenshot 5 | `assets/store/screenshot-5-privacy-quick-add.png` | `1280×800` RGB | Storage-only privacy highlights & inline `+ Add Custom Tool` popover drawer |
| Small Promo Tile | `assets/store/small-promo-440x280.png` | `440×280` RGB | **CWS Small promo tile slot** |
| Marquee Promo Tile | `assets/store/marquee-promo-1400x560.png` | `1400×560` RGB | **CWS Marquee promo tile slot** |
| Large Promo Graphic | `assets/store/large-promo-920x680.png` | `920×680` RGB | Internal design / marketing asset (not an active CWS upload slot) |
