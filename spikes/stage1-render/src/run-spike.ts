import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import {
  createFileServer,
  createRenderJob,
  executeRenderJob,
  quantizeTimeToFrame,
} from "@hyperframes/producer";
import {
  closeFileServerSafely,
  computePairMetrics,
  createBrowserResolverWrapper,
  isAllowedOfflineUrl,
  startDenyProxy,
  startProcessTreeMemorySampler,
} from "./helpers.js";

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SPIKE_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(SPIKE_DIR, "..", "..");
const COMPOSITION_DIR = path.join(SPIKE_DIR, "composition");
const COMPOSITION_FONTS_DIR = path.join(COMPOSITION_DIR, "fonts");
const OUT_DIR = path.join(SPIKE_DIR, "out");
const PARITY_DIR = path.join(REPO_ROOT, "docs", "spikes", "parity");
const FIXTURE_VIDEO = path.join(REPO_ROOT, "tests", "fixtures", "namuna-10s.mp4");
const PLAYER_DIST_DIR = path.join(
  SPIKE_DIR,
  "node_modules",
  "@hyperframes",
  "player",
  "dist",
);
const FONT_FILES_DIR = path.join(
  SPIKE_DIR,
  "node_modules",
  "@fontsource",
  "schibsted-grotesk",
  "files",
);

const FFMPEG_PATH = "/usr/bin/ffmpeg";
const FFPROBE_PATH = "/usr/bin/ffprobe";
const FPS = 30;
const WIDTH = 1080;
const HEIGHT = 1920;
const DURATION_S = 10.0;

const TIMESTAMPS = [
  { label: "0.5s", timeSec: 0.5, frameIndex: 15, caption: "Namuna: yangi oʻzgarish" },
  { label: "2.5s", timeSec: 2.5, frameIndex: 75, caption: "Yangi gʻoya va qoʻllanma" },
  { label: "5.0s", timeSec: 5.0, frameIndex: 150, caption: "Muhim maʼlumot tekshirildi" },
  { label: "7.5s", timeSec: 7.5, frameIndex: 225, caption: "Qisqa eʼlon tayyor" },
  { label: "9.5s", timeSec: 9.5, frameIndex: 285, caption: "Fayl Finderʼda koʻrsatiladi" },
] as const;

const FONT_WEIGHTS = [400, 500, 600, 700, 800, 900] as const;

function findExecutable(candidates: string[], label: string): string {
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Missing required ${label}. Checked: ${candidates.join(", ")}`);
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
    case ".mjs":
    case ".cjs":
      return "text/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".woff2":
      return "font/woff2";
    case ".mp4":
      return "video/mp4";
    case ".png":
      return "image/png";
    case ".svg":
      return "image/svg+xml";
    default:
      return "application/octet-stream";
  }
}

function serveFileWithRange(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  filePath: string,
): void {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const stat = fs.statSync(filePath);
  const contentType = getMimeType(filePath);
  const rangeHeader = req.headers.range;

  if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
    const [, rawRange = ""] = rangeHeader.split("=");
    const [startStr = "", endStr = ""] = rawRange.split("-");
    const start = startStr === "" ? 0 : Number.parseInt(startStr, 10);
    const end =
      endStr === "" ? stat.size - 1 : Math.min(stat.size - 1, Number.parseInt(endStr, 10));
    if (
      Number.isNaN(start) ||
      Number.isNaN(end) ||
      start < 0 ||
      start > end ||
      start >= stat.size
    ) {
      res.writeHead(416, { "content-range": `bytes */${stat.size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      "content-type": contentType,
      "content-range": `bytes ${start}-${end}/${stat.size}`,
      "accept-ranges": "bytes",
      "content-length": String(end - start + 1),
      "cache-control": "no-store",
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    "content-type": contentType,
    "content-length": String(stat.size),
    "accept-ranges": "bytes",
    "cache-control": "no-store",
  });
  fs.createReadStream(filePath).pipe(res);
}

interface PreviewServerHandle {
  origin: string;
  requestLog: string[];
  close: () => Promise<void>;
}

async function startPreviewServer(): Promise<PreviewServerHandle> {
  const requestLog: string[] = [];

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(reqUrl.pathname);
    requestLog.push(`${req.method ?? "GET"} ${pathname}`);

    let targetPath: string | null = null;
    if (pathname === "/preview.html" || pathname === "/") {
      targetPath = path.join(SPIKE_DIR, "preview.html");
    } else if (pathname.startsWith("/player/")) {
      const rel = pathname.slice("/player/".length);
      const candidate = path.resolve(PLAYER_DIST_DIR, rel);
      if (candidate.startsWith(PLAYER_DIST_DIR + path.sep)) {
        targetPath = candidate;
      }
    } else {
      const rel = pathname.replace(/^\/+/, "");
      const candidate = path.resolve(COMPOSITION_DIR, rel);
      if (candidate.startsWith(COMPOSITION_DIR + path.sep)) {
        targetPath = candidate;
      }
    }

    if (!targetPath) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    serveFileWithRange(req, res, targetPath);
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
    throw new Error("Preview loopback server failed to bind");
  }

  return {
    origin: `http://127.0.0.1:${addr.port}`,
    requestLog,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function stageCompositionAssets(): void {
  fs.mkdirSync(COMPOSITION_FONTS_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(PARITY_DIR, { recursive: true });

  if (!fs.existsSync(FIXTURE_VIDEO)) {
    throw new Error(`Missing fixture video: ${FIXTURE_VIDEO}`);
  }
  fs.copyFileSync(FIXTURE_VIDEO, path.join(COMPOSITION_DIR, "namuna-10s.mp4"));

  for (const weight of FONT_WEIGHTS) {
    const fileName = `schibsted-grotesk-latin-${weight}-normal.woff2`;
    const src = path.join(FONT_FILES_DIR, fileName);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing local font file: ${src}`);
    }
    fs.copyFileSync(src, path.join(COMPOSITION_FONTS_DIR, fileName));
  }
}

async function testCloseFileServerSafely(): Promise<{
  firstCloseReturned: boolean;
  secondCloseReturned: boolean;
  threwOnDoubleClose: boolean;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const handle = await createFileServer({
    projectDir: COMPOSITION_DIR,
    port: 0,
  });
  const logger = {
    warn: (message: string, meta?: Record<string, unknown>) => {
      warnings.push(`${message} ${meta ? JSON.stringify(meta) : ""}`.trim());
    },
  };
  let threwOnDoubleClose = false;
  let firstCloseReturned = false;
  let secondCloseReturned = false;
  try {
    firstCloseReturned = closeFileServerSafely(handle, "stage1-selftest", logger);
    secondCloseReturned = closeFileServerSafely(handle, "stage1-selftest", logger);
  } catch {
    threwOnDoubleClose = true;
  }
  return {
    firstCloseReturned,
    secondCloseReturned,
    threwOnDoubleClose,
    warnings,
  };
}

async function probeVideo(filePath: string): Promise<Record<string, unknown>> {
  const { stdout } = await execFileAsync(
    FFPROBE_PATH,
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout) as {
    format?: Record<string, unknown>;
    streams?: Array<Record<string, unknown>>;
  };
  const vStream = parsed.streams?.find((s) => s.codec_type === "video") ?? {};
  const aStream = parsed.streams?.find((s) => s.codec_type === "audio") ?? {};
  return {
    formatName: parsed.format?.format_name ?? null,
    durationSec: parsed.format?.duration ? Number(parsed.format.duration) : null,
    sizeBytes: parsed.format?.size ? Number(parsed.format.size) : null,
    bitRate: parsed.format?.bit_rate ? Number(parsed.format.bit_rate) : null,
    video: {
      codec: vStream.codec_name ?? null,
      profile: vStream.profile ?? null,
      pixFmt: vStream.pix_fmt ?? null,
      width: vStream.width ?? null,
      height: vStream.height ?? null,
      rFrameRate: vStream.r_frame_rate ?? null,
      avgFrameRate: vStream.avg_frame_rate ?? null,
      nbFrames: vStream.nb_frames ? Number(vStream.nb_frames) : null,
      durationSec: vStream.duration ? Number(vStream.duration) : null,
    },
    audio: {
      codec: aStream.codec_name ?? null,
      sampleRate: aStream.sample_rate ? Number(aStream.sample_rate) : null,
      channels: aStream.channels ?? null,
      durationSec: aStream.duration ? Number(aStream.duration) : null,
    },
  };
}

async function measureLoudness(filePath: string): Promise<{
  integratedLufs: number | null;
  lraLu: number | null;
  truePeakDbfs: number | null;
}> {
  const { stderr } = await execFileAsync(
    FFMPEG_PATH,
    ["-hide_banner", "-nostats", "-i", filePath, "-af", "ebur128=peak=true", "-f", "null", "-"],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  const iMatch = /I:\s*(-?[0-9.]+)\s*LUFS/g;
  const lraMatch = /LRA:\s*(-?[0-9.]+)\s*LU/g;
  const tpMatch = /Peak:\s*(-?[0-9.]+)\s*dBFS/g;
  const lastMatch = (re: RegExp, text: string): number | null => {
    let last: string | null = null;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (m[1]) last = m[1];
    }
    return last !== null ? Number.parseFloat(last) : null;
  };
  return {
    integratedLufs: lastMatch(iMatch, stderr),
    lraLu: lastMatch(lraMatch, stderr),
    truePeakDbfs: lastMatch(tpMatch, stderr),
  };
}

async function createSideBySidePng(opts: {
  previewPath: string;
  exportedPath: string;
  outPath: string;
  label: string;
  frameIndex: number;
  ssim: number;
  psnrDb: number | "inf";
  mae: number;
  maxDiff: number;
}): Promise<void> {
  const pyScript = `
import sys
from PIL import Image, ImageDraw, ImageFont

preview_path, exported_path, out_path, title, subtitle = sys.argv[1:6]
prev = Image.open(preview_path).convert("RGB")
exp = Image.open(exported_path).convert("RGB")

# Downscale each panel to 540x960 so the side-by-side PNG is crisp & compact (1120x1050)
pw, ph = 540, 960
prev_s = prev.resize((pw, ph), Image.Resampling.LANCZOS)
exp_s = exp.resize((pw, ph), Image.Resampling.LANCZOS)

pad = 16
header = 74
canvas = Image.new("RGB", (pw * 2 + pad * 3, header + ph + pad), (3, 3, 4))
draw = ImageDraw.Draw(canvas)

def load_font(size):
    for p in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]:
        try:
            return ImageFont.truetype(p, size)
        except Exception:
            pass
    return ImageFont.load_default()

f_title = load_font(20)
f_sub = load_font(15)
f_lbl = load_font(16)

draw.text((pad, 14), title, fill=(247, 247, 245), font=f_title)
draw.text((pad, 42), subtitle, fill=(209, 254, 23), font=f_sub)

# Panel borders
draw.rectangle([pad - 1, header - 1, pad + pw, header + ph], outline=(43, 43, 46), width=1)
draw.rectangle([pad * 2 + pw - 1, header - 1, pad * 2 + pw * 2, header + ph], outline=(43, 43, 46), width=1)

canvas.paste(prev_s, (pad, header))
canvas.paste(exp_s, (pad * 2 + pw, header))

# Bottom corner tags on each panel
for x, text in [(pad + 10, "PREVIEW (Chromium)"), (pad * 2 + pw + 10, "EXPORTED MP4 (FFmpeg)")]:
    draw.rectangle([x, header + 10, x + 230, header + 38], fill=(21, 21, 23), outline=(43, 43, 46), width=1)
    draw.text((x + 10, header + 15), text, fill=(247, 247, 245), font=f_lbl)

canvas.save(out_path, optimize=True)
`;
  const title = `Stage 1 Parity — ${opts.label} (frame ${opts.frameIndex} @ 30fps)`;
  const subtitle = `SSIM ${opts.ssim.toFixed(6)}  |  PSNR ${opts.psnrDb === "inf" ? "inf" : `${opts.psnrDb.toFixed(2)} dB`}  |  MAE ${opts.mae.toFixed(4)}  |  maxDiff ${opts.maxDiff}`;
  await execFileAsync("python3", [
    "-c",
    pyScript,
    opts.previewPath,
    opts.exportedPath,
    opts.outPath,
    title,
    subtitle,
  ]);
}

async function main(): Promise<void> {
  process.env.HYPERFRAMES_NO_TELEMETRY = "1";
  process.env.DO_NOT_TRACK = "1";
  process.env.PUPPETEER_SKIP_DOWNLOAD = "true";
  process.env.PRODUCER_LOW_MEMORY_MODE = "true";

  const headlessShellPath = findExecutable(
    [
      process.env.PRODUCER_HEADLESS_SHELL_PATH ?? "",
      "/opt/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell",
      "/opt/ms-playwright/chromium-1255/chrome-linux64/chrome",
    ].filter(Boolean),
    "headless shell binary",
  );
  const fullChromiumPath = findExecutable(
    [
      "/opt/ms-playwright/chromium-1255/chrome-linux64/chrome",
      headlessShellPath,
    ],
    "Playwright Chromium binary",
  );

  process.stdout.write("=== Nodircuts Studio Stage 1 Parity Spike ===\n");
  process.stdout.write(`Node: ${process.version} | Platform: ${process.platform}/${process.arch}\n`);
  process.stdout.write(`Host RAM: ${(os.totalmem() / (1024 ** 3)).toFixed(2)} GiB | CPUs: ${os.cpus().length}\n`);
  process.stdout.write(`PRODUCER_LOW_MEMORY_MODE=${process.env.PRODUCER_LOW_MEMORY_MODE}\n`);
  process.stdout.write(`Headless shell: ${headlessShellPath}\n`);
  process.stdout.write(`Preview Chromium: ${fullChromiumPath}\n\n`);

  stageCompositionAssets();

  // 1. Test closeFileServerSafely idempotency
  const fileServerCloseTest = await testCloseFileServerSafely();
  process.stdout.write(
    `closeFileServerSafely test: first=${fileServerCloseTest.firstCloseReturned}, second=${fileServerCloseTest.secondCloseReturned}, threw=${fileServerCloseTest.threwOnDoubleClose}\n`,
  );
  if (!fileServerCloseTest.firstCloseReturned || fileServerCloseTest.threwOnDoubleClose) {
    throw new Error("closeFileServerSafely idempotency assertion failed");
  }

  // 2. Start offline deny proxy & resolver wrapper
  const denyProxy = await startDenyProxy();
  const prevEnv = {
    HTTP_PROXY: process.env.HTTP_PROXY,
    HTTPS_PROXY: process.env.HTTPS_PROXY,
    ALL_PROXY: process.env.ALL_PROXY,
    NO_PROXY: process.env.NO_PROXY,
    HYPERFRAMES_BROWSER_PATH: process.env.HYPERFRAMES_BROWSER_PATH,
    PRODUCER_HEADLESS_SHELL_PATH: process.env.PRODUCER_HEADLESS_SHELL_PATH,
  };
  const renderBrowserWrap = await createBrowserResolverWrapper(headlessShellPath);

  const outputMp4 = path.join(OUT_DIR, "stage1-uzbek.mp4");
  let renderWallMs = 0;
  let renderMemory: ReturnType<ReturnType<typeof startProcessTreeMemorySampler>["stop"]>;
  let renderBlockedRequests: string[] = [];

  try {
    process.env.HTTP_PROXY = denyProxy.url;
    process.env.HTTPS_PROXY = denyProxy.url;
    process.env.ALL_PROXY = denyProxy.url;
    process.env.NO_PROXY = "127.0.0.1,localhost,[::1]";
    process.env.HYPERFRAMES_BROWSER_PATH = renderBrowserWrap.wrapperPath;
    process.env.PRODUCER_HEADLESS_SHELL_PATH = renderBrowserWrap.wrapperPath;

    denyProxy.clear();
    const memSampler = startProcessTreeMemorySampler(process.pid, 100);
    const startNs = process.hrtime.bigint();

    const job = createRenderJob({
      fps: FPS,
      quality: "high",
      format: "mp4",
      workers: 1,
      strictness: "best-effort",
    });

    process.stdout.write(`Starting 10s 1080x1920 render via @hyperframes/producer...\n`);
    await executeRenderJob(job, COMPOSITION_DIR, outputMp4, (progress) => {
      if (progress.status === "rendering" || progress.status === "encoding" || progress.status === "assembling") {
        const pct = typeof progress.progress === "number" ? `${Math.round(progress.progress * 100)}%` : "";
        process.stdout.write(`  [${progress.status}] ${pct} ${progress.currentStage ?? ""}\n`);
      }
    });

    renderWallMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    renderMemory = memSampler.stop();
    renderBlockedRequests = [...denyProxy.blockedRequests];
  } finally {
    renderBrowserWrap.cleanup();
    process.env.HTTP_PROXY = prevEnv.HTTP_PROXY;
    process.env.HTTPS_PROXY = prevEnv.HTTPS_PROXY;
    process.env.ALL_PROXY = prevEnv.ALL_PROXY;
    process.env.NO_PROXY = prevEnv.NO_PROXY;
    process.env.HYPERFRAMES_BROWSER_PATH = prevEnv.HYPERFRAMES_BROWSER_PATH;
    process.env.PRODUCER_HEADLESS_SHELL_PATH = prevEnv.PRODUCER_HEADLESS_SHELL_PATH;
  }

  const outputSizeBytes = fs.statSync(outputMp4).size;
  const outputSha256 = sha256File(outputMp4);
  const ffprobeMeta = await probeVideo(outputMp4);
  const loudness = await measureLoudness(outputMp4);

  process.stdout.write(
    `\nRender complete: ${(renderWallMs / 1000).toFixed(2)}s | ${(outputSizeBytes / (1024 * 1024)).toFixed(2)} MiB | peak combined RSS ${renderMemory.peakCombinedRssMb} MiB | blocked outbound=${renderBlockedRequests.length}\n`,
  );

  // 3. Extract 5 frames from exported MP4
  for (const ts of TIMESTAMPS) {
    const exportedFramePath = path.join(OUT_DIR, `exported-${ts.frameIndex}.png`);
    await execFileAsync(FFMPEG_PATH, [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      outputMp4,
      "-vf",
      `select=eq(n\\,${ts.frameIndex})`,
      "-vsync",
      "0",
      "-frames:v",
      "1",
      exportedFramePath,
    ]);
  }

  // 4. Launch loopback preview server + Playwright Chromium
  const previewServer = await startPreviewServer();
  const previewBlockedRequests: string[] = [];
  let loadedFontsInfo: { loaded: string[]; status: string } = { loaded: [], status: "unknown" };
  let previewErrors: Array<{ type: string; detail: string }> = [];
  const parityResults: Array<{
    label: string;
    timeSec: number;
    quantizedSec: number;
    frameIndex: number;
    caption: string;
    ssim: number;
    psnrDb: number | "inf";
    mae: number;
    maxDiff: number;
    sideBySidePng: string;
  }> = [];

  try {
    const browser = await chromium.launch({
      executablePath: fullChromiumPath,
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu-sandbox",
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost, EXCLUDE [::1]",
      ],
    });

    try {
      const context = await browser.newContext({
        viewport: { width: WIDTH, height: HEIGHT },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();

      await page.route("**/*", (route) => {
        const url = route.request().url();
        if (isAllowedOfflineUrl(url)) {
          return route.continue();
        }
        previewBlockedRequests.push(`${route.request().method()} ${url}`);
        return route.abort("blockedbyclient");
      });

      const consoleErrors: string[] = [];
      page.on("pageerror", (err) => consoleErrors.push(err.message));

      await page.goto(`${previewServer.origin}/preview.html`, { waitUntil: "domcontentloaded" });

      await page.waitForFunction(
        () => {
          const s = (window as unknown as { __playerState?: { ready: boolean; assetsReady: boolean; painted: boolean } }).__playerState;
          return Boolean(s && s.ready && s.assetsReady && s.painted);
        },
        null,
        { timeout: 30_000 },
      );

      previewErrors = await page.evaluate(() => {
        return (window as unknown as { __playerState?: { errors: Array<{ type: string; detail: string }> } }).__playerState?.errors ?? [];
      });

      // Verify local Schibsted Grotesk fonts loaded inside the player iframe
      loadedFontsInfo = await page.evaluate(async () => {
        const player = document.getElementById("player");
        const iframe = player?.shadowRoot?.querySelector("iframe") as HTMLIFrameElement | null;
        const doc = iframe?.contentDocument;
        if (!doc?.fonts) return { loaded: [], status: "no-iframe-fonts" };
        await doc.fonts.ready;
        const loaded: string[] = [];
        for (const f of doc.fonts) {
          if (f.status === "loaded") {
            loaded.push(`${f.family}:${f.weight}:${f.style}`);
          }
        }
        return { loaded: [...new Set(loaded)].sort(), status: "ready" };
      });

      process.stdout.write(`Preview player ready. Loaded fonts: ${loadedFontsInfo.loaded.length} faces\n`);

      for (const ts of TIMESTAMPS) {
        const quantizedSec = quantizeTimeToFrame(ts.timeSec, FPS);
        await page.evaluate(async (targetTime) => {
          const player = document.getElementById("player") as (HTMLElement & {
            pause: () => void;
            seek: (t: number) => void;
          }) | null;
          if (!player) throw new Error("Missing <hyperframes-player>");
          player.pause();
          player.seek(targetTime);
          // Wait for iframe video seek & paint
          const iframe = player.shadowRoot?.querySelector("iframe") as HTMLIFrameElement | null;
          const doc = iframe?.contentDocument;
          const video = doc?.querySelector("video") as HTMLVideoElement | null;
          if (video) {
            await new Promise<void>((resolve) => {
              let done = false;
              const finish = () => {
                if (!done) {
                  done = true;
                  resolve();
                }
              };
              const timer = setTimeout(finish, 1500);
              if (!video.seeking && Math.abs(video.currentTime - targetTime) < 0.02) {
                clearTimeout(timer);
                finish();
                return;
              }
              video.addEventListener(
                "seeked",
                () => {
                  clearTimeout(timer);
                  finish();
                },
                { once: true },
              );
            });
          }
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120))),
          );
        }, ts.timeSec);

        const previewFramePath = path.join(OUT_DIR, `preview-${ts.frameIndex}.png`);
        const exportedFramePath = path.join(OUT_DIR, `exported-${ts.frameIndex}.png`);
        await page.screenshot({ path: previewFramePath, animations: "allow" });

        const metrics = await computePairMetrics(FFMPEG_PATH, previewFramePath, exportedFramePath);
        const sideBySideName = `parity-${ts.label.replace(".", "p")}-f${String(ts.frameIndex).padStart(3, "0")}.png`;
        const sideBySidePath = path.join(PARITY_DIR, sideBySideName);

        await createSideBySidePng({
          previewPath: previewFramePath,
          exportedPath: exportedFramePath,
          outPath: sideBySidePath,
          label: ts.label,
          frameIndex: ts.frameIndex,
          ...metrics,
        });

        parityResults.push({
          label: ts.label,
          timeSec: ts.timeSec,
          quantizedSec,
          frameIndex: ts.frameIndex,
          caption: ts.caption,
          ...metrics,
          sideBySidePng: `docs/spikes/parity/${sideBySideName}`,
        });

        process.stdout.write(
          `  Parity ${ts.label} (f${ts.frameIndex}): SSIM=${metrics.ssim.toFixed(6)}, PSNR=${metrics.psnrDb === "inf" ? "inf" : `${metrics.psnrDb.toFixed(2)} dB`}, MAE=${metrics.mae.toFixed(4)}, maxDiff=${metrics.maxDiff}\n`,
        );
      }

      if (consoleErrors.length > 0) {
        process.stderr.write(`Preview pageerrors: ${JSON.stringify(consoleErrors)}\n`);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await previewServer.close();
    await denyProxy.close();
  }

  const metricsPayload = {
    generatedAt: new Date().toISOString(),
    environment: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuCount: os.cpus().length,
      totalRamGiB: Number((os.totalmem() / 1024 ** 3).toFixed(2)),
      lowMemoryModeEnv: process.env.PRODUCER_LOW_MEMORY_MODE,
      headlessShellPath,
      previewChromiumPath: fullChromiumPath,
    },
    packages: {
      hyperframesCore: "0.10.81",
      hyperframesPlayer: "0.10.81",
      hyperframesProducer: "0.10.81",
      schibstedGrotesk: "6.0.1",
      playwrightCore: "1.65.2",
    },
    render: {
      durationSec: DURATION_S,
      width: WIDTH,
      height: HEIGHT,
      fps: FPS,
      quality: "high",
      workers: 1,
      wallClockMs: Number(renderWallMs.toFixed(1)),
      wallClockSec: Number((renderWallMs / 1000).toFixed(2)),
      outputFile: "spikes/stage1-render/out/stage1-uzbek.mp4",
      outputSizeBytes,
      outputSha256,
      memory: renderMemory,
      ffprobe: ffprobeMeta,
      loudness,
      blockedOutboundRequests: renderBlockedRequests,
    },
    preview: {
      loadedFonts: loadedFontsInfo,
      playerErrors: previewErrors,
      blockedOutboundRequests: previewBlockedRequests,
      loopbackRequestCount: previewServer.requestLog.length,
    },
    fileServerCloseSafelyTest: fileServerCloseTest,
    parity: parityResults,
  };

  const metricsPath = path.join(PARITY_DIR, "metrics.json");
  fs.writeFileSync(metricsPath, `${JSON.stringify(metricsPayload, null, 2)}\n`, "utf8");
  process.stdout.write(`\nWrote ${metricsPath}\n`);

  if (renderBlockedRequests.length > 0 || previewBlockedRequests.length > 0) {
    throw new Error(
      `Outbound network requests detected! render=${JSON.stringify(renderBlockedRequests)} preview=${JSON.stringify(previewBlockedRequests)}`,
    );
  }
}

main().catch((err) => {
  process.stderr.write(`STAGE 1 SPIKE FAILED: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
