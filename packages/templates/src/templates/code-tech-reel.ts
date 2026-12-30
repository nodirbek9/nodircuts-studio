import { V1_TEMPLATES } from "@nodircuts/core";
import type { BrandKit, Project } from "@nodircuts/schema";
import {
  buildCaptionsBlockHtml,
  buildGuideOverlaysHtml,
  buildLogoBadgeHtml,
  buildNamunaBadgeHtml,
  escapeHtml,
  findLayerBySlotOrType,
  formatBrandText,
  resolveDimensions,
  sanitizeAssetUrl,
  sanitizeCssColor,
  wrapCompositionDocument,
} from "../html-utils.js";
import type { TemplateBuildOptions, TemplateDefinition } from "../types.js";

const SPEC = V1_TEMPLATES.find((t) => t.id === "code-tech-reel")!;

export const codeTechReelTemplate: TemplateDefinition = {
  ...SPEC,
  supportedFormats: [...SPEC.supportedFormats],
  slots: SPEC.slots.map((s) => ({ ...s })),
  buildHtml(project: Project, brandKit: BrandKit, options: TemplateBuildOptions = {}): string {
    const { format, width, height } = resolveDimensions(project, this, options.formatOverride);
    const duration = Math.max(0.5, project.duration || this.defaultDuration);
    const safe = brandKit.safeAreas.reel;
    const rightMargin = brandKit.safeAreas.reelsRightMarginPx ?? safe.right;
    const safeWidth = Math.max(320, width - safe.left - rightMargin);

    const cardBg = sanitizeCssColor(brandKit.colors.card, "#151517");
    const line = sanitizeCssColor(brandKit.colors.line, "#2b2b2e");
    const text = sanitizeCssColor(brandKit.colors.text, "#f7f7f5");
    const quiet = sanitizeCssColor(brandKit.colors.quiet, "#a6a6a2");
    const accent = sanitizeCssColor(brandKit.colors.accent, "#d1fe17");

    const videoLayer = findLayerBySlotOrType(project.layers, "video", "video");
    const codeLayer = findLayerBySlotOrType(project.layers, "code", "text");
    const videoUrl = sanitizeAssetUrl(videoLayer?.assetPath, options.assetMap);

    const rawCode =
      codeLayer?.text ??
      [
        "const config = {",
        "  apostrophe: 'U+02BB',",
        "  safeArea: 'reels-v1',",
        "  offline: true,",
        "};",
      ].join("\n");

    const codeLines = rawCode.split("\n").slice(0, 10);
    const codeRowsHtml = codeLines
      .map((lineText, idx) => {
        const lineNum = String(idx + 1).padStart(2, "0");
        return `<div style="display:flex;align-items:baseline;gap:16px;padding:4px 0;">
  <span class="tabular" style="width:28px;flex-shrink:0;color:${quiet};font-size:20px;font-weight:500;text-align:right;">${lineNum}</span>
  <span style="color:${text};font-size:24px;font-weight:600;white-space:pre-wrap;word-break:break-word;">${escapeHtml(lineText)}</span>
</div>`;
      })
      .join("\n");

    const backdropBlock = videoUrl
      ? `<video id="tech-bg-video" src="${escapeHtml(videoUrl)}" data-start="0" data-duration="${duration}" data-track-index="0" playsinline preload="auto" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;object-fit:cover;opacity:0.35;display:block;"></video>`
      : `<div id="tech-bg-stage" data-start="0" data-duration="${duration}" data-track-index="0" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;background:#030304;"></div>`;

    const metaBlock = buildNamunaBadgeHtml(project, brandKit, {
      leftPx: safe.left,
      topPx: safe.top + 16,
      formatLabel: "CODE / TECH",
      start: 0,
      duration,
    });

    const logoBlock = buildLogoBadgeHtml(brandKit, project.layers, {
      rightPx: rightMargin,
      topPx: safe.top + 16,
      assetMap: options.assetMap,
      duration,
    });

    // Speaker PiP / title strip inside safe top
    const headerCardTop = safe.top + 76;
    const pipBlock = `<div id="speaker-header" data-start="0" data-duration="${duration}" data-track-index="2" style="position:absolute;left:${safe.left}px;top:${headerCardTop}px;width:${safeWidth}px;height:140px;background:${cardBg};border:1px solid ${line};border-radius:12px;padding:16px 20px;display:flex;align-items:center;justify-content:space-between;gap:16px;z-index:12;">
  <div style="display:flex;flex-direction:column;gap:6px;min-width:0;">
    <span style="font-size:15px;font-weight:700;letter-spacing:0.06em;color:${accent};">TEXNIK QOʻLLANMA</span>
    <div style="font-size:28px;font-weight:800;line-height:1.15;color:${text};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(formatBrandText(project.title, brandKit))}</div>
  </div>
  <div style="width:96px;height:96px;flex-shrink:0;border-radius:12px;background:#030304;border:1px solid ${line};display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:700;color:${quiet};">KADR</div>
</div>`;

    const codeCardTop = headerCardTop + 156;
    const codeCardHtml = `<div id="code-card" data-start="0" data-duration="${duration}" data-track-index="2" style="position:absolute;left:${safe.left}px;top:${codeCardTop}px;width:${safeWidth}px;background:${cardBg};border:1px solid ${line};border-radius:16px;overflow:hidden;z-index:12;">
  <div style="height:48px;padding:0 20px;border-bottom:1px solid ${line};display:flex;align-items:center;justify-content:space-between;background:#101012;">
    <span style="font-size:16px;font-weight:700;color:${text};">studio-snippet.ts</span>
    <span style="padding:3px 10px;border-radius:6px;background:${accent};color:#030304;font-size:14px;font-weight:800;">TS</span>
  </div>
  <div style="padding:20px 24px;display:flex;flex-direction:column;gap:4px;">
    ${codeRowsHtml}
  </div>
</div>`;

    const captionsTop = Math.min(height - safe.bottom - 188, codeCardTop + 440);
    const captionsBlock = buildCaptionsBlockHtml({
      captions: project.captions,
      brandKit,
      leftPx: safe.left,
      widthPx: safeWidth,
      topPx: captionsTop,
      maxHeightPx: 184,
      highlightEmphasis: options.highlightEmphasis,
    });

    const guidesBlock = buildGuideOverlaysHtml({
      width,
      height,
      format,
      brandKit,
      options,
    });

    return wrapCompositionDocument({
      compositionId: `${this.id}-${project.id}`,
      title: `${project.title} — ${this.name}`,
      width,
      height,
      duration,
      brandKit,
      fontBaseUrl: options.fontBaseUrl,
      bodyHtml: [backdropBlock, metaBlock, logoBlock, pipBlock, codeCardHtml, captionsBlock, guidesBlock]
        .filter(Boolean)
        .join("\n"),
    });
  },
};
