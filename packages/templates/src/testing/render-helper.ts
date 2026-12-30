import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { promisify } from "node:util";
import {
  captureFrameToBuffer,
  closeCaptureSession,
  createCaptureSession,
  createFileServer,
  initializeSession,
  quantizeTimeToFrame,
  type FileServerHandle,
} from "@hyperframes/producer";
import type { BrandKit, Project } from "@nodircuts/schema";
import {
  stageTemplateComposition,
  type TemplateBuildOptions,
  type TemplateDefinition,
} from "../index.js";

const execFileAsync = promisify(execFile);

export const FFMPEG_BIN = "/usr/bin/ffmpeg";
export const FFPROBE_BIN = "/usr/bin/ffprobe";

export function findHeadlessChromeBinary(): string {
  const candidates = [
    process.env.HYPERFRAMES_BROWSER_PATH ?? "",
    process.env.PRODUCER_HEADLESS_SHELL_PATH ?? "",
    process.env.PUPPETEER_EXECUTABLE_PATH ?? "",
    "/opt/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell",
    "/opt/ms-playwright/chromium-1255/chrome-linux64/chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`No Chromium/headless-shell binary found. Checked: ${candidates.join(", ")}`);
}

export function closeServerSafely(handle: Pick<FileServerHandle, "close">): void {
  try {
    handle.close();
  } catch {
    // @hyperframes/producer close() throws ERR_SERVER_NOT_RUNNING if already closed
  }
}

export async function withOfflineBrowserEnv<T>(
  workDir: string,
  fn: (blockedRequests: string[]) => Promise<T>,
): Promise<T> {
  const blockedRequests: string[] = [];
  const server = http.createServer((req, res) => {
    blockedRequests.push(`${req.method ?? "GET"} ${req.url ?? ""}`);
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    res.end("Outbound network disabled by Nodircuts template test guard.\n");
  });
  server.on("connect", (req, socket) => {
    blockedRequests.push(`CONNECT ${req.url ?? ""}`);
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Offline deny-proxy failed to bind");
  }
  const proxyUrl = `http://127.0.0.1:${addr.port}`;

  const chromeBin = findHeadlessChromeBinary();
  const wrapperPath = path.join(workDir, "chrome-offline-wrap.sh");
  const escapedBin = chromeBin.replace(/'/g, "'\\''");
  await fsp.writeFile(
    wrapperPath,
    [
      "#!/usr/bin/env bash",
      "set -euo pipefail",
      `exec '${escapedBin}' --no-sandbox --disable-dev-shm-usage --host-resolver-rules='MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost, EXCLUDE [::1]' "$@"`,
      "",
    ].join("\n"),
    { mode: 0o755 },
  );

  const prevEnv = {
    HTTP_PROXY: process.env.HTTP_PROXY,
    HTTPS_PROXY: process.env.HTTPS_PROXY,
    ALL_PROXY: process.env.ALL_PROXY,
    NO_PROXY: process.env.NO_PROXY,
    HYPERFRAMES_NO_TELEMETRY: process.env.HYPERFRAMES_NO_TELEMETRY,
    DO_NOT_TRACK: process.env.DO_NOT_TRACK,
    PUPPETEER_SKIP_DOWNLOAD: process.env.PUPPETEER_SKIP_DOWNLOAD,
    PRODUCER_LOW_MEMORY_MODE: process.env.PRODUCER_LOW_MEMORY_MODE,
    HYPERFRAMES_BROWSER_PATH: process.env.HYPERFRAMES_BROWSER_PATH,
    PRODUCER_HEADLESS_SHELL_PATH: process.env.PRODUCER_HEADLESS_SHELL_PATH,
    PUPPETEER_EXECUTABLE_PATH: process.env.PUPPETEER_EXECUTABLE_PATH,
  };

  process.env.HTTP_PROXY = proxyUrl;
  process.env.HTTPS_PROXY = proxyUrl;
  process.env.ALL_PROXY = proxyUrl;
  process.env.NO_PROXY = "127.0.0.1,localhost,[::1]";
  process.env.HYPERFRAMES_NO_TELEMETRY = "1";
  process.env.DO_NOT_TRACK = "1";
  process.env.PUPPETEER_SKIP_DOWNLOAD = "true";
  process.env.PRODUCER_LOW_MEMORY_MODE = "true";
  process.env.HYPERFRAMES_BROWSER_PATH = wrapperPath;
  process.env.PRODUCER_HEADLESS_SHELL_PATH = wrapperPath;
  process.env.PUPPETEER_EXECUTABLE_PATH = wrapperPath;

  try {
    return await fn(blockedRequests);
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

export interface RenderedTemplateFrame {
  pngBuffer: Buffer;
  width: number;
  height: number;
  blockedOutboundRequests: string[];
  loadedFontFaces: string[];
}

export async function renderTemplateFrameOffline(params: {
  template: TemplateDefinition;
  project: Project;
  brandKit: BrandKit;
  buildOptions?: TemplateBuildOptions;
  timeSeconds?: number;
  fps?: number;
  assetSearchRoots?: readonly string[];
  workRoot: string;
}): Promise<RenderedTemplateFrame> {
  const fps = params.fps ?? params.project.fps ?? 30;
  const timeSeconds = params.timeSeconds ?? 0;
  const frameIndex = Math.max(0, Math.round(quantizeTimeToFrame(timeSeconds, fps) * fps));

  await fsp.mkdir(params.workRoot, { recursive: true });
  const runDir = await fsp.mkdtemp(path.join(params.workRoot, "hf-render-"));
  const compDir = path.join(runDir, "comp");
  const outDir = path.join(runDir, "out");
  await fsp.mkdir(outDir, { recursive: true });

  try {
    const staged = await stageTemplateComposition({
      outputDir: compDir,
      template: params.template,
      project: params.project,
      brandKit: params.brandKit,
      buildOptions: params.buildOptions,
      assetSearchRoots: params.assetSearchRoots,
    });

    const html = await fsp.readFile(staged.indexHtmlPath, "utf8");
    const wMatch = /data-width="(\d+)"/.exec(html);
    const hMatch = /data-height="(\d+)"/.exec(html);
    const width = wMatch?.[1] ? Number.parseInt(wMatch[1], 10) : 1080;
    const height = hMatch?.[1] ? Number.parseInt(hMatch[1], 10) : 1920;

    return await withOfflineBrowserEnv(runDir, async (blockedRequests) => {
      const fileServer = await createFileServer({
        projectDir: compDir,
        port: 0,
        fps: { num: fps, den: 1 },
      });

      let session: Awaited<ReturnType<typeof createCaptureSession>> | null = null;
      try {
        session = await createCaptureSession(
          fileServer.url,
          outDir,
          {
            width,
            height,
            fps: { num: fps, den: 1 },
            format: "png",
            captureBeyondViewport: true,
          },
          null,
          {
            forceScreenshot: true,
            lowMemoryMode: true,
            browserGpuMode: "software",
            disableGpu: true,
          },
        );
        await initializeSession(session);

        const loadedFontFaces = await session.page.evaluate(async () => {
          type FontFaceLike = { status: string; family: string; weight: string; style: string };
          const doc = (
            globalThis as unknown as {
              document: { fonts: Iterable<FontFaceLike> & { ready: Promise<unknown> } };
            }
          ).document;
          await doc.fonts.ready;
          const loaded: string[] = [];
          for (const f of doc.fonts) {
            if (f.status === "loaded") {
              loaded.push(`${f.family}:${f.weight}:${f.style}`);
            }
          }
          return [...new Set(loaded)].sort();
        });

        await session.page.evaluate(async (t: number) => {
          type VideoLike = {
            duration: number;
            currentTime: number;
            addEventListener: (ev: string, cb: () => void, opts?: { once?: boolean }) => void;
          };
          const doc = (
            globalThis as unknown as {
              document: { querySelectorAll: (sel: string) => Iterable<VideoLike> };
            }
          ).document;
          const videos = Array.from(doc.querySelectorAll("video"));
          for (const video of videos) {
            if (Number.isFinite(video.duration) && video.duration > 0) {
              const clamped = Math.min(Math.max(0, t), Math.max(0, video.duration - 0.04));
              if (Math.abs(video.currentTime - clamped) > 0.01) {
                await new Promise<void>((resolve) => {
                  const timer = setTimeout(resolve, 1500);
                  video.addEventListener(
                    "seeked",
                    () => {
                      clearTimeout(timer);
                      resolve();
                    },
                    { once: true },
                  );
                  video.currentTime = clamped;
                });
              }
            }
          }
        }, timeSeconds);

        const captured = await captureFrameToBuffer(
          session,
          frameIndex,
          quantizeTimeToFrame(timeSeconds, fps),
        );

        return {
          pngBuffer: captured.buffer,
          width,
          height,
          blockedOutboundRequests: [...blockedRequests],
          loadedFontFaces,
        };
      } finally {
        if (session) {
          await closeCaptureSession(session).catch(() => undefined);
        }
        closeServerSafely(fileServer);
      }
    });
  } finally {
    await fsp.rm(runDir, { recursive: true, force: true });
  }
}

export async function comparePngSsimWithFfmpeg(
  actualPngPath: string,
  goldenPngPath: string,
): Promise<{ ssim: number; width: number; height: number }> {
  const [ssimRun, probeRun] = await Promise.all([
    execFileAsync(
      FFMPEG_BIN,
      ["-hide_banner", "-i", actualPngPath, "-i", goldenPngPath, "-lavfi", "ssim", "-f", "null", "-"],
      { maxBuffer: 16 * 1024 * 1024 },
    ),
    execFileAsync(
      FFPROBE_BIN,
      ["-v", "error", "-print_format", "json", "-show_streams", actualPngPath],
      { maxBuffer: 4 * 1024 * 1024 },
    ),
  ]);

  const match = /All:([0-9.]+)/.exec(ssimRun.stderr);
  if (!match?.[1]) {
    throw new Error(`Failed to parse FFmpeg SSIM output:\n${ssimRun.stderr}`);
  }
  const parsed = JSON.parse(probeRun.stdout) as {
    streams?: Array<{ width?: number; height?: number }>;
  };
  const stream = parsed.streams?.[0];
  return {
    ssim: Number.parseFloat(match[1]),
    width: stream?.width ?? 0,
    height: stream?.height ?? 0,
  };
}
