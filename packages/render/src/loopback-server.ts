import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { resolveFontFilesDir, resolvePlayerDistDir } from "./env.js";

export interface LoopbackServerOptions {
  assetsDir?: string;
  assetFiles?: Record<string, string>;
  width?: number;
  height?: number;
}

export interface LoopbackServerHandle {
  origin: string;
  port: number;
  url: string;
  runtimeSrc: string;
  playerScriptUrl: string;
  previewUrl: string;
  requestLog: string[];
  closeSafely: () => Promise<void>;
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
    case ".mov":
      return "video/quicktime";
    case ".webm":
      return "video/webm";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".svg":
      return "image/svg+xml";
    default:
      return "application/octet-stream";
  }
}

function isInsideDir(candidate: string, root: string): boolean {
  const normalizedRoot = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  return candidate === root || candidate.startsWith(normalizedRoot);
}

function resolveConfinedFile(rootDir: string, relativePath: string): string | null {
  if (relativePath.split(/[\\/]/).includes("..")) return null;
  try {
    const realRoot = fs.realpathSync(rootDir);
    const candidate = path.resolve(realRoot, relativePath);
    if (!isInsideDir(candidate, realRoot)) return null;
    if (!fs.existsSync(candidate)) return null;
    const realTarget = fs.realpathSync(candidate);
    if (!isInsideDir(realTarget, realRoot)) return null;
    if (!fs.statSync(realTarget).isFile()) return null;
    return realTarget;
  } catch {
    return null;
  }
}

function serveFileWithRange(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  filePath: string,
): void {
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

function buildPlayerHostHtml(origin: string, width: number, height: number): string {
  return `<!doctype html>
<html lang="uz-Latn">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=${width}, height=${height}, initial-scale=1" />
    <title>Nodircuts Studio Loopback Player</title>
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: ${width}px;
        height: ${height}px;
        overflow: hidden;
        background: #030304;
      }
      hyperframes-player {
        display: block;
        width: ${width}px;
        height: ${height}px;
      }
    </style>
  </head>
  <body>
    <hyperframes-player id="player" width="${width}" height="${height}" muted></hyperframes-player>
    <script type="module">
      import "/player/hyperframes-player.js";
      const player = document.getElementById("player");
      window.__playerState = { ready: false, assetsReady: false, painted: false, errors: [] };
      player.addEventListener("error", (ev) => {
        window.__playerState.errors.push({ type: "error", detail: String(ev.detail?.message ?? ev.detail ?? ev.type) });
      });
      player.addEventListener("playbackerror", (ev) => {
        window.__playerState.errors.push({ type: "playbackerror", detail: String(ev.detail?.message ?? ev.detail ?? ev.type) });
      });
      player.addEventListener("ready", () => { window.__playerState.ready = true; });
      player.addEventListener("assetsready", () => { window.__playerState.assetsReady = true; });
      player.addEventListener("painted", () => { window.__playerState.painted = true; });
      player.setAttribute("runtime-src", "${origin}/player/hyperframe.runtime.iife.js");
      player.setAttribute("src", "${origin}/index.html");
    </script>
  </body>
</html>
`;
}

/**
 * Ephemeral 127.0.0.1 loopback HTTP server serving the composition HTML,
 * bundled hyperframe.runtime.iife.js (runtime-src), @hyperframes/player,
 * local Schibsted Grotesk WOFF2 fonts, and Range-capable local media assets.
 */
export async function startLoopbackServer(
  compositionHtml: string,
  assetsDirOrOptions?: string | LoopbackServerOptions,
): Promise<LoopbackServerHandle> {
  const opts: LoopbackServerOptions =
    typeof assetsDirOrOptions === "string"
      ? { assetsDir: assetsDirOrOptions }
      : (assetsDirOrOptions ?? {});

  const playerDistDir = resolvePlayerDistDir();
  const fontFilesDir = resolveFontFilesDir();
  const requestLog: string[] = [];
  let origin = "http://127.0.0.1:0";

  const width = opts.width ?? 1080;
  const height = opts.height ?? 1920;

  const server = http.createServer((req, res) => {
    const rawPath = (req.url ?? "/").split("?")[0] ?? "/";
    let decodedRawPath = rawPath;
    try {
      decodedRawPath = decodeURIComponent(rawPath);
    } catch {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("Malformed URL");
      return;
    }
    if (decodedRawPath.split(/[\\/]/).includes("..")) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Forbidden: path traversal is not allowed");
      return;
    }

    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(reqUrl.pathname);
    requestLog.push(`${req.method ?? "GET"} ${pathname}`);

    if (pathname === "/" || pathname === "/index.html") {
      const body = Buffer.from(compositionHtml, "utf8");
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-length": String(body.length),
        "cache-control": "no-store",
      });
      res.end(body);
      return;
    }

    if (pathname === "/preview.html") {
      const body = Buffer.from(buildPlayerHostHtml(origin, width, height), "utf8");
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-length": String(body.length),
        "cache-control": "no-store",
      });
      res.end(body);
      return;
    }

    if (pathname.startsWith("/player/")) {
      const rel = pathname.slice("/player/".length);
      const target = resolveConfinedFile(playerDistDir, rel);
      if (!target) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Player asset not found");
        return;
      }
      serveFileWithRange(req, res, target);
      return;
    }

    if (pathname.startsWith("/fonts/")) {
      const rel = pathname.slice("/fonts/".length);
      const target = resolveConfinedFile(fontFilesDir, rel);
      if (!target) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Font not found");
        return;
      }
      serveFileWithRange(req, res, target);
      return;
    }

    if (pathname.startsWith("/assets/")) {
      const rel = pathname.slice("/assets/".length);
      if (opts.assetFiles && opts.assetFiles[rel]) {
        const mapped = opts.assetFiles[rel]!;
        if (fs.existsSync(mapped) && fs.statSync(mapped).isFile()) {
          serveFileWithRange(req, res, mapped);
          return;
        }
      }
      if (opts.assetsDir) {
        const target = resolveConfinedFile(opts.assetsDir, rel);
        if (target) {
          serveFileWithRange(req, res, target);
          return;
        }
      }
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Forbidden or missing asset");
      return;
    }

    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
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
    throw new Error("Loopback server failed to bind TCP port on 127.0.0.1");
  }

  origin = `http://127.0.0.1:${addr.port}`;
  let closed = false;

  const closeSafely = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await new Promise<void>((resolve) => {
      try {
        server.close(() => resolve());
      } catch {
        resolve();
      }
    });
  };

  return {
    origin,
    port: addr.port,
    url: `${origin}/index.html`,
    runtimeSrc: `${origin}/player/hyperframe.runtime.iife.js`,
    playerScriptUrl: `${origin}/player/hyperframes-player.js`,
    previewUrl: `${origin}/preview.html`,
    requestLog,
    closeSafely,
  };
}
