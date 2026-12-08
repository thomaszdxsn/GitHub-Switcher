import type { ToolEntry } from './config';
import type { CustomToolEntry, FileContext, RepositoryContext } from './types';
import { isSafeHttpUrl } from './urlValidator';

/**
 * Minimal shape accepted by generateToolUrl (supports both built-in and custom tools)
 */
export type UrlTemplateTool = Pick<ToolEntry | CustomToolEntry, 'urlTemplate'>;

/**
 * Encodes a URL segment/path exactly once:
 * - Preserves already valid %XX percent-encoded sequences (prevents %20 -> %2520 or %2F -> %252F)
 * - Encodes stray literal '%' as '%25'
 * - Optionally preserves '/' path separators for multi-segment refs/file paths
 */
export function encodeOnce(value: string, options?: { preserveSlashes?: boolean }): string {
  const preserveSlashes = options?.preserveSlashes ?? false;
  let result = '';

  for (let i = 0; i < value.length; ) {
    const ch = value[i];
    if (ch === '%' && /^[0-9A-Fa-f]{2}$/.test(value.slice(i + 1, i + 3))) {
      result += value.slice(i, i + 3);
      i += 3;
      continue;
    }
    if (preserveSlashes && ch === '/') {
      result += '/';
      i += 1;
      continue;
    }
    // Read full Unicode code point so non-BMP surrogate pairs (e.g. emoji) never split and throw URIError
    const codePoint = value.codePointAt(i);
    if (codePoint === undefined) {
      i += 1;
      continue;
    }
    const step = codePoint > 0xffff ? 2 : 1;
    const grapheme = value.slice(i, i + step);
    result += encodeURIComponent(grapheme);
    i += step;
  }

  return result;
}

function replacePlaceholderContextAware(
  template: string,
  placeholder: string,
  pathValue: string,
  queryValue: string
): string {
  let out = '';
  let idx = 0;
  const queryStart = template.indexOf('?');
  const hashStart = template.indexOf('#');

  while (idx < template.length) {
    const hit = template.indexOf(placeholder, idx);
    if (hit === -1) {
      out += template.slice(idx);
      break;
    }
    out += template.slice(idx, hit);

    // Determine whether this occurrence lies inside query string (before any #)
    const inQuery = queryStart !== -1 && hit > queryStart && (hashStart === -1 || hit < hashStart);
    out += inQuery ? queryValue : pathValue;
    idx = hit + placeholder.length;
  }

  return out;
}

/**
 * Generates a tool URL by replacing placeholders with context values.
 * - Replaces all occurrences of {owner}, {repo}, {ref}, {filepath}
 * - Prevents double-encoding of valid %XX sequences while encoding literal '%'
 * - Merges file query & hash by URL component (preserving template query/fragment priority
 *   and leaving embedded #https://... hash wrappers intact)
 */
export function generateToolUrl(
  tool: UrlTemplateTool,
  context: RepositoryContext | FileContext
): string {
  const template = tool.urlTemplate.trim();
  const hasFilePlaceholders = template.includes('{ref}') || template.includes('{filepath}');
  const isHashWrappedUrl = /#https?:\/\//i.test(template);

  const encodedOwner = encodeOnce(context.owner, { preserveSlashes: false });
  const encodedRepo = encodeOnce(context.repo, { preserveSlashes: false });

  let url = replacePlaceholderContextAware(template, '{owner}', encodedOwner, encodedOwner);
  url = replacePlaceholderContextAware(url, '{repo}', encodedRepo, encodedRepo);

  if ('ref' in context && 'filePath' in context) {
    const pathRef = encodeOnce(context.ref, { preserveSlashes: true });
    const queryRef = encodeOnce(context.ref, { preserveSlashes: false });
    const pathFile = encodeOnce(context.filePath, { preserveSlashes: true });
    const queryFile = encodeOnce(context.filePath, { preserveSlashes: false });

    url = replacePlaceholderContextAware(url, '{ref}', pathRef, queryRef);
    url = replacePlaceholderContextAware(url, '{filepath}', pathFile, queryFile);

    // Merge query & hash by WHATWG URL components only for file-aware templates
    if (hasFilePlaceholders && (context.query || context.hash)) {
      try {
        const parsed = new URL(url);

        // Preserve embedded hash-wrapped URLs (e.g. gitpod.io/#https://github.com/...)
        if (!isHashWrappedUrl) {
          if (context.query) {
            const incoming = new URLSearchParams(
              context.query.startsWith('?') ? context.query.slice(1) : context.query
            );
            const existingKeys = new Set(Array.from(parsed.searchParams.keys()));
            for (const [k, v] of incoming.entries()) {
              if (!existingKeys.has(k)) {
                parsed.searchParams.append(k, v);
              }
            }
          }

          if (context.hash && !parsed.hash) {
            parsed.hash = context.hash;
          }

          return parsed.href;
        }
      } catch {
        // Fallback when custom URL isn't yet parseable (unit test edge cases)
      }
    }
  }

  return url;
}

/**
 * Generates a tool URL and enforces strict http/https safety before returning.
 * Returns null if the template or resolved URL is unsafe.
 */
export function generateSafeToolUrl(
  tool: UrlTemplateTool,
  context: RepositoryContext | FileContext
): string | null {
  const url = generateToolUrl(tool, context);
  if (!isSafeHttpUrl(url)) {
    return null;
  }
  try {
    return new URL(url).href;
  } catch {
    return null;
  }
}
