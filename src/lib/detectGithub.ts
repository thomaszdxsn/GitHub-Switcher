import type { FileContext, GitHubDetectionResult, RepositoryContext } from './types';

/**
 * Reserved GitHub namespaces that are not repository owners
 * These paths look like /{owner}/{repo} but are actually GitHub product pages
 * 这些路径看起来像 /{owner}/{repo} 但实际上是 GitHub 产品页面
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

  // 2025–2026 GitHub product paths (≥2 segments)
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
 * Checks if the hostname matches github.com or its subdomains
 *
 * @returns Detection result with URL details
 *
 * @example
 * const result = isGitHubPage();
 * if (result.isGitHub) {
 *   console.log('On GitHub:', result.pathname);
 * }
 */
export function isGitHubPage(): GitHubDetectionResult {
  const hostname = window.location.hostname;
  const pathname = window.location.pathname;

  // Check if hostname is github.com or a subdomain of github.com
  const isGitHub = hostname === 'github.com' || hostname.endsWith('.github.com');

  return {
    isGitHub,
    hostname,
    pathname,
  };
}

/**
 * Parses GitHub URL to extract repository context
 * Supports repository URLs and sub-paths (files, PRs, issues, etc.)
 *
 * @param url - GitHub URL to parse (defaults to current page URL)
 * @returns Repository context if valid repo URL, null otherwise
 *
 * @example
 * parseGitHubUrl('https://github.com/microsoft/vscode');
 * // { owner: 'microsoft', repo: 'vscode', currentUrl: '...' }
 *
 * parseGitHubUrl('https://github.com/microsoft/vscode/blob/main/README.md');
 * // { owner: 'microsoft', repo: 'vscode', currentUrl: '...' }
 *
 * parseGitHubUrl('https://github.com/explore');
 * // null (not a repo URL)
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
  // pathname `/owner/repo` → ['', 'owner', 'repo']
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

/**
 * 解析 GitHub 文件 URL，提取文件上下文信息
 * Parses GitHub file URL to extract file context
 * 仅匹配 blob 路径（文件页面），不匹配 tree（目录）或其他页面类型
 * Only matches blob paths (file pages), not tree (directories) or other page types
 *
 * @param url - GitHub file URL to parse (defaults to current page URL)
 * @returns File context if valid file URL, null otherwise
 *
 * @example
 * parseGitHubFileUrl('https://github.com/owner/repo/blob/main/README.md');
 * // { owner: 'owner', repo: 'repo', ref: 'main', filePath: 'README.md', extension: 'md', ... }
 *
 * parseGitHubFileUrl('https://github.com/owner/repo/tree/main/src');
 * // null (目录页面，非文件)
 *
 * parseGitHubFileUrl('https://github.com/owner/repo');
 * // null (仓库主页，非文件)
 */
export function parseGitHubFileUrl(url: string = window.location.href): FileContext | null {
  // 匹配模式: https://github.com/{owner}/{repo}/blob/{ref}/{filepath}
  // Pattern matches file pages only (blob, not tree)
  const pattern = /^https?:\/\/(www\.)?github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/;
  const match = url.match(pattern);

  if (!match) {
    return null;
  }

  const owner = match[2];
  const repo = match[3];
  const ref = match[4];
  let filePath = match[5];

  if (!isValidGitHubIdentity(owner, repo)) {
    return null;
  }
  // 提取查询参数和哈希片段 Extract query and hash
  const urlObj = new URL(url);
  const query = urlObj.search || null;
  const hash = urlObj.hash || null;

  // 从 filePath 中移除查询参数和哈希 Remove query and hash from filePath
  filePath = filePath.split('?')[0].split('#')[0];

  // 提取扩展名（最后一个点号之后的部分，转为小写）
  // Extract extension (part after last dot, lowercase)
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
 * Verifies at least one authoritative GitHub repository DOM marker exists
 * before injecting UI, preventing false mounts on future marketing /a/b pages.
 */
export function hasGitHubRepoDomSignals(doc: Document = document): boolean {
  return Boolean(
    doc.querySelector('meta[name="octolytics-dimension-repository_nwo"]') ||
      doc.querySelector('#repository-container-header') ||
      doc.querySelector('ul.pagehead-actions')
  );
}

/**
 * Best-effort extraction of the active branch/ref name from GitHub repository DOM
 * (e.g., "main", "canary") for contextual display in the Popover header.
 */
export function extractBranchNameFromDom(doc: Document = document): string | null {
  const selectors = [
    '#branch-select-menu summary .css-truncate-target',
    '#branch-select-menu summary span[data-menu-button]',
    'button[data-hotkey="w"] span[data-component="text"]',
    'button[aria-label*="branch"] span',
    '[data-testid="anchor-button"] span[data-component="text"]',
  ];

  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    const text = el?.textContent?.trim();
    if (text && text.length > 0 && text.length <= 64 && !/\s/.test(text)) {
      return text;
    }
  }

  return null;
}
