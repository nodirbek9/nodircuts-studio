import { V1_TEMPLATES } from "@nodircuts/core";
import type { BrandKit, Project } from "@nodircuts/schema";
import {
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

const SPEC = V1_TEMPLATES.find((t) => t.id === "reel-cover")!;

export const reelCoverTemplate: TemplateDefinition = {
  ...SPEC,
  supportedFormats: [...SPEC.supportedFormats],
  slots: SPEC.slots.map((s) => ({ ...s })),
  buildHtml(project: Project, brandKit: BrandKit, options: TemplateBuildOptions = {}): string {
    const { format, width, height } = resolveDimensions(project, this, options.formatOverride);
    const duration = Math.max(0.5, project.duration || this.defaultDuration);

    const cardBg = sanitizeCssColor(brandKit.colors.card, "#151517");
    const line = sanitizeCssColor(brandKit.colors.line, "#2b2b2e");
    const text = sanitizeCssColor(brandKit.colors.text, "#f7f7f5");
    const quiet = sanitizeCssColor(brandKit.colors.quiet, "#a6a6a2");
    const accent = sanitizeCssColor(brandKit.colors.accent, "#d1fe17");

    const bgLayer = findLayerBySlotOrType(project.layers, "background", "image");
    const titleLayer = findLayerBySlotOrType(project.layers, "title", "text");
    const subtitleLayer = findLayerBySlotOrType(project.layers, "subtitle", "text");

    const bgUrl = sanitizeAssetUrl(bgLayer?.assetPath, options.assetMap);
    const titleText = formatBrandText(titleLayer?.text ?? project.title, brandKit);
    const subtitleText = formatBrandText(
      subtitleLayer?.text ?? "Qisqa texnik qoʻllanma · Oʻzbek tilida",
      brandKit,
    );

    const backgroundBlock = bgUrl
      ? `<img id="cover-bg-img" src="${escapeHtml(bgUrl)}" alt="" data-start="0" data-duration="${duration}" data-track-index="0" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;object-fit:cover;opacity:0.28;display:block;" />`
      : `<div id="cover-bg-grid" data-start="0" data-duration="${duration}" data-track-index="0" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;background:#030304;">
  <div style="position:absolute;left:64px;top:240px;width:952px;height:1440px;border-left:1px solid ${line};border-right:1px solid ${line};"></div>
</div>`;

    // Positioned inside 1:1 (y = 420..1500) so title & subtitle remain intact across 3:4, 4:5, and 1:1 crops.
    const metaBlock = buildNamunaBadgeHtml(project, brandKit, {
      leftPx: 80,
      topPx: 456,
      formatLabel: "MUQOVA · 3:4",
      start: 0,
      duration,
    });

    const logoBlock = buildLogoBadgeHtml(brandKit, project.layers, {
      rightPx: 80,
      topPx: 456,
      assetMap: options.assetMap,
      duration,
    });

    const heroCard = `<div id="cover-hero-card" data-start="0" data-duration="${duration}" data-track-index="2" style="position:absolute;left:80px;top:560px;width:920px;min-height:740px;padding:56px;background:${cardBg};border:1px solid ${line};border-radius:16px;display:flex;flex-direction:column;justify-content:space-between;gap:40px;z-index:12;">
  <div style="display:flex;flex-direction:column;gap:28px;">
    <div style="display:inline-flex;align-items:center;gap:12px;">
      <span style="padding:8px 16px;border-radius:8px;background:${accent};color:#030304;font-size:20px;font-weight:800;letter-spacing:0.04em;">REEL MUQOVASI</span>
      <span class="tabular" style="padding:8px 14px;border-radius:8px;background:#030304;border:1px solid ${line};color:${quiet};font-size:18px;font-weight:600;">1080×1920</span>
    </div>
    <h1 style="margin:0;font-size:74px;font-weight:800;line-height:1.08;letter-spacing:-0.025em;color:${text};word-break:normal;overflow-wrap:break-word;">${escapeHtml(titleText)}</h1>
    <p style="margin:0;font-size:32px;font-weight:500;line-height:1.35;color:${quiet};">${escapeHtml(subtitleText)}</p>
  </div>
  <div style="padding-top:28px;border-top:1px solid ${line};display:flex;align-items:center;justify-content:space-between;">
    <span style="font-size:22px;font-weight:600;color:${text};">${escapeHtml(formatBrandText(brandKit.name, brandKit))}</span>
    <span class="tabular" style="font-size:20px;font-weight:600;color:${accent};">3:4 markaziy kadr</span>
  </div>
</div>`;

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
      bodyHtml: [backgroundBlock, metaBlock, logoBlock, heroCard, guidesBlock]
        .filter(Boolean)
        .join("\n"),
    });
  },
};
