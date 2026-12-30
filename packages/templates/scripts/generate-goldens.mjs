import fsp from "node:fs/promises";
import path from "node:path";
import {
  GOLDENS_DIR,
  NAMUNA_BRAND_KIT,
  REPO_FIXTURES_DIR,
  TEMPLATES_PKG_ROOT,
  getGoldenFrameCases,
} from "../dist/testing/golden-cases.js";
import { renderTemplateFrameOffline } from "../dist/testing/render-helper.js";

async function main() {
  await fsp.mkdir(GOLDENS_DIR, { recursive: true });
  const workRoot = path.join(TEMPLATES_PKG_ROOT, ".tmp-goldens");
  const cases = getGoldenFrameCases();

  try {
    for (const item of cases) {
      const result = await renderTemplateFrameOffline({
        template: item.template,
        project: item.project,
        brandKit: NAMUNA_BRAND_KIT,
        buildOptions: item.buildOptions,
        timeSeconds: item.timeSeconds,
        assetSearchRoots: [REPO_FIXTURES_DIR],
        workRoot,
      });

      if (result.blockedOutboundRequests.length > 0) {
        throw new Error(
          `Outbound network requests blocked for ${item.name}: ${JSON.stringify(result.blockedOutboundRequests)}`,
        );
      }
      if (!result.loadedFontFaces.some((f) => f.startsWith("Schibsted Grotesk:"))) {
        throw new Error(
          `Schibsted Grotesk font did not load for ${item.name}: ${JSON.stringify(result.loadedFontFaces)}`,
        );
      }

      const outPath = path.join(GOLDENS_DIR, `${item.name}.png`);
      await fsp.writeFile(outPath, result.pngBuffer);
      process.stdout.write(
        `Generated ${item.name}.png (${result.width}x${result.height}, ${result.pngBuffer.length} bytes, fonts=${result.loadedFontFaces.length})\n`,
      );
    }
  } finally {
    await fsp.rm(workRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  process.stderr.write(`generate-goldens failed: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
