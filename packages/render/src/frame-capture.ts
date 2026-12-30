import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
  captureFrameToBuffer,
  closeCaptureSession,
  createCaptureSession,
  createFileServer,
  initializeSession,
  quantizeTimeToFrame,
} from "@hyperframes/producer";
import type { CaptureSession, FileServerHandle } from "@hyperframes/producer";
import type { BrandKit, Project } from "@nodircuts/schema";
import { FORMAT_DIMENSIONS } from "@nodircuts/schema";
import { buildCompositionHtml, stageCompositionDir } from "./composition.js";
import {
  applyOfflineRenderEnv,
  closeFileServerSafely,
  getAppScratchRoot,
} from "./env.js";
import { downscalePngBuffer } from "./ffmpeg.js";

export interface RenderedPreviewFrame {
  label: string;
  timestamp?: number;
  slideIndex?: number;
  mimeType: "image/png";
  dataBase64: string;
  width: number;
  height: number;
  stub: false;
}

export interface RenderPreviewFramesOptions {
  timestamps?: readonly number[];
  slideIndices?: readonly number[];
  maxWidth?: number;
  showGuides?: boolean;
  compositionHtml?: string;
  signal?: AbortSignal;
}

export interface BrowserFontFaceInfo {
  family: string;
  weight: string;
  style: string;
  status: string;
}

export interface BrowserTextSample {
  id: string;
  text: string;
  fontFamily: string;
  color: string;
  effectiveBackground: string;
  rect: { x: number; y: number; width: number; height: number };
}

export interface BrowserInspectionResult {
  primaryFontLoaded: boolean;
  fontFaces: BrowserFontFaceInfo[];
  textSamples: BrowserTextSample[];
  rootWidth: number;
  rootHeight: number;
}

function makeEven(n: number): number {
  const r = Math.max(2, Math.round(n));
  return r % 2 === 0 ? r : r + 1;
}

/**
 * Render up to 6 preview frames from a Project using HyperFrames CaptureSession +
 * captureFrameToBuffer over a local loopback FileServer, downscaled safely for MCP stdio.
 */
export async function renderPreviewFrames(
  project: Project,
  brandKit: BrandKit,
  options?: RenderPreviewFramesOptions,
): Promise<RenderedPreviewFrame[]> {
  applyOfflineRenderEnv();

  const timestamps = options?.timestamps ?? [];
  const slideIndices = options?.slideIndices ?? [];
  const totalRequested = timestamps.length + slideIndices.length;
  if (totalRequested > 6) {
    throw new Error(`renderPreviewFrames allows at most 6 frames per call (requested ${totalRequested})`);
  }

  const targets: Array<{ label: string; timestamp: number; slideIndex?: number }> = [];
  for (const ts of timestamps) {
    targets.push({ label: `t=${ts.toFixed(2)}s`, timestamp: ts });
  }
  for (const si of slideIndices) {
    targets.push({ label: `slide=${si}`, timestamp: 0, slideIndex: si });
  }
  if (targets.length === 0) {
    targets.push({ label: "t=0.00s", timestamp: 0 });
  }

  const dims = FORMAT_DIMENSIONS[project.format];
  const maxWidth = Math.min(dims.width, options?.maxWidth ?? 540);
  const scaledWidth = makeEven(maxWidth);
  const scaledHeight = makeEven(dims.height * (scaledWidth / dims.width));

  const scratchBase = getAppScratchRoot();
  await fs.mkdir(scratchBase, { recursive: true });
  const workDir = await fs.mkdtemp(path.join(scratchBase, `frames-${randomUUID().slice(0, 8)}-`));
  const captureOutDir = path.join(workDir, "capture");
  await fs.mkdir(captureOutDir, { recursive: true });

  const results: RenderedPreviewFrame[] = [];

  try {
    // Group by slideIndex so timestamps reuse one initialized Chromium session.
    const groups = new Map<string, typeof targets>();
    for (const target of targets) {
      const key = target.slideIndex !== undefined ? `slide:${target.slideIndex}` : "timeline";
      const list = groups.get(key);
      if (list) list.push(target);
      else groups.set(key, [target]);
    }

    const staged = await stageCompositionDir(workDir, project, brandKit, {
      showGuides: options?.showGuides === true,
    });

    for (const [key, groupTargets] of groups.entries()) {
      const slideIdx = key.startsWith("slide:") ? Number(key.slice(6)) : undefined;
      if (options?.compositionHtml) {
        await fs.writeFile(staged.indexHtmlPath, options.compositionHtml, "utf8");
      } else if (slideIdx !== undefined) {
        const slideHtml = buildCompositionHtml(project, brandKit, {
          slideIndex: slideIdx,
          showGuides: options?.showGuides === true,
          baseFontHref: "./fonts",
          assetUrlMap: staged.assetUrlMap,
        });
        await fs.writeFile(staged.indexHtmlPath, slideHtml, "utf8");
      }

      let fileServer: FileServerHandle | null = null;
      let session: CaptureSession | null = null;

      try {
        fileServer = await createFileServer({
          projectDir: workDir,
          fps: { num: project.fps, den: 1 },
          allowOutsideProjectAssets: true,
        });

        session = await createCaptureSession(
          fileServer.url,
          captureOutDir,
          {
            width: dims.width,
            height: dims.height,
            fps: { num: project.fps, den: 1 },
            format: "png",
            compositionDurationSeconds: Math.max(0.1, project.duration),
            captureBeyondViewport: true,
          },
          null,
          options?.signal ? { signal: options.signal } : undefined,
        );

        await initializeSession(session);

        for (const t of groupTargets) {
          const clampedSec = Math.max(0, Math.min(Math.max(0.05, project.duration - 0.04), t.timestamp));
          const quantizedSec = quantizeTimeToFrame(clampedSec, project.fps);
          const frameIndex = Math.max(0, Math.round(quantizedSec * project.fps));
          const captured = await captureFrameToBuffer(session, frameIndex, quantizedSec);
          const scaled =
            scaledWidth < dims.width
              ? await downscalePngBuffer(captured.buffer, scaledWidth, scaledHeight)
              : { buffer: captured.buffer, width: dims.width, height: dims.height };

          results.push({
            label: t.label,
            ...(t.slideIndex === undefined ? { timestamp: t.timestamp } : { slideIndex: t.slideIndex }),
            mimeType: "image/png",
            dataBase64: scaled.buffer.toString("base64"),
            width: scaled.width,
            height: scaled.height,
            stub: false,
          });
        }
      } finally {
        if (session) {
          await closeCaptureSession(session).catch(() => undefined);
        }
        closeFileServerSafely(fileServer, "renderPreviewFrames");
      }
    }

    return results;
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Inspect live Chromium font loading, rendered text bounding boxes, and computed
 * foreground/background color pairs on the project's HyperFrames composition.
 */
export async function inspectCompositionInBrowser(
  project: Project,
  brandKit: BrandKit,
  options?: {
    sampleTimeSec?: number;
    compositionHtml?: string;
    signal?: AbortSignal;
  },
): Promise<BrowserInspectionResult> {
  applyOfflineRenderEnv();

  const dims = FORMAT_DIMENSIONS[project.format];
  const scratchBase = getAppScratchRoot();
  await fs.mkdir(scratchBase, { recursive: true });
  const workDir = await fs.mkdtemp(path.join(scratchBase, `inspect-${randomUUID().slice(0, 8)}-`));
  const captureOutDir = path.join(workDir, "capture");
  await fs.mkdir(captureOutDir, { recursive: true });

  let fileServer: FileServerHandle | null = null;
  let session: CaptureSession | null = null;

  try {
    const staged = await stageCompositionDir(workDir, project, brandKit, {
      showGuides: false,
    });
    if (options?.compositionHtml) {
      await fs.writeFile(staged.indexHtmlPath, options.compositionHtml, "utf8");
    }

    fileServer = await createFileServer({
      projectDir: workDir,
      fps: { num: project.fps, den: 1 },
      allowOutsideProjectAssets: true,
    });

    session = await createCaptureSession(
      fileServer.url,
      captureOutDir,
      {
        width: dims.width,
        height: dims.height,
        fps: { num: project.fps, den: 1 },
        format: "png",
        compositionDurationSeconds: Math.max(0.1, project.duration),
        captureBeyondViewport: true,
      },
      null,
      options?.signal ? { signal: options.signal } : undefined,
    );

    await initializeSession(session);

    const sampleTime =
      options?.sampleTimeSec ??
      (project.captions[0] ? (project.captions[0].start + project.captions[0].end) / 2 : 0);

    // Seek via __hf so active captions/layers at sampleTime are visible before measuring DOM
    await session.page.evaluate(async (t) => {
      const w = window as unknown as { __hf?: { seek?: (time: number) => Promise<void> | void } };
      if (w.__hf && typeof w.__hf.seek === "function") {
        await w.__hf.seek(t);
      }
      await document.fonts.ready;
    }, sampleTime);

    const inspection = await session.page.evaluate(
      (params) => {
        const fontFaces: Array<{ family: string; weight: string; style: string; status: string }> = [];
        for (const face of document.fonts) {
          fontFaces.push({
            family: face.family.replace(/^['"]|['"]$/g, ""),
            weight: String(face.weight),
            style: String(face.style),
            status: String(face.status),
          });
        }
        const primaryFontLoaded = fontFaces.some(
          (f) => f.family === params.primaryFont && f.status === "loaded",
        );

        const parseRgba = (raw: string): [number, number, number, number] | null => {
          const m = /rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)/.exec(
            raw,
          );
          if (!m) return null;
          return [
            Number(m[1]),
            Number(m[2]),
            Number(m[3]),
            m[4] !== undefined ? Number(m[4]) : 1,
          ];
        };

        const compositeOver = (
          fg: [number, number, number, number],
          bg: [number, number, number, number],
        ): [number, number, number, number] => {
          const a = fg[3];
          return [
            Math.round(fg[0] * a + bg[0] * (1 - a)),
            Math.round(fg[1] * a + bg[1] * (1 - a)),
            Math.round(fg[2] * a + bg[2] * (1 - a)),
            1,
          ];
        };

        const resolveEffectiveBg = (el: Element): string => {
          const layers: Array<[number, number, number, number]> = [];
          let cur: Element | null = el;
          while (cur) {
            const bgStr = getComputedStyle(cur).backgroundColor;
            const parsed = parseRgba(bgStr);
            if (parsed && parsed[3] > 0) {
              layers.unshift(parsed);
              if (parsed[3] >= 0.999) break;
            }
            cur = cur.parentElement;
          }
          let acc = parseRgba(params.fallbackBg) ?? [3, 3, 4, 1];
          for (const layer of layers) {
            acc = compositeOver(layer, acc);
          }
          return `rgb(${acc[0]}, ${acc[1]}, ${acc[2]})`;
        };

        const textSamples: Array<{
          id: string;
          text: string;
          fontFamily: string;
          color: string;
          effectiveBackground: string;
          rect: { x: number; y: number; width: number; height: number };
        }> = [];

        const candidates = document.querySelectorAll('[data-layer-kind="text"], .caption-card .hl');
        for (const el of candidates) {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
            continue;
          }
          if (rect.width === 0 || rect.height === 0) continue;
          const text = (el.textContent ?? "").trim();
          if (!text) continue;

          textSamples.push({
            id: el.id || el.getAttribute("data-layer-id") || el.className || "text-node",
            text: text.slice(0, 80),
            fontFamily: style.fontFamily,
            color: style.color,
            effectiveBackground: resolveEffectiveBg(el),
            rect: {
              x: Math.round(rect.x),
              y: Math.round(rect.y),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
            },
          });
        }

        const root = document.getElementById("root");
        const rootRect = root?.getBoundingClientRect();

        return {
          primaryFontLoaded,
          fontFaces,
          textSamples,
          rootWidth: Math.round(rootRect?.width ?? params.expectedWidth),
          rootHeight: Math.round(rootRect?.height ?? params.expectedHeight),
        };
      },
      {
        primaryFont: brandKit.fonts.primary,
        fallbackBg: brandKit.colors.bg,
        expectedWidth: dims.width,
        expectedHeight: dims.height,
      },
    );

    return inspection;
  } finally {
    if (session) {
      await closeCaptureSession(session).catch(() => undefined);
    }
    closeFileServerSafely(fileServer, "inspectCompositionInBrowser");
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
