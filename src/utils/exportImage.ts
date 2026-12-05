import { toPng } from 'html-to-image';

let cachedFontEmbedCss: string | null = null;

async function fetchAsDataUrl(url: string, timeoutMs = 2500): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { mode: 'cors', signal: controller.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Safely collects accessible @font-face rules (Latin subset only) and inlines
 * their font binaries as data URLs. Completely bypasses html-to-image's
 * internal getCSSRules() which logs SecurityError on cross-origin stylesheets.
 */
async function getSafeFontEmbedCss(): Promise<string> {
  if (cachedFontEmbedCss !== null) {
    return cachedFontEmbedCss;
  }

  const fontFaceRules: { cssText: string; baseUrl: string | null }[] = [];

  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      // Silently skip cross-origin stylesheets whose cssRules cannot be read
      continue;
    }
    if (!rules) continue;

    for (const rule of Array.from(rules)) {
      if (rule.type === CSSRule.FONT_FACE_RULE) {
        const fontRule = rule as CSSFontFaceRule;
        const unicodeRange = fontRule.style.getPropertyValue('unicode-range');
        // Keep rules without unicode-range or covering basic ASCII/Latin (U+0000-00FF)
        if (unicodeRange && !/U\+0{0,4}00/i.test(unicodeRange)) {
          continue;
        }
        fontFaceRules.push({
          cssText: fontRule.cssText,
          baseUrl: sheet.href || window.location.href,
        });
      }
    }
  }

  if (!fontFaceRules.length) {
    cachedFontEmbedCss = '';
    return '';
  }

  const urlRegex = /url\(["']?([^"')]+)["']?\)/g;
  const resolvedRules = await Promise.all(
    fontFaceRules.map(async ({ cssText, baseUrl }) => {
      const matches = Array.from(cssText.matchAll(urlRegex));
      if (!matches.length) return cssText;

      let inlined = cssText;
      for (const match of matches) {
        const fullMatch = match[0];
        const rawUrl = match[1];
        if (!rawUrl || rawUrl.startsWith('data:')) continue;
        let resolvedUrl = rawUrl;
        try {
          resolvedUrl = new URL(rawUrl, baseUrl || window.location.href).href;
        } catch {
          continue;
        }
        const dataUrl = await fetchAsDataUrl(resolvedUrl);
        if (dataUrl) {
          inlined = inlined.replace(fullMatch, `url("${dataUrl}")`);
        } else {
          // Avoid leaving unresolvable remote URLs inside SVG foreignObject
          return '';
        }
      }
      return inlined;
    })
  );

  cachedFontEmbedCss = resolvedRules.filter(Boolean).join('\n');
  return cachedFontEmbedCss;
}

/**
 * Exports a DOM container (including ECharts canvases and Tailwind v4 styles)
 * as a crisp 2x PNG image and triggers browser download.
 */
export async function exportElementAsPng(
  element: HTMLElement,
  fileName: string
): Promise<void> {
  // Wait a frame so any chart animations / hover states settle cleanly
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

  const fontEmbedCSS = await getSafeFontEmbedCss();

  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: '#F8FAFC',
    cacheBust: true,
    fontEmbedCSS,
    filter: (node) => {
      if (node instanceof HTMLElement && node.dataset.exportIgnore === 'true') {
        return false;
      }
      return true;
    },
  });

  const link = document.createElement('a');
  link.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
  link.href = dataUrl;
  link.click();
}
