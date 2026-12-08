import { describe, expect, it } from 'vitest';
import { cloneDefaultPreferencesV2, DEFAULT_PREFERENCES_V2 } from '@/lib/storage';
import {
  formatConditionBadge,
  resolvePopupQuickLaunch,
  resolveToolsForContext,
} from '@/lib/toolStateManager';
import type { FileContext, RepositoryContext, UserPreferencesV2 } from '@/lib/types';

describe('toolStateManager (v2)', () => {
  const repoCtx: RepositoryContext = {
    owner: 'microsoft',
    repo: 'vscode',
    currentUrl: 'https://github.com/microsoft/vscode',
  };

  const mdFileCtx: FileContext = {
    owner: 'microsoft',
    repo: 'vscode',
    ref: 'main',
    filePath: 'README.md',
    extension: 'md',
    query: null,
    hash: null,
    currentUrl: 'https://github.com/microsoft/vscode/blob/main/README.md',
  };

  const ipynbFileCtx: FileContext = {
    owner: 'jupyter',
    repo: 'notebook',
    ref: 'main',
    filePath: 'docs/source/examples/Notebook/Running%20Code.ipynb',
    extension: 'ipynb',
    query: null,
    hash: null,
    currentUrl:
      'https://github.com/jupyter/notebook/blob/main/docs/source/examples/Notebook/Running%20Code.ipynb',
  };

  it('formats condition badges for repo-wide, file-only, 1, 2, and 3+ extensions', () => {
    expect(formatConditionBadge(false, [])).toBeNull();
    expect(formatConditionBadge(true, [])).toBe('File path only');
    expect(formatConditionBadge(true, ['ipynb'])).toBe('.ipynb only');
    expect(formatConditionBadge(true, ['md', 'mdx'])).toBe('.md, .mdx');
    expect(formatConditionBadge(true, ['ts', 'tsx', 'js'])).toBe('.ts +2');
  });

  it('keeps githistory and nbviewer locked on repository root and unlocks them appropriately on file pages', () => {
    const rootTools = resolveToolsForContext(DEFAULT_PREFERENCES_V2, repoCtx, null);
    expect(rootTools).toHaveLength(9);

    const githubDev = rootTools.find((t) => t.id === 'github-dev');
    expect(githubDev?.available).toBe(true);
    expect(githubDev?.url).toBe('https://github.dev/microsoft/vscode');

    const githistoryRoot = rootTools.find((t) => t.id === 'githistory');
    expect(githistoryRoot?.available).toBe(false);
    expect(githistoryRoot?.conditionBadge).toBe('File path only');
    expect(githistoryRoot?.disabledTitle).toBe('Requires a file path');

    const nbviewerRoot = rootTools.find((t) => t.id === 'nbviewer');
    expect(nbviewerRoot?.available).toBe(false);
    expect(nbviewerRoot?.conditionBadge).toBe('.ipynb only');

    // Markdown file unlocks githistory, keeps nbviewer locked with filename explanation
    const mdTools = resolveToolsForContext(DEFAULT_PREFERENCES_V2, repoCtx, mdFileCtx);
    const githistoryMd = mdTools.find((t) => t.id === 'githistory');
    expect(githistoryMd?.available).toBe(true);
    expect(githistoryMd?.url).toBe(
      'https://github.githistory.xyz/microsoft/vscode/blob/main/README.md'
    );
    expect(githistoryMd?.unlockedSubtitle).toBe('Browse file commit evolution');

    const nbviewerMd = mdTools.find((t) => t.id === 'nbviewer');
    expect(nbviewerMd?.available).toBe(false);
    expect(nbviewerMd?.disabledTooltip).toContain('README.md');

    // .ipynb file unlocks both githistory and nbviewer without double-encoding %20
    const nbRepo: RepositoryContext = {
      owner: 'jupyter',
      repo: 'notebook',
      currentUrl: 'https://github.com/jupyter/notebook',
    };
    const ipynbTools = resolveToolsForContext(DEFAULT_PREFERENCES_V2, nbRepo, ipynbFileCtx);
    const nbviewerOk = ipynbTools.find((t) => t.id === 'nbviewer');
    expect(nbviewerOk?.available).toBe(true);
    expect(nbviewerOk?.url).toBe(
      'https://nbviewer.org/github/jupyter/notebook/blob/main/docs/source/examples/Notebook/Running%20Code.ipynb'
    );
    expect(ipynbTools.find((t) => t.id === 'githistory')?.available).toBe(true);
  });

  it('marks all tools unavailable when not on a GitHub repository page', () => {
    const noCtxTools = resolveToolsForContext(DEFAULT_PREFERENCES_V2, null, null);
    expect(noCtxTools).toHaveLength(9);
    expect(noCtxTools.every((t) => !t.available && t.url === null)).toBe(true);
  });

  it('resolves custom tools with file/extension conditions and respects disabled status', () => {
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
          id: 'custom:md-preview',
          name: 'MD Preview',
          urlTemplate: 'https://example.com/{owner}/{repo}/{ref}/{filepath}',
          enabled: true,
          requiresFilePath: true,
          fileExtensions: ['md'],
        },
        {
          id: 'custom:hidden',
          name: 'Hidden',
          urlTemplate: 'https://hidden.example.com/{owner}/{repo}',
          enabled: false,
        },
      ],
    };

    const rootResolved = resolveToolsForContext(prefs, repoCtx, null);
    expect(rootResolved.find((t) => t.id === 'custom:hidden')).toBeUndefined();
    expect(rootResolved.find((t) => t.id === 'custom:sg')?.available).toBe(true);
    expect(rootResolved.find((t) => t.id === 'custom:md-preview')?.available).toBe(false);

    const mdResolved = resolveToolsForContext(prefs, repoCtx, mdFileCtx);
    expect(mdResolved.find((t) => t.id === 'custom:md-preview')?.available).toBe(true);
    expect(mdResolved.find((t) => t.id === 'custom:md-preview')?.url).toBe(
      'https://example.com/microsoft/vscode/main/README.md'
    );
  });

  it('distinguishes pinned vs suggested Quick Launch mode honestly (P2-05)', () => {
    const resolved = resolveToolsForContext(DEFAULT_PREFERENCES_V2, repoCtx, null);

    // Explicitly pinned tools -> mode: 'pinned'
    const pinnedOnly = resolvePopupQuickLaunch(resolved, ['codewiki', 'nbviewer']);
    expect(pinnedOnly.mode).toBe('pinned');
    expect(pinnedOnly.items.map((t) => t.id)).toEqual(['codewiki', 'nbviewer']);

    // Empty pins -> mode: 'suggested' with up to 4 non-conditional tools
    const suggested = resolvePopupQuickLaunch(resolved, []);
    expect(suggested.mode).toBe('suggested');
    expect(suggested.items).toHaveLength(4);
    expect(suggested.items.every((t) => !t.isConditional)).toBe(true);

    // Only conditional tools enabled and no pins -> mode: 'suggested' surfaces conditional tools
    const onlyConditional = resolved.filter((t) => t.isConditional);
    const condSuggested = resolvePopupQuickLaunch(onlyConditional, []);
    expect(condSuggested.mode).toBe('suggested');
    expect(condSuggested.items).toHaveLength(2);
  });

  it.each([
    {
      label: 'uppercase .IPYNB notebook',
      url: 'https://github.com/acme/repo/blob/main/DEMO.IPYNB',
      nbviewerAvailable: true,
      githistoryAvailable: true,
    },
    {
      label: 'mixed-case .Ipynb notebook',
      url: 'https://github.com/acme/repo/blob/main/Demo.Ipynb',
      nbviewerAvailable: true,
      githistoryAvailable: true,
    },
    {
      label: 'extensionless LICENSE file',
      url: 'https://github.com/acme/repo/blob/main/LICENSE',
      nbviewerAvailable: false,
      githistoryAvailable: true,
    },
    {
      label: 'Python source file main.py',
      url: 'https://github.com/acme/repo/blob/main/src/main.py',
      nbviewerAvailable: false,
      githistoryAvailable: true,
    },
  ])(
    'parameterized v2 parser + resolver edge case: $label (R2-N-02)',
    async ({ url, nbviewerAvailable, githistoryAvailable }) => {
      const { parseGitHubFileUrl } = await import('@/lib/detectGithub');
      const fileCtx = parseGitHubFileUrl(url);
      expect(fileCtx).not.toBeNull();
      const tools = resolveToolsForContext(
        DEFAULT_PREFERENCES_V2,
        { owner: 'acme', repo: 'repo', currentUrl: url },
        fileCtx
      );
      expect(tools.find((t) => t.id === 'nbviewer')?.available).toBe(nbviewerAvailable);
      expect(tools.find((t) => t.id === 'githistory')?.available).toBe(githistoryAvailable);
    }
  );
});
