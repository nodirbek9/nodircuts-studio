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

const SPEC = V1_TEMPLATES.find((t) => t.id === "talking-head-reel")!;

export const talkingHeadReelTemplate: TemplateDefinition = {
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
    const hookLayer = findLayerBySlotOrType(project.layers, "hook", "text");
    const videoUrl = sanitizeAssetUrl(videoLayer?.assetPath, options.assetMap);
    const hookRaw = hookLayer?.text ?? project.title;
    const hookText = formatBrandText(hookRaw, brandKit);

    const videoBlock = videoUrl
      ? `<video id="main-video" src="${escapeHtml(videoUrl)}" data-start="0" data-duration="${duration}" data-track-index="0" playsinline preload="auto" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;object-fit:cover;display:block;"></video>`
      : `<div id="video-stage" data-start="0" data-duration="${duration}" data-track-index="0" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;background:#0a0a0c;display:flex;align-items:center;justify-content:center;">
  <div style="width:${safeWidth}px;height:640px;background:${cardBg};border:1px solid ${line};border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:32px;text-align:center;">
    <span style="padding:4px 12px;border-radius:8px;background:${accent};color:#030304;font-size:16px;font-weight:800;letter-spacing:0.04em;">VIDEO QATLAMI</span>
    <div style="font-size:28px;font-weight:700;color:${text};">${escapeHtml(formatBrandText(project.title, brandKit))}</div>
    <div style="font-size:20px;font-weight:500;color:${quiet};">1080×1920 · Gapiruvchi kadr</div>
  </div>
</div>`;

    const metaBlock = buildNamunaBadgeHtml(project, brandKit, {
      leftPx: safe.left,
      topPx: safe.top + 16,
      formatLabel: "1080×1920 · REEL",
      start: 0,
      duration,
    });

    const logoBlock = buildLogoBadgeHtml(brandKit, project.layers, {
      rightPx: rightMargin,
      topPx: safe.top + 16,
      assetMap: options.assetMap,
      duration,
    });

    const hookBlock = hookText
      ? `<div id="hook-banner" data-start="0" data-duration="${duration}" data-track-index="2" style="position:absolute;left:${safe.left}px;top:${safe.top + 76}px;width:${safeWidth}px;padding:18px 24px;background:${cardBg};border:1px solid ${line};border-left:4px solid ${accent};border-radius:12px;z-index:12;">
  <div style="font-size:34px;font-weight:800;line-height:1.18;letter-spacing:-0.02em;color:${text};">${escapeHtml(hookText)}</div>
</div>`
      : "";

    const captionsTop = Math.min(height - safe.bottom - 200, Math.max(safe.top + 220, 1020));
    const captionsBlock = buildCaptionsBlockHtml({
      captions: project.captions,
      brandKit,
      leftPx: safe.left,
      widthPx: safeWidth,
      topPx: captionsTop,
      maxHeightPx: 196,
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
      bodyHtml: [videoBlock, metaBlock, logoBlock, hookBlock, captionsBlock, guidesBlock]
        .filter(Boolean)
        .join("\n"),
    });
  },
};
