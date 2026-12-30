import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Project } from "@nodircuts/schema";
import {
  NAMUNA_BRAND_KIT,
  createNamunaTemplateProjects,
  getTemplate,
  type TemplateBuildOptions,
  type TemplateDefinition,
} from "../index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATES_PKG_ROOT = path.resolve(__dirname, "..", "..");
export const REPO_ROOT = path.resolve(TEMPLATES_PKG_ROOT, "..", "..");
export const REPO_FIXTURES_DIR = path.join(REPO_ROOT, "tests", "fixtures");
export const GOLDENS_DIR = path.join(TEMPLATES_PKG_ROOT, "goldens");

export interface GoldenFrameCase {
  name: string;
  templateId: string;
  template: TemplateDefinition;
  project: Project;
  buildOptions: TemplateBuildOptions;
  timeSeconds: number;
  expectedWidth: number;
  expectedHeight: number;
  minSsim: number;
}

export function getGoldenFrameCases(): GoldenFrameCase[] {
  const samples = createNamunaTemplateProjects();
  const cases: Array<{
    name: string;
    templateId: string;
    buildOptions: TemplateBuildOptions;
    timeSeconds: number;
    expectedWidth: number;
    expectedHeight: number;
    minSsim: number;
  }> = [
    {
      name: "talking-head-reel",
      templateId: "talking-head-reel",
      buildOptions: { showGuides: false },
      timeSeconds: 0.5,
      expectedWidth: 1080,
      expectedHeight: 1920,
      minSsim: 0.99,
    },
    {
      name: "code-tech-reel",
      templateId: "code-tech-reel",
      buildOptions: { showGuides: false },
      timeSeconds: 2.5,
      expectedWidth: 1080,
      expectedHeight: 1920,
      minSsim: 0.99,
    },
    {
      name: "split-broll-reel",
      templateId: "split-broll-reel",
      buildOptions: { showGuides: false },
      timeSeconds: 5.0,
      expectedWidth: 1080,
      expectedHeight: 1920,
      minSsim: 0.99,
    },
    {
      name: "reel-cover",
      templateId: "reel-cover",
      buildOptions: { showGuides: false },
      timeSeconds: 0,
      expectedWidth: 1080,
      expectedHeight: 1920,
      minSsim: 0.995,
    },
    {
      name: "reel-cover-guides",
      templateId: "reel-cover",
      buildOptions: {
        showGuides: true,
        guideOverlays: { cover3x4: true, feed4x5: true, square1x1: true },
      },
      timeSeconds: 0,
      expectedWidth: 1080,
      expectedHeight: 1920,
      minSsim: 0.995,
    },
    {
      name: "tech-carousel-cover",
      templateId: "tech-carousel",
      buildOptions: { showGuides: false, slideIndex: 0 },
      timeSeconds: 0,
      expectedWidth: 1080,
      expectedHeight: 1350,
      minSsim: 0.995,
    },
    {
      name: "tech-carousel-body",
      templateId: "tech-carousel",
      buildOptions: { showGuides: false, slideIndex: 2 },
      timeSeconds: 0,
      expectedWidth: 1080,
      expectedHeight: 1350,
      minSsim: 0.995,
    },
    {
      name: "tech-carousel-summary",
      templateId: "tech-carousel",
      buildOptions: { showGuides: false, slideIndex: 4 },
      timeSeconds: 0,
      expectedWidth: 1080,
      expectedHeight: 1350,
      minSsim: 0.995,
    },
    {
      name: "single-quote-1080x1080",
      templateId: "single-quote",
      buildOptions: { showGuides: false, formatOverride: "single_1080x1080" },
      timeSeconds: 0,
      expectedWidth: 1080,
      expectedHeight: 1080,
      minSsim: 0.995,
    },
    {
      name: "single-quote-1080x1350",
      templateId: "single-quote",
      buildOptions: { showGuides: false, formatOverride: "single_1080x1350" },
      timeSeconds: 0,
      expectedWidth: 1080,
      expectedHeight: 1350,
      minSsim: 0.995,
    },
  ];

  return cases.map((c) => {
    const template = getTemplate(c.templateId);
    const project = samples[c.templateId];
    if (!template || !project) {
      throw new Error(`Missing template or sample project for '${c.templateId}'`);
    }
    return {
      ...c,
      template,
      project,
    };
  });
}

export { NAMUNA_BRAND_KIT };
