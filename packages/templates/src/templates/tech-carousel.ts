import { V1_TEMPLATES } from "@nodircuts/core";
import type { BrandKit, Project, Slide } from "@nodircuts/schema";
import {
  buildGuideOverlaysHtml,
  buildLogoBadgeHtml,
  buildNamunaBadgeHtml,
  escapeHtml,
  formatBrandText,
  resolveDimensions,
  sanitizeCssColor,
  wrapCompositionDocument,
} from "../html-utils.js";
import type {
  CarouselValidationResult,
  TemplateBuildOptions,
  TemplateDefinition,
} from "../types.js";

const SPEC = V1_TEMPLATES.find((t) => t.id === "tech-carousel")!;

/**
 * E24: Tech Carousel requires cover + 3..7 body slides + summary (5..9 total slides).
 */
export function validateCarouselSlides(project: Pick<Project, "slides">): CarouselValidationResult {
  const slides = project.slides;
  const bodyCount = slides.filter((s) => s.kind === "body").length;
  const hasCover = slides.some((s) => s.kind === "cover");
  const hasSummary = slides.some((s) => s.kind === "summary");

  if (!hasCover || !hasSummary) {
    return {
      valid: false,
      bodyCount,
      totalCount: slides.length,
      status: "fail",
      message: `Tech Carousel requires at least 1 'cover' slide and 1 'summary' slide (found ${slides.length} total slides).`,
    };
  }
  if (bodyCount < 3 || bodyCount > 7) {
    return {
      valid: false,
      bodyCount,
      totalCount: slides.length,
      status: "fail",
      message: `Tech Carousel requires 3-7 body slides between cover and summary (found ${bodyCount} body slides).`,
    };
  }
  return {
    valid: true,
    bodyCount,
    totalCount: slides.length,
    status: "pass",
    message: `Valid Tech Carousel (${bodyCount} body slides, ${slides.length} total).`,
  };
}

function getOrderedSlides(project: Project): Slide[] {
  if (project.slides.length > 0) {
    return [...project.slides].sort((a, b) => a.index - b.index);
  }
  return [
    {
      id: "slide-cover",
      index: 0,
      kind: "cover",
      title: project.title,
      body: "Asosiy texnik qadamlar sharhi",
      layerIds: [],
    },
    {
      id: "slide-1",
      index: 1,
      kind: "body",
      title: "1-qadam: Tuzilmani tekshirish",
      body: "Har bir qatlam aniq oʻlcham va xavfsiz hududda joylashadi.",
      layerIds: [],
    },
    {
      id: "slide-2",
      index: 2,
      kind: "body",
      title: "2-qadam: Oʻzbekcha subtitrlar",
      body: "Ssenariy matni saqlanadi, oʻ va gʻ belgilari toʻgʻri chiqadi.",
      layerIds: [],
    },
    {
      id: "slide-3",
      index: 3,
      kind: "body",
      title: "3-qadam: Sifat va eksport",
      body: "Tasdiqlangan loyiha navbat bilan MP4 yoki PNG ga chiqariladi.",
      layerIds: [],
    },
    {
      id: "slide-summary",
      index: 4,
      kind: "summary",
      title: "Xulosa va keyingi qadam",
      body: "Tayyor shablonni saqlang va darhol ulashing.",
      layerIds: [],
    },
  ];
}

export const techCarouselTemplate: TemplateDefinition = {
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

    const slides = getOrderedSlides(project);
    const rawIdx = options.slideIndex ?? 0;
    const clampedIdx = Math.max(0, Math.min(slides.length - 1, Math.trunc(rawIdx)));
    const slide = slides[clampedIdx]!;
    const totalSlides = slides.length;
    const slideNumberLabel = `${clampedIdx + 1} / ${totalSlides}`;

    const metaBlock = buildNamunaBadgeHtml(project, brandKit, {
      leftPx: 64,
      topPx: 56,
      formatLabel: `KARUSEL · ${slideNumberLabel}`,
      start: 0,
      duration,
    });

    const logoBlock = buildLogoBadgeHtml(brandKit, project.layers, {
      rightPx: 64,
      topPx: 56,
      assetMap: options.assetMap,
      duration,
    });

    const slideTitle = formatBrandText(slide.title, brandKit);
    const slideBody = slide.body ? formatBrandText(slide.body, brandKit) : "";
    const slideNotes = slide.notes ? formatBrandText(slide.notes, brandKit) : "";

    let bodyIndexNum = 0;
    if (slide.kind === "body") {
      bodyIndexNum = slides
        .slice(0, clampedIdx + 1)
        .filter((s) => s.kind === "body").length;
    }

    const kindBadgeText =
      slide.kind === "cover"
        ? "MUQOVA"
        : slide.kind === "summary"
          ? "XULOSA"
          : `${String(bodyIndexNum).padStart(2, "0")}-QADAM`;

    const headlineSize = slide.kind === "cover" ? 72 : 58;

    const progressBars = slides
      .map((s, idx) => {
        const active = idx === clampedIdx;
        return `<div style="flex:1;height:6px;border-radius:4px;background:${active ? accent : line};"></div>`;
      })
      .join("");

    const mainCard = `<div id="carousel-slide-card" data-slide-index="${clampedIdx}" data-slide-kind="${escapeHtml(slide.kind)}" data-start="0" data-duration="${duration}" data-track-index="2" style="position:absolute;left:64px;top:140px;width:952px;height:1146px;padding:56px;background:${cardBg};border:1px solid ${line};border-radius:16px;display:flex;flex-direction:column;justify-content:space-between;z-index:12;">
  <div style="display:flex;flex-direction:column;gap:28px;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;">
      <span class="tabular" style="padding:8px 16px;border-radius:8px;background:${accent};color:#030304;font-size:20px;font-weight:800;letter-spacing:0.04em;">${escapeHtml(kindBadgeText)}</span>
      <span class="tabular" style="font-size:22px;font-weight:700;color:${quiet};">${escapeHtml(slideNumberLabel)}</span>
    </div>
    <h1 style="margin:0;font-size:${headlineSize}px;font-weight:800;line-height:1.1;letter-spacing:-0.025em;color:${text};word-break:normal;overflow-wrap:break-word;">${escapeHtml(slideTitle)}</h1>
    ${
      slideBody
        ? `<div style="padding:32px;border-radius:12px;background:#030304;border:1px solid ${line};font-size:34px;font-weight:500;line-height:1.4;color:${text};word-break:normal;overflow-wrap:break-word;">${escapeHtml(slideBody)}</div>`
        : ""
    }
    ${
      slideNotes
        ? `<p style="margin:0;font-size:24px;font-weight:500;line-height:1.35;color:${quiet};">${escapeHtml(slideNotes)}</p>`
        : ""
    }
  </div>
  <div style="display:flex;flex-direction:column;gap:20px;">
    <div style="display:flex;align-items:center;gap:8px;">
      ${progressBars}
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;font-size:20px;font-weight:600;color:${quiet};">
      <span>${escapeHtml(formatBrandText(brandKit.name, brandKit))}</span>
      <span>${slide.kind === "summary" ? "Saqlab qoʻying" : "Keyingi slayd ->"}</span>
    </div>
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
      compositionId: `${this.id}-${project.id}-s${clampedIdx}`,
      title: `${project.title} — ${this.name} (${slideNumberLabel})`,
      width,
      height,
      duration,
      brandKit,
      fontBaseUrl: options.fontBaseUrl,
      bodyHtml: [metaBlock, logoBlock, mainCard, guidesBlock].filter(Boolean).join("\n"),
    });
  },
};
