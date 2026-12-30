import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { V1_TEMPLATES } from "@nodircuts/core";
import {
  TemplateSpecSchema,
  createDefaultBrandKit,
  createDefaultProject,
} from "@nodircuts/schema";
import {
  TEMPLATES,
  buildTemplateHtml,
  createNamunaTemplateProjects,
  escapeHtml,
  getTemplate,
  listTemplateDefinitions,
  NAMUNA_BRAND_KIT,
  stageTemplateComposition,
  validateCarouselSlides,
} from "../index.js";
import { REPO_FIXTURES_DIR, TEMPLATES_PKG_ROOT } from "../testing/golden-cases.js";

describe("@nodircuts/templates", () => {
  it("exports all 6 v1 templates matching V1_TEMPLATES metadata and TemplateSpecSchema", () => {
    expect(TEMPLATES).toHaveLength(6);
    expect(TEMPLATES.map((t) => t.id)).toEqual(V1_TEMPLATES.map((t) => t.id));

    for (const tpl of TEMPLATES) {
      const parsed = TemplateSpecSchema.parse(tpl);
      expect(parsed.id).toBe(tpl.id);
      const spec = V1_TEMPLATES.find((v) => v.id === tpl.id)!;
      expect(tpl.name).toBe(spec.name);
      expect(tpl.supportedFormats).toEqual(spec.supportedFormats);
      expect(tpl.defaultDuration).toBe(spec.defaultDuration);
      expect(tpl.supportsCropGuides).toBe(spec.supportsCropGuides);
      expect(tpl.slots).toEqual(spec.slots);
    }

    expect(listTemplateDefinitions("reel_1080x1920").map((t) => t.id)).toEqual([
      "talking-head-reel",
      "code-tech-reel",
      "split-broll-reel",
    ]);
    expect(listTemplateDefinitions("cover_1080x1920").map((t) => t.id)).toEqual(["reel-cover"]);
    expect(listTemplateDefinitions("carousel_1080x1350").map((t) => t.id)).toEqual([
      "tech-carousel",
    ]);
    expect(listTemplateDefinitions("single_1080x1080").map((t) => t.id)).toEqual(["single-quote"]);
    expect(listTemplateDefinitions("single_1080x1350").map((t) => t.id)).toEqual(["single-quote"]);
  });

  it("emits canonical HyperFrames attributes, local Schibsted Grotesk @font-face, zero external URLs, and NAMUNA labels", () => {
    const samples = createNamunaTemplateProjects();

    for (const tpl of TEMPLATES) {
      const project = samples[tpl.id]!;
      expect(project).toBeDefined();
      const html = tpl.buildHtml(project, NAMUNA_BRAND_KIT, { showGuides: false });

      expect(html).toContain('lang="uz-Latn"');
      expect(html).toContain('data-root="true"');
      expect(html).toContain(`data-composition-id="${tpl.id}-${project.id}`);
      expect(html).toContain("data-width=");
      expect(html).toContain("data-height=");
      expect(html).toContain("data-duration=");
      expect(html).toContain("data-start=");
      expect(html).toContain("data-track-index=");

      // No legacy attributes or FPS attribute
      expect(html).not.toContain("data-fps=");
      expect(html).not.toContain("data-end=");
      expect(html).not.toContain("data-layer=");

      // Local Schibsted Grotesk font declarations & zero Google Fonts / jsDelivr CDN
      expect(html).toContain("font-family: 'Schibsted Grotesk'");
      expect(html).toContain("./fonts/schibsted-grotesk-latin-400-normal.woff2");
      expect(html).toContain("./fonts/schibsted-grotesk-latin-700-normal.woff2");
      expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net/i);

      // Honesty label on synthetic samples
      expect(html).toContain("NAMUNA");
    }
  });

  it("HTML-escapes untrusted script, caption, slide, and layer strings against XSS (E13)", () => {
    const xssPayload = `<script>alert("xss")</script><img src=x onerror="evil()">`;
    const project = createDefaultProject({
      id: "xss-test",
      title: xssPayload,
      format: "single_1080x1080",
      createdAt: "2026-12-30T00:00:00.000Z",
      layers: [
        {
          id: "quote",
          type: "text",
          frame: { x: 0, y: 0, width: 800, height: 400, rotation: 0 },
          start: 0,
          end: 1,
          text: xssPayload,
          assetPath: "https://evil.example.com/steal.png",
          createdBy: "claude",
        },
      ],
      captions: [
        {
          id: "c1",
          text: `Matn ${xssPayload}`,
          start: 0.1,
          end: 1.0,
          emphasis: [],
          source: "script",
        },
      ],
    });

    for (const tpl of TEMPLATES) {
      const html = tpl.buildHtml(project, NAMUNA_BRAND_KIT);
      expect(html).not.toContain("<script>alert");
      expect(html).not.toContain('onerror="evil()"');
      expect(html).not.toContain("https://evil.example.com");
      expect(html).toContain(escapeHtml(xssPayload));
    }
  });

  it("normalizes Uzbek apostrophes to canonical U+02BB / U+02BC by default and supports ASCII toggle", () => {
    const project = createDefaultProject({
      id: "apostrophe-test",
      title: "Yangi o'zgarish va g'oya: ma'lumot e'lon qilindi",
      format: "reel_1080x1920",
      createdAt: "2026-12-30T00:00:00.000Z",
      captions: [
        {
          id: "c1",
          text: "O'zbekiston va Finder'da ma'lumot",
          start: 0.1,
          end: 1.5,
          emphasis: ["O'zbekiston"],
          source: "script",
        },
      ],
    });

    const typographicHtml = buildTemplateHtml("talking-head-reel", project, NAMUNA_BRAND_KIT);
    expect(typographicHtml).toContain("o\u02BBzgarish");
    expect(typographicHtml).toContain("g\u02BBoya");
    expect(typographicHtml).toContain("ma\u02BClumot");
    expect(typographicHtml).toContain("e\u02BClon");
    expect(typographicHtml).toContain("O\u02BBzbekiston");
    expect(typographicHtml).toContain("Finder\u02BCda");

    const asciiBrand = createDefaultBrandKit({ apostropheStyle: "ascii" });
    const asciiHtml = buildTemplateHtml("talking-head-reel", project, asciiBrand);
    expect(asciiHtml).toContain("o&#39;zgarish");
    expect(asciiHtml).toContain("ma&#39;lumot");
    expect(asciiHtml).not.toContain("\u02BB");
    expect(asciiHtml).not.toContain("\u02BC");
  });

  it("toggles guide overlays when showGuides=true and strips ALL guides when showGuides=false", () => {
    const samples = createNamunaTemplateProjects();
    const cover = samples["reel-cover"]!;
    const coverTpl = getTemplate("reel-cover")!;

    const exportHtml = coverTpl.buildHtml(cover, NAMUNA_BRAND_KIT, { showGuides: false });
    expect(exportHtml).not.toContain("data-guide=");

    const previewDefaultGuides = coverTpl.buildHtml(cover, NAMUNA_BRAND_KIT, { showGuides: true });
    expect(previewDefaultGuides).toContain('data-guide="cover-3x4"');
    expect(previewDefaultGuides).not.toContain('data-guide="feed-4x5"');
    expect(previewDefaultGuides).not.toContain('data-guide="square-1x1"');

    const previewAllGuides = coverTpl.buildHtml(cover, NAMUNA_BRAND_KIT, {
      showGuides: true,
      guideOverlays: { cover3x4: true, feed4x5: true, square1x1: true },
    });
    expect(previewAllGuides).toContain('data-guide="cover-3x4"');
    expect(previewAllGuides).toContain('data-guide="feed-4x5"');
    expect(previewAllGuides).toContain('data-guide="square-1x1"');

    const reel = samples["talking-head-reel"]!;
    const reelGuides = buildTemplateHtml("talking-head-reel", reel, NAMUNA_BRAND_KIT, {
      showGuides: true,
    });
    expect(reelGuides).toContain('data-guide="reel-safe-area"');
    const reelExport = buildTemplateHtml("talking-head-reel", reel, NAMUNA_BRAND_KIT);
    expect(reelExport).not.toContain("data-guide=");
  });

  it("supports single-quote in both 1080x1080 and 1080x1350 and validates tech-carousel 3-7 body slides (E24)", () => {
    const samples = createNamunaTemplateProjects();
    const quoteProject = samples["single-quote"]!;
    const quoteTpl = getTemplate("single-quote")!;

    const sqHtml = quoteTpl.buildHtml(quoteProject, NAMUNA_BRAND_KIT, {
      formatOverride: "single_1080x1080",
    });
    expect(sqHtml).toContain('data-width="1080"');
    expect(sqHtml).toContain('data-height="1080"');

    const portraitHtml = quoteTpl.buildHtml(quoteProject, NAMUNA_BRAND_KIT, {
      formatOverride: "single_1080x1350",
    });
    expect(portraitHtml).toContain('data-width="1080"');
    expect(portraitHtml).toContain('data-height="1350"');

    const carouselProject = samples["tech-carousel"]!;
    expect(validateCarouselSlides(carouselProject)).toMatchObject({
      valid: true,
      bodyCount: 3,
      totalCount: 5,
      status: "pass",
    });

    const tooFew = {
      ...carouselProject,
      slides: carouselProject.slides.slice(0, 3), // cover + 1 body
    };
    expect(validateCarouselSlides(tooFew)).toMatchObject({
      valid: false,
      status: "fail",
    });

    const slide2Html = buildTemplateHtml("tech-carousel", carouselProject, NAMUNA_BRAND_KIT, {
      slideIndex: 2,
    });
    expect(slide2Html).toContain('data-slide-index="2"');
    expect(slide2Html).toContain('data-slide-kind="body"');
    expect(slide2Html).toContain("02-QADAM");
  });

  it("stages local Schibsted Grotesk fonts + local assets safely, rejects traversal/remote assets, and omits NAMUNA when isSample=false", async () => {
    const tmpRoot = path.join(TEMPLATES_PKG_ROOT, ".tmp-stage-test");
    await fsp.mkdir(tmpRoot, { recursive: true });
    try {
      const project = createDefaultProject({
        id: "prod-reel-1",
        title: "Haqiqiy loyiha",
        format: "reel_1080x1920",
        isSample: false,
        createdAt: "2026-12-30T00:00:00.000Z",
        layers: [
          {
            id: "video",
            type: "video",
            frame: { x: 0, y: 0, width: 1080, height: 1920, rotation: 0 },
            start: 0,
            end: 10,
            assetPath: "namuna-10s.mp4",
            createdBy: "owner",
          },
          {
            id: "evil-traversal",
            type: "image",
            frame: { x: 0, y: 0, width: 200, height: 200, rotation: 0 },
            start: 0,
            end: 5,
            assetPath: "../../../etc/passwd",
            createdBy: "claude",
          },
        ],
      });

      const staged = await stageTemplateComposition({
        outputDir: path.join(tmpRoot, "comp"),
        template: getTemplate("talking-head-reel")!,
        project,
        brandKit: NAMUNA_BRAND_KIT,
        assetSearchRoots: [REPO_FIXTURES_DIR],
      });

      expect(staged.fontFiles).toHaveLength(12);
      expect(fs.existsSync(staged.indexHtmlPath)).toBe(true);
      expect(staged.assetMap["namuna-10s.mp4"]).toMatch(/^\.\/assets\/\d+-namuna-10s\.mp4$/);
      expect(staged.assetMap["../../../etc/passwd"]).toBeUndefined();

      const html = await fsp.readFile(staged.indexHtmlPath, "utf8");
      expect(html).not.toContain(">NAMUNA<");
      expect(html).not.toContain("/etc/passwd");
      expect(html).toContain(staged.assetMap["namuna-10s.mp4"]!);

      expect(() =>
        buildTemplateHtml("does-not-exist", project, NAMUNA_BRAND_KIT),
      ).toThrow(/Unknown template id/);
    } finally {
      await fsp.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
