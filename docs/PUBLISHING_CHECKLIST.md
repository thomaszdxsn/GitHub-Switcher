# Chrome Web Store Publishing Checklist — v2.0.0

## Pre-Release Verification

### 1. Manifest & Zero-Warning Upgrade Compliance
- [x] `package.json` version updated to `2.0.0`
- [x] `manifest.name` remains `GitHub Switcher`
- [x] `manifest.permissions` strictly remains `["storage"]` (zero new permissions, zero upgrade disable warning)
- [x] `content_scripts[0].matches` strictly remains `["https://github.com/*/*"]`
- [x] `action.default_popup` set to `popup.html`
- [x] `options_ui.page` set to `options.html`

### 2. Brand Icons & Store Assets
- [x] `assets/icon.svg` replaced with pure vector `Prism Portal`
- [x] `assets/icon-{16,32,48,64,128}.png` and `assets/icon.png` regenerated from vector source (RGBA PNG, no watermarks)
- [x] `assets/store/store-icon-128.png` generated (`128×128` RGBA PNG, `96×96` graphic + `16px` transparent padding)
- [x] Legacy misnamed store assets removed (`screenshot-lage-tile.png`, old screenshots)
- [x] `assets/store/screenshot-1-repo-dark.png` (`1280×800`, 24-bit RGB)
- [x] `assets/store/screenshot-2-ipynb-unlocked.png` (`1280×800`, 24-bit RGB)
- [x] `assets/store/screenshot-3-toolbar-popup.png` (`1280×800`, 24-bit RGB)
- [x] `assets/store/screenshot-4-options-custom-tools.png` (`1280×800`, 24-bit RGB)
- [x] `assets/store/screenshot-5-privacy-quick-add.png` (`1280×800`, 24-bit RGB)
- [x] `assets/store/small-promo-440x280.png` (`440×280`, 24-bit RGB — CWS Small promo slot)
- [x] `assets/store/marquee-promo-1400x560.png` (`1400×560`, 24-bit RGB — CWS Marquee promo slot)
- [x] `assets/store/large-promo-920x680.png` (`920×680`, 24-bit RGB — internal design asset)

### 3. Quality Gates & Browser E2E
- [x] `pnpm typecheck` passes with 0 errors
- [x] `pnpm lint` passes with 0 errors
- [x] `pnpm format:check` passes
- [x] `pnpm run test:coverage` passes with 0 skipped tests and > 80% coverage across all metrics
- [x] `pnpm build` succeeds cleanly
- [x] Real Chromium `--load-extension=build/chrome-mv3-prod` verified across live production GitHub (`vercel/next.js`, `jupyter/notebook/.../Running%20Code.ipynb`), Options, Popup, concurrent dual-Options writes, late-hydration fixture, narrow viewport (`320×450`), and `/copilot/c/...` with 0 `console.error`, 0 `pageerror`, and 0 `runtime.lastError`

### 4. Privacy & Documentation
- [x] `docs/PRIVACY_POLICY.md` and static `docs/PRIVACY_POLICY.html` updated with accurate Chrome Sync, navigation triggers, and URL parameter forwarding disclosures
- [x] `docs/STORE_LISTING.md` updated with v2.0.0 copy and Privacy Practices justifications
- [x] `README.md`, `CHANGELOG.md`, `IMPLEMENTATION_SUMMARY.md`, `.github/REPOSITORY_METADATA.md` updated

### 5. Submission Steps (Manual in Chrome Web Store Developer Console)
- [ ] Confirm existing Chrome Web Store Item ID under publisher `bnm965321`
- [ ] Enable GitHub Pages (`Settings → Pages → Branch: main, Folder: /docs`) and verify HTTP 200 on `https://thomaszdxsn.github.io/GitHub-Switcher/PRIVACY_POLICY.html`
- [ ] Upload `build/chrome-mv3-prod/` ZIP package as version `2.0.0`
- [ ] Copy listing copy & privacy justifications from `docs/STORE_LISTING.md`
- [ ] Upload `assets/store/store-icon-128.png` (`128×128` RGBA), 5 screenshots (`1280×800` RGB), and 2 CWS promo tiles (`small-promo-440x280.png` + `marquee-promo-1400x560.png`)
- [ ] Submit for Chrome Web Store review
