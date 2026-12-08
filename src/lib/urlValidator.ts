/**
 * Custom URL template security validator and live preview resolver.
 * Strictly enforces http:// or https:// protocols and whitelisted placeholders.
 */

import type { FileContext } from './types';

/**
 * Whitelisted template placeholders
 */
export const ALLOWED_PLACEHOLDERS = ['owner', 'repo', 'ref', 'filepath'] as const;
export type AllowedPlaceholder = (typeof ALLOWED_PLACEHOLDERS)[number];

const ALLOWED_PLACEHOLDER_SET = new Set<string>(ALLOWED_PLACEHOLDERS);

/**
 * Sample context used for live URL preview in Options and Quick-Add
 */
export const PREVIEW_FILE_CONTEXT: FileContext = {
  owner: 'vercel',
  repo: 'next.js',
  ref: 'canary',
  filePath: 'examples/ai-chat/notebook.ipynb',
  extension: 'ipynb',
  query: null,
  hash: null,
  currentUrl: 'https://github.com/vercel/next.js/blob/canary/examples/ai-chat/notebook.ipynb',
};

/**
 * Validation result for a custom URL template
 */
export interface TemplateValidationResult {
  valid: boolean;
  error: string | null;
  warning: string | null;
  previewUrl: string | null;
  usesFilePlaceholders: boolean;
  placeholders: AllowedPlaceholder[];
}

/**
 * Checks whether a resolved URL string uses an allowed safe protocol (http: or https:)
 */
export function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      Boolean(parsed.hostname) &&
      !parsed.hostname.includes('{') &&
      !parsed.hostname.includes('}')
    );
  } catch {
    return false;
  }
}

/**
 * Parses and normalizes comma-separated file extension input (e.g. ".ipynb, MD" -> ["ipynb", "md"])
 */
export function normalizeExtensions(input: string | string[] | undefined): string[] {
  if (!input) return [];
  const rawList = Array.isArray(input) ? input : input.split(/[,\s]+/);
  const normalized: string[] = [];
  const seen = new Set<string>();

  for (const item of rawList) {
    const clean = item.trim().replace(/^\.+/, '').toLowerCase();
    if (!clean) continue;
    if (!/^[a-z0-9][a-z0-9._+-]*$/i.test(clean)) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      normalized.push(clean);
    }
  }

  return normalized;
}

/**
 * Validates a custom tool URL template against strict security & placeholder rules.
 */
export function validateCustomUrlTemplate(
  rawTemplate: string,
  options?: { requiresFilePath?: boolean; fileExtensions?: string[] }
): TemplateValidationResult {
  const template = rawTemplate.trim();

  if (!template) {
    return {
      valid: false,
      error: 'URL template is required.',
      warning: null,
      previewUrl: null,
      usesFilePlaceholders: false,
      placeholders: [],
    };
  }

  // Explicitly reject protocol-relative URLs and non-http(s) schemes (XSS / SSRF / local file guard)
  if (template.startsWith('//')) {
    return {
      valid: false,
      error: 'Protocol-relative URLs ("//") are not allowed. Start with https:// or http://.',
      warning: null,
      previewUrl: null,
      usesFilePlaceholders: false,
      placeholders: [],
    };
  }

  if (!/^https?:\/\//i.test(template)) {
    return {
      valid: false,
      error: 'URL template must start with https:// or http://.',
      warning: null,
      previewUrl: null,
      usesFilePlaceholders: false,
      placeholders: [],
    };
  }

  // Scan braces strictly for unclosed, stray, empty, or unknown placeholders
  const foundPlaceholders: AllowedPlaceholder[] = [];
  const seenPlaceholders = new Set<string>();
  let index = 0;

  while (index < template.length) {
    const ch = template[index];

    if (ch === '}') {
      return {
        valid: false,
        error: 'Unexpected closing brace "}" in URL template.',
        warning: null,
        previewUrl: null,
        usesFilePlaceholders: false,
        placeholders: [],
      };
    }

    if (ch === '{') {
      const closeIndex = template.indexOf('}', index + 1);
      if (closeIndex === -1) {
        return {
          valid: false,
          error: 'Unclosed placeholder "{" in URL template.',
          warning: null,
          previewUrl: null,
          usesFilePlaceholders: false,
          placeholders: [],
        };
      }

      const token = template.slice(index + 1, closeIndex);
      if (!token || token.includes('{')) {
        return {
          valid: false,
          error: 'Invalid or nested placeholder syntax in URL template.',
          warning: null,
          previewUrl: null,
          usesFilePlaceholders: false,
          placeholders: [],
        };
      }

      if (!ALLOWED_PLACEHOLDER_SET.has(token)) {
        return {
          valid: false,
          error: `Unknown placeholder "{${token}}". Allowed: {owner}, {repo}, {ref}, {filepath}.`,
          warning: null,
          previewUrl: null,
          usesFilePlaceholders: false,
          placeholders: [],
        };
      }

      if (!seenPlaceholders.has(token)) {
        seenPlaceholders.add(token);
        foundPlaceholders.push(token as AllowedPlaceholder);
      }

      index = closeIndex + 1;
      continue;
    }

    index += 1;
  }

  // Resolve sample URL to verify structural URL validity
  const previewUrl = template
    .split('{owner}')
    .join(encodeURIComponent(PREVIEW_FILE_CONTEXT.owner))
    .split('{repo}')
    .join(encodeURIComponent(PREVIEW_FILE_CONTEXT.repo))
    .split('{ref}')
    .join(encodeURIComponent(PREVIEW_FILE_CONTEXT.ref))
    .split('{filepath}')
    .join(PREVIEW_FILE_CONTEXT.filePath);

  if (!isSafeHttpUrl(previewUrl)) {
    return {
      valid: false,
      error: 'URL template does not resolve to a valid https:// or http:// URL.',
      warning: null,
      previewUrl: null,
      usesFilePlaceholders: false,
      placeholders: foundPlaceholders,
    };
  }

  const usesFilePlaceholders = seenPlaceholders.has('ref') || seenPlaceholders.has('filepath');

  let warning: string | null = null;
  const hasFileRestriction =
    Boolean(options?.requiresFilePath) || Boolean(options?.fileExtensions?.length);

  if (usesFilePlaceholders && options && !hasFileRestriction) {
    warning =
      'Template uses {ref} or {filepath}. Recommend switching activation to "File pages only" so it unlocks cleanly on /blob/ pages.';
  }

  return {
    valid: true,
    error: null,
    warning,
    previewUrl,
    usesFilePlaceholders,
    placeholders: foundPlaceholders,
  };
}
