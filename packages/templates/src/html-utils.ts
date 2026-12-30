import { normalizeUzbekApostrophes } from "@nodircuts/core";
import {
  FORMAT_DIMENSIONS,
  type BrandKit,
  type Caption,
  type FormatSpec,
  type Layer,
  type Project,
  type TemplateSpec,
} from "@nodircuts/schema";
import type { TemplateBuildOptions } from "./types.js";

const FONT_WEIGHTS = [400, 500, 600, 700, 800, 900] as const;

/**
 * Strict HTML escaping for untrusted script, SRT, layer, and metadata strings (E13).
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/`/g, "&#96;");
}

/**
 * Sanitize CSS hex or rgba() color strings against injection.
 */
export function sanitizeCssColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

/**
 * Normalize Uzbek apostrophes according to BrandKit.apostropheStyle (default "typographic": U+02BB / U+02BC).
 */
export function formatBrandText(text: string, brandKit: BrandKit): string {
  return normalizeUzbekApostrophes(text, brandKit.apostropheStyle ?? "typographic");
}

/**
 * Resolve asset paths safely: only relative local paths (./...) or mapped assets are allowed.
 * Rejects external HTTP(S), javascript:, and path-traversal attempts.
 */
export function sanitizeAssetUrl(
  rawPath: string | undefined,
  assetMap?: Record<string, string>,
): string | null {
  if (!rawPath) return null;
  const mapped = assetMap?.[rawPath] ?? rawPath;
  const trimmed = mapped.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("http://") ||
    lower.startsWith("https://") ||
    lower.startsWith("//") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:")
  ) {
    return null;
  }
  if (lower.startsWith("data:")) {
    if (/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
      return trimmed;
    }
    return null;
  }
  if (trimmed.includes("..")) {
    return null;
  }
  return trimmed.startsWith("./") ? trimmed : `./${trimmed.replace(/^\/+/, "")}`;
}

export function resolveDimensions(
  project: Project,
  template: Pick<TemplateSpec, "supportedFormats">,
  formatOverride?: FormatSpec,
): { format: FormatSpec; width: number; height: number } {
  const candidate = formatOverride ?? project.format;
  const format = template.supportedFormats.includes(candidate)
    ? candidate
    : template.supportedFormats[0]!;
  const dims = FORMAT_DIMENSIONS[format];
  return { format, width: dims.width, height: dims.height };
}

export function clampFinite(value: number, fallback: number, min = -10000, max = 10000): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function buildLocalFontFacesCss(fontBaseUrl = "./fonts"): string {
  const safeBase = fontBaseUrl.replace(/\/+$/, "").replace(/[^a-zA-Z0-9._:/-]/g, "");
  const rules: string[] = [];
  for (const style of ["normal", "italic"] as const) {
    for (const weight of FONT_WEIGHTS) {
      rules.push(`@font-face {
  font-family: 'Schibsted Grotesk';
  font-style: ${style};
  font-weight: ${weight};
  font-display: block;
  src: url('${safeBase}/schibsted-grotesk-latin-${weight}-${style}.woff2') format('woff2');
}`);
    }
  }
  return rules.join("\n");
}

export function findLayer(
  layers: readonly Layer[],
  predicate: (layer: Layer) => boolean,
): Layer | undefined {
  return layers.find(predicate);
}

export function findLayerBySlotOrType(
  layers: readonly Layer[],
  slotId: string,
  fallbackType: Layer["type"],
): Layer | undefined {
  return (
    layers.find((l) => l.id === slotId || l.style?.slotId === slotId) ??
    layers.find((l) => l.type === fallbackType)
  );
}

export function buildNamunaBadgeHtml(
  project: Project,
  brandKit: BrandKit,
  options: { leftPx: number; topPx: number; formatLabel: string; start?: number; duration?: number },
): string {
  const cardBg = sanitizeCssColor(brandKit.colors.card, "#151517");
  const line = sanitizeCssColor(brandKit.colors.line, "#2b2b2e");
  const text = sanitizeCssColor(brandKit.colors.text, "#f7f7f5");
  const quiet = sanitizeCssColor(brandKit.colors.quiet, "#a6a6a2");
  const accent = sanitizeCssColor(brandKit.colors.accent, "#d1fe17");

  const startAttr = options.start !== undefined ? ` data-start="${options.start}"` : "";
  const durAttr = options.duration !== undefined ? ` data-duration="${options.duration}"` : "";
  const samplePill = project.isSample
    ? `<span style="display:inline-flex;align-items:center;padding:2px 8px;border-radius:6px;background:${accent};color:#030304;font-weight:800;font-size:16px;letter-spacing:0.04em;">NAMUNA</span>`
    : "";

  return `<div class="nc-meta-chip" data-track-index="4"${startAttr}${durAttr} style="position:absolute;left:${options.leftPx}px;top:${options.topPx}px;height:44px;padding:0 14px;display:inline-flex;align-items:center;gap:10px;background:${cardBg};border:1px solid ${line};border-radius:8px;font-size:18px;font-weight:600;color:${quiet};font-variant-numeric:tabular-nums;z-index:20;">
  ${samplePill}
  <strong style="color:${text};font-weight:700;">${escapeHtml(formatBrandText(brandKit.name, brandKit))}</strong>
  <span>${escapeHtml(options.formatLabel)}</span>
</div>`;
}

export function buildLogoBadgeHtml(
  brandKit: BrandKit,
  layers: readonly Layer[],
  options: { rightPx: number; topPx: number; assetMap?: Record<string, string>; duration: number },
): string {
  const logoLayer = findLayerBySlotOrType(layers, "logo", "logo");
  const logoText = logoLayer?.text
    ? formatBrandText(logoLayer.text, brandKit)
    : undefined;
  const assetUrl = sanitizeAssetUrl(logoLayer?.assetPath ?? brandKit.logo?.assetPath, options.assetMap);

  if (!assetUrl && !logoText) return "";

  const cardBg = sanitizeCssColor(brandKit.colors.card, "#151517");
  const line = sanitizeCssColor(brandKit.colors.line, "#2b2b2e");
  const text = sanitizeCssColor(brandKit.colors.text, "#f7f7f5");

  return `<div class="nc-logo-badge" data-start="0" data-duration="${options.duration}" data-track-index="4" style="position:absolute;right:${options.rightPx}px;top:${options.topPx}px;height:44px;padding:0 14px;display:inline-flex;align-items:center;gap:8px;background:${cardBg};border:1px solid ${line};border-radius:8px;color:${text};font-size:18px;font-weight:700;z-index:20;">
  ${assetUrl ? `<img src="${escapeHtml(assetUrl)}" alt="Logo" style="height:24px;width:auto;display:block;border-radius:4px;" />` : ""}
  ${logoText ? `<span>${escapeHtml(logoText)}</span>` : ""}
</div>`;
}

function renderCaptionWordsHtml(caption: Caption, brandKit: BrandKit, highlightEmphasis: boolean): string {
  const normalizedText = formatBrandText(caption.text, brandKit);
  const emphasisSet = new Set(
    caption.emphasis.map((w) => formatBrandText(w, brandKit).toLowerCase()),
  );
  const highlightBg = sanitizeCssColor(brandKit.captionStyle.highlightColor, "#d1fe17");

  const tokens = normalizedText.split(/\s+/).filter(Boolean);
  return tokens
    .map((tok) => {
      const clean = tok.replace(/^[.,!?;:"()]+|[.,!?;:"()]+$/g, "").toLowerCase();
      const isEmph = highlightEmphasis && (emphasisSet.has(tok.toLowerCase()) || (clean.length > 0 && emphasisSet.has(clean)));
      if (isEmph) {
        return `<span style="display:inline-block;padding:2px 12px;border-radius:8px;background:${highlightBg};color:#030304;font-weight:800;">${escapeHtml(tok)}</span>`;
      }
      return `<span>${escapeHtml(tok)}</span>`;
    })
    .join(" ");
}

export function buildCaptionsBlockHtml(params: {
  captions: readonly Caption[];
  brandKit: BrandKit;
  leftPx: number;
  widthPx: number;
  topPx: number;
  maxHeightPx?: number;
  highlightEmphasis?: boolean;
}): string {
  if (params.captions.length === 0) return "";
  const { brandKit } = params;
  const textColor = sanitizeCssColor(brandKit.captionStyle.textColor, "#f7f7f5");
  const cardBg = sanitizeCssColor(brandKit.colors.card, "#151517");
  const line = sanitizeCssColor(brandKit.colors.line, "#2b2b2e");
  const fontSize = clampFinite(brandKit.captionStyle.fontSize, 46, 28, 72);
  const lineHeight = clampFinite(brandKit.captionStyle.lineHeight, 1.18, 1.0, 1.5);
  const highlight = params.highlightEmphasis ?? true;

  return params.captions
    .map((cap, idx) => {
      const dur = Math.max(0.04, Number((cap.end - cap.start).toFixed(4)));
      const start = Math.max(0, Number(cap.start.toFixed(4)));
      return `<div id="${escapeHtml(cap.id || `cap-${idx + 1}`)}" class="nc-caption-cue" data-start="${start}" data-duration="${dur}" data-track-index="1" style="position:absolute;left:${params.leftPx}px;width:${params.widthPx}px;top:${params.topPx}px;${params.maxHeightPx ? `max-height:${params.maxHeightPx}px;` : ""}display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:15;">
  <div style="display:inline-flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 12px;max-width:${Math.max(200, params.widthPx - 16)}px;padding:16px 24px;background:${cardBg};border:2px solid ${line};border-radius:16px;color:${textColor};font-family:'Schibsted Grotesk',sans-serif;font-size:${fontSize}px;font-weight:700;line-height:${lineHeight};letter-spacing:-0.015em;text-align:center;word-break:normal;overflow-wrap:normal;hyphens:none;">
    ${renderCaptionWordsHtml(cap, brandKit, highlight)}
  </div>
</div>`;
    })
    .join("\n");
}

/**
 * Render non-exported preview guides when showGuides=true.
 * Guaranteed to return "" whenever options?.showGuides is falsy (including all exports).
 */
export function buildGuideOverlaysHtml(params: {
  width: number;
  height: number;
  format: FormatSpec;
  brandKit: BrandKit;
  options?: TemplateBuildOptions;
}): string {
  if (!params.options?.showGuides) return "";
  const overlays = params.options.guideOverlays ?? {};
  const blocks: string[] = [];

  if (
    params.format === "reel_1080x1920" &&
    overlays.reelSafeArea !== false
  ) {
    const safe = params.brandKit.safeAreas.reel;
    const right = params.brandKit.safeAreas.reelsRightMarginPx ?? safe.right;
    const w = Math.max(0, params.width - safe.left - right);
    const h = Math.max(0, params.height - safe.top - safe.bottom);
    blocks.push(`<div data-guide="reel-safe-area" style="position:absolute;left:${safe.left}px;top:${safe.top}px;width:${w}px;height:${h}px;border:2px dashed #d1fe17;border-radius:12px;pointer-events:none;z-index:90;">
  <span style="position:absolute;left:12px;top:-28px;padding:2px 8px;border-radius:6px;background:#d1fe17;color:#030304;font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;">Reels xavfsiz hudud (${safe.left}/${right}/${safe.top}/${safe.bottom})</span>
</div>`);
  }

  const show3x4 =
    overlays.cover3x4 !== undefined
      ? overlays.cover3x4
      : params.format === "cover_1080x1920";

  if (show3x4 && params.height === 1920) {
    blocks.push(`<div data-guide="cover-3x4" style="position:absolute;left:0;top:240px;width:1080px;height:1440px;border-top:2px dashed #d1fe17;border-bottom:2px dashed #d1fe17;pointer-events:none;z-index:91;">
  <span style="position:absolute;right:16px;top:12px;padding:4px 10px;border-radius:6px;background:#d1fe17;color:#030304;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums;">3:4 Profil panjarasi (1080×1440)</span>
</div>`);
  }

  if (overlays.feed4x5 && params.height >= 1350) {
    const top4x5 = Math.round((params.height - 1350) / 2);
    blocks.push(`<div data-guide="feed-4x5" style="position:absolute;left:0;top:${top4x5}px;width:1080px;height:1350px;border-top:2px dotted #f7f7f5;border-bottom:2px dotted #f7f7f5;pointer-events:none;z-index:92;">
  <span style="position:absolute;left:16px;top:12px;padding:4px 10px;border-radius:6px;background:#151517;border:1px solid #2b2b2e;color:#f7f7f5;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;">4:5 Lenta (1080×1350)</span>
</div>`);
  }

  if (overlays.square1x1 && params.height >= 1080) {
    const top1x1 = Math.round((params.height - 1080) / 2);
    blocks.push(`<div data-guide="square-1x1" style="position:absolute;left:0;top:${top1x1}px;width:1080px;height:1080px;border-top:2px dotted #a6a6a2;border-bottom:2px dotted #a6a6a2;pointer-events:none;z-index:93;">
  <span style="position:absolute;left:16px;bottom:12px;padding:4px 10px;border-radius:6px;background:#151517;border:1px solid #2b2b2e;color:#a6a6a2;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;">1:1 Kvadrat (1080×1080)</span>
</div>`);
  }

  return blocks.join("\n");
}

export function wrapCompositionDocument(params: {
  compositionId: string;
  title: string;
  width: number;
  height: number;
  duration: number;
  brandKit: BrandKit;
  fontBaseUrl?: string;
  extraCss?: string;
  bodyHtml: string;
}): string {
  const bg = sanitizeCssColor(params.brandKit.colors.bg, "#030304");
  const text = sanitizeCssColor(params.brandKit.colors.text, "#f7f7f5");
  const fontCss = buildLocalFontFacesCss(params.fontBaseUrl ?? "./fonts");
  const dur = Math.max(0.1, Number(params.duration.toFixed(4)));

  return `<!doctype html>
<html lang="uz-Latn">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=${params.width}, height=${params.height}, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' http://127.0.0.1:* data: blob:; img-src 'self' http://127.0.0.1:* data: blob:; media-src 'self' http://127.0.0.1:* blob:; font-src 'self' http://127.0.0.1:* data:; connect-src 'self' http://127.0.0.1:*;" />
    <title>${escapeHtml(params.title)}</title>
    <style>
${fontCss}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  width: ${params.width}px;
  height: ${params.height}px;
  overflow: hidden;
  background: ${bg};
  color: ${text};
  font-family: 'Schibsted Grotesk', system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
}

#root {
  position: relative;
  width: ${params.width}px;
  height: ${params.height}px;
  overflow: hidden;
  background: ${bg};
  font-family: 'Schibsted Grotesk', system-ui, sans-serif;
}

.tabular {
  font-variant-numeric: tabular-nums;
}
${params.extraCss ?? ""}
    </style>
  </head>
  <body>
    <div
      id="root"
      data-composition-id="${escapeHtml(params.compositionId)}"
      data-root="true"
      data-width="${params.width}"
      data-height="${params.height}"
      data-duration="${dur}"
    >
${params.bodyHtml}
    </div>
  </body>
</html>
`;
}
