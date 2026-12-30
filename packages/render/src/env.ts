import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import type { FileServerHandle } from "@hyperframes/producer";

const require = createRequire(import.meta.url);

export const LOW_MEMORY_TOTAL_MB_THRESHOLD = 8192;

export interface RenderLogger {
  warn: (message: string, meta?: Record<string, unknown>) => void;
}

const defaultLogger: RenderLogger = {
  warn: (message, meta) => {
    process.stderr.write(`${message}${meta ? ` ${JSON.stringify(meta)}` : ""}\n`);
  },
};

export function isLowMemoryHost(): boolean {
  if (process.env.PRODUCER_LOW_MEMORY_MODE === "true") return true;
  if (process.env.PRODUCER_LOW_MEMORY_MODE === "false") return false;
  const totalMb = os.totalmem() / (1024 * 1024);
  return totalMb <= LOW_MEMORY_TOTAL_MB_THRESHOLD;
}

/**
 * Enforce zero-telemetry and skip redundant browser downloads.
 * Also auto-configures PRODUCER_HEADLESS_SHELL_PATH / HYPERFRAMES_BROWSER_PATH
 * when unset so HyperFrames finds the locally installed browser.
 */
export function applyOfflineRenderEnv(): {
  browserPath: string | null;
  lowMemoryMode: boolean;
} {
  process.env.HYPERFRAMES_NO_TELEMETRY = "1";
  process.env.DO_NOT_TRACK = "1";
  process.env.PUPPETEER_SKIP_DOWNLOAD = "true";
  process.env.PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "true";

  const lowMemoryMode = isLowMemoryHost();
  if (lowMemoryMode && !process.env.PRODUCER_LOW_MEMORY_MODE) {
    process.env.PRODUCER_LOW_MEMORY_MODE = "true";
  }

  const browserPath = resolveBrowserExecutable();
  if (browserPath) {
    if (!process.env.PRODUCER_HEADLESS_SHELL_PATH) {
      process.env.PRODUCER_HEADLESS_SHELL_PATH = browserPath;
    }
    if (!process.env.HYPERFRAMES_BROWSER_PATH) {
      process.env.HYPERFRAMES_BROWSER_PATH = browserPath;
    }
  }

  return { browserPath, lowMemoryMode };
}

function findPlaywrightBrowserCandidates(): string[] {
  const candidates: string[] = [];
  const msPlaywrightRoots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    "/opt/ms-playwright",
    path.join(os.homedir(), ".cache", "ms-playwright"),
    path.join(os.homedir(), "Library", "Caches", "ms-playwright"),
  ].filter((p): p is string => Boolean(p));

  for (const root of msPlaywrightRoots) {
    try {
      const entries = fs.readdirSync(root).sort().reverse();
      for (const entry of entries) {
        if (entry.startsWith("chromium_headless_shell")) {
          candidates.push(
            path.join(root, entry, "chrome-headless-shell-linux64", "chrome-headless-shell"),
            path.join(root, entry, "chrome-headless-shell-mac-arm64", "chrome-headless-shell"),
            path.join(root, entry, "chrome-headless-shell-mac-x64", "chrome-headless-shell"),
          );
        } else if (entry.startsWith("chromium-")) {
          candidates.push(
            path.join(root, entry, "chrome-linux64", "chrome"),
            path.join(root, entry, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
            path.join(root, entry, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
          );
        }
      }
    } catch {
      // Root does not exist; try next.
    }
  }

  return candidates;
}

/**
 * Resolve browser binary following HyperFrames precedence (D12):
 * HYPERFRAMES_BROWSER_PATH > PRODUCER_HEADLESS_SHELL_PATH > PUPPETEER_EXECUTABLE_PATH > local installs.
 */
export function resolveBrowserExecutable(): string | null {
  const envCandidates = [
    process.env.HYPERFRAMES_BROWSER_PATH,
    process.env.PRODUCER_HEADLESS_SHELL_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
  ].filter((v): v is string => Boolean(v && v.trim().length > 0));

  for (const candidate of envCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const staticCandidates = [
    ...findPlaywrightBrowserCandidates(),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ];

  for (const candidate of staticCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  return null;
}

function whichBinary(name: string): string | null {
  try {
    const out = execFileSync("which", [name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return out && fs.existsSync(out) ? out : null;
  } catch {
    return null;
  }
}

export function resolveFfmpegPaths(): { ffmpegPath: string; ffprobePath: string } {
  const ffmpegCandidates = [
    process.env.FFMPEG_PATH,
    "/usr/bin/ffmpeg",
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    whichBinary("ffmpeg"),
  ].filter((p): p is string => Boolean(p));

  const ffprobeCandidates = [
    process.env.FFPROBE_PATH,
    "/usr/bin/ffprobe",
    "/opt/homebrew/bin/ffprobe",
    "/usr/local/bin/ffprobe",
    whichBinary("ffprobe"),
  ].filter((p): p is string => Boolean(p));

  const ffmpegPath = ffmpegCandidates.find((p) => fs.existsSync(p));
  const ffprobePath = ffprobeCandidates.find((p) => fs.existsSync(p));

  if (!ffmpegPath || !ffprobePath) {
    throw new Error(
      `Missing system ffmpeg/ffprobe binaries (ffmpeg=${ffmpegPath ?? "not found"}, ffprobe=${ffprobePath ?? "not found"}).`,
    );
  }

  return { ffmpegPath, ffprobePath };
}

/**
 * Typed safe wrapper around HyperFrames createFileServer().close() (D12).
 * Double-closing raw FileServerHandle throws ERR_SERVER_NOT_RUNNING.
 */
export function closeFileServerSafely(
  fileServer: Pick<FileServerHandle, "close"> | null | undefined,
  label: string,
  log: RenderLogger = defaultLogger,
): boolean {
  if (!fileServer) return false;
  try {
    fileServer.close();
    return true;
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: unknown }).code)
        : undefined;
    if (code === "ERR_SERVER_NOT_RUNNING") {
      return false;
    }
    log.warn(`[${label}] file server close warning`, {
      error: err instanceof Error ? err.message : String(err),
      code,
    });
    return false;
  }
}

export function resolveFontFilesDir(): string {
  const pkgPath = require.resolve("@fontsource/schibsted-grotesk/package.json");
  return path.join(path.dirname(pkgPath), "files");
}

export function resolvePlayerDistDir(): string {
  const entryPath = require.resolve("@hyperframes/player");
  return path.dirname(entryPath);
}

export function resolveRuntimeIifePath(): string {
  return path.join(resolvePlayerDistDir(), "hyperframe.runtime.iife.js");
}

export function getAppScratchRoot(): string {
  return path.join(os.tmpdir(), "nodircuts-studio-render");
}
