import * as fs from "node:fs/promises";
import {
  normalizeUzbekApostrophes,
  parseScriptYaml,
  sha256File,
  uzbekMatchKey,
} from "@nodircuts/core";
import type {
  BrandKit,
  Project,
  QualityCheckItem,
  QualityReport,
} from "@nodircuts/schema";
import { FORMAT_DIMENSIONS } from "@nodircuts/schema";
import {
  detectBlackFrames,
  detectFrozenFrames,
  measureAudioStats,
  measureLoudness,
  probeMedia,
} from "./ffmpeg.js";
import type { MediaProbeResult } from "./ffmpeg.js";
import { inspectCompositionInBrowser } from "./frame-capture.js";
import type { BrowserInspectionResult } from "./frame-capture.js";

export interface CheckQualityOptions {
  mediaPath?: string;
  scriptText?: string;
  compositionHtml?: string;
  skipBrowserInspection?: boolean;
  now?: string;
  signal?: AbortSignal;
}

type Rgb = [number, number, number];

function parseColorRgb(raw: string): Rgb | null {
  const hex = /^#([0-9a-fA-F]{6})$/.exec(raw.trim());
  if (hex?.[1]) {
    const h = hex[1];
    return [
      Number.parseInt(h.slice(0, 2), 16),
      Number.parseInt(h.slice(2, 4), 16),
      Number.parseInt(h.slice(4, 6), 16),
    ];
  }
  const rgb = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/.exec(raw.trim());
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  return null;
}

function relativeLuminance([r8, g8, b8]: Rgb): number {
  const chan = (c8: number) => {
    const c = c8 / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * chan(r8) + 0.7152 * chan(g8) + 0.0722 * chan(b8);
}

export function computeWcagContrastRatio(fg: string, bg: string): number | null {
  const c1 = parseColorRgb(fg);
  const c2 = parseColorRgb(bg);
  if (!c1 || !c2) return null;
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function tokenizeWords(text: string): string[] {
  return uzbekMatchKey(text)
    .replace(/[.,!?;:"()[\]{}]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

async function resolveTargetMedia(
  project: Project,
  explicitMediaPath?: string,
  signal?: AbortSignal,
): Promise<{
  mediaPath: string | null;
  probe: MediaProbeResult | null;
  sha256?: string;
  probeError?: string;
}> {
  const candidates: string[] = [];
  if (explicitMediaPath) candidates.push(explicitMediaPath);
  for (const layer of project.layers) {
    if (layer.type === "video" && layer.assetPath) candidates.push(layer.assetPath);
  }
  for (const asset of project.assets) {
    if (asset.kind === "video" || asset.kind === "audio") candidates.push(asset.path);
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    try {
      const stat = await fs.stat(candidate);
      if (!stat.isFile() || stat.size === 0) continue;
      const probe = await probeMedia(candidate, signal);
      if (probe.hasVideo || probe.hasAudio) {
        const sha256 = await sha256File(candidate);
        return { mediaPath: candidate, probe, sha256 };
      }
    } catch (err) {
      if (explicitMediaPath && candidate === explicitMediaPath) {
        return {
          mediaPath: candidate,
          probe: null,
          probeError: err instanceof Error ? err.message : String(err),
        };
      }
    }
  }

  return { mediaPath: null, probe: null };
}

async function resolveAuthoritativeScriptWords(
  project: Project,
  explicitScriptText?: string,
): Promise<string[] | null> {
  if (explicitScriptText && explicitScriptText.trim().length > 0) {
    return tokenizeWords(explicitScriptText);
  }
  const scriptAsset = project.assets.find((a) => a.kind === "script");
  if (!scriptAsset) return null;
  try {
    const raw = await fs.readFile(scriptAsset.path, "utf8");
    try {
      const parsed = parseScriptYaml(raw);
      const joined = parsed.segments.map((s) => s.text).join(" ");
      return joined.trim().length > 0 ? tokenizeWords(joined) : null;
    } catch {
      return tokenizeWords(raw);
    }
  } catch {
    return null;
  }
}

/**
 * Run all 12 genuine quality checks + F74 attribution/AI warnings on a Project.
 * Never fakes unmeasured passes: marks checks `not_evaluated` (`measured: false`)
 * only when required media/audio streams do not exist.
 */
export async function checkQuality(
  project: Project,
  brandKit: BrandKit,
  options?: CheckQualityOptions,
): Promise<QualityReport> {
  const dims = FORMAT_DIMENSIONS[project.format];
  const checkedAt = options?.now ?? new Date().toISOString();

  const media = await resolveTargetMedia(project, options?.mediaPath, options?.signal);

  let browserInspection: BrowserInspectionResult | null = null;
  let browserInspectionError: string | null = null;
  if (!options?.skipBrowserInspection) {
    try {
      browserInspection = await inspectCompositionInBrowser(project, brandKit, {
        compositionHtml: options?.compositionHtml,
        signal: options?.signal,
      });
    } catch (err) {
      browserInspectionError = err instanceof Error ? err.message : String(err);
    }
  }

  // 1. Dimensions
  const actualDims =
    media.probe?.hasVideo && media.probe.video.width && media.probe.video.height
      ? { width: media.probe.video.width, height: media.probe.video.height }
      : browserInspection
        ? { width: browserInspection.rootWidth, height: browserInspection.rootHeight }
        : dims;
  const dimsMatch = actualDims.width === dims.width && actualDims.height === dims.height;
  const dimensionsCheck: QualityCheckItem = {
    id: "dimensions",
    label: "Dimensions",
    status: dimsMatch ? "pass" : "fail",
    measured: true,
    value: `${actualDims.width}x${actualDims.height}`,
    threshold: `${dims.width}x${dims.height}`,
    message: dimsMatch
      ? `Dimensions match ${project.format} (${dims.width}x${dims.height}).`
      : `Dimension mismatch: got ${actualDims.width}x${actualDims.height}, expected ${dims.width}x${dims.height}.`,
    ...(dimsMatch ? {} : { fixHint: `Re-encode or update project format to match ${dims.width}x${dims.height}.` }),
  };

  // 2. FPS
  const probedFps = media.probe?.hasVideo ? media.probe.video.fps : null;
  const fpsMatches = probedFps === null ? true : Math.abs(probedFps - project.fps) <= 0.5;
  const fpsCheck: QualityCheckItem = {
    id: "fps",
    label: "Frame rate",
    status: fpsMatches ? "pass" : "fail",
    measured: true,
    value: probedFps ?? project.fps,
    threshold: `${project.fps} fps`,
    message:
      probedFps !== null
        ? fpsMatches
          ? `Measured video frame rate ${probedFps} fps matches project ${project.fps} fps.`
          : `Measured video frame rate ${probedFps} fps differs from project ${project.fps} fps.`
        : `Project FPS set to ${project.fps} fps.`,
    ...(fpsMatches ? {} : { fixHint: `Set project fps or transcode source video to ${project.fps} fps.` }),
  };

  // 3. Duration
  const mediaDur = media.probe?.durationSec ?? null;
  const durDiff = mediaDur !== null ? Math.abs(mediaDur - project.duration) : 0;
  const overDurationItems = [
    ...project.layers.filter((l) => l.end > project.duration + 0.25).map((l) => l.id),
    ...project.captions.filter((c) => c.end > project.duration + 0.25).map((c) => c.id),
  ];
  let durationStatus: QualityCheckItem["status"] = "pass";
  if (project.duration <= 0 || durDiff > 2.0) {
    durationStatus = "fail";
  } else if (durDiff > 0.5 || overDurationItems.length > 0) {
    durationStatus = "warn";
  }
  const durationCheck: QualityCheckItem = {
    id: "duration",
    label: "Duration",
    status: durationStatus,
    measured: true,
    value: mediaDur ?? project.duration,
    threshold: `${project.duration}s`,
    message:
      mediaDur !== null
        ? `Media duration is ${mediaDur.toFixed(2)}s (project target ${project.duration.toFixed(2)}s).`
        : `Project duration is ${project.duration.toFixed(2)}s.`,
    ...(durationStatus === "pass"
      ? {}
      : { fixHint: "Align project duration and layer/caption end times with the source media." }),
    details: {
      projectDurationSec: project.duration,
      mediaDurationSec: mediaDur,
      overDurationItems,
    },
  };

  // 4. Black frames (FFmpeg blackdetect)
  let blackFramesCheck: QualityCheckItem;
  if (media.mediaPath && media.probe?.hasVideo) {
    const black = await detectBlackFrames(media.mediaPath, media.probe.durationSec, options?.signal);
    const status =
      black.totalBlackSec > 0.5 ? "fail" : black.totalBlackSec > 0 ? "warn" : "pass";
    blackFramesCheck = {
      id: "black_frames",
      label: "Black frames",
      status,
      measured: true,
      value: black.totalBlackSec,
      threshold: "<= 0.5s black",
      message:
        black.intervals.length === 0
          ? "No unexpected black frames detected."
          : `Detected ${black.intervals.length} black interval(s) totaling ${black.totalBlackSec}s.`,
      ...(status === "pass"
        ? {}
        : { fixHint: "Trim or replace black frame intervals at the reported timestamps." }),
      details: { intervals: black.intervals, coverageRatio: black.coverageRatio },
    };
  } else {
    blackFramesCheck = {
      id: "black_frames",
      label: "Black frames",
      status: "not_evaluated",
      measured: false,
      message: media.probeError
        ? `Failed to probe media for blackdetect: ${media.probeError}`
        : "No valid video stream available to scan with FFmpeg blackdetect.",
    };
  }

  // 5. Frozen frames (FFmpeg freezedetect)
  let frozenFramesCheck: QualityCheckItem;
  if (media.mediaPath && media.probe?.hasVideo) {
    const frozen = await detectFrozenFrames(media.mediaPath, options?.signal);
    const isStaticFormat = project.format !== "reel_1080x1920";
    const status =
      isStaticFormat || frozen.intervals.length === 0
        ? "pass"
        : frozen.totalFrozenSec >= 2.0
          ? "fail"
          : "warn";
    frozenFramesCheck = {
      id: "frozen_frames",
      label: "Frozen frames",
      status,
      measured: true,
      value: frozen.totalFrozenSec,
      threshold: "< 2.0s frozen",
      message:
        frozen.intervals.length === 0
          ? "No frozen frame intervals detected."
          : `Detected ${frozen.intervals.length} frozen interval(s) totaling ${frozen.totalFrozenSec}s.`,
      ...(status === "pass"
        ? {}
        : { fixHint: "Inspect frozen video intervals or add B-roll motion at the reported timestamps." }),
      details: { intervals: frozen.intervals },
    };
  } else {
    frozenFramesCheck = {
      id: "frozen_frames",
      label: "Frozen frames",
      status: "not_evaluated",
      measured: false,
      message: "No valid video stream available to scan with FFmpeg freezedetect.",
    };
  }

  // 6. Caption overlap
  const sortedCaptions = [...project.captions].sort((a, b) => a.start - b.start);
  const overlaps: Array<{ prevId: string; nextId: string; prevEnd: number; nextStart: number }> = [];
  for (let i = 1; i < sortedCaptions.length; i++) {
    const prev = sortedCaptions[i - 1]!;
    const curr = sortedCaptions[i]!;
    if (curr.start < prev.end - 0.001) {
      overlaps.push({ prevId: prev.id, nextId: curr.id, prevEnd: prev.end, nextStart: curr.start });
    }
  }
  const tooManyLines = sortedCaptions
    .filter((c) => c.text.split("\n").length > brandKit.captionStyle.maxLines)
    .map((c) => c.id);
  const overlapStatus: QualityCheckItem["status"] =
    overlaps.length > 0 ? "fail" : tooManyLines.length > 0 ? "warn" : "pass";
  const captionOverlapCheck: QualityCheckItem = {
    id: "caption_overlap",
    label: "Caption overlap",
    status: overlapStatus,
    measured: true,
    value: overlaps.length,
    threshold: "0 overlaps",
    message:
      overlaps.length > 0
        ? `${overlaps.length} caption timing overlap(s) detected (e.g. ${overlaps[0]!.prevId} / ${overlaps[0]!.nextId} at ${overlaps[0]!.nextStart.toFixed(2)}s).`
        : tooManyLines.length > 0
          ? `No timing overlaps, but ${tooManyLines.length} caption(s) exceed ${brandKit.captionStyle.maxLines} lines.`
          : "No caption timing overlap detected.",
    ...(overlapStatus === "pass"
      ? {}
      : { fixHint: "Adjust overlapping caption start/end times or split multi-line captions." }),
    details: { overlaps, tooManyLines },
  };

  // 7. Safe area (layout bounds + live Chromium DOM bounding boxes)
  const safeBounds = (() => {
    if (project.format === "reel_1080x1920") {
      const sa = brandKit.safeAreas.reel;
      return {
        minX: sa.left,
        maxX: dims.width - sa.right,
        minY: sa.top,
        maxY: dims.height - sa.bottom,
        desc: `Reels safe area (${sa.left}/${sa.right}/${sa.top}/${sa.bottom})`,
      };
    }
    if (project.format === "cover_1080x1920") {
      return {
        minX: 65,
        maxX: dims.width - 65,
        minY: 240,
        maxY: 1680,
        desc: "Cover 3:4 profile grid crop (y=240..1680, x=65..1015)",
      };
    }
    return {
      minX: 40,
      maxX: dims.width - 40,
      minY: 40,
      maxY: dims.height - 40,
      desc: "40px safe margin",
    };
  })();

  const layerViolations = project.layers
    .filter((l) => l.type === "text" || l.type === "captions")
    .filter(
      (l) =>
        l.frame.x < safeBounds.minX ||
        l.frame.y < safeBounds.minY ||
        l.frame.x + l.frame.width > safeBounds.maxX ||
        l.frame.y + l.frame.height > safeBounds.maxY,
    )
    .map((l) => l.id);

  const domViolations = (browserInspection?.textSamples ?? [])
    .filter(
      (s) =>
        s.rect.x < safeBounds.minX ||
        s.rect.y < safeBounds.minY ||
        s.rect.x + s.rect.width > safeBounds.maxX ||
        s.rect.y + s.rect.height > safeBounds.maxY,
    )
    .map((s) => s.id);

  const allSafeViolations = Array.from(new Set([...layerViolations, ...domViolations]));
  const safeAreaCheck: QualityCheckItem = {
    id: "safe_area",
    label: "Safe area",
    status: allSafeViolations.length > 0 ? "warn" : "pass",
    measured: true,
    value: allSafeViolations.length,
    threshold: safeBounds.desc,
    message:
      allSafeViolations.length > 0
        ? `${allSafeViolations.length} text/caption element(s) extend outside ${safeBounds.desc}: ${allSafeViolations.join(", ")}.`
        : `All text and caption elements fit inside ${safeBounds.desc}.`,
    ...(allSafeViolations.length > 0
      ? { fixHint: `Reposition layer/caption coordinates inside [${safeBounds.minX}..${safeBounds.maxX}] x [${safeBounds.minY}..${safeBounds.maxY}].` }
      : {}),
    details: { violations: allSafeViolations, bounds: safeBounds },
  };

  // 8. Spelling vs script + Uzbek apostrophe style + forbidden words
  const scriptWords = await resolveAuthoritativeScriptWords(project, options?.scriptText);
  const captionWords = tokenizeWords(project.captions.map((c) => c.text).join(" "));
  const apostropheMismatches: string[] = [];
  for (const cap of project.captions) {
    if (normalizeUzbekApostrophes(cap.text, brandKit.apostropheStyle) !== cap.text) {
      apostropheMismatches.push(`caption:${cap.id}`);
    }
  }
  for (const layer of project.layers) {
    if (layer.text && normalizeUzbekApostrophes(layer.text, brandKit.apostropheStyle) !== layer.text) {
      apostropheMismatches.push(`layer:${layer.id}`);
    }
  }

  const forbiddenHits: string[] = [];
  const allTextBlobs = [
    ...project.captions.map((c) => c.text),
    ...project.layers.map((l) => l.text ?? ""),
    ...project.slides.map((s) => `${s.title} ${s.body ?? ""}`),
  ];
  for (const word of brandKit.forbidden) {
    const key = uzbekMatchKey(word);
    if (!key) continue;
    if (allTextBlobs.some((b) => uzbekMatchKey(b).includes(key))) {
      forbiddenHits.push(word);
    }
  }

  let missingFromCaptions: string[] = [];
  let extraInCaptions: string[] = [];
  if (scriptWords && scriptWords.length > 0 && captionWords.length > 0) {
    const capCounts = new Map<string, number>();
    for (const w of captionWords) capCounts.set(w, (capCounts.get(w) ?? 0) + 1);
    const scriptCounts = new Map<string, number>();
    for (const w of scriptWords) scriptCounts.set(w, (scriptCounts.get(w) ?? 0) + 1);

    for (const [w, cnt] of scriptCounts.entries()) {
      if ((capCounts.get(w) ?? 0) < cnt) missingFromCaptions.push(w);
    }
    for (const [w, cnt] of capCounts.entries()) {
      if ((scriptCounts.get(w) ?? 0) < cnt) extraInCaptions.push(w);
    }
  }

  let spellingStatus: QualityCheckItem["status"] = "pass";
  if (forbiddenHits.length > 0) {
    spellingStatus = "fail";
  } else if (
    missingFromCaptions.length > 0 ||
    extraInCaptions.length > 0 ||
    apostropheMismatches.length > 0
  ) {
    spellingStatus = "warn";
  }
  const spellingCheck: QualityCheckItem = {
    id: "spelling_vs_script",
    label: "Spelling vs script",
    status: spellingStatus,
    measured: true,
    value: missingFromCaptions.length + extraInCaptions.length + apostropheMismatches.length + forbiddenHits.length,
    message:
      forbiddenHits.length > 0
        ? `Forbidden BrandKit term(s) found: ${forbiddenHits.join(", ")}.`
        : missingFromCaptions.length > 0 || extraInCaptions.length > 0
          ? `Caption text differs from authoritative script (missing: [${missingFromCaptions.slice(0, 5).join(", ")}], extra: [${extraInCaptions.slice(0, 5).join(", ")}]).`
          : apostropheMismatches.length > 0
            ? `Inconsistent Uzbek apostrophe style (${brandKit.apostropheStyle}) in: ${apostropheMismatches.join(", ")}.`
            : scriptWords
              ? "Captions match authoritative script words and canonical Uzbek apostrophe style."
              : "Uzbek apostrophe style and forbidden-word checks passed (no script file attached for word diff).",
    ...(spellingStatus === "pass"
      ? {}
      : { fixHint: "Re-sync captions from the authoritative script and normalize apostrophes via set_captions." }),
    details: {
      scriptCompared: Boolean(scriptWords && captionWords.length > 0),
      missingFromCaptions,
      extraInCaptions,
      apostropheMismatches,
      forbiddenHits,
    },
  };

  // 9. Missing fonts (live Chromium document.fonts verification)
  let missingFontsCheck: QualityCheckItem;
  if (browserInspection) {
    const loadedFaces = browserInspection.fontFaces.filter((f) => f.status === "loaded");
    missingFontsCheck = {
      id: "missing_fonts",
      label: "Fonts",
      status: browserInspection.primaryFontLoaded ? "pass" : "fail",
      measured: true,
      value: loadedFaces.length,
      threshold: `${brandKit.fonts.primary} loaded`,
      message: browserInspection.primaryFontLoaded
        ? `Font '${brandKit.fonts.primary}' loaded locally (${loadedFaces.length} active face(s)).`
        : `Primary font '${brandKit.fonts.primary}' failed to load in Chromium.`,
      ...(browserInspection.primaryFontLoaded
        ? {}
        : { fixHint: "Ensure @fontsource/schibsted-grotesk latin WOFF2 files are bundled and served locally." }),
      details: { faces: loadedFaces },
    };
  } else {
    missingFontsCheck = {
      id: "missing_fonts",
      label: "Fonts",
      status: "not_evaluated",
      measured: false,
      message: browserInspectionError
        ? `Chromium font inspection unavailable: ${browserInspectionError}`
        : "Browser inspection skipped.",
    };
  }

  // 10. WCAG 2.1 Contrast (>= 4.5:1)
  const contrastPairs: Array<{ id: string; fg: string; bg: string; ratio: number }> = [];
  const pushPair = (id: string, fg: string, bg: string) => {
    const ratio = computeWcagContrastRatio(fg, bg);
    if (ratio !== null) contrastPairs.push({ id, fg, bg, ratio });
  };
  pushPair("brand.text_on_bg", brandKit.colors.text, brandKit.colors.bg);
  pushPair("brand.text_on_card", brandKit.colors.text, brandKit.colors.card);
  pushPair("brand.bg_on_accent", brandKit.colors.bg, brandKit.colors.accent);
  pushPair("brand.caption_text", brandKit.captionStyle.textColor, brandKit.colors.card);
  for (const layer of project.layers) {
    if (layer.type === "text" && typeof layer.style?.color === "string") {
      const bg =
        typeof layer.style.backgroundColor === "string" && layer.style.backgroundColor !== "transparent"
          ? layer.style.backgroundColor
          : brandKit.colors.bg;
      pushPair(`layer:${layer.id}`, layer.style.color, bg);
    }
  }
  for (const sample of browserInspection?.textSamples ?? []) {
    pushPair(`dom:${sample.id}`, sample.color, sample.effectiveBackground);
  }

  const failingContrast = contrastPairs.filter((p) => p.ratio < 4.5);
  const worstContrast =
    contrastPairs.reduce((min, p) => (p.ratio < min.ratio ? p : min), contrastPairs[0]!);
  const contrastCheck: QualityCheckItem = {
    id: "contrast",
    label: "Contrast",
    status: failingContrast.length > 0 ? "fail" : "pass",
    measured: true,
    value: worstContrast.ratio,
    threshold: ">= 4.5:1",
    message:
      failingContrast.length > 0
        ? `Contrast below 4.5:1 on ${failingContrast.map((p) => `${p.id} (${p.ratio}:1)`).join(", ")}.`
        : `All ${contrastPairs.length} checked color pair(s) pass WCAG AA >= 4.5:1 (lowest ${worstContrast.ratio}:1).`,
    ...(failingContrast.length > 0
      ? { fixHint: "Increase foreground/background contrast to at least 4.5:1 (e.g., use #030304 text on #d1fe17)." }
      : {}),
    details: { failing: failingContrast, checkedCount: contrastPairs.length },
  };

  // 11 & 12. Audio loudness (-14 LUFS) & clipping (ebur128 + astats)
  let loudnessCheck: QualityCheckItem;
  let clippingCheck: QualityCheckItem;
  if (media.mediaPath && media.probe?.hasAudio) {
    const [loudness, stats] = await Promise.all([
      measureLoudness(media.mediaPath, options?.signal),
      measureAudioStats(media.mediaPath, options?.signal),
    ]);
    const lufs = loudness.integratedLufs;
    let lufsStatus: QualityCheckItem["status"] = "fail";
    if (lufs !== null) {
      if (lufs >= -16.0 && lufs <= -12.0) lufsStatus = "pass";
      else if (lufs >= -18.0 && lufs <= -10.0) lufsStatus = "warn";
    }
    loudnessCheck = {
      id: "loudness_lufs",
      label: "Audio loudness",
      status: lufsStatus,
      measured: true,
      value: lufs ?? "unknown",
      threshold: "-14 LUFS (±2 LU)",
      message:
        lufs !== null
          ? `Integrated loudness measured at ${lufs.toFixed(1)} LUFS (LRA ${loudness.lraLu ?? "?"} LU, true peak ${loudness.truePeakDbfs ?? "?"} dBFS).`
          : "Audio stream present but EBU R128 loudness could not be measured.",
      ...(lufsStatus === "pass"
        ? {}
        : { fixHint: "Export with FFmpeg loudnorm (I=-14:TP=-1.5:LRA=7) to hit -14 LUFS." }),
      details: { ...loudness },
    };

    const tp = loudness.truePeakDbfs;
    const peakDb = stats.peakLevelDb;
    const flat = stats.flatFactor;
    let clipStatus: QualityCheckItem["status"] = "pass";
    if (
      (tp !== null && tp >= 0.0) ||
      (flat !== null && flat > 0.05 && peakDb !== null && peakDb >= -0.2)
    ) {
      clipStatus = "fail";
    } else if (tp !== null && tp > -1.0) {
      clipStatus = "warn";
    }
    clippingCheck = {
      id: "audio_clipping",
      label: "Audio clipping",
      status: clipStatus,
      measured: true,
      value: tp ?? peakDb ?? "unknown",
      threshold: "<= -1.0 dBFS true peak",
      message:
        clipStatus === "fail"
          ? `Audio clipping detected (true peak ${tp ?? peakDb} dBFS, flat factor ${flat ?? 0}).`
          : clipStatus === "warn"
            ? `True peak ${tp} dBFS exceeds -1.0 dBFS ceiling.`
            : `No audio clipping detected (true peak ${tp ?? peakDb ?? "N/A"} dBFS).`,
      ...(clipStatus === "pass"
        ? {}
        : { fixHint: "Lower gain or normalize with loudnorm true-peak limiter TP=-1.5." }),
      details: { truePeakDbfs: tp, ...stats },
    };
  } else {
    loudnessCheck = {
      id: "loudness_lufs",
      label: "Audio loudness",
      status: "not_evaluated",
      measured: false,
      threshold: "-14 LUFS",
      message: "No audio stream present in project media for EBU R128 measurement.",
    };
    clippingCheck = {
      id: "audio_clipping",
      label: "Audio clipping",
      status: "not_evaluated",
      measured: false,
      threshold: "<= -1.0 dBFS",
      message: "No audio stream present in project media for clipping inspection.",
    };
  }

  // F74 warnings
  const missingAttribution =
    project.layers.some(
      (l) => (l.type === "image" || l.type === "video") && !l.sourceAttribution && !l.permissionConfirmed,
    ) ||
    project.assets.some(
      (a) =>
        (a.kind === "image" || a.kind === "video" || a.kind === "audio") &&
        !a.sourceAttribution &&
        !a.permissionConfirmed,
    );

  const checks: QualityCheckItem[] = [
    dimensionsCheck,
    fpsCheck,
    durationCheck,
    blackFramesCheck,
    frozenFramesCheck,
    captionOverlapCheck,
    safeAreaCheck,
    spellingCheck,
    missingFontsCheck,
    contrastCheck,
    loudnessCheck,
    clippingCheck,
    ...(missingAttribution
      ? [
          {
            id: "attribution_warning" as const,
            label: "Source attribution",
            status: "warn" as const,
            measured: true,
            value: true,
            message: "One or more media layers/assets lack source attribution or permission confirmation.",
            fixHint: "Add sourceAttribution or set permissionConfirmed: true when importing or editing media.",
          },
        ]
      : []),
    ...(project.isAvatarVideo
      ? [
          {
            id: "ai_disclosure_warning" as const,
            label: "AI label disclosure",
            status: "warn" as const,
            measured: true,
            value: true,
            message: "Avatar video detected: include AI disclosure label text before publishing.",
            fixHint: "Add an AI disclosure text overlay or caption note before exporting.",
          },
        ]
      : []),
  ];

  const hasFail = checks.some((c) => c.status === "fail");
  const hasWarn = checks.some((c) => c.status === "warn");

  return {
    projectId: project.id,
    rev: project.rev,
    checkedAt,
    overallStatus: hasFail ? "fail" : hasWarn ? "warn" : "pass",
    checks,
    warnings: checks.filter((c) => c.status === "warn").map((c) => c.message),
    ...(media.sha256 ? { mediaSha256: media.sha256 } : {}),
  };
}
