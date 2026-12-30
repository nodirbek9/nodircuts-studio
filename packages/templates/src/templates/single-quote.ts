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
  sanitizeCssColor,
  wrapCompositionDocument,
} from "../html-utils.js";
import type { TemplateBuildOptions, TemplateDefinition } from "../types.js";

const SPEC = V1_TEMPLATES.find((t) => t.id === "single-quote")!;

export const singleQuoteTemplate: TemplateDefinition = {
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

    const quoteLayer = findLayerBySlotOrType(project.layers, "quote", "text");
    const attributionLayer = project.layers.find(
      (l) => l.id === "attribution" || l.style?.slotId === "attribution",
    );

    const quoteText = formatBrandText(quoteLayer?.text ?? project.title, brandKit);
    const attributionText = formatBrandText(
      attributionLayer?.text ?? brandKit.name,
      brandKit,
    );

    const formatBadge = format === "single_1080x1350" ? "1080×1350 · POST" : "1080×1080 · POST";
    const cardHeight = height - 204;
    const quoteFontSize = quoteText.length > 110 ? 46 : quoteText.length > 70 ? 54 : 62;

    const metaBlock = buildNamunaBadgeHtml(project, brandKit, {
      leftPx: 64,
      topPx: 56,
      formatLabel: formatBadge,
      start: 0,
      duration,
    });

    const logoBlock = buildLogoBadgeHtml(brandKit, project.layers, {
      rightPx: 64,
      topPx: 56,
      assetMap: options.assetMap,
      duration,
    });

    const quoteCard = `<div id="quote-card" data-start="0" data-duration="${duration}" data-track-index="2" style="position:absolute;left:64px;top:140px;width:952px;height:${cardHeight}px;padding:56px;background:${cardBg};border:1px solid ${line};border-radius:16px;display:flex;flex-direction:column;justify-content:space-between;z-index:12;">
  <div style="display:flex;flex-direction:column;gap:24px;">
    <div style="display:flex;align-items:center;gap:16px;">
      <div style="width:52px;height:52px;border-radius:12px;background:${accent};color:#030304;display:flex;align-items:center;justify-content:center;font-size:38px;font-weight:900;line-height:1;">“</div>
      <span style="font-size:18px;font-weight:700;letter-spacing:0.06em;color:${quiet};">FIKR VA QAYD</span>
    </div>
    <blockquote style="margin:0;font-size:${quoteFontSize}px;font-weight:800;line-height:1.18;letter-spacing:-0.02em;color:${text};word-break:normal;overflow-wrap:break-word;">${escapeHtml(quoteText)}</blockquote>
  </div>
  <div style="padding-top:28px;border-top:1px solid ${line};display:flex;align-items:center;justify-content:space-between;gap:16px;">
    <span style="font-size:26px;font-weight:700;color:${text};">${escapeHtml(attributionText)}</span>
    <span class="tabular" style="padding:6px 14px;border-radius:8px;background:#030304;border:1px solid ${line};color:${accent};font-size:18px;font-weight:700;">${width}×${height}</span>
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
      bodyHtml: [metaBlock, logoBlock, quoteCard, guidesBlock].filter(Boolean).join("\n"),
    });
  },
};
