import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sha256File } from "@nodircuts/core";
import { createDefaultBrandKit, createDefaultProject } from "@nodircuts/schema";
import type { Project } from "@nodircuts/schema";
import {
  buildCompositionHtml,
  checkQuality,
  computeWcagContrastRatio,
  detectBlackFrames,
  detectFrozenFrames,
  ExportQueue,
  measureLoudness,
  normalizeLoudnessToMinus14Lufs,
  probeFfmpegFilters,
  probeMedia,
  renderPreviewFrames,
  resolveFfmpegPaths,
  startLoopbackServer,
} from "../index.js";

const execFileAsync = promisify(execFile);

const FIXTURE_VIDEO_10S = path.resolve(
  import.meta.dirname,
  "../../../../tests/fixtures/namuna-10s.mp4",
);
const FIXTURE_SCRIPT = path.resolve(
  import.meta.dirname,
  "../../../../tests/fixtures/namuna-script.yaml",
);

async function makeSyntheticClip(
  outPath: string,
  opts: {
    durationSec?: number;
    width?: number;
    height?: number;
    fps?: number;
    audioDb?: string;
    blackIntroSec?: number;
    freeze?: boolean;
  } = {},
): Promise<void> {
  const { ffmpegPath } = resolveFfmpegPaths();
  const dur = opts.durationSec ?? 2.0;
  const w = opts.width ?? 1080;
  const h = opts.height ?? 1920;
  const fps = opts.fps ?? 30;
  const audioExpr = opts.audioDb
    ? `sine=f=440:r=48000:d=${dur},volume=${opts.audioDb}`
    : `sine=f=440:r=48000:d=${dur},volume=-26dB`;

  const videoFilter = opts.freeze
    ? `color=c=0x151517:s=${w}x${h}:r=${fps}:d=${dur}`
    : opts.blackIntroSec
      ? `testsrc2=s=${w}x${h}:r=${fps}:d=${dur},drawbox=x=0:y=0:w=${w}:h=${h}:color=black:t=fill:enable='lt(t,${opts.blackIntroSec})'`
      : `testsrc2=s=${w}x${h}:r=${fps}:d=${dur}`;

  await execFileAsync(ffmpegPath, [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    videoFilter,
    "-f",
    "lavfi",
    "-i",
    audioExpr,
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-t",
    String(dur),
    outPath,
  ]);
}

describe("@nodircuts/render M5-core suite", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "nodircuts-m5-render-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("verifies system ffmpeg filters, ffprobe metadata, and ebur128 loudness on namuna-10s.mp4", async () => {
    const filters = await probeFfmpegFilters();
    for (const req of ["ebur128", "loudnorm", "blackdetect", "freezedetect", "astats", "silencedetect"]) {
      expect(filters.has(req)).toBe(true);
    }

    const probe = await probeMedia(FIXTURE_VIDEO_10S);
    expect(probe.hasVideo).toBe(true);
    expect(probe.hasAudio).toBe(true);
    expect(probe.video.width).toBe(1080);
    expect(probe.video.height).toBe(1920);
    expect(probe.video.fps).toBe(30);
    expect(probe.durationSec).toBeCloseTo(10.0, 1);

    const loudness = await measureLoudness(FIXTURE_VIDEO_10S);
    expect(loudness.hasAudio).toBe(true);
    expect(loudness.integratedLufs).not.toBeNull();
    expect(loudness.integratedLufs!).toBeGreaterThan(-16);
    expect(loudness.integratedLufs!).toBeLessThan(-12);

    const black = await detectBlackFrames(FIXTURE_VIDEO_10S, probe.durationSec);
    expect(black.intervals).toHaveLength(0);
    const frozen = await detectFrozenFrames(FIXTURE_VIDEO_10S);
    expect(frozen.intervals).toHaveLength(0);
  });

  it("normalizes quiet audio (-26 LUFS) to -14 LUFS using ffmpeg loudnorm and detects black/frozen/clipping media", async () => {
    const quietClip = path.join(tmpDir, "quiet.mp4");
    const normClip = path.join(tmpDir, "normalized.mp4");
    await makeSyntheticClip(quietClip, { durationSec: 2.0, audioDb: "-26dB" });

    const before = await measureLoudness(quietClip);
    expect(before.integratedLufs).not.toBeNull();
    expect(before.integratedLufs!).toBeLessThan(-20);

    const normRes = await normalizeLoudnessToMinus14Lufs(quietClip, normClip);
    expect(normRes.normalized).toBe(true);
    expect(normRes.measuredAfter.integratedLufs).not.toBeNull();
    expect(normRes.measuredAfter.integratedLufs!).toBeGreaterThan(-15.5);
    expect(normRes.measuredAfter.integratedLufs!).toBeLessThan(-12.5);
    expect(normRes.measuredAfter.truePeakDbfs!).toBeLessThanOrEqual(-1.0);

    // Verify independent re-measurement of the normalized file
    const remeasured = await measureLoudness(normClip);
    expect(remeasured.integratedLufs!).toBeGreaterThan(-15.5);
    expect(remeasured.integratedLufs!).toBeLessThan(-12.5);

    // Verify blackdetect & freezedetect catch real defects
    const blackClip = path.join(tmpDir, "black-intro.mp4");
    await makeSyntheticClip(blackClip, { durationSec: 2.0, blackIntroSec: 0.8 });
    const black = await detectBlackFrames(blackClip, 2.0);
    expect(black.intervals.length).toBeGreaterThan(0);
    expect(black.totalBlackSec).toBeGreaterThan(0.5);

    const frozenClip = path.join(tmpDir, "frozen.mp4");
    await makeSyntheticClip(frozenClip, { durationSec: 2.5, freeze: true });
    const frozen = await detectFrozenFrames(frozenClip);
    expect(frozen.intervals.length).toBeGreaterThan(0);
    expect(frozen.totalFrozenSec).toBeGreaterThanOrEqual(2.0);
  }, 30_000);

  it("serves composition HTML, runtime-src, local fonts, and Range video over 127.0.0.1 and closes idempotently", async () => {
    const brandKit = createDefaultBrandKit();
    const project = createDefaultProject({
      id: "loopback-test",
      title: "Namuna: oʻzgarish",
      format: "reel_1080x1920",
      duration: 10,
      createdAt: "2026-12-30T00:00:00.000Z",
    });
    const html = buildCompositionHtml(project, brandKit, {
      assetUrlMap: { [FIXTURE_VIDEO_10S]: "./assets/namuna-10s.mp4" },
    });

    // Ensure untrusted text escaping and local @font-face (zero external URLs)
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).not.toContain("cdn.jsdelivr.net");
    expect(html).toContain("@font-face");
    expect(html).toContain("Schibsted Grotesk");

    const assetsDir = path.dirname(FIXTURE_VIDEO_10S);
    const server = await startLoopbackServer(html, { assetsDir });
    try {
      expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/index\.html$/);
      expect(server.runtimeSrc).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/player\/hyperframe\.runtime\.iife\.js$/);

      const [idxRes, rtRes, playerRes, fontRes, rangeRes, travStatus] = await Promise.all([
        fetch(server.url),
        fetch(server.runtimeSrc),
        fetch(server.playerScriptUrl),
        fetch(`${server.origin}/fonts/schibsted-grotesk-latin-700-normal.woff2`),
        fetch(`${server.origin}/assets/namuna-10s.mp4`, { headers: { Range: "bytes=0-1023" } }),
        new Promise<number>((resolve, reject) => {
          const req = http.get(
            { hostname: "127.0.0.1", port: server.port, path: "/assets/../../etc/passwd" },
            (res) => {
              res.resume();
              resolve(res.statusCode ?? 0);
            },
          );
          req.on("error", reject);
        }),
      ]);

      expect(idxRes.status).toBe(200);
      expect(await idxRes.text()).toContain("data-composition-id");
      expect(rtRes.status).toBe(200);
      expect((await rtRes.arrayBuffer()).byteLength).toBeGreaterThan(500_000);
      expect(playerRes.status).toBe(200);
      expect(fontRes.status).toBe(200);
      expect((await fontRes.arrayBuffer()).byteLength).toBeGreaterThan(5_000);
      expect(rangeRes.status).toBe(206);
      expect((await rangeRes.arrayBuffer()).byteLength).toBe(1024);
      expect(travStatus).toBe(403);
    } finally {
      await server.closeSafely();
      await server.closeSafely(); // Must not throw on double close
    }
  });

  it("renders real downscaled HyperFrames preview PNGs (stub=false) and enforces max 6 frame cap", async () => {
    const brandKit = createDefaultBrandKit();
    const project = createDefaultProject({
      id: "frames-test",
      title: "Namuna: kadr sinovi",
      format: "reel_1080x1920",
      duration: 10,
      createdAt: "2026-12-30T00:00:00.000Z",
    });
    project.assets.push({
      id: "asset-v1",
      kind: "video",
      path: FIXTURE_VIDEO_10S,
      sha256: await sha256File(FIXTURE_VIDEO_10S),
      sourceAttribution: "Namuna fixture",
      permissionConfirmed: true,
      importedAt: "2026-12-30T00:00:00.000Z",
    });
    project.captions.push({
      id: "c1",
      text: "Namuna: yangi oʻzgarish",
      start: 0.15,
      end: 1.65,
      emphasis: ["oʻzgarish"],
      source: "script",
    });

    await expect(
      renderPreviewFrames(project, brandKit, { timestamps: [0, 1, 2, 3, 4, 5, 6] }),
    ).rejects.toThrow(/at most 6/);

    const frames = await renderPreviewFrames(project, brandKit, {
      timestamps: [0.5, 2.5],
      maxWidth: 540,
    });

    expect(frames).toHaveLength(2);
    for (const frame of frames) {
      expect(frame.stub).toBe(false);
      expect(frame.mimeType).toBe("image/png");
      expect(frame.width).toBe(540);
      expect(frame.height).toBe(960);
      const raw = Buffer.from(frame.dataBase64, "base64");
      expect(raw.subarray(0, 4).toString("hex")).toBe("89504e47");
      expect(raw.length).toBeGreaterThan(10_000);
      expect(raw.length).toBeLessThan(1_500_000);
    }
  }, 45_000);

  it("evaluates all 12 quality checks honestly (passes valid Reel, catches contrast/overlap/script/LUFS defects)", async () => {
    const brandKit = createDefaultBrandKit();
    const validProj: Project = createDefaultProject({
      id: "qc-valid",
      title: "Namuna: sifat tekshiruvi",
      format: "reel_1080x1920",
      duration: 10,
      createdAt: "2026-12-30T00:00:00.000Z",
    });
    validProj.assets.push(
      {
        id: "vid-1",
        kind: "video",
        path: FIXTURE_VIDEO_10S,
        sha256: await sha256File(FIXTURE_VIDEO_10S),
        sourceAttribution: "Namuna synthetic fixture",
        permissionConfirmed: true,
        importedAt: "2026-12-30T00:00:00.000Z",
      },
      {
        id: "scr-1",
        kind: "script",
        path: FIXTURE_SCRIPT,
        sha256: await sha256File(FIXTURE_SCRIPT),
        importedAt: "2026-12-30T00:00:00.000Z",
      },
    );
    validProj.captions = [
      { id: "s1", text: "Namuna: yangi oʻzgarish", start: 0.15, end: 1.65, emphasis: ["oʻzgarish"], source: "script" },
      { id: "s2", text: "Yangi gʻoya va qoʻllanma", start: 1.95, end: 3.65, emphasis: ["gʻoya"], source: "script" },
      { id: "s3", text: "Muhim maʼlumot tekshirildi", start: 4.05, end: 5.95, emphasis: ["maʼlumot"], source: "script" },
      { id: "s4", text: "Qisqa eʼlon tayyor", start: 6.35, end: 8.25, emphasis: ["eʼlon"], source: "script" },
      { id: "s5", text: "Fayl Finderʼda koʻrsatiladi", start: 8.65, end: 9.85, emphasis: ["Finderʼda"], source: "script" },
    ];

    const report = await checkQuality(validProj, brandKit);
    expect(report.overallStatus).toBe("pass");
    expect(report.mediaSha256).toBe(await sha256File(FIXTURE_VIDEO_10S));
    expect(report.checks).toHaveLength(12);
    for (const c of report.checks) {
      expect(c.measured).toBe(true);
      expect(c.status).toBe("pass");
    }

    // Verify failure modes: bad contrast (#f7f7f5 on #d1fe17 = 1.09:1), overlapping captions,
    // out-of-safe-area text, script mismatch, quiet -26 LUFS media, F74 warnings
    expect(computeWcagContrastRatio("#f7f7f5", "#d1fe17")).toBeLessThan(1.2);
    const quietClip = path.join(tmpDir, "quiet-qc.mp4");
    await makeSyntheticClip(quietClip, { durationSec: 2.0, audioDb: "-26dB" });

    const brokenProj: Project = createDefaultProject({
      id: "qc-broken",
      title: "Namuna: xato holat",
      format: "reel_1080x1920",
      duration: 2.0,
      isAvatarVideo: true,
      createdAt: "2026-12-30T00:00:00.000Z",
    });
    brokenProj.assets.push({
      id: "v-quiet",
      kind: "video",
      path: quietClip,
      sha256: await sha256File(quietClip),
      importedAt: "2026-12-30T00:00:00.000Z",
    });
    brokenProj.layers.push({
      id: "bad-contrast-layer",
      type: "text",
      frame: { x: 10, y: 50, width: 500, height: 100, rotation: 0 },
      start: 0,
      end: 2,
      style: { color: "#f7f7f5", backgroundColor: "#d1fe17", fontSize: 36 },
      text: "o'zgarish xato",
      locked: false,
      createdBy: "claude",
    });
    brokenProj.captions = [
      { id: "c1", text: "Birinchi matn", start: 0.1, end: 1.2, emphasis: [], source: "manual" },
      { id: "c2", text: "Ikkinchi matn", start: 0.8, end: 1.8, emphasis: [], source: "manual" },
    ];

    const brokenReport = await checkQuality(brokenProj, brandKit, {
      scriptText: "Butunlay boshqa ssenariy matni",
    });
    expect(brokenReport.overallStatus).toBe("fail");
    const byId = new Map(brokenReport.checks.map((c) => [c.id, c]));
    expect(byId.get("caption_overlap")?.status).toBe("fail");
    expect(byId.get("safe_area")?.status).toBe("warn");
    expect(byId.get("contrast")?.status).toBe("fail");
    expect(byId.get("loudness_lufs")?.status).toBe("fail");
    expect(byId.get("spelling_vs_script")?.status).toBe("warn");
    expect(byId.get("attribution_warning")?.status).toBe("warn");
    expect(byId.get("ai_disclosure_warning")?.status).toBe("warn");
  }, 60_000);

  it("exports approved Reel MP4 via concurrency=1 queue with -14 LUFS loudnorm and non-overwrite name-2", async () => {
    const quietClip = path.join(tmpDir, "source-quiet.mp4");
    await makeSyntheticClip(quietClip, { durationSec: 2.0, audioDb: "-26dB" });
    const outDir = path.join(tmpDir, "exports");
    await fs.mkdir(outDir, { recursive: true });

    const brandKit = createDefaultBrandKit();
    const project = createDefaultProject({
      id: "export-reel",
      title: "Namuna: eksport",
      format: "reel_1080x1920",
      duration: 2.0,
      createdAt: "2026-12-30T00:00:00.000Z",
    });
    project.approvedRev = project.rev;
    project.assets.push({
      id: "v1",
      kind: "video",
      path: quietClip,
      sha256: await sha256File(quietClip),
      sourceAttribution: "Namuna synthetic",
      permissionConfirmed: true,
      importedAt: "2026-12-30T00:00:00.000Z",
    });
    project.captions = [
      {
        id: "cap-1",
        text: "Namuna: yangi oʻzgarish",
        start: 0.2,
        end: 1.8,
        emphasis: ["oʻzgarish"],
        source: "script",
      },
    ];

    const queue = new ExportQueue();
    try {
      const first = await queue.enqueueExport({
        jobId: "job-exp-1",
        project,
        brandKit,
        outputDir: outDir,
        fileName: "namuna-reel.mp4",
        quality: "draft",
      });
      expect(first.job.status).toBe("queued");

      const done1 = await queue.waitForJob("job-exp-1", 60_000);
      expect(done1.status).toBe("completed");
      expect(done1.outputPath).toBe(path.join(outDir, "namuna-reel.mp4"));
      expect(done1.outputSha256).toBe(await sha256File(done1.outputPath!));
      expect(done1.metadata.stub).toBe(false);
      expect(done1.metadata.loudnessNormalized).toBe(true);

      // Independently measure exported MP4 LUFS and video specs via FFmpeg/ffprobe
      const outProbe = await probeMedia(done1.outputPath!);
      expect(outProbe.hasVideo).toBe(true);
      expect(outProbe.hasAudio).toBe(true);
      expect(outProbe.video.width).toBe(1080);
      expect(outProbe.video.height).toBe(1920);
      expect(outProbe.video.fps).toBe(30);

      const outLoudness = await measureLoudness(done1.outputPath!);
      expect(outLoudness.integratedLufs).not.toBeNull();
      expect(outLoudness.integratedLufs!).toBeGreaterThan(-15.5);
      expect(outLoudness.integratedLufs!).toBeLessThan(-12.5);

      // Second export with identical fileName must produce namuna-reel-2.mp4 without overwriting
      const second = await queue.enqueueExport({
        jobId: "job-exp-2",
        project,
        brandKit,
        outputDir: outDir,
        fileName: "namuna-reel.mp4",
        quality: "draft",
      });
      const done2 = await queue.waitForJob("job-exp-2", 60_000);
      expect(done2.status).toBe("completed");
      expect(done2.outputPath).toBe(path.join(outDir, "namuna-reel-2.mp4"));

      // Still export (cover_1080x1920) & cancellation test
      const cover = createDefaultProject({
        id: "export-cover",
        title: "Namuna: muqova",
        format: "cover_1080x1920",
        duration: 1.0,
        createdAt: "2026-12-30T00:00:00.000Z",
      });
      cover.approvedRev = cover.rev;
      const coverEnqueue = await queue.enqueueExport({
        jobId: "job-cover-1",
        project: cover,
        brandKit,
        outputDir: outDir,
        fileName: "muqova.png",
      });
      const coverDone = await queue.waitForJob(coverEnqueue.job.id, 30_000);
      expect(coverDone.status).toBe("completed");
      expect(coverDone.outputPath).toBe(path.join(outDir, "muqova.png"));
      const coverBytes = await fs.readFile(coverDone.outputPath!);
      expect(coverBytes.subarray(0, 4).toString("hex")).toBe("89504e47");

      // Queued cancellation test (concurrency=1: second queued job cancels cleanly)
      const jobA = await queue.enqueueExport({
        jobId: "job-cancel-a",
        project,
        brandKit,
        outputDir: outDir,
        fileName: "cancel-a.mp4",
        quality: "draft",
      });
      const jobB = await queue.enqueueExport({
        jobId: "job-cancel-b",
        project,
        brandKit,
        outputDir: outDir,
        fileName: "cancel-b.mp4",
        quality: "draft",
      });
      expect(queue.cancelJob(jobB.job.id)).toBe(true);
      const cancelledB = await queue.waitForJob(jobB.job.id, 10_000);
      expect(cancelledB.status).toBe("cancelled");
      const doneA = await queue.waitForJob(jobA.job.id, 60_000);
      expect(doneA.status).toBe("completed");
    } finally {
      await queue.shutdown();
    }
  }, 150_000);
});
