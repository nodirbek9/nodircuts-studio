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

const SPEC = V1_TEMPLATES.find((t) => t.id === "split-broll-reel")!;

export const splitBrollReelTemplate: TemplateDefinition = {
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
    const brollLayer = findLayerBySlotOrType(project.layers, "broll", "image");

    const videoUrl = sanitizeAssetUrl(videoLayer?.assetPath, options.assetMap);
    const brollUrl = sanitizeAssetUrl(brollLayer?.assetPath, options.assetMap);
    const brollCaption = brollLayer?.text
      ? formatBrandText(brollLayer.text, brandKit)
      : formatBrandText(project.title, brandKit);

    const topMeta = buildNamunaBadgeHtml(project, brandKit, {
      leftPx: safe.left,
      topPx: safe.top + 12,
      formatLabel: "SPLIT B-ROLL",
      start: 0,
      duration,
    });

    const logoBlock = buildLogoBadgeHtml(brandKit, project.layers, {
      rightPx: rightMargin,
      topPx: safe.top + 12,
      assetMap: options.assetMap,
      duration,
    });

    // Top half inside safe area: B-roll frame (y = 338..718, height 380)
    const brollTop = safe.top + 68;
    const brollHeight = 380;
    const brollHtml = `<div id="broll-panel" data-start="0" data-duration="${duration}" data-track-index="2" style="position:absolute;left:${safe.left}px;top:${brollTop}px;width:${safeWidth}px;height:${brollHeight}px;background:${cardBg};border:1px solid ${line};border-radius:16px;overflow:hidden;display:flex;align-items:center;justify-content:center;z-index:10;">
  ${
    brollUrl
      ? `<img src="${escapeHtml(brollUrl)}" alt="B-roll" style="width:100%;height:100%;object-fit:cover;display:block;" />`
      : `<div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:24px;text-align:center;">
          <span style="padding:4px 12px;border-radius:8px;background:${accent};color:#030304;font-size:15px;font-weight:800;">B-ROLL KADR</span>
          <div style="font-size:28px;font-weight:700;color:${text};">${escapeHtml(brollCaption)}</div>
          <div style="font-size:18px;font-weight:500;color:${quiet};">Yuqori vizual oyna</div>
        </div>`
  }
</div>`;

    // Bottom half inside safe area: primary speaker frame (y = 734..1114, height 380)
    const speakerTop = brollTop + brollHeight + 16;
    const speakerHeight = 380;
    const speakerHtml = `<div id="speaker-panel" data-start="0" data-duration="${duration}" data-track-index="0" style="position:absolute;left:${safe.left}px;top:${speakerTop}px;width:${safeWidth}px;height:${speakerHeight}px;background:${cardBg};border:1px solid ${line};border-radius:16px;overflow:hidden;display:flex;align-items:center;justify-content:center;z-index:10;">
  ${
    videoUrl
      ? `<video id="split-speaker-video" src="${escapeHtml(videoUrl)}" data-start="0" data-duration="${duration}" data-track-index="0" playsinline preload="auto" style="width:100%;height:100%;object-fit:cover;display:block;"></video>`
      : `<div style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:24px;text-align:center;">
          <span style="padding:4px 12px;border-radius:8px;background:#030304;border:1px solid ${line};color:${text};font-size:15px;font-weight:700;">ASOSIY VIDEO</span>
          <div style="font-size:22px;font-weight:600;color:${quiet};">Maʼruzachi kadri</div>
        </div>`
  }
</div>`;

    // Speaker caption anchor tucked cleanly below/overlapping bottom of split inside safe zone (<= 1248)
    const captionsTop = Math.min(height - safe.bottom - 170, speakerTop + speakerHeight - 52);
    const captionsBlock = buildCaptionsBlockHtml({
      captions: project.captions,
      brandKit,
      leftPx: safe.left,
      widthPx: safeWidth,
      topPx: captionsTop,
      maxHeightPx: 168,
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
      bodyHtml: [topMeta, logoBlock, brollHtml, speakerHtml, captionsBlock, guidesBlock]
        .filter(Boolean)
        .join("\n"),
    });
  },
};
