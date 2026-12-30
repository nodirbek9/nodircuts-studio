import { execFile } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { promisify } from "node:util";
import { resolveFfmpegPaths } from "./env.js";

const execFileAsync = promisify(execFile);

const REQUIRED_FILTERS = [
  "silencedetect",
  "ebur128",
  "loudnorm",
  "blackdetect",
  "freezedetect",
  "astats",
] as const;

export type RequiredFfmpegFilter = (typeof REQUIRED_FILTERS)[number];

let cachedFilters: Set<string> | null = null;

export interface MediaProbeResult {
  formatName: string | null;
  durationSec: number | null;
  sizeBytes: number | null;
  bitRate: number | null;
  hasVideo: boolean;
  hasAudio: boolean;
  video: {
    codec: string | null;
    width: number | null;
    height: number | null;
    rFrameRate: string | null;
    avgFrameRate: string | null;
    fps: number | null;
    nbFrames: number | null;
  };
  audio: {
    codec: string | null;
    sampleRate: number | null;
    channels: number | null;
  };
}

export interface LoudnessMeasurement {
  hasAudio: boolean;
  integratedLufs: number | null;
  lraLu: number | null;
  truePeakDbfs: number | null;
  thresholdLufs: number | null;
}

export interface AudioStatsMeasurement {
  hasAudio: boolean;
  peakLevelDb: number | null;
  rmsLevelDb: number | null;
  flatFactor: number | null;
  dcOffset: number | null;
}

export interface TimeInterval {
  start: number;
  end: number;
  duration: number;
}

export interface BlackFrameDetection {
  intervals: TimeInterval[];
  totalBlackSec: number;
  coverageRatio: number;
}

export interface FrozenFrameDetection {
  intervals: TimeInterval[];
  totalFrozenSec: number;
}

export interface LoudnormResult {
  normalized: boolean;
  method: "two-pass" | "single-pass" | "skipped-no-audio";
  measuredBefore: LoudnessMeasurement;
  measuredAfter: LoudnessMeasurement;
}

function parseRationalFps(raw: unknown): number | null {
  if (typeof raw !== "string" || !raw.includes("/")) return null;
  const [numStr, denStr] = raw.split("/");
  const num = Number(numStr);
  const den = Number(denStr);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return null;
  return Number((num / den).toFixed(4));
}

function lastRegexNumber(re: RegExp, text: string): number | null {
  let last: string | null = null;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (match[1] !== undefined) last = match[1];
  }
  if (last === null) return null;
  const n = Number.parseFloat(last);
  return Number.isFinite(n) ? n : null;
}

export async function probeFfmpegFilters(): Promise<Set<string>> {
  if (cachedFilters) return cachedFilters;
  const { ffmpegPath } = resolveFfmpegPaths();
  const { stdout } = await execFileAsync(ffmpegPath, ["-hide_banner", "-filters"], {
    maxBuffer: 4 * 1024 * 1024,
  });
  const present = new Set<string>();
  for (const line of stdout.split("\n")) {
    const m = /^\s*[T.S.C.]+\s+([a-zA-Z0-9_]+)\s+/.exec(line);
    if (m?.[1]) present.add(m[1]);
  }
  cachedFilters = present;
  return present;
}

export async function hasFfmpegFilter(filter: RequiredFfmpegFilter): Promise<boolean> {
  const filters = await probeFfmpegFilters();
  return filters.has(filter);
}

export async function probeMedia(filePath: string, signal?: AbortSignal): Promise<MediaProbeResult> {
  const { ffprobePath } = resolveFfmpegPaths();
  const { stdout } = await execFileAsync(
    ffprobePath,
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ],
    { maxBuffer: 8 * 1024 * 1024, signal },
  );

  const parsed = JSON.parse(stdout) as {
    format?: Record<string, unknown>;
    streams?: Array<Record<string, unknown>>;
  };

  const vStream = parsed.streams?.find((s) => s.codec_type === "video");
  const aStream = parsed.streams?.find((s) => s.codec_type === "audio");

  const rFrameRate = typeof vStream?.r_frame_rate === "string" ? vStream.r_frame_rate : null;
  const avgFrameRate = typeof vStream?.avg_frame_rate === "string" ? vStream.avg_frame_rate : null;

  return {
    formatName: typeof parsed.format?.format_name === "string" ? parsed.format.format_name : null,
    durationSec: parsed.format?.duration ? Number(parsed.format.duration) : null,
    sizeBytes: parsed.format?.size ? Number(parsed.format.size) : null,
    bitRate: parsed.format?.bit_rate ? Number(parsed.format.bit_rate) : null,
    hasVideo: Boolean(vStream),
    hasAudio: Boolean(aStream),
    video: {
      codec: typeof vStream?.codec_name === "string" ? vStream.codec_name : null,
      width: typeof vStream?.width === "number" ? vStream.width : null,
      height: typeof vStream?.height === "number" ? vStream.height : null,
      rFrameRate,
      avgFrameRate,
      fps: parseRationalFps(avgFrameRate) ?? parseRationalFps(rFrameRate),
      nbFrames: vStream?.nb_frames ? Number(vStream.nb_frames) : null,
    },
    audio: {
      codec: typeof aStream?.codec_name === "string" ? aStream.codec_name : null,
      sampleRate: aStream?.sample_rate ? Number(aStream.sample_rate) : null,
      channels: typeof aStream?.channels === "number" ? aStream.channels : null,
    },
  };
}

export async function measureLoudness(
  filePath: string,
  signal?: AbortSignal,
): Promise<LoudnessMeasurement> {
  const probe = await probeMedia(filePath, signal);
  if (!probe.hasAudio) {
    return {
      hasAudio: false,
      integratedLufs: null,
      lraLu: null,
      truePeakDbfs: null,
      thresholdLufs: null,
    };
  }

  const { ffmpegPath } = resolveFfmpegPaths();
  const { stderr } = await execFileAsync(
    ffmpegPath,
    ["-hide_banner", "-nostats", "-i", filePath, "-af", "ebur128=peak=true", "-f", "null", "-"],
    { maxBuffer: 16 * 1024 * 1024, signal },
  );

  // Use the final Summary block when present so per-frame timestamps don't pollute regexes.
  const summaryIdx = stderr.lastIndexOf("Summary:");
  const target = summaryIdx >= 0 ? stderr.slice(summaryIdx) : stderr;

  return {
    hasAudio: true,
    integratedLufs: lastRegexNumber(/I:\s*(-?[0-9.]+)\s*LUFS/g, target),
    lraLu: lastRegexNumber(/LRA:\s*(-?[0-9.]+)\s*LU/g, target),
    truePeakDbfs: lastRegexNumber(/Peak:\s*(-?[0-9.]+)\s*dBFS/g, target),
    thresholdLufs: lastRegexNumber(/Threshold:\s*(-?[0-9.]+)\s*LUFS/g, target),
  };
}

export async function measureAudioStats(
  filePath: string,
  signal?: AbortSignal,
): Promise<AudioStatsMeasurement> {
  const probe = await probeMedia(filePath, signal);
  if (!probe.hasAudio) {
    return {
      hasAudio: false,
      peakLevelDb: null,
      rmsLevelDb: null,
      flatFactor: null,
      dcOffset: null,
    };
  }

  const { ffmpegPath } = resolveFfmpegPaths();
  const { stderr } = await execFileAsync(
    ffmpegPath,
    ["-hide_banner", "-nostats", "-i", filePath, "-af", "astats=metadata=1:reset=0", "-f", "null", "-"],
    { maxBuffer: 16 * 1024 * 1024, signal },
  );

  const overallIdx = stderr.lastIndexOf("Overall");
  const target = overallIdx >= 0 ? stderr.slice(overallIdx) : stderr;

  return {
    hasAudio: true,
    peakLevelDb: lastRegexNumber(/Peak level dB:\s*(-?[0-9.]+|-inf)/g, target),
    rmsLevelDb: lastRegexNumber(/RMS level dB:\s*(-?[0-9.]+|-inf)/g, target),
    flatFactor: lastRegexNumber(/Flat factor:\s*([0-9.]+)/g, target),
    dcOffset: lastRegexNumber(/DC offset:\s*(-?[0-9.]+)/g, target),
  };
}

interface LoudnormPass1Stats {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

function parseLoudnormJson(stderr: string): LoudnormPass1Stats | null {
  const start = stderr.lastIndexOf("{");
  const end = stderr.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(stderr.slice(start, end + 1)) as Partial<LoudnormPass1Stats>;
    if (
      typeof parsed.input_i === "string" &&
      typeof parsed.input_tp === "string" &&
      typeof parsed.input_lra === "string" &&
      typeof parsed.input_thresh === "string" &&
      typeof parsed.target_offset === "string"
    ) {
      const vals = [
        Number(parsed.input_i),
        Number(parsed.input_tp),
        Number(parsed.input_lra),
        Number(parsed.input_thresh),
        Number(parsed.target_offset),
      ];
      if (vals.every((v) => Number.isFinite(v))) {
        return parsed as LoudnormPass1Stats;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Normalize audio loudness of an MP4/media file to -14 LUFS (TP -1.5 dBTP, LRA 7 LU)
 * using FFmpeg loudnorm (two-pass linear when measurable, single-pass fallback).
 * Video stream is stream-copied (`-c:v copy`) so visual frames remain bit-identical.
 */
export async function normalizeLoudnessToMinus14Lufs(
  inputPath: string,
  outputPath: string,
  options?: {
    targetI?: number;
    targetTp?: number;
    targetLra?: number;
    signal?: AbortSignal;
  },
): Promise<LoudnormResult> {
  const targetI = options?.targetI ?? -14;
  const targetTp = options?.targetTp ?? -1.5;
  const targetLra = options?.targetLra ?? 7;

  const measuredBefore = await measureLoudness(inputPath, options?.signal);
  if (!measuredBefore.hasAudio) {
    if (path.resolve(inputPath) !== path.resolve(outputPath)) {
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      await fs.copyFile(inputPath, outputPath);
    }
    return {
      normalized: false,
      method: "skipped-no-audio",
      measuredBefore,
      measuredAfter: measuredBefore,
    };
  }

  const { ffmpegPath } = resolveFfmpegPaths();
  const baseFilter = `loudnorm=I=${targetI}:TP=${targetTp}:LRA=${targetLra}`;

  const pass1 = await execFileAsync(
    ffmpegPath,
    [
      "-hide_banner",
      "-nostats",
      "-i",
      inputPath,
      "-af",
      `${baseFilter}:print_format=json`,
      "-f",
      "null",
      "-",
    ],
    { maxBuffer: 16 * 1024 * 1024, signal: options?.signal },
  );

  const stats = parseLoudnormJson(pass1.stderr);
  const method: "two-pass" | "single-pass" = stats ? "two-pass" : "single-pass";
  const pass2Filter = stats
    ? `${baseFilter}:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true:print_format=summary`
    : baseFilter;

  const outDir = path.dirname(outputPath);
  await fs.mkdir(outDir, { recursive: true });
  const tmpOut = path.join(outDir, `.loudnorm-${process.pid}-${Date.now()}.mp4`);

  const probe = await probeMedia(inputPath, options?.signal);
  const videoArgs = probe.hasVideo ? ["-c:v", "copy"] : ["-vn"];

  try {
    await execFileAsync(
      ffmpegPath,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        inputPath,
        ...videoArgs,
        "-af",
        pass2Filter,
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        tmpOut,
      ],
      { maxBuffer: 16 * 1024 * 1024, signal: options?.signal },
    );

    // Ensure target output is fsynced and atomically placed
    const fh = await fs.open(tmpOut, fsConstants.O_RDONLY);
    await fh.sync().catch(() => undefined);
    await fh.close();
    await fs.rename(tmpOut, outputPath);
  } catch (err) {
    await fs.unlink(tmpOut).catch(() => undefined);
    throw err;
  }

  const measuredAfter = await measureLoudness(outputPath, options?.signal);
  return {
    normalized: true,
    method,
    measuredBefore,
    measuredAfter,
  };
}

export async function detectBlackFrames(
  filePath: string,
  durationSec?: number | null,
  signal?: AbortSignal,
): Promise<BlackFrameDetection> {
  const probe = durationSec ? { durationSec, hasVideo: true } : await probeMedia(filePath, signal);
  if (!probe.hasVideo) {
    return { intervals: [], totalBlackSec: 0, coverageRatio: 0 };
  }

  const { ffmpegPath } = resolveFfmpegPaths();
  const { stderr } = await execFileAsync(
    ffmpegPath,
    [
      "-hide_banner",
      "-i",
      filePath,
      "-vf",
      "blackdetect=d=0.05:pix_th=0.10",
      "-an",
      "-f",
      "null",
      "-",
    ],
    { maxBuffer: 16 * 1024 * 1024, signal },
  );

  const intervals: TimeInterval[] = [];
  const lineRe = /black_start:([0-9.]+)\s+black_end:([0-9.]+)\s+black_duration:([0-9.]+)/g;
  let match: RegExpExecArray | null;
  while ((match = lineRe.exec(stderr)) !== null) {
    const start = Number.parseFloat(match[1]!);
    const end = Number.parseFloat(match[2]!);
    const duration = Number.parseFloat(match[3]!);
    if (Number.isFinite(start) && Number.isFinite(end) && Number.isFinite(duration)) {
      intervals.push({ start, end, duration });
    }
  }

  const totalBlackSec = Number(
    intervals.reduce((acc, item) => acc + item.duration, 0).toFixed(3),
  );
  const totalDuration = probe.durationSec && probe.durationSec > 0 ? probe.durationSec : 1;
  return {
    intervals,
    totalBlackSec,
    coverageRatio: Number((totalBlackSec / totalDuration).toFixed(4)),
  };
}

export async function detectFrozenFrames(
  filePath: string,
  signal?: AbortSignal,
): Promise<FrozenFrameDetection> {
  const probe = await probeMedia(filePath, signal);
  if (!probe.hasVideo) {
    return { intervals: [], totalFrozenSec: 0 };
  }

  const { ffmpegPath } = resolveFfmpegPaths();
  const { stderr } = await execFileAsync(
    ffmpegPath,
    [
      "-hide_banner",
      "-i",
      filePath,
      "-vf",
      "freezedetect=n=-60dB:d=1.0",
      "-an",
      "-f",
      "null",
      "-",
    ],
    { maxBuffer: 16 * 1024 * 1024, signal },
  );

  const intervals: TimeInterval[] = [];
  let currentStart: number | null = null;
  for (const line of stderr.split("\n")) {
    const startM = /lavfi\.freezedetect\.freeze_start:\s*([0-9.]+)/.exec(line);
    if (startM?.[1]) {
      currentStart = Number.parseFloat(startM[1]);
      continue;
    }
    const endM = /lavfi\.freezedetect\.freeze_end:\s*([0-9.]+)/.exec(line);
    const durM = /lavfi\.freezedetect\.freeze_duration:\s*([0-9.]+)/.exec(line);
    if (endM?.[1] && currentStart !== null) {
      const end = Number.parseFloat(endM[1]);
      const duration = durM?.[1] ? Number.parseFloat(durM[1]) : Math.max(0, end - currentStart);
      intervals.push({ start: currentStart, end, duration });
      currentStart = null;
    }
  }

  if (currentStart !== null && probe.durationSec && probe.durationSec > currentStart) {
    intervals.push({
      start: currentStart,
      end: probe.durationSec,
      duration: Number((probe.durationSec - currentStart).toFixed(3)),
    });
  }

  const totalFrozenSec = Number(
    intervals.reduce((acc, item) => acc + item.duration, 0).toFixed(3),
  );
  return { intervals, totalFrozenSec };
}

/**
 * Downscale a PNG buffer to target width (preserving aspect ratio, even height)
 * using FFmpeg image2pipe so MCP render_frames stays well under 10 MB transport limits.
 */
export async function downscalePngBuffer(
  pngBuffer: Buffer,
  targetWidth: number,
  targetHeight: number,
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const { ffmpegPath } = resolveFfmpegPaths();
  const { spawn } = await import("node:child_process");

  return new Promise((resolve, reject) => {
    const child = spawn(
      ffmpegPath,
      [
        "-v",
        "error",
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "-i",
        "pipe:0",
        "-vf",
        `scale=${targetWidth}:${targetHeight}:flags=lanczos`,
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "pipe:1",
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );

    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => outChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => errChunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `FFmpeg downscalePngBuffer exited with code ${code}: ${Buffer.concat(errChunks).toString("utf8")}`,
          ),
        );
        return;
      }
      resolve({
        buffer: Buffer.concat(outChunks),
        width: targetWidth,
        height: targetHeight,
      });
    });

    child.stdin.end(pngBuffer);
  });
}
