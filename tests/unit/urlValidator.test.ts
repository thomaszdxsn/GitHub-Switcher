import { describe, expect, it } from 'vitest';
import type { FileContext, RepositoryContext } from '@/lib/types';
import { generateSafeToolUrl, generateToolUrl } from '@/lib/urlGenerator';
import { isSafeHttpUrl, normalizeExtensions, validateCustomUrlTemplate } from '@/lib/urlValidator';

describe('urlValidator & XSS protection', () => {
  describe('protocol whitelist', () => {
    it('accepts valid https and http templates', () => {
      const httpsRes = validateCustomUrlTemplate(
        'https://sourcegraph.com/github.com/{owner}/{repo}'
      );
      expect(httpsRes.valid).toBe(true);
      expect(httpsRes.error).toBeNull();
      expect(httpsRes.previewUrl).toBe('https://sourcegraph.com/github.com/vercel/next.js');
      expect(httpsRes.usesFilePlaceholders).toBe(false);

      const httpRes = validateCustomUrlTemplate('http://localhost:8080/repo/{owner}/{repo}');
      expect(httpRes.valid).toBe(true);
      expect(httpRes.previewUrl).toBe('http://localhost:8080/repo/vercel/next.js');
    });

    it('rejects javascript:, data:, vbscript:, file:, blob:, and protocol-relative URLs', () => {
      const malicious = [
        'javascript:alert(1)',
        'JAVASCRIPT:alert(document.cookie)',
        '  javascript:void(0)',
        'data:text/html,<script>alert(1)</script>',
        'vbscript:msgbox("xss")',
        'file:///etc/passwd',
        'blob:https://github.com/abc',
        '//evil.com/{owner}/{repo}',
        'ftp://example.com/{owner}/{repo}',
        '',
        '   ',
      ];

      for (const candidate of malicious) {
        const res = validateCustomUrlTemplate(candidate);
        expect(res.valid, `Expected rejection for: ${candidate}`).toBe(false);
        expect(res.error).toBeTruthy();
        expect(res.previewUrl).toBeNull();
      }
    });
  });

  describe('placeholder validation', () => {
    it('validates all four allowed placeholders and detects file placeholders', () => {
      const res = validateCustomUrlTemplate(
        'https://gitpod.io/#https://github.com/{owner}/{repo}/blob/{ref}/{filepath}',
        { requiresFilePath: true }
      );
      expect(res.valid).toBe(true);
      expect(res.usesFilePlaceholders).toBe(true);
      expect(res.warning).toBeNull();
      expect(res.placeholders).toEqual(['owner', 'repo', 'ref', 'filepath']);
      expect(res.previewUrl).toBe(
        'https://gitpod.io/#https://github.com/vercel/next.js/blob/canary/examples/ai-chat/notebook.ipynb'
      );
    });

    it('warns when {ref}/{filepath} template is configured for all repository pages', () => {
      const res = validateCustomUrlTemplate(
        'https://example.com/{owner}/{repo}/blob/{ref}/{filepath}',
        { requiresFilePath: false }
      );
      expect(res.valid).toBe(true);
      expect(res.usesFilePlaceholders).toBe(true);
      expect(res.warning).toContain('File pages only');
    });

    it('rejects unknown placeholders, unclosed braces, stray braces, and empty braces', () => {
      const invalidTemplates = [
        'https://example.com/{owner}/{token}',
        'https://example.com/{owner}/{branch}',
        'https://example.com/{owner/{repo}',
        'https://example.com/{owner}/{repo',
        'https://example.com/owner}/{repo}',
        'https://example.com/{}/{repo}',
        'https://example.com/{{owner}}/{repo}',
      ];

      for (const tpl of invalidTemplates) {
        const res = validateCustomUrlTemplate(tpl);
        expect(res.valid, `Expected rejection for: ${tpl}`).toBe(false);
        expect(res.error).toBeTruthy();
      }
    });
  });

  describe('normalizeExtensions & isSafeHttpUrl', () => {
    it('normalizes comma and whitespace separated extensions', () => {
      expect(normalizeExtensions('.ipynb, MD  .Py, ipynb')).toEqual(['ipynb', 'md', 'py']);
      expect(normalizeExtensions(['.TSX', 'ts', ''])).toEqual(['tsx', 'ts']);
      expect(normalizeExtensions(undefined)).toEqual([]);
    });

    it('checks safe http/https URLs accurately', () => {
      expect(isSafeHttpUrl('https://github.dev/vercel/next.js')).toBe(true);
      expect(isSafeHttpUrl('http://127.0.0.1:3000/a')).toBe(true);
      expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
      expect(isSafeHttpUrl('https://')).toBe(false);
    });
  });

  describe('generateSafeToolUrl and repeated placeholders', () => {
    it('replaces repeated occurrences of {owner} and {repo}', () => {
      const repoCtx: RepositoryContext = {
        owner: 'vercel',
        repo: 'next.js',
        currentUrl: 'https://github.com/vercel/next.js',
      };
      const url = generateToolUrl(
        { urlTemplate: 'https://example.com/{owner}/{repo}?org={owner}&name={repo}' },
        repoCtx
      );
      expect(url).toBe('https://example.com/vercel/next.js?org=vercel&name=next.js');
    });

    it('does not leak file query/hash onto repo-level tools while preserving them on file tools', () => {
      const fileCtx: FileContext = {
        owner: 'vercel',
        repo: 'next.js',
        ref: 'canary',
        filePath: 'examples/ai-chat/notebook.ipynb',
        extension: 'ipynb',
        query: '?plain=1',
        hash: '#L12',
        currentUrl:
          'https://github.com/vercel/next.js/blob/canary/examples/ai-chat/notebook.ipynb?plain=1#L12',
      };

      expect(
        generateSafeToolUrl({ urlTemplate: 'https://deepwiki.com/{owner}/{repo}' }, fileCtx)
      ).toBe('https://deepwiki.com/vercel/next.js');

      expect(
        generateSafeToolUrl(
          { urlTemplate: 'https://nbviewer.org/github/{owner}/{repo}/blob/{ref}/{filepath}' },
          fileCtx
        )
      ).toBe(
        'https://nbviewer.org/github/vercel/next.js/blob/canary/examples/ai-chat/notebook.ipynb?plain=1#L12'
      );

      expect(generateSafeToolUrl({ urlTemplate: 'javascript:alert(1)' }, fileCtx)).toBeNull();
    });

    it('rejects ASCII control characters (including leading/trailing TAB/LF/CR) and embedded credentials (R2-P2-02)', () => {
      expect(validateCustomUrlTemplate('https://example.com/{owner}\n/{repo}').valid).toBe(false);
      expect(validateCustomUrlTemplate('https://example.com/{owner}\t/{repo}').valid).toBe(false);
      expect(validateCustomUrlTemplate('https://example.com/{owner}/{repo}\t').valid).toBe(false);
      expect(validateCustomUrlTemplate('https://example.com/{owner}/{repo}\n').valid).toBe(false);
      expect(validateCustomUrlTemplate('\rhttps://example.com/{owner}/{repo}').valid).toBe(false);
      expect(validateCustomUrlTemplate('https://example.com/{owner}/{repo}\u007F').valid).toBe(
        false
      );
      expect(isSafeHttpUrl('https://example.com/a\t')).toBe(false);
      expect(isSafeHttpUrl('https://example.com/a\n')).toBe(false);
      // Ordinary leading/trailing ASCII spaces remain accepted & normalized
      expect(validateCustomUrlTemplate('  https://example.com/{owner}/{repo}  ').valid).toBe(true);
      expect(validateCustomUrlTemplate('https://user:pass@example.com/{owner}/{repo}').valid).toBe(
        false
      );
      expect(validateCustomUrlTemplate('https://token@example.com/{owner}/{repo}').valid).toBe(
        false
      );

      const validRes = validateCustomUrlTemplate('https://example.com/{owner}/{repo}?tab=code');
      expect(validRes.valid).toBe(true);
      expect(validRes.previewUrl).toBe('https://example.com/vercel/next.js?tab=code');

      // Edge branches: empty, malformed URL, unknown placeholder, isSafeHttpUrl credentials/control chars
      expect(validateCustomUrlTemplate('').valid).toBe(false);
      expect(validateCustomUrlTemplate('https://').valid).toBe(false);
      expect(validateCustomUrlTemplate('https://example.com/{unknown}').valid).toBe(false);
      expect(isSafeHttpUrl('')).toBe(false);
      expect(isSafeHttpUrl('not-a-url')).toBe(false);
      expect(isSafeHttpUrl('https://user:pass@example.com/a')).toBe(false);
      expect(isSafeHttpUrl('https://example.com/\u0007bell')).toBe(false);
      expect(
        validateCustomUrlTemplate('https://example.com/{owner}/{repo}/{ref}/{filepath}', {
          requiresFilePath: false,
        }).warning
      ).toContain('File pages only');
    });
  });
});
