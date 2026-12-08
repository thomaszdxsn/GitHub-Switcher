import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractBranchNameFromDom, hasGitHubRepoDomSignals } from '@/lib/detectGithub';
import { getBrandIconSvg, getToolIconSvg } from '@/lib/icons';
import {
  addCustomTool,
  deleteCustomTool,
  reorderCustomTools,
  resetBuiltinDefaults,
  saveBuiltinToolOrder,
  toggleBuiltinToolEnabled,
  toggleCustomToolEnabled,
  toggleToolPinned,
  updateCustomTool,
  updateGeneralPreferences,
} from '@/lib/optionsStateManager';
import { cloneDefaultPreferencesV2, DEFAULT_PREFERENCES_V2 } from '@/lib/storage';
import {
  formatConditionBadge,
  resolvePopupQuickLaunch,
  resolveToolsForContext,
} from '@/lib/toolStateManager';
import type { FileContext, RepositoryContext, UserPreferencesV2 } from '@/lib/types';
import { OptionsController } from '@/options/optionsView';
import { mountPopupView } from '@/popup/popupView';
import { LauncherPopover } from '@/ui/LauncherPopover';
import { RepoTrigger } from '@/ui/RepoTrigger';

function setupChromeSyncMock(initial?: Partial<UserPreferencesV2>) {
  let store: Record<string, unknown> = initial
    ? { ...cloneDefaultPreferencesV2(), ...initial }
    : {};

  Object.defineProperty(globalThis, 'chrome', {
    value: {
      storage: {
        sync: {
          get: vi.fn(async () => ({ ...store })),
          set: vi.fn(async (items: Record<string, unknown>) => {
            store = { ...store, ...items };
          }),
        },
      },
      runtime: {
        getURL: (p: string) => `chrome-extension://test-id/${p}`,
        openOptionsPage: vi.fn(),
        lastError: undefined,
      },
    },
    writable: true,
    configurable: true,
  });

  return { getStore: () => store };
}

const makeRect = (top = 60, left = 700, width = 100, height = 32): DOMRect =>
  ({
    top,
    bottom: top + height,
    left,
    right: left + width,
    width,
    height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

describe('v2 core engine, DOM signals, icons, and UI components', () => {
  const repoCtx: RepositoryContext = {
    owner: 'vercel',
    repo: 'next.js',
    currentUrl: 'https://github.com/vercel/next.js',
  };

  const ipynbCtx: FileContext = {
    owner: 'vercel',
    repo: 'next.js',
    ref: 'canary',
    filePath: 'examples/ai-chat/notebook.ipynb',
    extension: 'ipynb',
    query: null,
    hash: null,
    currentUrl: 'https://github.com/vercel/next.js/blob/canary/examples/ai-chat/notebook.ipynb',
  };

  const mdCtx: FileContext = {
    owner: 'vercel',
    repo: 'next.js',
    ref: 'canary',
    filePath: 'README.md',
    extension: 'md',
    query: null,
    hash: null,
    currentUrl: 'https://github.com/vercel/next.js/blob/canary/README.md',
  };

  beforeEach(() => {
    document.body.innerHTML = '';
    document.head.innerHTML = '';
    setupChromeSyncMock();
    vi.spyOn(window, 'open').mockImplementation(() => null);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('DOM positive repo signals & branch extraction', () => {
    it('detects repository DOM signals accurately', () => {
      expect(hasGitHubRepoDomSignals()).toBe(false);

      const meta = document.createElement('meta');
      meta.name = 'octolytics-dimension-repository_nwo';
      meta.content = 'vercel/next.js';
      document.head.appendChild(meta);
      expect(hasGitHubRepoDomSignals()).toBe(true);

      meta.remove();
      const header = document.createElement('div');
      header.id = 'repository-container-header';
      document.body.appendChild(header);
      expect(hasGitHubRepoDomSignals()).toBe(true);

      header.remove();
      const actions = document.createElement('ul');
      actions.className = 'pagehead-actions';
      document.body.appendChild(actions);
      expect(hasGitHubRepoDomSignals()).toBe(true);

      actions.remove();
      const modernActions = document.createElement('ul');
      modernActions.setAttribute('data-testid', 'repo-header-actions');
      document.body.appendChild(modernActions);
      expect(hasGitHubRepoDomSignals()).toBe(true);

      // Expected repo check rejects mismatched octolytics meta
      modernActions.remove();
      const wrongMeta = document.createElement('meta');
      wrongMeta.name = 'octolytics-dimension-repository_nwo';
      wrongMeta.content = 'other/repo';
      document.head.appendChild(wrongMeta);
      expect(hasGitHubRepoDomSignals(document, repoCtx)).toBe(false);
      wrongMeta.content = 'vercel/next.js';
      expect(hasGitHubRepoDomSignals(document, repoCtx)).toBe(true);
    });

    it('extracts active branch name from react-app.embeddedData and DOM fallback (P1-03)', () => {
      expect(extractBranchNameFromDom()).toBeNull();

      const script = document.createElement('script');
      script.type = 'application/json';
      script.setAttribute('data-target', 'react-app.embeddedData');
      script.textContent = JSON.stringify({
        payload: { refInfo: { name: 'feature/demo' } },
      });
      document.body.appendChild(script);
      expect(extractBranchNameFromDom()).toBe('feature/demo');

      script.remove();
      document.body.innerHTML =
        '<div id="branch-select-menu"><summary><span class="css-truncate-target">canary</span></summary></div>';
      expect(extractBranchNameFromDom()).toBe('canary');
    });
  });

  describe('pure vector icons', () => {
    it('renders Prism Portal and all 9 built-in + custom + disabled SVG variants', () => {
      expect(getBrandIconSvg(16, 'brand-cls')).toContain('class="brand-cls"');
      expect(getToolIconSvg('deepwiki')).toContain('#6366F1');
      expect(getToolIconSvg('custom')).toContain('#0D9488');
      expect(getToolIconSvg('unknown-custom-id')).toContain('#0D9488');
      expect(getToolIconSvg('nbviewer', { disabled: true, theme: 'dark' })).toContain('#30363D');
      expect(getToolIconSvg('nbviewer', { disabled: true, theme: 'light' })).toContain('#EAEEF2');
      expect(getToolIconSvg('githistory', { disabled: true, theme: 'dark' })).toContain('#30363D');
      expect(getToolIconSvg('githistory', { disabled: true, theme: 'light' })).toContain('#EAEEF2');
      expect(getToolIconSvg('custom:foo', { disabled: true, theme: 'dark' })).toContain('#30363D');
      expect(getToolIconSvg('custom:foo', { disabled: true, theme: 'light' })).toContain('#EAEEF2');
    });
  });

  describe('resolveToolsForContext, formatConditionBadge & getPinnedTools', () => {
    it('formats condition badges for 1, 2, 3+ extensions and file-only rules', () => {
      expect(formatConditionBadge(false, [])).toBeNull();
      expect(formatConditionBadge(true, [])).toBe('File path only');
      expect(formatConditionBadge(true, ['ipynb'])).toBe('.ipynb only');
      expect(formatConditionBadge(true, ['md', 'mdx'])).toBe('.md, .mdx');
      expect(formatConditionBadge(true, ['ts', 'tsx', 'js'])).toBe('.ts +2');
    });

    it('keeps conditional tools disabled on repo root and unlocks them on matching files', () => {
      const prefs: UserPreferencesV2 = {
        ...cloneDefaultPreferencesV2(),
        customTools: [
          {
            id: 'custom:sg',
            name: 'Sourcegraph',
            subtitle: 'Universal code search',
            urlTemplate: 'https://sourcegraph.com/github.com/{owner}/{repo}',
            enabled: true,
          },
          {
            id: 'custom:md-only',
            name: 'Markdown Tool',
            urlTemplate: 'https://example.com/{owner}/{repo}/{ref}/{filepath}',
            enabled: true,
            requiresFilePath: true,
            fileExtensions: ['md'],
          },
          {
            id: 'custom:disabled',
            name: 'Hidden Custom',
            urlTemplate: 'https://hidden.example.com/{owner}/{repo}',
            enabled: false,
          },
        ],
      };

      const noCtxTools = resolveToolsForContext(prefs, null, null);
      expect(noCtxTools.every((t) => !t.available)).toBe(true);

      const rootTools = resolveToolsForContext(prefs, repoCtx, null);
      expect(rootTools.find((t) => t.id === 'custom:disabled')).toBeUndefined();
      expect(rootTools.find((t) => t.id === 'nbviewer')?.available).toBe(false);
      expect(rootTools.find((t) => t.id === 'nbviewer')?.conditionBadge).toBe('.ipynb only');
      expect(rootTools.find((t) => t.id === 'githistory')?.available).toBe(false);
      expect(rootTools.find((t) => t.id === 'custom:sg')?.available).toBe(true);
      expect(rootTools.find((t) => t.id === 'custom:md-only')?.available).toBe(false);

      const mdTools = resolveToolsForContext(prefs, repoCtx, mdCtx);
      expect(mdTools.find((t) => t.id === 'nbviewer')?.available).toBe(false);
      expect(mdTools.find((t) => t.id === 'nbviewer')?.disabledTooltip).toContain('README.md');
      expect(mdTools.find((t) => t.id === 'githistory')?.available).toBe(true);
      expect(mdTools.find((t) => t.id === 'custom:md-only')?.available).toBe(true);

      const ipynbTools = resolveToolsForContext(prefs, repoCtx, ipynbCtx);
      expect(ipynbTools.find((t) => t.id === 'nbviewer')?.available).toBe(true);
      expect(ipynbTools.find((t) => t.id === 'nbviewer')?.unlockedSubtitle).toBe(
        'Render Jupyter notebook'
      );
      expect(ipynbTools.find((t) => t.id === 'githistory')?.available).toBe(true);
      expect(ipynbTools.find((t) => t.id === 'custom:md-only')?.available).toBe(false);
    });

    it('distinguishes pinned vs suggested quick launch tools', () => {
      const resolved = resolveToolsForContext(DEFAULT_PREFERENCES_V2, repoCtx, null);
      const pinned = resolvePopupQuickLaunch(resolved, ['codewiki']);
      expect(pinned.mode).toBe('pinned');
      expect(pinned.items.map((t) => t.id)).toEqual(['codewiki']);

      const suggested = resolvePopupQuickLaunch(resolved, []);
      expect(suggested.mode).toBe('suggested');
      expect(suggested.items).toHaveLength(4);

      const onlyConditional = resolved.filter((t) => t.isConditional);
      expect(resolvePopupQuickLaunch(onlyConditional, []).items).toHaveLength(2);
    });
  });

  describe('optionsStateManager v2 operations', () => {
    it('manages preferences, built-ins, pinning cap (4), and custom tools CRUD', async () => {
      const prefs1 = await updateGeneralPreferences({
        openInNewTab: false,
        triggerPlacement: 'edge-capsule',
        themeMode: 'dark',
      });
      expect(prefs1.openInNewTab).toBe(false);
      expect(prefs1.triggerPlacement).toBe('edge-capsule');
      expect(prefs1.themeMode).toBe('dark');

      // Reorder built-ins and reject invalid orders
      await expect(saveBuiltinToolOrder(['github-dev'])).rejects.toThrow(/9 unique/);
      const reversed = [...DEFAULT_PREFERENCES_V2.builtinOrder].reverse();
      const prefs2 = await saveBuiltinToolOrder(reversed);
      expect(prefs2.builtinOrder).toEqual(reversed);

      // Pinning limit of 4
      const limitCheck = await toggleToolPinned('stackblitz');
      expect(limitCheck.limitReached).toBe(true);

      const unpinned = await toggleToolPinned('gitdiagram');
      expect(unpinned.pinned).toBe(false);
      const pinned = await toggleToolPinned('stackblitz');
      expect(pinned.pinned).toBe(true);
      expect(pinned.preferences.pinnedToolIds).toContain('stackblitz');

      // Validation errors on addCustomTool
      await expect(
        addCustomTool({ name: '', urlTemplate: 'https://example.com/{owner}/{repo}' })
      ).rejects.toThrow(/required/);
      await expect(
        addCustomTool({ name: 'x'.repeat(33), urlTemplate: 'https://example.com/{owner}/{repo}' })
      ).rejects.toThrow(/32 characters/);
      await expect(
        addCustomTool({
          name: 'Ok',
          subtitle: 's'.repeat(61),
          urlTemplate: 'https://example.com/{owner}/{repo}',
        })
      ).rejects.toThrow(/60 characters/);
      await expect(
        addCustomTool({ name: 'Bad', urlTemplate: 'javascript:alert(1)' })
      ).rejects.toThrow(/https:\/\/ or http:\/\//);

      const { created } = await addCustomTool({
        name: 'Sourcegraph',
        subtitle: 'Code search',
        urlTemplate: 'https://sourcegraph.com/github.com/{owner}/{repo}',
      });
      expect(created.name).toBe('Sourcegraph');

      const { created: second } = await addCustomTool({
        name: 'Gitpod',
        urlTemplate: 'https://gitpod.io/#https://github.com/{owner}/{repo}',
      });

      await expect(
        updateCustomTool('missing-id', {
          name: 'X',
          urlTemplate: 'https://example.com/{owner}/{repo}',
        })
      ).rejects.toThrow(/not found/);

      const updated = await updateCustomTool(created.id, {
        name: 'Sourcegraph HQ',
        urlTemplate: 'https://sourcegraph.com/github.com/{owner}/{repo}',
      });
      expect(updated.customTools.find((t) => t.id === created.id)?.name).toBe('Sourcegraph HQ');

      const reordered = await reorderCustomTools([second.id]);
      expect(reordered.customTools[0].id).toBe(second.id);
      expect(reordered.customTools[1].id).toBe(created.id);

      const toggled = await toggleCustomToolEnabled(second.id, false);
      expect(toggled.customTools.find((t) => t.id === second.id)?.enabled).toBe(false);

      const afterReset = await resetBuiltinDefaults();
      expect(afterReset.builtinOrder).toEqual([...DEFAULT_PREFERENCES_V2.builtinOrder]);
      expect(afterReset.customTools).toHaveLength(2);

      const afterDelete = await deleteCustomTool(created.id);
      expect(afterDelete.customTools).toHaveLength(1);

      const afterDisable = await toggleBuiltinToolEnabled('githistory', false);
      expect(afterDisable.disabledBuiltins).toContain('githistory');
      const afterReenable = await toggleBuiltinToolEnabled('githistory', true);
      expect(afterReenable.disabledBuiltins).not.toContain('githistory');

      // Prevents disabling the very last enabled tool
      setupChromeSyncMock({
        disabledBuiltins: [
          'deepwiki',
          'codewiki',
          'codesandbox',
          'stackblitz',
          'nbviewer',
          'gitdiagram',
          'gitingest',
          'githistory',
        ],
        customTools: [],
      });
      await expect(toggleBuiltinToolEnabled('github-dev', false)).rejects.toThrow(
        /At least one tool/
      );

      // Enforces max 20 custom tools cap
      setupChromeSyncMock({
        customTools: Array.from({ length: 20 }, (_, i) => ({
          id: `custom:cap-${i}`,
          name: `Tool ${i}`,
          urlTemplate: `https://example.com/${i}/{owner}/{repo}`,
          enabled: true,
        })),
      });
      await expect(
        addCustomTool({ name: '21st', urlTemplate: 'https://example.com/21/{owner}/{repo}' })
      ).rejects.toThrow(/Maximum of 20/);
    });
  });

  describe('RepoTrigger & LauncherPopover Shadow DOM UI', () => {
    it('mounts native header pill, handles theme/expanded/resize fallback, and clicks', async () => {
      Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
      const ul = document.createElement('ul');
      ul.className = 'pagehead-actions';
      ul.innerHTML = '<li><button>Star</button></li>';
      document.body.appendChild(ul);

      const trigger = new RepoTrigger();
      const onToggle = vi.fn();
      trigger.onToggle(onToggle);

      const placed = await trigger.mount('header-pill', 'dark');
      expect(placed).toBe('header-pill');
      expect(trigger.getActivePlacement()).toBe('header-pill');
      expect(trigger.getAnchorRect()).not.toBeNull();
      expect(trigger.getHostElement()).not.toBeNull();

      trigger.setTheme('light');
      trigger.setExpanded(true);
      trigger.focus();

      // Click trigger button inside Shadow DOM
      const btn = trigger.getHostElement()?.shadowRoot?.querySelector<HTMLButtonElement>('button');
      btn?.click();
      expect(onToggle).toHaveBeenCalledTimes(1);

      // Resize below 768px -> auto-fallback to edge capsule
      Object.defineProperty(window, 'innerWidth', { value: 640, configurable: true });
      await trigger.handleViewportResize();
      expect(trigger.getActivePlacement()).toBe('edge-capsule');

      // Resize back above 768px -> restores header-pill
      Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
      await trigger.handleViewportResize();
      expect(trigger.getActivePlacement()).toBe('header-pill');

      // Explicit edge-capsule preference
      const edgePlaced = await trigger.mount('edge-capsule', 'dark');
      expect(edgePlaced).toBe('edge-capsule');
      trigger.unmount();
      expect(trigger.isMounted()).toBe(false);
    });

    it('falls back to edge capsule when pagehead-actions is absent after timeout and never lets recoverIfDetached preempt initial header wait (R4-N-01)', async () => {
      vi.useFakeTimers();
      Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
      const trigger = new RepoTrigger();
      const mountPromise = trigger.mount('header-pill', 'dark');

      // During the 500ms initial wait window, recoverIfDetached MUST NOT prematurely mount edge-capsule
      expect(trigger.isWaitingForInitialAnchor()).toBe(true);
      expect(trigger.hasCompletedInitialMount()).toBe(false);
      await vi.advanceTimersByTimeAsync(250);
      expect(await trigger.recoverIfDetached()).toBe(false);
      expect(document.querySelector('[data-gs-trigger="edge-capsule"]')).toBeNull();

      await vi.advanceTimersByTimeAsync(300);
      const placed = await mountPromise;
      expect(placed).toBe('edge-capsule');
      expect(trigger.isWaitingForInitialAnchor()).toBe(false);
      expect(trigger.hasCompletedInitialMount()).toBe(true);
      expect(trigger.getButtonElement()).not.toBeNull();

      trigger.unmount();
      expect(trigger.hasCompletedInitialMount()).toBe(false);
      expect(await trigger.recoverIfDetached()).toBe(false);
      vi.useRealTimers();
    });

    it('mounts directly into header-pill without edge-capsule flash when header appears at 400ms (R4-N-01)', async () => {
      vi.useFakeTimers();
      Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
      const trigger = new RepoTrigger();
      const mountPromise = trigger.mount('header-pill', 'dark');

      await vi.advanceTimersByTimeAsync(250);
      expect(await trigger.recoverIfDetached()).toBe(false);
      expect(document.querySelector('[data-gs-trigger="edge-capsule"]')).toBeNull();

      // Inject native header at 400ms (under 500ms timeout)
      await vi.advanceTimersByTimeAsync(150);
      const ul = document.createElement('ul');
      ul.setAttribute('data-testid', 'repo-header-actions');
      ul.innerHTML = '<li><button>Star</button></li>';
      document.body.appendChild(ul);

      const placed = await mountPromise;
      expect(placed).toBe('header-pill');
      expect(document.querySelector('[data-gs-trigger="edge-capsule"]')).toBeNull();
      expect(document.querySelector('[data-gs-trigger="header-pill"]')).not.toBeNull();
      trigger.unmount();
      vi.useRealTimers();
    });

    it('renders grouped Shadow DOM popover across repo root, ipynb, edge capsule, and quick-add flow', async () => {
      const popover = new LauncherPopover();
      const onClose = vi.fn();
      const onToggleNewTab = vi.fn();
      const onOpenOptions = vi.fn();
      const onCustomToolAdded = vi.fn();
      popover.setCallbacks({ onClose, onToggleNewTab, onOpenOptions, onCustomToolAdded });

      // 1. Repo root Dark mode (disabled contextual tools + custom tool + branch pill)
      const prefsWithCustom: UserPreferencesV2 = {
        ...cloneDefaultPreferencesV2(),
        customTools: [
          {
            id: 'custom:sg',
            name: 'Sourcegraph',
            subtitle: 'Universal code search',
            urlTemplate: 'https://sourcegraph.com/github.com/{owner}/{repo}',
            enabled: true,
          },
        ],
      };
      const rootTools = resolveToolsForContext(prefsWithCustom, repoCtx, null);
      popover.show(
        {
          repoContext: repoCtx,
          fileContext: null,
          branchOrRef: 'canary',
          theme: 'dark',
          openInNewTab: true,
          tools: rootTools,
        },
        makeRect(60, 700),
        'header-pill',
        null
      );

      let shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;
      expect(shadow?.textContent).toContain('canary');
      expect(shadow?.textContent).toContain('CONTEXTUAL');
      expect(shadow?.textContent).toContain('Sourcegraph');

      // Clicking disabled row is prevented and does not close popover
      const disabledRow = shadow?.querySelector<HTMLButtonElement>('button.gs-tool-row--disabled');
      expect(disabledRow?.getAttribute('aria-disabled')).toBe('true');
      expect(disabledRow?.getAttribute('aria-describedby')).toBeTruthy();
      disabledRow?.click();
      expect(onClose).not.toHaveBeenCalled();

      // Clicking an enabled launch link closes popover
      const enabledLink = shadow?.querySelector<HTMLAnchorElement>('[data-launch-link="true"]');
      enabledLink?.addEventListener('click', (e) => e.preventDefault());
      enabledLink?.click();
      expect(onClose).toHaveBeenCalledTimes(1);

      // Clicking settings gear opens options and closes
      shadow?.querySelector<HTMLButtonElement>('[data-action="open-options"]')?.click();
      expect(onOpenOptions).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(2);

      // Update live to ipynb light mode
      const ipynbTools = resolveToolsForContext(prefsWithCustom, repoCtx, ipynbCtx);
      popover.update({
        repoContext: repoCtx,
        fileContext: ipynbCtx,
        branchOrRef: 'canary',
        theme: 'light',
        openInNewTab: true,
        tools: ipynbTools,
      });
      popover.reposition(makeRect(240, 12, 34, 34), 'edge-capsule');

      shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;
      expect(shadow?.textContent).toContain('2 Ready');

      // Toggle openInNewTab
      const toggle = shadow?.querySelector<HTMLInputElement>('[data-action="toggle-new-tab"]');
      if (toggle) {
        toggle.checked = false;
        toggle.dispatchEvent(new Event('change'));
      }
      expect(onToggleNewTab).toHaveBeenCalledWith(false);

      // Quick Add flow: insert chip, test XSS rejection, then valid Save & Launch
      shadow?.querySelector<HTMLButtonElement>('[data-action="open-quick-add"]')?.click();
      shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;

      const nameInput = shadow?.querySelector<HTMLInputElement>('#gs-qa-name');
      const tplInput = shadow?.querySelector<HTMLInputElement>('#gs-qa-template');
      const saveBtn = shadow?.querySelector<HTMLButtonElement>('#gs-qa-save');

      if (nameInput && tplInput) {
        nameInput.value = 'XSS';
        tplInput.value = 'javascript:alert(1)';
        tplInput.dispatchEvent(new Event('input'));
        expect(saveBtn?.disabled).toBe(true);

        nameInput.value = 'VSCode.dev';
        tplInput.value = 'https://vscode.dev/github/';
        tplInput.dispatchEvent(new Event('input'));
        shadow?.querySelector<HTMLButtonElement>('[data-insert-token="{owner}"]')?.click();
        tplInput.value += '/';
        shadow?.querySelector<HTMLButtonElement>('[data-insert-token="{repo}"]')?.click();
        expect(saveBtn?.disabled).toBe(false);

        saveBtn?.click();
        await new Promise((r) => setTimeout(r, 20));
        expect(onCustomToolAdded).toHaveBeenCalledTimes(1);
      }

      // R5-P1-01: Quick-Add async completion after hide()/route change must NOT launch or call onClose
      popover.hide();
      const staleOnClose = vi.fn();
      const staleOnAdded = vi.fn();
      let routeStillActive = true;
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      openSpy.mockClear();
      const stalePop = new LauncherPopover();
      stalePop.setCallbacks({
        onClose: staleOnClose,
        onToggleNewTab: vi.fn(),
        onOpenOptions: vi.fn(),
        onCustomToolAdded: staleOnAdded,
        isContextActive: () => routeStillActive,
      });
      stalePop.show(
        {
          repoContext: repoCtx,
          fileContext: null,
          branchOrRef: 'canary',
          theme: 'dark',
          openInNewTab: true,
          tools: resolveToolsForContext(prefsWithCustom, repoCtx, null),
        },
        makeRect(60, 1100),
        'header-pill',
        null
      );
      stalePop
        .getShadowRoot()
        ?.querySelector<HTMLButtonElement>('[data-action="open-quick-add"]')
        ?.click();
      const staleShadow = stalePop.getShadowRoot();
      const staleName = staleShadow?.querySelector<HTMLInputElement>('#gs-qa-name');
      const staleTpl = staleShadow?.querySelector<HTMLInputElement>('#gs-qa-template');
      const staleSave = staleShadow?.querySelector<HTMLButtonElement>('#gs-qa-save');
      if (staleName && staleTpl && staleSave) {
        staleName.value = 'LateTool';
        staleTpl.value = 'https://late.example.com/{owner}/{repo}';
        staleTpl.dispatchEvent(new Event('input'));
        staleSave.click();
        // Immediately simulate SPA navigation + hiding old popover before addCustomTool resolves
        routeStillActive = false;
        stalePop.hide();
        await new Promise((r) => setTimeout(r, 30));
        expect(openSpy).not.toHaveBeenCalled();
        expect(staleOnClose).not.toHaveBeenCalled();
        expect(staleOnAdded).not.toHaveBeenCalled();
      }

      // R6-P1-01: Same-Popover Back -> + Add Custom Tool new draft must NOT be cleared or launched by old Quick-Add
      routeStillActive = true;
      staleOnClose.mockClear();
      staleOnAdded.mockClear();
      openSpy.mockClear();
      stalePop.show(
        {
          repoContext: repoCtx,
          fileContext: null,
          branchOrRef: 'canary',
          theme: 'dark',
          openInNewTab: true,
          tools: resolveToolsForContext(prefsWithCustom, repoCtx, null),
        },
        makeRect(60, 1100),
        'header-pill',
        null
      );
      stalePop
        .getShadowRoot()
        ?.querySelector<HTMLButtonElement>('[data-action="open-quick-add"]')
        ?.click();
      const qaShadow1 = stalePop.getShadowRoot();
      const qaName1 = qaShadow1?.querySelector<HTMLInputElement>('#gs-qa-name');
      const qaTpl1 = qaShadow1?.querySelector<HTMLInputElement>('#gs-qa-template');
      const qaSave1 = qaShadow1?.querySelector<HTMLButtonElement>('#gs-qa-save');
      if (qaName1 && qaTpl1 && qaSave1) {
        qaName1.value = 'OldFormTool';
        qaTpl1.value = 'https://old-form.example.com/{owner}/{repo}';
        qaTpl1.dispatchEvent(new Event('input'));
        qaSave1.click();
        // Before old addCustomTool finishes, click Back -> re-open Quick-Add -> type newer unsaved draft!
        qaShadow1?.querySelector<HTMLButtonElement>('[data-action="qa-back"]')?.click();
        stalePop
          .getShadowRoot()
          ?.querySelector<HTMLButtonElement>('[data-action="open-quick-add"]')
          ?.click();
        const qaShadow2 = stalePop.getShadowRoot();
        const qaName2 = qaShadow2?.querySelector<HTMLInputElement>('#gs-qa-name');
        if (qaName2) {
          qaName2.value = 'Unsaved newer draft';
        }
        await new Promise((r) => setTimeout(r, 30));
        expect(openSpy).not.toHaveBeenCalled();
        expect(staleOnClose).not.toHaveBeenCalled();
        expect(staleOnAdded).not.toHaveBeenCalled();
        expect(stalePop.isOpen()).toBe(true);
        expect(
          stalePop.getShadowRoot()?.querySelector<HTMLInputElement>('#gs-qa-name')?.value
        ).toBe('Unsaved newer draft');
      }
      stalePop.hide();
      openSpy.mockRestore();

      // Re-open original popover for Escape test below
      popover.show(
        {
          repoContext: repoCtx,
          fileContext: null,
          branchOrRef: 'canary',
          theme: 'dark',
          openInNewTab: true,
          tools: resolveToolsForContext(prefsWithCustom, repoCtx, null),
        },
        makeRect(60, 1100),
        'header-pill',
        null
      );

      // Escape key closes popover with 'keyboard' reason (restores trigger focus)
      await new Promise((r) => setTimeout(r, 10));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(onClose).toHaveBeenCalledWith('keyboard');

      // Quick Add back button & empty tools hint & outside click close
      popover.show(
        {
          repoContext: repoCtx,
          fileContext: mdCtx,
          branchOrRef: 'canary',
          theme: 'dark',
          openInNewTab: false,
          tools: [],
        },
        makeRect(60, 1100),
        'header-pill',
        null
      );
      shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;
      expect(shadow?.textContent).toContain('All tools are hidden');

      shadow?.querySelector<HTMLButtonElement>('[data-action="open-quick-add"]')?.click();
      shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;
      shadow?.querySelector<HTMLButtonElement>('[data-action="qa-back"]')?.click();
      shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;
      expect(shadow?.textContent).toContain('All tools are hidden');

      await new Promise((r) => setTimeout(r, 10));
      document.body.click();
      expect(onClose).toHaveBeenCalled();

      // Keyboard navigation (ArrowDown, ArrowUp, Home, End) & outside-click preservation
      popover.show(
        {
          repoContext: repoCtx,
          fileContext: null,
          branchOrRef: 'canary',
          theme: 'dark',
          openInNewTab: true,
          tools: rootTools,
        },
        makeRect(60, 700),
        'header-pill',
        null
      );
      shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;
      const dialogEl = shadow?.querySelector<HTMLElement>('[role="dialog"]');
      dialogEl?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      dialogEl?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      dialogEl?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      dialogEl?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));

      // Quick-Add sample preview vs live preview on repo root (P2-01) + Save & Add flow
      shadow?.querySelector<HTMLButtonElement>('[data-action="open-quick-add"]')?.click();
      shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;
      const qaName = shadow?.querySelector<HTMLInputElement>('#gs-qa-name');
      const qaTpl = shadow?.querySelector<HTMLInputElement>('#gs-qa-template');
      const qaSave = shadow?.querySelector<HTMLButtonElement>('#gs-qa-save');
      if (qaName && qaTpl && qaSave) {
        qaName.value = 'File Viewer';
        qaTpl.value = 'https://example.com/{owner}/{repo}/{ref}/{filepath}';
        qaTpl.dispatchEvent(new Event('input'));
        expect(shadow?.querySelector('#gs-qa-preview')?.textContent).toContain('Sample preview');
        expect(qaSave.textContent).toContain('Save & Add');
        qaSave.click();
        await new Promise((r) => setTimeout(r, 20));
        expect(shadow?.textContent).toContain('available on matching file pages');
      }

      // Quick-Add Save error state + valid Launch on repo root (openInNewTab: false)
      popover.show(
        {
          repoContext: repoCtx,
          fileContext: null,
          branchOrRef: null,
          theme: 'light',
          openInNewTab: false,
          tools: rootTools,
        },
        makeRect(840, 1200, 100, 32),
        'header-pill',
        null
      );
      shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;
      const disabledBtn2 = shadow?.querySelector<HTMLButtonElement>('button.gs-tool-row--disabled');
      disabledBtn2?.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      disabledBtn2?.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
      shadow?.querySelector<HTMLButtonElement>('[data-action="open-quick-add"]')?.click();
      shadow = document.getElementById('__github-switcher-popover-host')?.shadowRoot;
      const qaName2 = shadow?.querySelector<HTMLInputElement>('#gs-qa-name');
      const qaTpl2 = shadow?.querySelector<HTMLInputElement>('#gs-qa-template');
      const qaSave2 = shadow?.querySelector<HTMLButtonElement>('#gs-qa-save');
      if (qaName2 && qaTpl2 && qaSave2) {
        qaName2.value = 'FailSave';
        qaTpl2.value = 'https://fail.example.com/{owner}/{repo}';
        qaTpl2.dispatchEvent(new Event('input'));
        vi.mocked(chrome.storage.sync.set).mockRejectedValueOnce(new Error('Sync busy'));
        qaSave2.click();
        await new Promise((r) => setTimeout(r, 20));
        expect(shadow?.querySelector('#gs-qa-preview')?.textContent).toContain('Sync busy');
      }

      // Narrow 320x450 viewport clamp (P1-07) + trigger host update
      Object.defineProperty(window, 'innerWidth', { value: 320, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 450, configurable: true });
      const fakeTrigger = document.createElement('div');
      popover.setTriggerHost(fakeTrigger);
      popover.reposition(makeRect(80, 276, 32, 32), 'edge-capsule');
      const cardEl = shadow?.querySelector<HTMLElement>('.gs-popover');
      expect(Number.parseInt(cardEl?.style.maxHeight || '0', 10)).toBeLessThanOrEqual(426);
      Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });

      popover.hide();
      expect(popover.isOpen()).toBe(false);
    });

    it('mounts RepoTrigger into modern repo-header-actions, blob header bar, and upgrades edge capsule (P1-01)', async () => {
      Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
      const repoActions = document.createElement('ul');
      repoActions.setAttribute('data-testid', 'repo-header-actions');
      repoActions.innerHTML = '<li><button>Star</button></li>';
      document.body.appendChild(repoActions);

      const remountSpy = vi.fn();
      const trigger = new RepoTrigger();
      trigger.onRemount(remountSpy);

      const placed = await trigger.mount('header-pill', 'dark');
      expect(placed).toBe('header-pill');
      expect(repoActions.querySelector('li[data-gs-trigger="header-pill"]')).not.toBeNull();
      expect(remountSpy).toHaveBeenCalled();

      // Mounting again cleans up stale trigger nodes
      await trigger.mount('edge-capsule', 'light');
      expect(trigger.getActivePlacement()).toBe('edge-capsule');
      expect(trigger.canUpgradeToHeader()).toBe(false);

      trigger.unmount();
      repoActions.remove();

      // Blob page action bar (hidden button skipped, visible button chosen)
      const blobWrap = document.createElement('div');
      const hiddenBtn = document.createElement('button');
      hiddenBtn.setAttribute('data-testid', 'more-file-actions-button');
      hiddenBtn.getBoundingClientRect = () => makeRect(0, 0, 0, 0);
      const moreBtn = document.createElement('button');
      moreBtn.setAttribute('data-testid', 'more-file-actions-button-nav-menu-wide');
      moreBtn.getBoundingClientRect = () => makeRect(184, 1392, 32, 32);
      blobWrap.appendChild(hiddenBtn);
      blobWrap.appendChild(moreBtn);
      document.body.appendChild(blobWrap);

      const blobPlaced = await trigger.mount('header-pill', 'light');
      expect(blobPlaced).toBe('header-pill');
      expect(blobWrap.querySelector('#__github-switcher-trigger-host')).not.toBeNull();

      // Fallback when viewport narrows below 768px, then upgrade check when wide again
      Object.defineProperty(window, 'innerWidth', { value: 640, configurable: true });
      await trigger.handleViewportResize();
      expect(trigger.getActivePlacement()).toBe('edge-capsule');
      Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
      expect(trigger.canUpgradeToHeader()).toBe(true);

      trigger.unmount();
    });

    it('auto-recovers detached RepoTrigger on same URL, upgrades late header without Turbo, and settles cancelled waits (R2-P1-01)', async () => {
      Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });

      // 1. Cancelled wait settles cleanly on unmount (no dangling Promise)
      const waitTrigger = new RepoTrigger();
      const pendingMount = waitTrigger.mount('header-pill', 'dark');
      waitTrigger.unmount();
      await expect(pendingMount).resolves.toBeDefined();

      // 2. Late-arriving header upgrades edge-capsule automatically without Turbo event
      vi.useFakeTimers();
      const lateTrigger = new RepoTrigger();
      const remountSpy = vi.fn();
      lateTrigger.onRemount(remountSpy);
      const latePromise = lateTrigger.mount('header-pill', 'dark');
      await vi.advanceTimersByTimeAsync(520);
      expect(await latePromise).toBe('edge-capsule');

      const lateHeader = document.createElement('ul');
      lateHeader.setAttribute('data-testid', 'repo-header-actions');
      lateHeader.innerHTML = '<li><button>Star</button></li>';
      document.body.appendChild(lateHeader);
      await vi.advanceTimersByTimeAsync(120);
      expect(lateTrigger.getActivePlacement()).toBe('header-pill');
      expect(lateHeader.querySelector('#__github-switcher-trigger-host')).not.toBeNull();

      // 3. Simulated GitHub React hydration deletes our trigger node on the same URL -> auto-recovers!
      lateHeader.querySelector('[data-gs-trigger="header-pill"]')?.remove();
      expect(lateTrigger.isMounted()).toBe(false);
      await vi.advanceTimersByTimeAsync(120);
      expect(lateTrigger.isMounted()).toBe(true);
      expect(lateHeader.querySelector('#__github-switcher-trigger-host')).not.toBeNull();
      expect(remountSpy.mock.calls.length).toBeGreaterThanOrEqual(3);

      // 4. Whole header container removed -> falls back cleanly to edge-capsule so user never loses entry
      lateHeader.remove();
      await vi.advanceTimersByTimeAsync(120);
      expect(lateTrigger.isMounted()).toBe(true);
      expect(lateTrigger.getActivePlacement()).toBe('edge-capsule');

      lateTrigger.unmount();
      vi.useRealTimers();
    });
  });

  describe('Toolbar Popup & Options Page views', () => {
    it('renders Repo Detected (Dark + Light ipynb) and Gentle Empty State in Popup', () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const handlers = {
        onLaunchTool: vi.fn(),
        onToggleNewTab: vi.fn(),
        onOpenOptions: vi.fn(),
        onOpenGitHub: vi.fn(),
      };

      const prefsWithCustom: UserPreferencesV2 = {
        ...cloneDefaultPreferencesV2(),
        customTools: [
          {
            id: 'custom:sg',
            name: 'Sourcegraph',
            subtitle: 'Universal code search',
            urlTemplate: 'https://sourcegraph.com/github.com/{owner}/{repo}',
            enabled: true,
          },
        ],
      };

      // Repo root Dark mode
      const rootTools = resolveToolsForContext(prefsWithCustom, repoCtx, null);
      mountPopupView(
        container,
        {
          preferences: prefsWithCustom,
          context: {
            repoContext: repoCtx,
            fileContext: null,
            branchOrRef: 'canary',
            resolvedTheme: 'dark',
            toolStates: rootTools,
          },
          theme: 'dark',
        },
        handlers
      );
      expect(container.textContent).toContain('.ipynb only');
      expect(container.textContent).toContain('Custom');
      expect(container.textContent).toContain('Dark');

      const newTabInput = container.querySelector<HTMLInputElement>(
        '[data-action="toggle-new-tab"]'
      );
      if (newTabInput) {
        newTabInput.checked = false;
        newTabInput.dispatchEvent(new Event('change'));
      }
      expect(handlers.onToggleNewTab).toHaveBeenCalledWith(false);

      container.querySelector<HTMLButtonElement>('[data-action="open-add-custom"]')?.click();
      expect(handlers.onOpenOptions).toHaveBeenCalledWith(true);
      container.querySelector<HTMLButtonElement>('[data-action="open-options"]')?.click();
      expect(handlers.onOpenOptions).toHaveBeenCalledWith(false);

      // Light .ipynb mode & short-path md mode
      const mdTools = resolveToolsForContext(prefsWithCustom, repoCtx, mdCtx);
      mountPopupView(
        container,
        {
          preferences: prefsWithCustom,
          context: {
            repoContext: repoCtx,
            fileContext: mdCtx,
            branchOrRef: 'canary',
            resolvedTheme: 'light',
            toolStates: mdTools,
          },
          theme: 'light',
        },
        handlers
      );
      expect(container.textContent).toContain('canary/README.md');

      const ipynbTools = resolveToolsForContext(prefsWithCustom, repoCtx, ipynbCtx);
      mountPopupView(
        container,
        {
          preferences: prefsWithCustom,
          context: {
            repoContext: repoCtx,
            fileContext: ipynbCtx,
            branchOrRef: 'canary',
            resolvedTheme: 'light',
            toolStates: ipynbTools,
          },
          theme: 'light',
        },
        handlers
      );
      expect(container.querySelectorAll('.gs-pinned-card')).toHaveLength(4);
      expect(container.textContent).toContain('Ready');
      container.querySelector<HTMLButtonElement>('.gs-pinned-card')?.click();
      expect(handlers.onLaunchTool).toHaveBeenCalledWith('https://github.dev/vercel/next.js');

      // Non-repo empty state
      mountPopupView(
        container,
        {
          preferences: prefsWithCustom,
          context: null,
          theme: 'light',
        },
        handlers
      );
      expect(container.textContent).toContain('No GitHub repository detected on this tab');
      expect(container.textContent).toContain('10 tools enabled (9 built-in · 1 custom)');
      container.querySelector<HTMLButtonElement>('[data-action="open-github"]')?.click();
      expect(handlers.onOpenGitHub).toHaveBeenCalledTimes(1);
    });

    it('exercises full OptionsController interactions: Preferences, Pinning, Built-ins, Custom CRUD & Validation', async () => {
      // Seed corrupted preference so warning banner renders and can be dismissed
      setupChromeSyncMock({
        themeMode: 'invalid-mode' as unknown as UserPreferencesV2['themeMode'],
      });
      const root = document.createElement('div');
      document.body.appendChild(root);

      const controller = new OptionsController(root);
      await controller.mount({ openCustomForm: true });

      expect(root.textContent).toContain('Data corruption detected');
      root.querySelector<HTMLButtonElement>('[data-action="dismiss-warning"]')?.click();
      expect(root.textContent).not.toContain('Data corruption detected');

      expect(root.textContent).toContain('GitHub Switcher Settings');
      expect(root.querySelectorAll('.gs-tool-row[data-builtin-id]')).toHaveLength(9);
      expect(/[\u4e00-\u9fa5]/.test(root.textContent || '')).toBe(false);

      // Toggle Preferences controls
      root
        .querySelector<HTMLButtonElement>('[data-action="set-open-tab"][data-value="false"]')
        ?.click();
      await new Promise((r) => setTimeout(r, 10));
      root
        .querySelector<HTMLButtonElement>(
          '[data-action="set-placement"][data-value="edge-capsule"]'
        )
        ?.click();
      await new Promise((r) => setTimeout(r, 10));
      root
        .querySelector<HTMLButtonElement>('[data-action="set-theme"][data-value="dark"]')
        ?.click();
      await new Promise((r) => setTimeout(r, 10));
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

      // Pin limit warning when trying to pin a 5th tool, then unpin one and pin stackblitz
      root
        .querySelector<HTMLButtonElement>('[data-action="pin-tool"][data-tool-id="stackblitz"]')
        ?.click();
      await new Promise((r) => setTimeout(r, 10));
      expect(root.querySelector('#gs-opt-toast')?.textContent).toContain('Up to 4 tools');

      root
        .querySelector<HTMLButtonElement>('[data-action="pin-tool"][data-tool-id="gitdiagram"]')
        ?.click();
      await new Promise((r) => setTimeout(r, 10));
      root
        .querySelector<HTMLButtonElement>('[data-action="pin-tool"][data-tool-id="stackblitz"]')
        ?.click();
      await new Promise((r) => setTimeout(r, 10));

      // Toggle a built-in tool off
      const githistoryToggle = root.querySelector<HTMLInputElement>(
        '[data-action="toggle-builtin"][data-builtin-id="githistory"]'
      );
      if (githistoryToggle) {
        githistoryToggle.checked = false;
        githistoryToggle.dispatchEvent(new Event('change'));
      }
      await new Promise((r) => setTimeout(r, 10));

      // Reset built-ins
      root.querySelector<HTMLButtonElement>('[data-action="reset-builtins"]')?.click();
      await new Promise((r) => setTimeout(r, 10));

      // Cancel form button
      root.querySelector<HTMLButtonElement>('[data-action="open-add-form"]')?.click();
      root.querySelector<HTMLButtonElement>('[data-action="cancel-custom-form"]')?.click();
      expect(root.querySelector('#gs-custom-form')).toBeNull();

      // Custom Tool authoring: test warning + invalid URL + chip insert + extensions + save
      root.querySelector<HTMLButtonElement>('[data-action="open-add-form"]')?.click();

      const nameInput = root.querySelector<HTMLInputElement>('#gs-custom-name');
      const subInput = root.querySelector<HTMLInputElement>('#gs-custom-subtitle');
      const tplInput = root.querySelector<HTMLInputElement>('#gs-custom-template');
      const condSelect = root.querySelector<HTMLSelectElement>('#gs-custom-condition');
      const extInput = root.querySelector<HTMLInputElement>('#gs-custom-extensions');

      if (nameInput && subInput && tplInput && condSelect && extInput) {
        // Trigger invalid URL error
        nameInput.value = 'Bad';
        nameInput.dispatchEvent(new Event('input'));
        tplInput.value = 'data:text/html,xss';
        tplInput.dispatchEvent(new Event('input'));
        expect(root.textContent).toContain('Invalid URL');

        // Trigger file-placeholder warning on "all" mode
        tplInput.value = 'https://gitpod.io/#https://github.com/';
        tplInput.dispatchEvent(new Event('input'));
        root.querySelector<HTMLButtonElement>('[data-insert-token="{owner}"]')?.click();
        tplInput.value += '/{repo}/blob/{ref}/{filepath}';
        tplInput.dispatchEvent(new Event('input'));
        expect(root.querySelector('#gs-custom-warning')?.textContent).toContain('File pages only');
        root.querySelector<HTMLButtonElement>('[data-action="switch-cond-file"]')?.click();
        expect(condSelect.value).toBe('file');

        // Switch to specific extensions
        condSelect.value = 'extensions';
        condSelect.dispatchEvent(new Event('change'));
        expect(root.textContent).toContain('Extensions required');
        extInput.value = 'ipynb, md';
        extInput.dispatchEvent(new Event('input'));

        // Save valid custom tool
        nameInput.value = 'Notebook Mirror';
        nameInput.dispatchEvent(new Event('input'));
        subInput.value = 'Custom notebook viewer';
        subInput.dispatchEvent(new Event('input'));
        root.querySelector<HTMLButtonElement>('#gs-custom-save-btn')?.click();
        await new Promise((r) => setTimeout(r, 20));
      }

      expect(root.textContent).toContain('Custom Tools (1)');
      expect(root.textContent).toContain('Notebook Mirror');

      // Edit custom tool & save
      root.querySelector<HTMLButtonElement>('[data-action="edit-custom"]')?.click();
      const editName = root.querySelector<HTMLInputElement>('#gs-custom-name');
      if (editName) {
        editName.value = 'Notebook Mirror Pro';
        editName.dispatchEvent(new Event('input'));
      }
      root.querySelector<HTMLButtonElement>('#gs-custom-save-btn')?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(root.textContent).toContain('Notebook Mirror Pro');

      // Toggle custom tool off
      const customToggle = root.querySelector<HTMLInputElement>('[data-action="toggle-custom"]');
      if (customToggle) {
        customToggle.checked = false;
        customToggle.dispatchEvent(new Event('change'));
      }
      await new Promise((r) => setTimeout(r, 10));

      // Delete custom tool
      root.querySelector<HTMLButtonElement>('[data-action="delete-custom"]')?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(root.textContent).toContain('Custom Tools (0)');

      // Verify Test Link clears stale href when switching to Extensions required (P2-04)
      root.querySelector<HTMLButtonElement>('[data-action="open-add-form"]')?.click();
      const freshTpl = root.querySelector<HTMLInputElement>('#gs-custom-template');
      const freshCond = root.querySelector<HTMLSelectElement>('#gs-custom-condition');
      const testLink = root.querySelector<HTMLAnchorElement>('#gs-custom-test-link');
      if (freshTpl && freshCond && testLink) {
        freshTpl.value = 'https://example.com/{owner}/{repo}';
        freshTpl.dispatchEvent(new Event('input'));
        expect(testLink.getAttribute('href')).toContain('https://example.com/');

        freshCond.value = 'extensions';
        freshCond.dispatchEvent(new Event('change'));
        expect(testLink.getAttribute('href')).toBeNull();
        expect(testLink.getAttribute('aria-disabled')).toBe('true');

        freshTpl.value = '';
        freshTpl.dispatchEvent(new Event('input'));
        expect(root.textContent).toContain('Waiting for URL');
      }

      // Keyboard reorder built-in tool and verify persistent toast stays mounted (P2-06)
      const moveDownBtn = root.querySelector<HTMLButtonElement>(
        '[data-action="move-builtin"][data-builtin-id="github-dev"][data-dir="down"]'
      );
      moveDownBtn?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(root.querySelector('#gs-opt-toast')?.textContent).toContain(
        'Built-in tool order saved'
      );
      expect(
        root.querySelectorAll('.gs-tool-row[data-builtin-id]')[1]?.getAttribute('data-builtin-id')
      ).toBe('github-dev');

      // Reset cancelled via confirm=false does not overwrite
      vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
      root.querySelector<HTMLButtonElement>('[data-action="reset-builtins"]')?.click();

      controller.unmount();
    });

    it('escapes custom tool name/subtitle/urlTemplate in title attributes and preserves form draft on storage sync (P1-02, P1-05)', async () => {
      const storageListeners: Array<
        (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void
      > = [];
      let store: Record<string, unknown> = {
        ...cloneDefaultPreferencesV2(),
        customTools: [
          {
            id: 'custom:xss-attr',
            name: 'Safe "Quoted" Tool',
            subtitle: 'Sub "onmouseover=alert(1)"',
            urlTemplate: 'https://example.com/{owner}/{repo}?q="quoted"',
            enabled: true,
          },
        ],
      };

      Object.defineProperty(globalThis, 'chrome', {
        value: {
          storage: {
            sync: {
              get: vi.fn(async () => structuredClone(store)),
              set: vi.fn(async (items: Record<string, unknown>) => {
                store = { ...store, ...structuredClone(items) };
              }),
            },
            onChanged: {
              addListener: vi.fn((fn) => storageListeners.push(fn)),
              removeListener: vi.fn(),
            },
          },
          runtime: {
            openOptionsPage: vi.fn(),
            lastError: undefined,
          },
        },
        writable: true,
        configurable: true,
      });

      const root = document.createElement('div');
      document.body.appendChild(root);
      const controller = new OptionsController(root);
      await controller.mount();

      // P1-02: No onmouseover attribute injected into DOM
      expect(root.querySelector('[onmouseover]')).toBeNull();
      const tplEl = root.querySelector<HTMLElement>('[data-custom-id] .gs-tool-template');
      expect(tplEl?.getAttribute('title')).toContain('"quoted"');

      // P1-05: Open Add Custom Tool form, type a draft, simulate external storage update -> draft survives!
      root.querySelector<HTMLButtonElement>('[data-action="open-add-form"]')?.click();
      const nameInput = root.querySelector<HTMLInputElement>('#gs-custom-name');
      const tplInput = root.querySelector<HTMLInputElement>('#gs-custom-template');
      if (nameInput && tplInput) {
        nameInput.value = 'Unsaved Draft';
        nameInput.dispatchEvent(new Event('input'));
        tplInput.value = 'https://draft.example.com/{owner}/{repo}';
        tplInput.dispatchEvent(new Event('input'));
      }

      // External toggle from Popup/Popover changes openInNewTab in sync storage
      store = { ...store, openInNewTab: false };
      for (const listener of storageListeners) {
        listener({ openInNewTab: { oldValue: true, newValue: false } }, 'sync');
      }
      await new Promise((r) => setTimeout(r, 20));

      expect(root.querySelector<HTMLInputElement>('#gs-custom-name')?.value).toBe('Unsaved Draft');
      expect(root.querySelector<HTMLInputElement>('#gs-custom-template')?.value).toBe(
        'https://draft.example.com/{owner}/{repo}'
      );

      // R2-P2-01: Focus on non-id action button (Pin / Move / Segmented) survives external storage sync
      const pinBtn = root.querySelector<HTMLButtonElement>(
        '[data-action="pin-tool"][data-tool-id="deepwiki"]'
      );
      pinBtn?.focus();
      store = { ...store, triggerPlacement: 'edge-capsule' };
      for (const listener of storageListeners) {
        listener(
          { triggerPlacement: { oldValue: 'header-pill', newValue: 'edge-capsule' } },
          'sync'
        );
      }
      await new Promise((r) => setTimeout(r, 20));
      const focusedAfter = document.activeElement as HTMLElement | null;
      expect(focusedAfter?.dataset.action).toBe('pin-tool');
      expect(focusedAfter?.dataset.toolId).toBe('deepwiki');

      controller.unmount();
    });

    it('shows QUICK LAUNCH · SUGGESTED when no tools are pinned and displays inline error banner in Popup (P2-05)', async () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const prefsNoPins: UserPreferencesV2 = {
        ...cloneDefaultPreferencesV2(),
        pinnedToolIds: [],
      };
      const rootTools = resolveToolsForContext(prefsNoPins, repoCtx, null);
      mountPopupView(
        container,
        {
          preferences: prefsNoPins,
          context: {
            repoContext: repoCtx,
            fileContext: null,
            branchOrRef: 'main',
            resolvedTheme: 'dark',
            toolStates: rootTools,
          },
          theme: 'dark',
          errorMessage: 'Sync storage failed temporarily',
        },
        {
          onLaunchTool: vi.fn(),
          onToggleNewTab: vi.fn(),
          onOpenOptions: vi.fn(),
          onOpenGitHub: vi.fn(),
        }
      );

      expect(container.textContent).toContain('QUICK LAUNCH · SUGGESTED');
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        'Sync storage failed temporarily'
      );

      // Pinned conditional card locked state + non-repo dark mode
      const prefsPinnedCond: UserPreferencesV2 = {
        ...cloneDefaultPreferencesV2(),
        pinnedToolIds: ['nbviewer', 'githistory'],
      };
      const condTools = resolveToolsForContext(prefsPinnedCond, repoCtx, null);
      const launchSpy = vi.fn();
      mountPopupView(
        container,
        {
          preferences: prefsPinnedCond,
          context: {
            repoContext: repoCtx,
            fileContext: null,
            branchOrRef: null,
            resolvedTheme: 'dark',
            toolStates: condTools,
          },
          theme: 'dark',
        },
        {
          onLaunchTool: launchSpy,
          onToggleNewTab: vi.fn(),
          onOpenOptions: vi.fn(),
          onOpenGitHub: vi.fn(),
        }
      );
      expect(container.textContent).toContain('QUICK LAUNCH · PINNED');
      container.querySelector<HTMLButtonElement>('.gs-pinned-card--disabled')?.click();
      expect(launchSpy).not.toHaveBeenCalled();

      // Custom tools keyboard move up/down in Options
      setupChromeSyncMock({
        customTools: [
          {
            id: 'custom:a',
            name: 'Alpha',
            urlTemplate: 'https://alpha.example.com/{owner}/{repo}',
            enabled: true,
          },
          {
            id: 'custom:b',
            name: 'Beta',
            urlTemplate: 'https://beta.example.com/{owner}/{repo}',
            enabled: true,
          },
        ],
      });
      const optRoot = document.createElement('div');
      document.body.appendChild(optRoot);
      const ctrl = new OptionsController(optRoot);
      await ctrl.mount();
      optRoot
        .querySelector<HTMLButtonElement>(
          '[data-action="move-custom"][data-custom-id="custom:b"][data-dir="up"]'
        )
        ?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(
        optRoot.querySelectorAll('.gs-tool-row[data-custom-id]')[0]?.getAttribute('data-custom-id')
      ).toBe('custom:b');
      optRoot
        .querySelector<HTMLButtonElement>(
          '[data-action="move-custom"][data-custom-id="custom:b"][data-dir="down"]'
        )
        ?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(
        optRoot.querySelectorAll('.gs-tool-row[data-custom-id]')[1]?.getAttribute('data-custom-id')
      ).toBe('custom:b');

      // Delete custom tool cancel branch + edit conditional custom tool prefill
      vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
      optRoot.querySelector<HTMLButtonElement>('[data-action="delete-custom"]')?.click();
      expect(optRoot.querySelectorAll('.gs-tool-row[data-custom-id]')).toHaveLength(2);

      // Edit custom tool with fileExtensions prefill
      setupChromeSyncMock({
        customTools: [
          {
            id: 'custom:ext',
            name: 'Ext Tool',
            urlTemplate: 'https://ext.example.com/{owner}/{repo}/{ref}/{filepath}',
            requiresFilePath: true,
            fileExtensions: ['ipynb', 'md'],
            enabled: false,
          },
          {
            id: 'custom:file',
            name: 'File Only Tool',
            urlTemplate: 'https://file.example.com/{owner}/{repo}/{ref}/{filepath}',
            requiresFilePath: true,
            fileExtensions: [],
            enabled: true,
          },
        ],
      });
      await ctrl.mount();
      optRoot
        .querySelector<HTMLButtonElement>(
          '[data-action="edit-custom"][data-custom-id="custom:ext"]'
        )
        ?.click();
      expect(optRoot.querySelector<HTMLSelectElement>('#gs-custom-condition')?.value).toBe(
        'extensions'
      );
      expect(optRoot.querySelector<HTMLInputElement>('#gs-custom-extensions')?.value).toBe(
        'ipynb, md'
      );

      optRoot
        .querySelector<HTMLButtonElement>(
          '[data-action="edit-custom"][data-custom-id="custom:file"]'
        )
        ?.click();
      expect(optRoot.querySelector<HTMLSelectElement>('#gs-custom-condition')?.value).toBe('file');

      // Storage rejection displays error toast and reloads committed state across controls
      vi.mocked(chrome.storage.sync.set).mockRejectedValueOnce(new Error('Quota exceeded'));
      optRoot
        .querySelector<HTMLButtonElement>('[data-action="set-open-tab"][data-value="false"]')
        ?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(optRoot.querySelector('#gs-opt-toast')?.textContent).toContain('Quota exceeded');

      vi.mocked(chrome.storage.sync.set).mockRejectedValueOnce(new Error('Worker unavailable'));
      optRoot
        .querySelector<HTMLButtonElement>(
          '[data-action="set-placement"][data-value="edge-capsule"]'
        )
        ?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(optRoot.querySelector('#gs-opt-toast')?.textContent).toContain('Worker unavailable');

      vi.mocked(chrome.storage.sync.set).mockRejectedValueOnce(new Error('Theme fail'));
      optRoot
        .querySelector<HTMLButtonElement>('[data-action="set-theme"][data-value="dark"]')
        ?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(optRoot.querySelector('#gs-opt-toast')?.textContent).toContain('Theme fail');

      vi.mocked(chrome.storage.sync.set).mockRejectedValueOnce(new Error('Move fail'));
      optRoot
        .querySelector<HTMLButtonElement>(
          '[data-action="move-builtin"][data-builtin-id="github-dev"][data-dir="down"]'
        )
        ?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(optRoot.querySelector('#gs-opt-toast')?.textContent).toContain('Move fail');

      vi.mocked(chrome.storage.sync.set).mockRejectedValueOnce(new Error('Pin fail'));
      optRoot
        .querySelector<HTMLButtonElement>('[data-action="pin-tool"][data-tool-id="gitdiagram"]')
        ?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(optRoot.querySelector('#gs-opt-toast')?.textContent).toContain('Pin fail');

      vi.mocked(chrome.storage.sync.set).mockRejectedValueOnce(new Error('Delete fail'));
      optRoot
        .querySelector<HTMLButtonElement>(
          '[data-action="delete-custom"][data-custom-id="custom:file"]'
        )
        ?.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(optRoot.querySelector('#gs-opt-toast')?.textContent).toContain('Delete fail');

      vi.mocked(chrome.storage.sync.set).mockRejectedValueOnce(new Error('Toggle custom fail'));
      const customCb = optRoot.querySelector<HTMLInputElement>(
        '[data-action="toggle-custom"][data-custom-id="custom:file"]'
      );
      if (customCb) {
        customCb.checked = false;
        customCb.dispatchEvent(new Event('change'));
      }
      await new Promise((r) => setTimeout(r, 20));
      expect(optRoot.querySelector('#gs-opt-toast')?.textContent).toContain('Toggle custom fail');

      // Non-repo dark mode in Popup with 0 custom tools
      mountPopupView(
        container,
        {
          preferences: cloneDefaultPreferencesV2(),
          context: null,
          theme: 'dark',
        },
        {
          onLaunchTool: vi.fn(),
          onToggleNewTab: vi.fn(),
          onOpenOptions: vi.fn(),
          onOpenGitHub: vi.fn(),
        }
      );
      expect(container.textContent).toContain('9 built-in');

      // R2-P2-01: Popup preserves active control focus & scrollTop across sync re-renders
      const repoTools = resolveToolsForContext(cloneDefaultPreferencesV2(), repoCtx, null);
      const popupHandlers = {
        onLaunchTool: vi.fn(),
        onToggleNewTab: vi.fn(),
        onOpenOptions: vi.fn(),
        onOpenGitHub: vi.fn(),
      };
      mountPopupView(
        container,
        {
          preferences: cloneDefaultPreferencesV2(),
          context: {
            repoContext: repoCtx,
            fileContext: null,
            branchOrRef: 'main',
            resolvedTheme: 'light',
            toolStates: repoTools,
          },
          theme: 'light',
        },
        popupHandlers
      );
      const popupBody = container.querySelector<HTMLElement>('.gs-popup-body');
      if (popupBody) popupBody.scrollTop = 96;
      const addBtn = container.querySelector<HTMLButtonElement>('[data-action="open-add-custom"]');
      addBtn?.focus();
      expect(document.activeElement).toBe(addBtn);

      // Re-render in Dark mode (simulating external theme change)
      mountPopupView(
        container,
        {
          preferences: { ...cloneDefaultPreferencesV2(), themeMode: 'dark' },
          context: {
            repoContext: repoCtx,
            fileContext: null,
            branchOrRef: 'main',
            resolvedTheme: 'dark',
            toolStates: repoTools,
          },
          theme: 'dark',
        },
        popupHandlers
      );
      expect((document.activeElement as HTMLElement | null)?.dataset.action).toBe(
        'open-add-custom'
      );
      expect(container.querySelector<HTMLElement>('.gs-popup-body')?.scrollTop).toBe(96);

      ctrl.unmount();
    });

    it('restores keyboard focus to a valid control after built-in and custom reorder conflicts (R6-N-01)', async () => {
      setupChromeSyncMock({
        builtinOrder: [
          'github-dev',
          'deepwiki',
          'codewiki',
          'codesandbox',
          'stackblitz',
          'nbviewer',
          'gitdiagram',
          'gitingest',
          'githistory',
        ],
        customTools: [
          {
            id: 'custom:c1',
            name: 'Custom One',
            urlTemplate: 'https://one.dev/{owner}/{repo}',
            enabled: true,
          },
          {
            id: 'custom:c2',
            name: 'Custom Two',
            urlTemplate: 'https://two.dev/{owner}/{repo}',
            enabled: true,
          },
          {
            id: 'custom:c3',
            name: 'Custom Three',
            urlTemplate: 'https://three.dev/{owner}/{repo}',
            enabled: true,
          },
        ],
      });

      const root = document.createElement('div');
      document.body.appendChild(root);
      const ctrl = new OptionsController(root);
      await ctrl.mount();

      // 1. Built-in reorder conflict: mutate storage behind OptionsController's back so targetNeighborId moved away
      await chrome.storage.sync.set({
        builtinOrder: [
          'codewiki',
          'github-dev',
          'codesandbox',
          'deepwiki',
          'stackblitz',
          'nbviewer',
          'gitdiagram',
          'gitingest',
          'githistory',
        ],
      });
      const builtinBtn = root.querySelector<HTMLButtonElement>(
        '[data-action="move-builtin"][data-builtin-id="github-dev"][data-dir="down"]'
      );
      builtinBtn?.focus();
      builtinBtn?.click();
      await new Promise((r) => setTimeout(r, 30));

      expect(root.querySelector('#gs-opt-toast')?.textContent).toContain('updated elsewhere');
      expect(document.activeElement?.tagName).toBe('BUTTON');
      expect((document.activeElement as HTMLElement)?.dataset.builtinId).toBe('github-dev');

      // 2. Custom reorder conflict: move custom:c2 away behind UI's back
      await chrome.storage.sync.set({
        customTools: [
          {
            id: 'custom:c1',
            name: 'Custom One',
            urlTemplate: 'https://one.dev/{owner}/{repo}',
            enabled: true,
          },
          {
            id: 'custom:c3',
            name: 'Custom Three',
            urlTemplate: 'https://three.dev/{owner}/{repo}',
            enabled: true,
          },
          {
            id: 'custom:c2',
            name: 'Custom Two',
            urlTemplate: 'https://two.dev/{owner}/{repo}',
            enabled: true,
          },
        ],
      });
      const customBtn = root.querySelector<HTMLButtonElement>(
        '[data-action="move-custom"][data-custom-id="custom:c1"][data-dir="down"]'
      );
      customBtn?.focus();
      customBtn?.click();
      await new Promise((r) => setTimeout(r, 30));

      expect(root.querySelector('#gs-opt-toast')?.textContent).toContain('updated elsewhere');
      expect(document.activeElement?.tagName).toBe('BUTTON');
      expect((document.activeElement as HTMLElement)?.dataset.customId).toBe('custom:c1');

      // 3. Deleted custom tool conflict: remove custom:c1 in storage behind UI's back -> focus falls back to a valid button
      await chrome.storage.sync.set({ customTools: [] });
      const deletedBtn = root.querySelector<HTMLButtonElement>(
        '[data-action="move-custom"][data-custom-id="custom:c1"][data-dir="down"]'
      );
      deletedBtn?.focus();
      deletedBtn?.click();
      await new Promise((r) => setTimeout(r, 30));

      expect(document.activeElement?.tagName).toBe('BUTTON');
      expect((document.activeElement as HTMLElement)?.dataset.action).toBe('open-add-form');

      ctrl.unmount();
    });
  });
});
