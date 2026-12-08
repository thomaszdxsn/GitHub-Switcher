import type { FileContext, GitHubDetectionResult, RepositoryContext } from './types';

/**
 * Reserved GitHub namespaces that are not repository owners
 * These paths look like /{owner}/{repo} but are actually GitHub product pages
 */
const RESERVED_NAMESPACES = new Set([
  // GitHub features and products
  'features',
  'copilot',
  'codespaces',
  'actions',
  'packages',
  'security',
  'enterprise',
  'pricing',
  'premium-support',
  'customer-stories',
  'readme',
  'about',
  'team',

  // User/org management
  'settings',
  'organizations',
  'orgs',
  'users',
  'apps',
  'sponsors',

  // Content discovery
  'explore',
  'topics',
  'trending',
  'collections',
  'search',
  'marketplace',

  // Authentication
  'login',
  'logout',
  'join',
  'signup',
  'sessions',
  'password_reset',

  // Other GitHub pages
  'notifications',
  'watching',
  'stars',
  'dashboard',
  'issues',
  'pulls',
  'discussions',
  'projects',
  'gist',
  'new',
  'account',
  'contact',
  'support',

  // 2025-2026 GitHub product paths (>=2 segments)
  'education',
  'skills',
  'advisories',
  'mcp',
  'solutions',
  'resources',
  'community',
  'open-source',
  'docs',
  'git-guides',
  'customer-success',
  'why-github',
  'mobile',
  'sitemap',
  'github-copilot',
]);

function isValidGitHubIdentity(owner: string, repo: string): boolean {
  return (
    Boolean(owner) &&
    Boolean(repo) &&
    owner.length <= 39 &&
    repo.length <= 100 &&
    !RESERVED_NAMESPACES.has(owner.toLowerCase())
  );
}

/**
 * Detects if the current page is a GitHub page
 */
export function isGitHubPage(): GitHubDetectionResult {
  const hostname = window.location.hostname;
  const pathname = window.location.pathname;
  const isGitHub = hostname === 'github.com' || hostname.endsWith('.github.com');

  return {
    isGitHub,
    hostname,
    pathname,
  };
}

/**
 * Parses GitHub URL to extract repository context using WHATWG URL pathname parsing.
 */
export function parseGitHubUrl(url: string = window.location.href): RepositoryContext | null {
  let urlObj: URL;
  try {
    urlObj = new URL(url);
  } catch {
    return null;
  }

  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
    return null;
  }

  const hostname = urlObj.hostname.toLowerCase();
  if (hostname !== 'github.com' && hostname !== 'www.github.com') {
    return null;
  }

  // Drop trailing slashes; keep empty middle segments so `//` is rejected
  const pathname = urlObj.pathname.replace(/\/+$/, '');
  const parts = pathname.split('/');
  if (parts.length < 3) {
    return null;
  }

  const owner = parts[1];
  const repo = parts[2];

  if (!isValidGitHubIdentity(owner, repo)) {
    return null;
  }

  return {
    owner,
    repo,
    currentUrl: url,
  };
}

function encodeRefForPathnameMatch(ref: string): string[] {
  const raw = ref.trim();
  if (!raw) return [];
  const variants = new Set<string>();
  variants.add(raw);
  variants.add(encodeURIComponent(raw));
  variants.add(
    raw
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/')
  );
  return Array.from(variants);
}

/**
 * Parses a GitHub /blob/ file URL to extract FileContext.
 * Accepts an optional DOM-verified knownRef (e.g. "feature/demo") to disambiguate
 * multi-segment branch names containing '/'.
 */
export function parseGitHubFileUrl(
  url: string = window.location.href,
  knownRef?: string | null
): FileContext | null {
  let urlObj: URL;
  try {
    urlObj = new URL(url);
  } catch {
    return null;
  }

  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
    return null;
  }

  const hostname = urlObj.hostname.toLowerCase();
  if (hostname !== 'github.com' && hostname !== 'www.github.com') {
    return null;
  }

  // pathname: /{owner}/{repo}/blob/{ref}/{filepath...}
  const match = urlObj.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
  if (!match) {
    return null;
  }

  const owner = match[1];
  const repo = match[2];
  const blobRest = match[3];

  if (!isValidGitHubIdentity(owner, repo)) {
    return null;
  }

  let ref = '';
  let filePath = '';

  // Disambiguate multi-segment branch names (e.g. feature/demo) when knownRef is available
  if (knownRef) {
    const candidates = encodeRefForPathnameMatch(knownRef);
    for (const candidate of candidates) {
      if (blobRest.startsWith(`${candidate}/`)) {
        ref = candidate;
        filePath = blobRest.slice(candidate.length + 1);
        break;
      }
    }
  }

  if (!ref) {
    const slashIdx = blobRest.indexOf('/');
    if (slashIdx <= 0 || slashIdx === blobRest.length - 1) {
      return null;
    }
    ref = blobRest.slice(0, slashIdx);
    filePath = blobRest.slice(slashIdx + 1);
  }

  if (!ref || !filePath) {
    return null;
  }

  const query = urlObj.search || null;
  const hash = urlObj.hash || null;

  const fileName = filePath.split('/').pop() || '';
  const lastDotIndex = fileName.lastIndexOf('.');
  const extension = lastDotIndex !== -1 ? fileName.slice(lastDotIndex + 1).toLowerCase() : '';

  return {
    owner,
    repo,
    ref,
    filePath,
    extension,
    query,
    hash,
    currentUrl: url,
  };
}

/**
 * Positive DOM signal guard for GitHub repository pages.
 * Verifies authoritative repository DOM markers and, when octolytics meta is present,
 * ensures it matches the expected {owner}/{repo} to avoid stale Turbo markers.
 */
export function hasGitHubRepoDomSignals(
  doc: Document = document,
  expectedRepo?: Pick<RepositoryContext, 'owner' | 'repo'> | null
): boolean {
  const meta = doc.querySelector<HTMLMetaElement>(
    'meta[name="octolytics-dimension-repository_nwo"]'
  );
  if (meta?.content) {
    if (expectedRepo) {
      return (
        meta.content.trim().toLowerCase() ===
        `${expectedRepo.owner}/${expectedRepo.repo}`.toLowerCase()
      );
    }
    return true;
  }

  return Boolean(
    doc.querySelector('#repository-container-header') ||
      doc.querySelector('ul[data-testid="repo-header-actions"]') ||
      doc.querySelector('ul.pagehead-actions') ||
      doc.querySelector('[data-testid="more-file-actions-button-nav-menu-wide"]') ||
      doc.querySelector('#repos-sticky-header')
  );
}

/**
 * Extracts authoritative branch/ref name from GitHub's embedded React payload or DOM picker.
 * Accurately recovers branch names containing slashes (e.g. "feature/demo").
 */
export function extractBranchNameFromDom(doc: Document = document): string | null {
  // 1. Authoritative GitHub React embedded data payload (supports slashes like feature/demo)
  const embeddedScripts = doc.querySelectorAll<HTMLScriptElement>(
    'script[data-target="react-app.embeddedData"]'
  );
  for (const script of Array.from(embeddedScripts)) {
    const raw = script.textContent?.trim();
    if (!raw || !raw.includes('refInfo')) continue;
    try {
      const parsed = JSON.parse(raw) as {
        payload?: {
          refInfo?: { name?: string };
          codeViewLayoutRoute?: { refInfo?: { name?: string } };
        };
      };
      const name =
        parsed.payload?.refInfo?.name ?? parsed.payload?.codeViewLayoutRoute?.refInfo?.name;
      if (typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 128) {
        return name.trim();
      }
    } catch {
      // Ignore malformed JSON script tags
    }
  }

  // 2. Visible GitHub branch selector DOM fallbacks
  const selectors = [
    '#branch-select-menu summary .css-truncate-target',
    '#branch-select-menu summary span[data-menu-button]',
    'button[data-hotkey="w"] span[data-component="text"]',
    '[data-testid="anchor-button"] span[data-component="text"]',
    'button[aria-label*="branch"] span',
  ];

  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    const text = el?.textContent?.trim();
    if (text && text.length > 0 && text.length <= 128 && !/\s/.test(text)) {
      return text;
    }
  }

  return null;
}
