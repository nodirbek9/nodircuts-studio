import type { BrandKit, FormatSpec, Project } from "@nodircuts/schema";
import { talkingHeadReelTemplate } from "./templates/talking-head-reel.js";
import { codeTechReelTemplate } from "./templates/code-tech-reel.js";
import { splitBrollReelTemplate } from "./templates/split-broll-reel.js";
import { reelCoverTemplate } from "./templates/reel-cover.js";
import { techCarouselTemplate, validateCarouselSlides } from "./templates/tech-carousel.js";
import { singleQuoteTemplate } from "./templates/single-quote.js";
import type { TemplateBuildOptions, TemplateDefinition } from "./types.js";

export * from "./types.js";
export * from "./html-utils.js";
export * from "./assets.js";
export * from "./samples.js";
export {
  talkingHeadReelTemplate,
  codeTechReelTemplate,
  splitBrollReelTemplate,
  reelCoverTemplate,
  techCarouselTemplate,
  validateCarouselSlides,
  singleQuoteTemplate,
};

export const TEMPLATES: readonly TemplateDefinition[] = [
  talkingHeadReelTemplate,
  codeTechReelTemplate,
  splitBrollReelTemplate,
  reelCoverTemplate,
  techCarouselTemplate,
  singleQuoteTemplate,
] as const;

export function getTemplate(id: string): TemplateDefinition | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export function listTemplateDefinitions(format?: FormatSpec): TemplateDefinition[] {
  if (!format) return [...TEMPLATES];
  return TEMPLATES.filter((t) => t.supportedFormats.includes(format));
}

export function buildTemplateHtml(
  templateId: string,
  project: Project,
  brandKit: BrandKit,
  options?: TemplateBuildOptions,
): string {
  const tpl = getTemplate(templateId);
  if (!tpl) {
    throw new Error(`Unknown template id: '${templateId}'`);
  }
  return tpl.buildHtml(project, brandKit, options);
}
