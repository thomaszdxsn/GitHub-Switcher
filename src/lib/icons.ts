/**
 * Pure vector SVG icons extracted 1:1 from Direction A (GitHub Primer Seamless) Sketch symbols.
 * Zero blurry bitmap dependencies, crisp down to 16px in both Light and Dark themes.
 */

import type { BuiltinToolId, ResolvedTheme } from './types';

/**
 * Prism Portal brand emblem (128x128 viewBox)
 */
export function getBrandIconSvg(size = 16, className = ''): string {
  const cls = className ? ` class="${className}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="${size}" height="${size}" fill="none" aria-hidden="true"${cls}><rect x="2" y="2" width="124" height="124" rx="28" fill="#0D1420" stroke="#2A3B55" stroke-width="3"/><rect x="10" y="10" width="108" height="108" rx="22" fill="#162235"/><path d="M10 74L118 38V96C118 108 108 118 96 118H32C20 118 10 108 10 96V74Z" fill="#0D1420"/><rect x="29" y="34" width="10" height="60" rx="5" fill="#F0F6FC"/><circle cx="34" cy="34" r="11" fill="#F0F6FC"/><circle cx="34" cy="34" r="5" fill="#0D1420"/><circle cx="34" cy="94" r="11" fill="#F0F6FC"/><circle cx="34" cy="94" r="5" fill="#0D1420"/><path d="M51 28H72L104 64H82L51 28Z" fill="#2F81F7"/><path d="M62 28H72L104 64H94L62 28Z" fill="#58A6FF"/><path d="M51 100H72L104 64H82L51 100Z" fill="#3FB950"/><path d="M77 64L91 50L105 64L91 78L77 64Z" fill="#FFFFFF"/><circle cx="91" cy="64" r="5" fill="#2F81F7"/></svg>`;
}

/**
 * Full-color 20x20 pure vector inner markup for all 9 built-in tools + custom tool
 */
const TOOL_ICON_INNER: Record<BuiltinToolId | 'custom', string> = {
  'github-dev':
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#1F2328"/><path d="M13.5 4L16 5.4V14.6L13.5 16L7.5 11.4L5.2 13.2L4 12.2L6.5 10L4 7.8L5.2 6.8L7.5 8.6L13.5 4Z" fill="#007ACC"/><path d="M13.5 6.8L9.5 10L13.5 13.2V6.8Z" fill="#FFFFFF"/>',
  codesandbox:
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#151515"/><rect x="4.5" y="4.5" width="11" height="11" rx="1.5" fill="none" stroke="#DCFF50" stroke-width="2"/><rect x="7.8" y="7.8" width="4.4" height="4.4" fill="#DCFF50"/>',
  stackblitz:
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#1389FD"/><path d="M11.2 3.5L5.5 11H9.6L8.6 16.5L14.5 9H10.4L11.2 3.5Z" fill="#FFFFFF"/>',
  deepwiki:
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#6366F1"/><path d="M4 6C6 5.2 8.2 5.5 9.5 6.8V14.5C8 13.5 6 13.2 4 14V6Z" fill="#FFFFFF"/><path d="M16 6C14 5.2 11.8 5.5 10.5 6.8V14.5C12 13.5 14 13.2 16 14V6Z" fill="#C7D2FE"/><circle cx="10" cy="4.8" r="1.4" fill="#FFFFFF"/>',
  codewiki:
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#1A73E8"/><path d="M7.8 6.5L4.5 10L7.8 13.5" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.2 6.5L15.5 10L12.2 13.5" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="7.5" r="1.5" fill="#FBBC04"/><circle cx="10" cy="12.5" r="1.5" fill="#34A853"/>',
  gitdiagram:
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#0EA5E9"/><path d="M10 7.5V10H6.5V12.5" fill="none" stroke="#BAE6FD" stroke-width="1.8"/><path d="M10 10H13.5V12.5" fill="none" stroke="#BAE6FD" stroke-width="1.8"/><rect x="7.5" y="4" width="5" height="3.5" rx="1" fill="#FFFFFF"/><rect x="4" y="12.5" width="5" height="3.5" rx="1" fill="#FFFFFF"/><rect x="11" y="12.5" width="5" height="3.5" rx="1" fill="#FFFFFF"/>',
  gitingest:
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#F59E0B"/><rect x="4.5" y="4.5" width="11" height="2.4" rx="1.2" fill="#FFFFFF"/><rect x="6" y="8.8" width="8" height="2.4" rx="1.2" fill="#FFFFFF"/><path d="M7.5 13H12.5L10 16.2L7.5 13Z" fill="#92400E"/>',
  nbviewer:
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#F37626"/><ellipse cx="10" cy="10" rx="6" ry="3.2" fill="none" stroke="#FFFFFF" stroke-width="1.8"/><circle cx="10" cy="5.2" r="1.4" fill="#FFFFFF"/><circle cx="14.5" cy="14" r="1.4" fill="#FFFFFF"/><circle cx="5.8" cy="14.2" r="1.2" fill="#FFFFFF"/>',
  githistory:
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#8B5CF6"/><path d="M6.5 4.5V15.5" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/><circle cx="6.5" cy="6.2" r="2" fill="#FFFFFF"/><circle cx="6.5" cy="13.8" r="2" fill="#FFFFFF"/><path d="M10.5 6.8C13 6.8 14.5 8.2 14.5 10C14.5 11.8 13 13.2 10.8 13.2" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/><path d="M11.6 11.4L9.8 13.2L11.8 14.8" fill="none" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  custom:
    '<rect x="0" y="0" width="20" height="20" rx="5" fill="#0D9488"/><path d="M10 4.2L15.2 10L10 15.8L4.8 10L10 4.2Z" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.2" fill="#99F6E4"/>',
};

/**
 * Monochrome disabled variants for Light and Dark themes (exact A01 Swatch tokens)
 */
function getDisabledToolInner(
  toolKey: 'nbviewer' | 'githistory' | 'custom',
  theme: ResolvedTheme
): string {
  const bg = theme === 'dark' ? '#30363D' : '#EAEEF2';
  const fg = theme === 'dark' ? '#8B949E' : '#8C959F';

  if (toolKey === 'nbviewer') {
    return `<rect x="0" y="0" width="20" height="20" rx="5" fill="${bg}"/><ellipse cx="10" cy="10" rx="6" ry="3.2" fill="none" stroke="${fg}" stroke-width="1.8"/><circle cx="10" cy="5.2" r="1.4" fill="${fg}"/><circle cx="14.5" cy="14" r="1.4" fill="${fg}"/><circle cx="5.8" cy="14.2" r="1.2" fill="${fg}"/>`;
  }

  if (toolKey === 'githistory') {
    return `<rect x="0" y="0" width="20" height="20" rx="5" fill="${bg}"/><path d="M6.5 4.5V15.5" fill="none" stroke="${fg}" stroke-width="1.8" stroke-linecap="round"/><circle cx="6.5" cy="6.2" r="2" fill="${fg}"/><circle cx="6.5" cy="13.8" r="2" fill="${fg}"/><path d="M10.5 6.8C13 6.8 14.5 8.2 14.5 10C14.5 11.8 13 13.2 10.8 13.2" fill="none" stroke="${fg}" stroke-width="1.8" stroke-linecap="round"/><path d="M11.6 11.4L9.8 13.2L11.8 14.8" fill="none" stroke="${fg}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  return `<rect x="0" y="0" width="20" height="20" rx="5" fill="${bg}"/><path d="M10 4.2L15.2 10L10 15.8L4.8 10L10 4.2Z" fill="none" stroke="${fg}" stroke-width="1.8" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.2" fill="${fg}"/>`;
}

/**
 * Returns a pure vector 20x20 SVG string for a built-in or custom tool
 */
export function getToolIconSvg(
  toolId: string,
  options?: { disabled?: boolean; theme?: ResolvedTheme; size?: number }
): string {
  const size = options?.size ?? 20;
  const theme = options?.theme ?? 'dark';
  const disabled = options?.disabled ?? false;

  let inner: string;
  if (disabled) {
    if (toolId === 'nbviewer') {
      inner = getDisabledToolInner('nbviewer', theme);
    } else if (toolId === 'githistory') {
      inner = getDisabledToolInner('githistory', theme);
    } else {
      inner = getDisabledToolInner('custom', theme);
    }
  } else if (toolId in TOOL_ICON_INNER) {
    inner = TOOL_ICON_INNER[toolId as BuiltinToolId | 'custom'];
  } else {
    inner = TOOL_ICON_INNER.custom;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="${size}" height="${size}" fill="none" aria-hidden="true">${inner}</svg>`;
}

/**
 * Encodes an SVG string as a UTF-8 data URI for contexts requiring <img src>
 */
export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Backwards-compatible map of built-in tool names to SVG data URIs
 */
export const TOOL_ICONS: Record<string, string> = {
  'GitHub.dev': svgToDataUri(getToolIconSvg('github-dev')),
  DeepWiki: svgToDataUri(getToolIconSvg('deepwiki')),
  CodeWiki: svgToDataUri(getToolIconSvg('codewiki')),
  CodeSandbox: svgToDataUri(getToolIconSvg('codesandbox')),
  StackBlitz: svgToDataUri(getToolIconSvg('stackblitz')),
  nbviewer: svgToDataUri(getToolIconSvg('nbviewer')),
  gitdiagram: svgToDataUri(getToolIconSvg('gitdiagram')),
  gitingest: svgToDataUri(getToolIconSvg('gitingest')),
  githistory: svgToDataUri(getToolIconSvg('githistory')),
};

/**
 * Compact Primer-style UI icons
 */
export const UI_ICONS = {
  gear: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 0a8.2 8.2 0 0 1 .701.031C9.444.095 9.99.645 10.16 1.29l.288 1.107c.018.066.079.158.212.224.231.114.454.243.668.386.123.082.233.09.299.071l1.103-.303c.644-.176 1.392.021 1.82.63.27.385.506.792.704 1.218.315.675.111 1.422-.364 1.891l-.814.806c-.049.048-.098.147-.088.294.016.257.016.515 0 .772-.01.147.038.246.088.294l.814.806c.475.469.679 1.216.364 1.891a7.977 7.977 0 0 1-.704 1.217c-.428.61-1.176.807-1.82.63l-1.102-.302c-.067-.019-.177-.011-.3.071a5.909 5.909 0 0 1-.668.386c-.133.066-.194.158-.211.224l-.29 1.106c-.168.646-.715 1.196-1.458 1.26a8.006 8.006 0 0 1-1.402 0c-.743-.064-1.289-.614-1.458-1.26l-.289-1.106c-.018-.066-.079-.158-.212-.224a5.738 5.738 0 0 1-.668-.386c-.123-.082-.233-.09-.299-.071l-1.103.303c-.644.176-1.392-.021-1.82-.63a8.12 8.12 0 0 1-.704-1.218c-.315-.675-.111-1.422.363-1.891l.815-.806c.05-.048.098-.147.088-.294a6.214 6.214 0 0 1 0-.772c.01-.147-.038-.246-.088-.294l-.815-.806C.635 6.045.431 5.298.746 4.623a7.92 7.92 0 0 1 .704-1.217c.428-.61 1.176-.807 1.82-.63l1.102.302c.067.019.177.011.3-.071.214-.143.437-.272.668-.386.133-.066.194-.158.211-.224l.29-1.106C6.009.645 6.556.095 7.299.03 7.53.01 7.764 0 8 0Zm-.571 1.525c-.036.003-.108.036-.137.146l-.289 1.105c-.147.561-.549.967-.998 1.189-.173.086-.34.183-.5.29-.417.278-.97.423-1.529.27l-1.103-.303c-.109-.03-.175.016-.195.045-.22.312-.412.644-.573.99-.014.031-.021.11.059.19l.815.806c.411.406.562.957.53 1.456a4.709 4.709 0 0 0 0 .582c.032.499-.119 1.05-.53 1.456l-.815.806c-.081.08-.073.159-.059.19.162.346.353.677.573.989.02.03.085.076.195.046l1.102-.303c.56-.153 1.113-.008 1.53.27.161.107.328.204.501.29.447.222.85.629.997 1.189l.289 1.105c.029.109.101.143.137.146a6.6 6.6 0 0 0 1.142 0c.036-.003.108-.036.137-.146l.289-1.105c.147-.561.549-.967.998-1.189.173-.086.34-.183.5-.29.417-.278.97-.423 1.529-.27l1.103.303c.109.029.175-.016.195-.045.22-.313.411-.644.573-.99.014-.031.021-.11-.059-.19l-.815-.806c-.411-.406-.562-.957-.53-1.456a4.709 4.709 0 0 0 0-.582c-.032-.499.119-1.05.53-1.456l.815-.806c.081-.08.073-.159.059-.19a6.464 6.464 0 0 0-.573-.989c-.02-.03-.085-.076-.195-.046l-1.102.303c-.56.153-1.113.008-1.53-.27a4.44 4.44 0 0 0-.501-.29c-.447-.222-.85-.629-.997-1.189l-.289-1.105c-.029-.11-.101-.143-.137-.146a6.6 6.6 0 0 0-1.142 0ZM11 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9.5 8a1.5 1.5 0 1 0-3.001.001A1.5 1.5 0 0 0 9.5 8Z"/></svg>',
  caretDown:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="10" height="10" fill="currentColor" aria-hidden="true"><path d="M3.2 4.5h5.6L6 8.1 3.2 4.5Z"/></svg>',
  arrowUpRight:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5L8.5 3.5M4 3.5h4.5V8"/></svg>',
  pin: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M4.456.734a1.75 1.75 0 0 1 2.826.504l.613 1.327a3.08 3.08 0 0 0 2.084 1.707l2.454.584c1.332.317 1.8 1.972.832 2.94L11.06 10l3.72 3.72a.75.75 0 1 1-1.06 1.06L10 11.06l-2.204 2.205c-.968.968-2.623.5-2.94-.832l-.584-2.454a3.08 3.08 0 0 0-1.707-2.084l-1.327-.613a1.75 1.75 0 0 1-.504-2.826Z"/></svg>',
} as const;
