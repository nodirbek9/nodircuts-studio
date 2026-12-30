import fs from "node:fs";
import fsp from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import type { BrandKit, Project } from "@nodircuts/schema";
import type { TemplateBuildOptions, TemplateDefinition } from "./types.js";

const FONT_WEIGHTS = [400, 500, 600, 700, 800, 900] as const;

export function resolveSchibstedGroteskFilesDir(): string {
  const req = createRequire(import.meta.url);
  const pkgJsonPath = req.resolve("@fontsource/schibsted-grotesk/package.json");
  const filesDir = path.join(path.dirname(pkgJsonPath), "files");
  if (!fs.existsSync(filesDir)) {
    throw new Error(`Missing @fontsource/schibsted-grotesk files directory: ${filesDir}`);
  }
  return filesDir;
}

export interface StagedComposition {
  outputDir: string;
  indexHtmlPath: string;
  fontFiles: string[];
  assetMap: Record<string, string>;
}

/**
 * Stage a template HTML composition + local Schibsted Grotesk latin .woff2 fonts +
 * referenced local media assets into `outputDir` for 100% offline HyperFrames rendering.
 */
export async function stageTemplateComposition(params: {
  outputDir: string;
  template: TemplateDefinition;
  project: Project;
  brandKit: BrandKit;
  buildOptions?: TemplateBuildOptions;
  assetSearchRoots?: readonly string[];
}): Promise<StagedComposition> {
  const { outputDir, template, project, brandKit } = params;
  const fontsOutDir = path.join(outputDir, "fonts");
  const assetsOutDir = path.join(outputDir, "assets");
  await fsp.mkdir(fontsOutDir, { recursive: true });
  await fsp.mkdir(assetsOutDir, { recursive: true });

  const fontSrcDir = resolveSchibstedGroteskFilesDir();
  const fontFiles: string[] = [];
  for (const style of ["normal", "italic"] as const) {
    for (const weight of FONT_WEIGHTS) {
      const fileName = `schibsted-grotesk-latin-${weight}-${style}.woff2`;
      const src = path.join(fontSrcDir, fileName);
      if (!fs.existsSync(src)) {
        throw new Error(`Missing bundled Schibsted Grotesk font file: ${src}`);
      }
      const dest = path.join(fontsOutDir, fileName);
      await fsp.copyFile(src, dest);
      fontFiles.push(dest);
    }
  }

  const assetMap: Record<string, string> = { ...(params.buildOptions?.assetMap ?? {}) };
  const candidateAssetPaths = new Set<string>();
  for (const layer of project.layers) {
    if (layer.assetPath) candidateAssetPaths.add(layer.assetPath);
  }
  if (brandKit.logo?.assetPath) {
    candidateAssetPaths.add(brandKit.logo.assetPath);
  }

  const searchRoots = (params.assetSearchRoots ?? []).map((r) => path.resolve(r));

  let assetIdx = 1;
  for (const rawAsset of candidateAssetPaths) {
    if (assetMap[rawAsset]) continue;
    const resolved = resolveLocalAssetFile(rawAsset, searchRoots);
    if (!resolved) continue;
    const ext = path.extname(resolved).replace(/[^a-zA-Z0-9.]/g, "") || ".bin";
    const base = path
      .basename(resolved, path.extname(resolved))
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 40);
    const outName = `${assetIdx++}-${base}${ext}`;
    await fsp.copyFile(resolved, path.join(assetsOutDir, outName));
    assetMap[rawAsset] = `./assets/${outName}`;
  }

  const html = template.buildHtml(project, brandKit, {
    ...params.buildOptions,
    fontBaseUrl: "./fonts",
    assetMap,
  });

  const indexHtmlPath = path.join(outputDir, "index.html");
  await fsp.writeFile(indexHtmlPath, html, "utf8");

  return {
    outputDir,
    indexHtmlPath,
    fontFiles,
    assetMap,
  };
}

function resolveLocalAssetFile(
  rawPath: string,
  searchRoots: readonly string[],
): string | null {
  if (!rawPath || /^(https?:|data:|javascript:)/i.test(rawPath)) {
    return null;
  }
  if (path.isAbsolute(rawPath)) {
    const resolved = path.resolve(rawPath);
    if (searchRoots.length > 0) {
      const inside = searchRoots.some(
        (root) => resolved === root || resolved.startsWith(root + path.sep),
      );
      if (!inside) return null;
    }
    return fs.existsSync(resolved) && fs.statSync(resolved).isFile() ? resolved : null;
  }
  for (const root of searchRoots) {
    const candidate = path.resolve(root, rawPath);
    if (!candidate.startsWith(root + path.sep) && candidate !== root) {
      continue;
    }
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}
