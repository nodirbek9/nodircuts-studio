import * as fs from "node:fs";
import * as http from "node:http";
import { createRequire } from "node:module";
import * as path from "node:path";

const require = createRequire(import.meta.url);

function resolvePlayerDistDir(): string {
  const entryPath = require.resolve("@hyperframes/player");
  const distDir = path.dirname(entryPath);
  if (!fs.existsSync(distDir)) {
    throw new Error(`Missing @hyperframes/player dist directory: ${distDir}`);
  }
  return distDir;
}

function resolveFontFilesDir(): string {
  const pkgJsonPath = require.resolve("@fontsource/schibsted-grotesk/package.json");
  const filesDir = path.join(path.dirname(pkgJsonPath), "files");
  if (!fs.existsSync(filesDir)) {
    throw new Error(`Missing @fontsource/schibsted-grotesk files directory: ${filesDir}`);
  }
  return filesDir;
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

function buildPlayerHostHtml(width: number, height: number): string {
  return `<!doctype html>
<html lang="uz">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Nodircuts Studio Loopback Player</title>
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #030304;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      hyperframes-player {
        display: block;
        width: 100%;
        height: 100%;
        max-width: ${width}px;
        max-height: ${height}px;
      }
    </style>
  </head>
  <body>
    <hyperframes-player id="player" width="${width}" height="${height}" muted></hyperframes-player>
    <script type="module" src="/preview-host.js"></script>
  </body>
</html>
`;
}

function buildPlayerHostScript(origin: string): string {
  return `import "/player/hyperframes-player.js";
const player = document.getElementById("player");
if (player) {
  player.setAttribute("runtime-src", ${JSON.stringify(`${origin}/player/hyperframe.runtime.iife.js`)});
  player.setAttribute("src", ${JSON.stringify(`${origin}/index.html`)});
  window.addEventListener("message", (ev) => {
    if (ev.data && typeof ev.data === "object") {
      if (ev.data.type === "seek" && typeof ev.data.time === "number" && typeof player.seek === "function") {
        player.seek(ev.data.time);
      } else if (ev.data.type === "play" && typeof player.play === "function") {
        player.play();
      } else if (ev.data.type === "pause" && typeof player.pause === "function") {
        player.pause();
      } else if (ev.data.type === "reload") {
        player.setAttribute("src", ${JSON.stringify(`${origin}/index.html`)} + "?v=" + Date.now());
      }
    }
  });
}
`;
}

export interface PreviewLoopbackHandle {
  origin: string;
  port: number;
  previewUrl: string;
  compositionUrl: string;
  runtimeSrc: string;
  playerScriptUrl: string;
  updateComposition(params: {
    html: string;
    width: number;
    height: number;
    assetFiles: Record<string, string>;
  }): void;
  closeSafely(): Promise<void>;
}

/**
 * Localhost 127.0.0.1 loopback HTTP server for offline <hyperframes-player>,
 * runtime script, Schibsted Grotesk fonts, and local media assets.
 */
export async function startPreviewLoopbackServer(): Promise<PreviewLoopbackHandle> {
  const playerDistDir = resolvePlayerDistDir();
  const fontFilesDir = resolveFontFilesDir();

  let currentHtml = "<!doctype html><html><body style='background:#030304'></body></html>";
  let currentWidth = 1080;
  let currentHeight = 1920;
  let currentAssetFiles: Record<string, string> = {};
  let origin = "http://127.0.0.1:0";

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === "/" || pathname === "/index.html") {
      const body = Buffer.from(currentHtml, "utf8");
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-length": String(body.length),
        "cache-control": "no-store",
      });
      res.end(body);
      return;
    }

    if (pathname === "/preview.html") {
      const body = Buffer.from(buildPlayerHostHtml(currentWidth, currentHeight), "utf8");
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-length": String(body.length),
        "cache-control": "no-store",
      });
      res.end(body);
      return;
    }

    if (pathname === "/preview-host.js") {
      const body = Buffer.from(buildPlayerHostScript(origin), "utf8");
      res.writeHead(200, {
        "content-type": "text/javascript; charset=utf-8",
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
      const mapped = currentAssetFiles[rel];
      if (mapped && fs.existsSync(mapped) && fs.statSync(mapped).isFile()) {
        serveFileWithRange(req, res, mapped);
        return;
      }
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Asset not found");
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
    throw new Error("Preview loopback server failed to bind 127.0.0.1");
  }
  origin = `http://127.0.0.1:${addr.port}`;

  let closed = false;
  return {
    origin,
    port: addr.port,
    previewUrl: `${origin}/preview.html`,
    compositionUrl: `${origin}/index.html`,
    runtimeSrc: `${origin}/player/hyperframe.runtime.iife.js`,
    playerScriptUrl: `${origin}/player/hyperframes-player.js`,
    updateComposition({ html, width, height, assetFiles }) {
      currentHtml = html;
      currentWidth = width;
      currentHeight = height;
      currentAssetFiles = { ...assetFiles };
    },
    async closeSafely() {
      if (closed) return;
      closed = true;
      await new Promise<void>((resolve) => {
        try {
          server.close(() => resolve());
          server.closeAllConnections?.();
        } catch {
          resolve();
        }
      });
    },
  };
}
