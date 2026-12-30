import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  GOLDENS_DIR,
  NAMUNA_BRAND_KIT,
  REPO_FIXTURES_DIR,
  TEMPLATES_PKG_ROOT,
  getGoldenFrameCases,
} from "../testing/golden-cases.js";
import {
  comparePngSsimWithFfmpeg,
  renderTemplateFrameOffline,
} from "../testing/render-helper.js";

const WORK_ROOT = path.join(TEMPLATES_PKG_ROOT, ".tmp-golden-test");

describe("@nodircuts/templates golden frames (HyperFrames + FFmpeg SSIM)", () => {
  afterAll(async () => {
    await fsp.rm(WORK_ROOT, { recursive: true, force: true });
  });

  const cases = getGoldenFrameCases();

  for (const item of cases) {
    it(
      `renders '${item.name}' offline with Schibsted Grotesk and matches committed golden (SSIM >= ${item.minSsim})`,
      { timeout: 45_000 },
      async () => {
        const goldenPath = path.join(GOLDENS_DIR, `${item.name}.png`);
        expect(fs.existsSync(goldenPath)).toBe(true);

        const rendered = await renderTemplateFrameOffline({
          template: item.template,
          project: item.project,
          brandKit: NAMUNA_BRAND_KIT,
          buildOptions: item.buildOptions,
          timeSeconds: item.timeSeconds,
          assetSearchRoots: [REPO_FIXTURES_DIR],
          workRoot: WORK_ROOT,
        });

        expect(rendered.blockedOutboundRequests).toEqual([]);
        expect(rendered.width).toBe(item.expectedWidth);
        expect(rendered.height).toBe(item.expectedHeight);
        expect(rendered.loadedFontFaces.some((f) => f.startsWith("Schibsted Grotesk:"))).toBe(true);
        expect(rendered.pngBuffer.length).toBeGreaterThan(2048);

        await fsp.mkdir(WORK_ROOT, { recursive: true });
        const actualPath = path.join(WORK_ROOT, `actual-${item.name}.png`);
        await fsp.writeFile(actualPath, rendered.pngBuffer);

        const metrics = await comparePngSsimWithFfmpeg(actualPath, goldenPath);
        expect(metrics.width).toBe(item.expectedWidth);
        expect(metrics.height).toBe(item.expectedHeight);
        expect(metrics.ssim).toBeGreaterThanOrEqual(item.minSsim);
      },
    );
  }
});
