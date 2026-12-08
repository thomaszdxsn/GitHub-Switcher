import type { ToolEntry } from './config';
import type { CustomToolEntry, FileContext, RepositoryContext } from './types';
import { isSafeHttpUrl } from './urlValidator';

/**
 * Minimal shape accepted by generateToolUrl (supports both built-in and custom tools)
 */
export type UrlTemplateTool = Pick<ToolEntry | CustomToolEntry, 'urlTemplate'>;

function replaceAllLiteral(source: string, token: string, replacement: string): string {
  return source.split(token).join(replacement);
}

/**
 * Generates a safe tool URL by replacing placeholders with context values.
 * Supports {owner}, {repo}, {ref}, {filepath} placeholders (all occurrences),
 * prevents double encoding on filePath, and preserves query/hash for file-aware templates.
 */
export function generateToolUrl(
  tool: UrlTemplateTool,
  context: RepositoryContext | FileContext
): string {
  const template = tool.urlTemplate.trim();
  const hasFilePlaceholders = template.includes('{ref}') || template.includes('{filepath}');

  let url = replaceAllLiteral(template, '{owner}', encodeURIComponent(context.owner));
  url = replaceAllLiteral(url, '{repo}', encodeURIComponent(context.repo));

  if ('ref' in context && 'filePath' in context) {
    url = replaceAllLiteral(url, '{ref}', encodeURIComponent(context.ref));
    // filePath is already URL-encoded from pathname; avoid double encoding
    url = replaceAllLiteral(url, '{filepath}', context.filePath);

    // Append query & hash only for templates referencing file path/ref
    if (hasFilePlaceholders) {
      if (context.query) {
        url += context.query;
      }
      if (context.hash) {
        url += context.hash;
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
  return isSafeHttpUrl(url) ? url : null;
}
