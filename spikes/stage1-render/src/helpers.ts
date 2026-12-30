import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { FileServerHandle } from "@hyperframes/producer";

const execFileAsync = promisify(execFile);

export interface WarnLogger {
  warn: (message: string, meta?: Record<string, unknown>) => void;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

/**
 * Typed safe wrapper around HyperFrames createFileServer().close().
 * @hyperframes/producer does not publicly export closeFileServerSafely, and
 * calling raw close() twice throws ERR_SERVER_NOT_RUNNING.
 */
export function closeFileServerSafely(
  fileServer: Pick<FileServerHandle, "close">,
  label: string,
  log: WarnLogger = {
    warn: (message, meta) => {
      process.stderr.write(`${message} ${meta ? JSON.stringify(meta) : ""}\n`);
    },
  },
): boolean {
  try {
    fileServer.close();
    return true;
  } catch (err) {
    log.warn(`[${label}] file server close failed`, {
      error: err instanceof Error ? err.message : String(err),
      code:
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: unknown }).code)
          : undefined,
    });
    return false;
  }
}

export function isAllowedOfflineUrl(rawUrl: string): boolean {
  if (
    rawUrl.startsWith("data:") ||
    rawUrl.startsWith("blob:") ||
    rawUrl.startsWith("about:")
  ) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export interface DenyProxyHandle {
  url: string;
  port: number;
  blockedRequests: string[];
  clear: () => void;
  close: () => Promise<void>;
}

/**
 * Loopback deny-proxy returning HTTP 403 for any proxied HTTP or CONNECT host.
 * Passed via HTTP_PROXY/HTTPS_PROXY/ALL_PROXY to guarantee zero outbound egress
 * during Chromium renders while NO_PROXY allows 127.0.0.1/localhost/[::1].
 */
export async function startDenyProxy(): Promise<DenyProxyHandle> {
  const blockedRequests: string[] = [];

  const server = http.createServer((req, res) => {
    const target = `${req.method ?? "GET"} ${req.url ?? ""}`;
    blockedRequests.push(target);
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    res.end("Outbound network disabled by Nodircuts Stage 1 offline guard.\n");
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
    throw new Error("Deny proxy failed to bind TCP port on 127.0.0.1");
  }

  return {
    url: `http://127.0.0.1:${addr.port}`,
    port: addr.port,
    blockedRequests,
    clear: () => {
      blockedRequests.length = 0;
    },
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

export async function createBrowserResolverWrapper(
  targetBinary: string,
): Promise<{ wrapperPath: string; cleanup: () => void }> {
  if (!fs.existsSync(targetBinary)) {
    throw new Error(`Browser binary not found: ${targetBinary}`);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nodircuts-browser-wrap-"));
  const wrapperPath = path.join(dir, "chrome-offline-wrapper.sh");
  const escapedBinary = targetBinary.replace(/'/g, "'\\''");
  const script = [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    `exec '${escapedBinary}' --host-resolver-rules='MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost, EXCLUDE [::1]' "$@"`,
    "",
  ].join("\n");
  fs.writeFileSync(wrapperPath, script, { mode: 0o755 });
  return {
    wrapperPath,
    cleanup: () => {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export interface ProcessTreeSample {
  timestampMs: number;
  processCount: number;
  mainRssMb: number;
  childrenRssMb: number;
  combinedRssMb: number;
  maxSingleVmHwmMb: number;
}

export interface MemorySampler {
  stop: () => {
    samples: number;
    peakMainRssMb: number;
    peakChildrenRssMb: number;
    peakCombinedRssMb: number;
    maxSingleVmHwmMb: number;
    peakProcessCount: number;
  };
}

function readVmKb(pid: number): { rssKb: number; hwmKb: number } {
  try {
    const text = fs.readFileSync(`/proc/${pid}/status`, "utf8");
    const rssMatch = /^VmRSS:\s+(\d+)\s+kB/m.exec(text);
    const hwmMatch = /^VmHWM:\s+(\d+)\s+kB/m.exec(text);
    return {
      rssKb: rssMatch?.[1] ? Number.parseInt(rssMatch[1], 10) : 0,
      hwmKb: hwmMatch?.[1] ? Number.parseInt(hwmMatch[1], 10) : 0,
    };
  } catch {
    return { rssKb: 0, hwmKb: 0 };
  }
}

function collectDescendantPids(rootPid: number): number[] {
  const childrenMap = new Map<number, number[]>();
  let entries: string[] = [];
  try {
    entries = fs.readdirSync("/proc");
  } catch {
    return [rootPid];
  }
  for (const name of entries) {
    if (!/^\d+$/.test(name)) continue;
    const pid = Number.parseInt(name, 10);
    try {
      const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
      const closeParen = stat.lastIndexOf(")");
      if (closeParen === -1) continue;
      const fields = stat.slice(closeParen + 2).split(" ");
      const ppidStr = fields[1];
      if (!ppidStr) continue;
      const ppid = Number.parseInt(ppidStr, 10);
      const list = childrenMap.get(ppid);
      if (list) {
        list.push(pid);
      } else {
        childrenMap.set(ppid, [pid]);
      }
    } catch {
      // Process exited mid-scan
    }
  }
  const result: number[] = [];
  const stack = [rootPid];
  const seen = new Set<number>();
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    result.push(cur);
    const kids = childrenMap.get(cur);
    if (kids) {
      for (const k of kids) stack.push(k);
    }
  }
  return result;
}

export function startProcessTreeMemorySampler(
  rootPid: number,
  intervalMs = 100,
): MemorySampler {
  let samples = 0;
  let peakMainRssMb = 0;
  let peakChildrenRssMb = 0;
  let peakCombinedRssMb = 0;
  let maxSingleVmHwmMb = 0;
  let peakProcessCount = 0;

  const sampleOnce = () => {
    const pids = collectDescendantPids(rootPid);
    let mainKb = 0;
    let childrenKb = 0;
    let maxHwmKb = 0;
    for (const pid of pids) {
      const { rssKb, hwmKb } = readVmKb(pid);
      if (pid === rootPid) {
        mainKb = rssKb;
      } else {
        childrenKb += rssKb;
      }
      if (hwmKb > maxHwmKb) maxHwmKb = hwmKb;
    }
    const mainMb = mainKb / 1024;
    const childrenMb = childrenKb / 1024;
    const combinedMb = (mainKb + childrenKb) / 1024;
    const hwmMb = maxHwmKb / 1024;

    samples++;
    if (mainMb > peakMainRssMb) peakMainRssMb = mainMb;
    if (childrenMb > peakChildrenRssMb) peakChildrenRssMb = childrenMb;
    if (combinedMb > peakCombinedRssMb) peakCombinedRssMb = combinedMb;
    if (hwmMb > maxSingleVmHwmMb) maxSingleVmHwmMb = hwmMb;
    if (pids.length > peakProcessCount) peakProcessCount = pids.length;
  };

  sampleOnce();
  const timer = setInterval(sampleOnce, intervalMs);
  timer.unref?.();

  return {
    stop: () => {
      clearInterval(timer);
      sampleOnce();
      return {
        samples,
        peakMainRssMb: Number(peakMainRssMb.toFixed(1)),
        peakChildrenRssMb: Number(peakChildrenRssMb.toFixed(1)),
        peakCombinedRssMb: Number(peakCombinedRssMb.toFixed(1)),
        maxSingleVmHwmMb: Number(maxSingleVmHwmMb.toFixed(1)),
        peakProcessCount,
      };
    },
  };
}

export async function runFfmpegRawRgb24(
  ffmpegPath: string,
  imagePath: string,
): Promise<Buffer> {
  const { stdout } = await execFileAsync(
    ffmpegPath,
    ["-v", "error", "-i", imagePath, "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],
    { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 },
  );
  return stdout;
}

export async function computePairMetrics(
  ffmpegPath: string,
  pathA: string,
  pathB: string,
): Promise<{
  ssim: number;
  psnrDb: number | "inf";
  mae: number;
  maxDiff: number;
}> {
  const [ssimRun, psnrRun, bufA, bufB] = await Promise.all([
    execFileAsync(
      ffmpegPath,
      ["-hide_banner", "-i", pathA, "-i", pathB, "-lavfi", "ssim", "-f", "null", "-"],
      { maxBuffer: 16 * 1024 * 1024 },
    ),
    execFileAsync(
      ffmpegPath,
      ["-hide_banner", "-i", pathA, "-i", pathB, "-lavfi", "psnr", "-f", "null", "-"],
      { maxBuffer: 16 * 1024 * 1024 },
    ),
    runFfmpegRawRgb24(ffmpegPath, pathA),
    runFfmpegRawRgb24(ffmpegPath, pathB),
  ]);

  const ssimMatch = /All:([0-9.]+)/.exec(ssimRun.stderr);
  const psnrMatch = /average:([0-9.]+|inf)/.exec(psnrRun.stderr);
  if (!ssimMatch?.[1] || !psnrMatch?.[1]) {
    throw new Error(
      `Failed to parse SSIM/PSNR output for ${pathA} vs ${pathB}`,
    );
  }
  if (bufA.length !== bufB.length || bufA.length === 0) {
    throw new Error(
      `RGB24 buffer size mismatch: ${bufA.length} vs ${bufB.length}`,
    );
  }

  let sumAbs = 0;
  let maxDiff = 0;
  for (let i = 0; i < bufA.length; i++) {
    const diff = Math.abs(bufA[i]! - bufB[i]!);
    sumAbs += diff;
    if (diff > maxDiff) maxDiff = diff;
  }

  return {
    ssim: Number(Number.parseFloat(ssimMatch[1]).toFixed(6)),
    psnrDb:
      psnrMatch[1] === "inf"
        ? "inf"
        : Number(Number.parseFloat(psnrMatch[1]).toFixed(3)),
    mae: Number((sumAbs / bufA.length).toFixed(4)),
    maxDiff,
  };
}
