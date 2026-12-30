import type { BrandKit, FormatSpec, Project, TemplateSpec } from "@nodircuts/schema";

export interface GuideOverlayOptions {
  /** Reel UI safe zone guide (top 270, bottom 672, left 65, right 65/120). Default true for Reels when showGuides=true. */
  reelSafeArea?: boolean;
  /** Cover 3:4 profile grid crop (1080x1440, y=240..1680). Default true for Cover when showGuides=true. */
  cover3x4?: boolean;
  /** Feed 4:5 crop guide (1080x1350, y=285..1635). Default false. */
  feed4x5?: boolean;
  /** Legacy 1:1 square crop guide (1080x1080, y=420..1500). Default false. */
  square1x1?: boolean;
}

export interface TemplateBuildOptions {
  /** Always false on export; true only in preview/canvas when inspecting guides. */
  showGuides?: boolean;
  guideOverlays?: GuideOverlayOptions;
  /** 0-based slide index for multi-slide formats (e.g., tech-carousel). */
  slideIndex?: number;
  /** Optional format override (e.g., single_1080x1080 vs single_1080x1350). */
  formatOverride?: FormatSpec;
  /** Base URL for local Schibsted Grotesk .woff2 files. Defaults to "./fonts". */
  fontBaseUrl?: string;
  /** Maps project/layer assetPath values to safe composition-relative URLs. */
  assetMap?: Record<string, string>;
  /** Highlight caption emphasis words with BrandKit accent color. Default true. */
  highlightEmphasis?: boolean;
}

export interface TemplateDefinition extends TemplateSpec {
  buildHtml(project: Project, brandKit: BrandKit, options?: TemplateBuildOptions): string;
}

export interface CarouselValidationResult {
  valid: boolean;
  bodyCount: number;
  totalCount: number;
  status: "pass" | "warn" | "fail";
  message: string;
}
