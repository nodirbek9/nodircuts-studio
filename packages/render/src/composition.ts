import * as fs from "node:fs/promises";
import * as path from "node:path";
import { normalizeUzbekApostrophes, uzbekMatchKey } from "@nodircuts/core";
import type { BrandKit, Caption, Layer, Project, Slide } from "@nodircuts/schema";
import { FORMAT_DIMENSIONS } from "@nodircuts/schema";
import { resolveFontFilesDir } from "./env.js";
import { probeMedia } from "./ffmpeg.js";

const FONT_WEIGHTS = [400, 500, 600, 700, 800, 900] as const;

export interface BuildCompositionOptions {
  slideIndex?: number;
  showGuides?: boolean;
  guideCrop?: "3:4" | "4:5" | "1:1";
  baseFontHref?: string;
  assetUrlMap?: Record<string, string>;
  durationOverride?: number;
  disableVideoElements?: boolean;
}

export interface StagedComposition {
  dir: string;
  indexHtmlPath: string;
  html: string;
  assetUrlMap: Record<string, string>;
  skippedAssets: Array<{ path: string; reason: string }>;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttr(raw: string): string {
  return escapeHtml(raw);
}

function safeCssColor(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[0-9.]+)?\s*\)$/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed === "transparent") return trimmed;
  return fallback;
}

function safeNumber(raw: unknown, fallback: number, min = -10000, max = 10000): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

export function buildSchibstedGroteskFontCss(baseHref = "./fonts"): string {
  const cleanBase = baseHref.replace(/\/+$/, "");
  return FONT_WEIGHTS.map(
    (w) => `@font-face {
  font-family: 'Schibsted Grotesk';
  font-style: normal;
  font-weight: ${w};
  font-display: block;
  src: url('${escapeAttr(cleanBase)}/schibsted-grotesk-latin-${w}-normal.woff2') format('woff2');
}`,
  ).join("\n");
}

function renderCaptionWordsHtml(caption: Caption, brandKit: BrandKit): string {
  const normalized = normalizeUzbekApostrophes(caption.text, brandKit.apostropheStyle);
  const emphasisKeys = new Set(
    caption.emphasis.map((e) => uzbekMatchKey(e)).filter((k) => k.length > 0),
  );
  const tokens = normalized.split(/\s+/).filter((t) => t.length > 0);
  if (tokens.length === 0) return "";

  return tokens
    .map((tok) => {
      const stripped = tok.replace(/^[.,!?;:"()[\]{}]+|[.,!?;:"()[\]{}]+$/g, "");
      const key = uzbekMatchKey(stripped);
      if (key && emphasisKeys.has(key)) {
        return `<span class="hl">${escapeHtml(tok)}</span>`;
      }
      return `<span>${escapeHtml(tok)}</span>`;
    })
    .join(" ");
}

function renderLayerHtml(
  layer: Layer,
  trackIndex: number,
  brandKit: BrandKit,
  assetUrlMap: Record<string, string>,
  duration: number,
): string {
  const start = Math.max(0, layer.start);
  const dur = Math.max(0.05, Math.min(duration - start, layer.end - start));
  const style = layer.style ?? {};
  const baseBox = `position:absolute;left:${layer.frame.x}px;top:${layer.frame.y}px;width:${layer.frame.width}px;height:${layer.frame.height}px;transform:rotate(${layer.frame.rotation}deg);`;

  if (layer.type === "video") {
    const src = layer.assetPath ? assetUrlMap[layer.assetPath] : undefined;
    if (!src) return "";
    return `<video id="${escapeAttr(layer.id)}" data-layer-id="${escapeAttr(layer.id)}" data-start="${start}" data-duration="${dur}" data-track-index="${trackIndex}" src="${escapeAttr(src)}" style="${baseBox}object-fit:cover;display:block;" playsinline preload="auto"></video>`;
  }

  if (layer.type === "image" || layer.type === "logo") {
    const src = layer.assetPath ? assetUrlMap[layer.assetPath] : undefined;
    if (src) {
      return `<img id="${escapeAttr(layer.id)}" data-layer-id="${escapeAttr(layer.id)}" data-start="${start}" data-duration="${dur}" data-track-index="${trackIndex}" src="${escapeAttr(src)}" alt="" style="${baseBox}object-fit:contain;display:block;" />`;
    }
    const label = layer.text ? normalizeUzbekApostrophes(layer.text, brandKit.apostropheStyle) : "LOGO";
    return `<div id="${escapeAttr(layer.id)}" data-layer-id="${escapeAttr(layer.id)}" data-start="${start}" data-duration="${dur}" data-track-index="${trackIndex}" style="${baseBox}display:flex;align-items:center;justify-content:center;background:${brandKit.colors.card};border:1px solid ${brandKit.colors.line};border-radius:12px;color:${brandKit.colors.text};font-size:24px;font-weight:700;">${escapeHtml(label)}</div>`;
  }

  if (layer.type === "shape") {
    const bg = safeCssColor(style.backgroundColor, brandKit.colors.card);
    const border = safeCssColor(style.borderColor, brandKit.colors.line);
    const radius = safeNumber(style.borderRadius, 12, 0, 200);
    return `<div id="${escapeAttr(layer.id)}" data-layer-id="${escapeAttr(layer.id)}" data-start="${start}" data-duration="${dur}" data-track-index="${trackIndex}" style="${baseBox}background:${bg};border:1px solid ${border};border-radius:${radius}px;"></div>`;
  }

  if (layer.type === "text") {
    const text = normalizeUzbekApostrophes(layer.text ?? "", brandKit.apostropheStyle);
    const fontSize = safeNumber(style.fontSize, 48, 12, 180);
    const fontWeight = safeNumber(style.fontWeight, 700, 400, 900);
    const color = safeCssColor(style.color, brandKit.colors.text);
    const bg = safeCssColor(style.backgroundColor, "transparent");
    const align =
      style.textAlign === "left" || style.textAlign === "right" ? style.textAlign : "center";
    const radius = safeNumber(style.borderRadius, 12, 0, 100);
    const pad = bg === "transparent" ? "0" : "16px 24px";
    return `<div id="${escapeAttr(layer.id)}" data-layer-id="${escapeAttr(layer.id)}" data-layer-kind="text" data-start="${start}" data-duration="${dur}" data-track-index="${trackIndex}" style="${baseBox}display:flex;align-items:center;justify-content:${align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center"};padding:${pad};background:${bg};border-radius:${radius}px;color:${color};font-family:'Schibsted Grotesk',sans-serif;font-size:${fontSize}px;font-weight:${fontWeight};line-height:1.18;text-align:${align};word-break:normal;overflow-wrap:break-word;">${escapeHtml(text)}</div>`;
  }

  return "";
}

function renderSlideHtml(
  slide: Slide,
  width: number,
  height: number,
  brandKit: BrandKit,
  duration: number,
): string {
  const title = normalizeUzbekApostrophes(slide.title, brandKit.apostropheStyle);
  const body = slide.body ? normalizeUzbekApostrophes(slide.body, brandKit.apostropheStyle) : "";
  const badge =
    slide.kind === "cover"
      ? "MUQOVA"
      : slide.kind === "summary"
        ? "XULOSA"
        : `${String(slide.index).padStart(2, "0")}`;

  return `<div id="slide-${escapeAttr(slide.id)}" data-slide-index="${slide.index}" data-start="0" data-duration="${duration}" data-track-index="1" style="position:absolute;left:64px;top:96px;width:${width - 128}px;height:${height - 192}px;display:flex;flex-direction:column;justify-content:center;gap:28px;padding:56px;background:${brandKit.colors.card};border:2px solid ${brandKit.colors.line};border-radius:16px;">
  <div style="display:inline-flex;align-self:flex-start;padding:8px 18px;border-radius:8px;background:${brandKit.colors.accent};color:${brandKit.colors.bg};font-size:22px;font-weight:800;letter-spacing:0.04em;">${escapeHtml(badge)}</div>
  <div data-layer-kind="text" style="color:${brandKit.colors.text};font-size:64px;font-weight:800;line-height:1.12;letter-spacing:-0.02em;">${escapeHtml(title)}</div>
  ${body ? `<div data-layer-kind="text" style="color:${brandKit.colors.quiet};font-size:34px;font-weight:500;line-height:1.35;">${escapeHtml(body)}</div>` : ""}
</div>`;
}

function renderGuidesOverlayHtml(
  project: Project,
  width: number,
  height: number,
  brandKit: BrandKit,
  crop: "3:4" | "4:5" | "1:1",
): string {
  if (project.format === "reel_1080x1920") {
    const sa = brandKit.safeAreas.reel;
    const safeW = width - sa.left - sa.right;
    const safeH = height - sa.top - sa.bottom;
    return `<div id="safe-area-guides" data-guide-overlay="true" style="position:absolute;inset:0;pointer-events:none;z-index:999;">
  <div style="position:absolute;left:${sa.left}px;top:${sa.top}px;width:${safeW}px;height:${safeH}px;border:2px dashed #d1fe17;border-radius:8px;"></div>
</div>`;
  }
  if (project.format === "cover_1080x1920") {
    const cropMap = {
      "3:4": { y: 240, h: 1440 },
      "4:5": { y: 285, h: 1350 },
      "1:1": { y: 420, h: 1080 },
    }[crop];
    return `<div id="cover-crop-guide" data-guide-overlay="true" style="position:absolute;inset:0;pointer-events:none;z-index:999;">
  <div style="position:absolute;left:0;top:${cropMap.y}px;width:${width}px;height:${cropMap.h}px;border-top:2px dashed #d1fe17;border-bottom:2px dashed #d1fe17;"></div>
</div>`;
  }
  return "";
}

/**
 * Build an offline, HTML-escaped HyperFrames 0.10.81 composition HTML document.
 * Always declares local Schibsted Grotesk @font-face rules so HyperFrames makes zero network calls.
 */
export function buildCompositionHtml(
  project: Project,
  brandKit: BrandKit,
  options?: BuildCompositionOptions,
): string {
  const dims = FORMAT_DIMENSIONS[project.format];
  const duration = Math.max(0.1, options?.durationOverride ?? project.duration);
  const assetUrlMap = options?.assetUrlMap ?? {};
  const showGuides = options?.showGuides === true;
  const slideIndex = options?.slideIndex;

  const layers = project.layers.filter((l) => {
    if (options?.disableVideoElements && l.type === "video") return false;
    if (slideIndex !== undefined && l.slideIndex !== undefined && l.slideIndex !== slideIndex) {
      return false;
    }
    return true;
  });

  // Ensure imported primary video/audio assets still render/mix if no explicit layer exists
  const hasExplicitVideoLayer = layers.some((l) => l.type === "video" && l.assetPath && assetUrlMap[l.assetPath]);
  let autoVideoHtml = "";
  if (!hasExplicitVideoLayer && !options?.disableVideoElements) {
    const videoAsset = project.assets.find((a) => a.kind === "video" && assetUrlMap[a.path]);
    if (videoAsset) {
      const src = assetUrlMap[videoAsset.path]!;
      autoVideoHtml = `<video id="auto-source-video" data-layer-id="auto-source-video" data-start="0" data-duration="${duration}" data-track-index="0" src="${escapeAttr(src)}" style="position:absolute;left:0;top:0;width:${dims.width}px;height:${dims.height}px;object-fit:cover;display:block;" playsinline preload="auto"></video>`;
    }
  }
  const audioAsset = project.assets.find((a) => a.kind === "audio" && assetUrlMap[a.path]);
  const autoAudioHtml = audioAsset
    ? `<audio id="auto-source-audio" data-start="0" data-duration="${duration}" data-track-index="0" src="${escapeAttr(assetUrlMap[audioAsset.path]!)}" preload="auto"></audio>`
    : "";

  const layerHtmlList = layers.map((layer, idx) =>
    renderLayerHtml(layer, idx + 1, brandKit, assetUrlMap, duration),
  );

  let slidesHtml = "";
  if (project.slides.length > 0) {
    const activeSlide =
      slideIndex !== undefined
        ? project.slides.find((s) => s.index === slideIndex) ?? project.slides[0]
        : project.slides[0];
    if (activeSlide) {
      slidesHtml = renderSlideHtml(activeSlide, dims.width, dims.height, brandKit, duration);
    }
  } else if (
    layers.length === 0 &&
    !autoVideoHtml &&
    project.captions.length === 0
  ) {
    // Fallback title card when a project has no layers or media yet
    const safeTitle = normalizeUzbekApostrophes(project.title, brandKit.apostropheStyle);
    slidesHtml = `<div id="project-placeholder-card" data-start="0" data-duration="${duration}" data-track-index="1" style="position:absolute;left:65px;top:360px;width:${dims.width - 185}px;padding:40px;background:${brandKit.colors.card};border:1px solid ${brandKit.colors.line};border-radius:16px;">
  <div data-layer-kind="text" style="color:${brandKit.colors.text};font-size:52px;font-weight:700;line-height:1.18;">${escapeHtml(safeTitle)}</div>
</div>`;
  }

  const safeReel = brandKit.safeAreas.reel;
  const captionBoxLeft = project.format === "reel_1080x1920" ? safeReel.left : 64;
  const captionBoxWidth =
    project.format === "reel_1080x1920" ? dims.width - safeReel.left - safeReel.right : dims.width - 128;
  const captionBoxTop =
    project.format === "reel_1080x1920"
      ? Math.max(safeReel.top, dims.height - safeReel.bottom - 164)
      : dims.height - 260;

  const captionsHtml = project.captions
    .map((cap, idx) => {
      const start = Math.max(0, cap.start);
      const dur = Math.max(0.05, cap.end - start);
      const wordsHtml = renderCaptionWordsHtml(cap, brandKit);
      return `<div id="cap-${escapeAttr(cap.id)}-${idx}" class="caption-cue" data-caption-id="${escapeAttr(cap.id)}" data-start="${start}" data-duration="${dur}" data-track-index="10">
  <div class="caption-card" data-layer-kind="text">${wordsHtml}</div>
</div>`;
    })
    .join("\n");

  const fontCss = buildSchibstedGroteskFontCss(options?.baseFontHref ?? "./fonts");
  const capStyle = brandKit.captionStyle;
  const captionFontSize = Math.min(capStyle.fontSize, 48);

  return `<!doctype html>
<html lang="uz-Latn">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=${dims.width}, height=${dims.height}, initial-scale=1" />
    <title>${escapeHtml(project.title)}</title>
    <style>
${fontCss}

*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: ${dims.width}px;
  height: ${dims.height}px;
  overflow: hidden;
  background: ${brandKit.colors.bg};
  color: ${brandKit.colors.text};
  font-family: 'Schibsted Grotesk', sans-serif;
  -webkit-font-smoothing: antialiased;
}
#root {
  position: relative;
  width: ${dims.width}px;
  height: ${dims.height}px;
  overflow: hidden;
  background: ${brandKit.colors.bg};
  font-family: 'Schibsted Grotesk', sans-serif;
}
.caption-cue {
  position: absolute;
  left: ${captionBoxLeft}px;
  width: ${captionBoxWidth}px;
  top: ${captionBoxTop}px;
  min-height: 120px;
  max-height: 164px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 200;
}
.caption-card {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 12px;
  max-width: ${captionBoxWidth - 16}px;
  padding: 16px 24px;
  background: ${brandKit.colors.card};
  border: 2px solid ${brandKit.colors.line};
  border-radius: 16px;
  color: ${safeCssColor(capStyle.textColor, brandKit.colors.text)};
  font-family: 'Schibsted Grotesk', sans-serif;
  font-size: ${captionFontSize}px;
  font-weight: 700;
  line-height: ${capStyle.lineHeight};
  text-align: center;
}
.caption-card .hl {
  display: inline-block;
  padding: 2px 12px;
  border-radius: 8px;
  background: ${safeCssColor(capStyle.highlightColor, brandKit.colors.accent)};
  color: #030304;
  font-weight: 800;
}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="${escapeAttr(project.id)}" data-root="true" data-width="${dims.width}" data-height="${dims.height}" data-duration="${duration}">
      ${autoVideoHtml}
      ${autoAudioHtml}
      ${layerHtmlList.join("\n      ")}
      ${slidesHtml}
      ${captionsHtml}
      ${showGuides ? renderGuidesOverlayHtml(project, dims.width, dims.height, brandKit, options?.guideCrop ?? "3:4") : ""}
    </div>
  </body>
</html>
`;
}

async function isPlayableMediaFile(filePath: string, kindHint?: "video" | "image" | "logo" | "audio"): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile() || stat.size === 0) return false;
    if (kindHint === "video") {
      const probe = await probeMedia(filePath);
      return probe.hasVideo && (probe.durationSec ?? 0) > 0;
    }
    if (kindHint === "audio") {
      const probe = await probeMedia(filePath);
      return probe.hasAudio;
    }
    const fh = await fs.open(filePath, "r");
    const buf = Buffer.alloc(16);
    await fh.read(buf, 0, 16, 0);
    await fh.close();
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isWebp = buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
    const textHead = buf.toString("utf8").trimStart();
    const isSvg = textHead.startsWith("<svg") || textHead.startsWith("<?xml");
    return isPng || isJpeg || isWebp || isSvg;
  } catch {
    return false;
  }
}

/**
 * Materialize an isolated HyperFrames composition directory containing index.html,
 * local Schibsted Grotesk WOFF2 fonts, and validated local asset files.
 */
export async function stageCompositionDir(
  targetDir: string,
  project: Project,
  brandKit: BrandKit,
  options?: Omit<BuildCompositionOptions, "assetUrlMap" | "baseFontHref">,
): Promise<StagedComposition> {
  const fontsDir = path.join(targetDir, "fonts");
  const assetsDir = path.join(targetDir, "assets");
  await fs.mkdir(fontsDir, { recursive: true });
  await fs.mkdir(assetsDir, { recursive: true });

  const srcFontFilesDir = resolveFontFilesDir();
  for (const weight of FONT_WEIGHTS) {
    const fileName = `schibsted-grotesk-latin-${weight}-normal.woff2`;
    await fs.copyFile(path.join(srcFontFilesDir, fileName), path.join(fontsDir, fileName));
  }

  const assetUrlMap: Record<string, string> = {};
  const skippedAssets: Array<{ path: string; reason: string }> = [];
  const candidatePaths = new Map<string, "video" | "image" | "logo" | "audio">();

  for (const layer of project.layers) {
    if (layer.assetPath && (layer.type === "video" || layer.type === "image" || layer.type === "logo")) {
      candidatePaths.set(layer.assetPath, layer.type);
    }
  }
  for (const asset of project.assets) {
    if (asset.kind === "video" || asset.kind === "image" || asset.kind === "audio") {
      if (!candidatePaths.has(asset.path)) {
        candidatePaths.set(asset.path, asset.kind);
      }
    }
  }
  if (brandKit.logo?.assetPath && !candidatePaths.has(brandKit.logo.assetPath)) {
    candidatePaths.set(brandKit.logo.assetPath, "logo");
  }

  let assetCounter = 1;
  for (const [srcPath, kindHint] of candidatePaths.entries()) {
    const valid = await isPlayableMediaFile(srcPath, kindHint);
    if (!valid) {
      skippedAssets.push({
        path: srcPath,
        reason: `Asset is missing or not a valid ${kindHint} stream/image.`,
      });
      continue;
    }
    const ext = path.extname(srcPath) || (kindHint === "video" ? ".mp4" : ".png");
    const destName = `asset-${assetCounter++}${ext}`;
    await fs.copyFile(srcPath, path.join(assetsDir, destName));
    assetUrlMap[srcPath] = `./assets/${destName}`;
  }

  const html = buildCompositionHtml(project, brandKit, {
    ...options,
    baseFontHref: "./fonts",
    assetUrlMap,
  });

  const indexHtmlPath = path.join(targetDir, "index.html");
  await fs.writeFile(indexHtmlPath, html, "utf8");

  return {
    dir: targetDir,
    indexHtmlPath,
    html,
    assetUrlMap,
    skippedAssets,
  };
}
