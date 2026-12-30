import * as fs from "node:fs/promises";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { createDefaultBrandKit } from "@nodircuts/schema";
import { parse as parseYaml } from "yaml";
import { parseScriptYaml } from "../content-folder.js";
import {
  alignCaptionsWithTapSync,
  alignScriptByAudioPauses,
  alignScriptToSpeechIntervals,
  alignScriptWithSrt,
  checkPaidAsrAlignmentGate,
  chunkUzbekScript,
  compareCaptionsWithScript,
  createTapSyncSession,
  detectAudioPausesWithFfmpeg,
  detectPausesFromPcm,
  enforceAsrDisabledGate,
  estimatePaidAsrCost,
  evaluateTapSyncAccuracy,
  exportCaptionsToSrt,
  finalizeTapSyncSession,
  isUzbekOrphanToken,
  normalizeUzbekApostrophes,
  parseSilenceDetectOutput,
  parseSrtCaptions,
  recordTapSyncBeat,
  undoLastTap,
  uzbekMatchKey,
  wrapUzbekCaptionLines,
} from "../index.js";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "../../../../tests/fixtures");

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("@nodircuts/core Uzbek captions engine (M4a)", () => {
  it("normalizes all 6 apostrophe variants to canonical U+02BB/U+02BC and toggles ASCII via BrandKit", async () => {
    const typographicBrand = createDefaultBrandKit({ apostropheStyle: "typographic" });
    const asciiBrand = createDefaultBrandKit({ apostropheStyle: "ascii" });

    // Every input variant after o/g -> U+02BB; after other letters -> U+02BC
    const variants = ["'", "\u2019", "\u2018", "`", "\u02BB", "\u02BC"];
    for (const v of variants) {
      expect(normalizeUzbekApostrophes(`o${v}zgarish g${v}oya O${v}zbekiston`, typographicBrand)).toBe(
        "o\u02BBzgarish g\u02BBoya O\u02BBzbekiston",
      );
      expect(normalizeUzbekApostrophes(`ma${v}lumot e${v}lon Finder${v}da`, typographicBrand)).toBe(
        "ma\u02BClumot e\u02BClon Finder\u02BCda",
      );
      expect(normalizeUzbekApostrophes(`o${v}zgarish ma${v}lumot`, asciiBrand)).toBe(
        "o'zgarish ma'lumot",
      );
      expect(uzbekMatchKey(`o${v}zgarish`)).toBe(uzbekMatchKey("o\u02BBzgarish"));
      expect(uzbekMatchKey(`ma${v}lumot`)).toBe(uzbekMatchKey("ma\u02BClumot"));
    }

    // Verify against tests/fixtures/namuna-script-mixed-apostrophes.yaml
    const rawMixed = await fs.readFile(
      path.join(FIXTURES_DIR, "namuna-script-mixed-apostrophes.yaml"),
      "utf8",
    );
    const mixedDoc = parseYaml(rawMixed) as {
      segments: Array<{
        id: string;
        text: string;
        expectedTypographic: string;
        expectedAscii: string;
      }>;
      stressCases: {
        longAgglutinativeWord: string;
        orphanSuffixes: string;
        moreThanTwoLines: string;
      };
    };

    for (const seg of mixedDoc.segments) {
      expect(normalizeUzbekApostrophes(seg.text, typographicBrand)).toBe(seg.expectedTypographic);
      expect(normalizeUzbekApostrophes(seg.text, asciiBrand)).toBe(seg.expectedAscii);
      expect(uzbekMatchKey(seg.text)).toBe(uzbekMatchKey(seg.expectedTypographic));
      expect(uzbekMatchKey(seg.expectedAscii)).toBe(uzbekMatchKey(seg.expectedTypographic));
    }
  });

  it("groups Uzbek text into 2-4 words, <=2 lines, inside safe area with zero mid-word breaks and orphan protection", async () => {
    const rawMixed = await fs.readFile(
      path.join(FIXTURES_DIR, "namuna-script-mixed-apostrophes.yaml"),
      "utf8",
    );
    const mixedDoc = parseYaml(rawMixed) as {
      stressCases: {
        longAgglutinativeWord: string;
        orphanSuffixes: string;
        moreThanTwoLines: string;
      };
    };
    const brandKit = createDefaultBrandKit();

    // 1. Long agglutinative Uzbek words: step font down inside readable floor, never break mid-word
    const longRes = chunkUzbekScript(mixedDoc.stressCases.longAgglutinativeWord, { brandKit });
    expect(longRes.chunks.length).toBeGreaterThanOrEqual(1);
    for (const chunk of longRes.chunks) {
      expect(chunk.lines.length).toBeLessThanOrEqual(2);
      expect(chunk.fontSizePx).toBeLessThanOrEqual(brandKit.captionStyle.fontSize);
      expect(chunk.fontSizePx).toBeGreaterThanOrEqual(36);
      expect(chunk.lines.join(" ").replace(/\s+/g, " ")).toBe(chunk.text);
      expect(chunk.text).toContain(
        chunk.words.includes("avtomatlashtirilganligidandir")
          ? "avtomatlashtirilganligidandir"
          : chunk.words[0]!,
      );
    }

    // Extreme unbreakable synthetic word triggers CAPTION_OVERFLOW without breaking the word
    const extremeWord = "avtomatlashtirilganligidandirtushunmovchiliklarimizniqiyinchiliklarimizgachadir";
    const extremeWrap = wrapUzbekCaptionLines(extremeWord, { brandKit });
    expect(extremeWrap.overflow).toBe(true);
    expect(extremeWrap.lines).toEqual([extremeWord]);

    // 2. Orphan suffixes/enclitics/postpositions ("ham", "uchun", "bilan", "tayyor-ku")
    expect(isUzbekOrphanToken("ham")).toBe(true);
    expect(isUzbekOrphanToken("uchun")).toBe(true);
    expect(isUzbekOrphanToken("bilan")).toBe(true);
    expect(isUzbekOrphanToken("-ku")).toBe(true);

    const orphanRes = chunkUzbekScript(mixedDoc.stressCases.orphanSuffixes, { brandKit });
    expect(orphanRes.chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of orphanRes.chunks) {
      expect(chunk.words.length).toBeGreaterThanOrEqual(2);
      expect(chunk.words.length).toBeLessThanOrEqual(4);
      expect(chunk.lines.length).toBeLessThanOrEqual(2);
      expect(chunk.hasOrphanRisk).toBe(false);
    }
    expect(orphanRes.chunks.map((c) => c.text).join(" ")).toBe(
      normalizeUzbekApostrophes(mixedDoc.stressCases.orphanSuffixes, brandKit),
    );

    // 3. Long multi-line paragraph splits into 2-4 word captions, <= 2 lines, no trailing 1-word chunk
    const multiRes = chunkUzbekScript(mixedDoc.stressCases.moreThanTwoLines, { brandKit });
    expect(multiRes.chunks.length).toBeGreaterThanOrEqual(4);
    for (const chunk of multiRes.chunks) {
      expect(chunk.words.length).toBeGreaterThanOrEqual(2);
      expect(chunk.words.length).toBeLessThanOrEqual(4);
      expect(chunk.lines.length).toBeLessThanOrEqual(2);
      expect(chunk.overflow).toBe(false);
    }

    // 4. 5-word phrase avoids 4+1 or 1+4 orphan split (chooses 2+3 or 3+2)
    const fiveWords = chunkUzbekScript("Bugun yangi loyiha tez tayyor", { brandKit });
    const fiveLengths = fiveWords.chunks.map((c) => c.words.length);
    expect(fiveLengths).toHaveLength(2);
    expect(fiveLengths.every((len) => len >= 2 && len <= 4)).toBe(true);
    expect(fiveLengths.reduce((a, b) => a + b, 0)).toBe(5);
  });

  it("keeps script words authoritative when aligning with noisy SRT and parses namuna-captions.srt", async () => {
    const srtContent = await fs.readFile(path.join(FIXTURES_DIR, "namuna-captions.srt"), "utf8");
    const parsed = parseSrtCaptions(srtContent);
    expect(parsed).toHaveLength(5);
    expect(parsed[0]?.text).toBe("Namuna: yangi o\u02BBzgarish");
    expect(parsed[4]?.text).toBe("Fayl Finder\u02BCda ko\u02BBrsatiladi");

    // Round-trip SRT export with ASCII toggle via BrandKit
    const asciiKit = createDefaultBrandKit({ apostropheStyle: "ascii" });
    const exportedAscii = exportCaptionsToSrt(parsed, asciiKit);
    expect(exportedAscii).toContain("o'zgarish");
    expect(exportedAscii).toContain("Finder'da");

    // Noisy ASR SRT with wrong apostrophes AND an ASR word mistake ("yaxshi" instead of "yangi", "malumot" missing apostrophe)
    const noisySrt = [
      "1",
      "00:00:00,200 --> 00:00:01,700",
      "Namuna yaxshi o'zgarish",
      "",
      "2",
      "00:00:02,000 --> 00:00:03,800",
      "Muhim malumot tekshirildi",
      "",
    ].join("\n");

    const script = "Namuna: yangi oʻzgarish. Muhim maʼlumot tekshirildi.";
    const aligned = alignScriptWithSrt(script, noisySrt);

    expect(aligned.captions).toHaveLength(2);
    // Words MUST come from authoritative script, never replaced by SRT words
    expect(aligned.captions[0]?.text).toBe("Namuna: yangi o\u02BBzgarish.");
    expect(aligned.captions[1]?.text).toBe("Muhim ma\u02BClumot tekshirildi.");
    expect(aligned.captions[0]?.start).toBeCloseTo(0.2, 2);
    expect(aligned.captions[1]?.start).toBeCloseTo(2.0, 2);
    expect(aligned.captions[0]!.end).toBeLessThanOrEqual(aligned.captions[1]!.start);

    // Real spelling differences ("yangi" vs "yaxshi", "maʼlumot" vs "malumot") are reported,
    // whereas pure apostrophe variant ("oʻzgarish" vs "o'zgarish") is NOT flagged as mismatch.
    expect(aligned.spellingDiffs.map((d) => d.scriptWord)).toEqual(["yangi", "ma\u02BClumot"]);
  });

  it("detects audio pauses via PCM RMS, clamps silencedetect to duration, and aligns namuna-10s.mp4 via FFmpeg", async () => {
    // 1. Pure PCM RMS test: 48 kHz synthetic buffer with 3 speech segments and 2 silence pauses
    const sr = 8000;
    const totalSamples = sr * 5; // 5.0s
    const pcm = new Float32Array(totalSamples);
    const fillTone = (startSec: number, endSec: number) => {
      const a = Math.floor(startSec * sr);
      const b = Math.min(totalSamples, Math.floor(endSec * sr));
      for (let i = a; i < b; i++) {
        pcm[i] = 0.25 * Math.sin((2 * Math.PI * 220 * i) / sr);
      }
    };
    fillTone(0.1, 1.3);
    fillTone(1.8, 3.1);
    fillTone(3.6, 4.8);

    const pcmRes = detectPausesFromPcm(pcm, sr, { noiseDb: -35, minSilenceSeconds: 0.25 });
    expect(pcmRes.pauses).toHaveLength(2);
    expect(pcmRes.speechIntervals).toHaveLength(3);
    expect(pcmRes.speechIntervals[0]!.start).toBeLessThan(0.2);
    expect(pcmRes.speechIntervals[1]!.start).toBeCloseTo(1.8, 1);
    expect(pcmRes.speechIntervals[2]!.start).toBeCloseTo(3.6, 1);

    const pcmAligned = alignScriptToSpeechIntervals(
      "Birinchi gap tayyor. Ikkinchi gʻoya tayyor. Uchinchi maʼlumot tayyor.",
      pcmRes.speechIntervals,
    );
    expect(pcmAligned.captions).toHaveLength(3);
    expect(pcmAligned.captions[0]!.end).toBeLessThanOrEqual(pcmAligned.captions[1]!.start);
    expect(pcmAligned.captions[1]!.end).toBeLessThanOrEqual(pcmAligned.captions[2]!.start);

    // 2. Clamp silence_end to nominal duration (namuna-30s.mp4 AAC priming case)
    const sampleStderr = [
      "[silencedetect @ 0x1] silence_start: 0",
      "[silencedetect @ 0x1] silence_end: 0.304771 | silence_duration: 0.304771",
      "[silencedetect @ 0x1] silence_start: 29.1967",
      "[silencedetect @ 0x1] silence_end: 30.016 | silence_duration: 0.81925",
    ].join("\n");
    const clamped = parseSilenceDetectOutput(sampleStderr, 30.0);
    expect(clamped.durationSeconds).toBe(30);
    expect(clamped.pauses[1]).toEqual({ start: 29.197, end: 30 });

    // 3. Real FFmpeg silencedetect against tests/fixtures/namuna-10s.mp4 + namuna-script.yaml
    const rawScript = await fs.readFile(path.join(FIXTURES_DIR, "namuna-script.yaml"), "utf8");
    const scriptYaml = parseScriptYaml(rawScript);
    const mp4Path = path.join(FIXTURES_DIR, "namuna-10s.mp4");

    const silenceRes = await detectAudioPausesWithFfmpeg(mp4Path);
    expect(silenceRes.pauses).toHaveLength(4);
    expect(silenceRes.speechIntervals).toHaveLength(5);

    const aligned = await alignScriptByAudioPauses(scriptYaml, mp4Path);
    expect(aligned.captions).toHaveLength(5);
    for (let i = 0; i < scriptYaml.segments.length; i++) {
      const cap = aligned.captions[i]!;
      const expected = scriptYaml.segments[i]!;
      expect(cap.text).toBe(expected.text);
      expect(Math.abs(cap.start - expected.start) * 1000).toBeLessThanOrEqual(200);
      expect(cap.end).toBeGreaterThan(cap.start);
      if (i > 0) {
        expect(cap.start).toBeGreaterThanOrEqual(aligned.captions[i - 1]!.end);
      }
    }
  });

  it("achieves <= 150ms start timing error across 20+ sampled captions after Tap Sync against synthetic tap data", () => {
    const brandKit = createDefaultBrandKit();
    // 22-phrase Uzbek script (~40 seconds) producing >= 20 captions
    const phrases = [
      "Namuna: yangi loyiha",
      "Bugun birinchi qadamni",
      "juda aniq boshlaymiz.",
      "Har bir oʻzgarish",
      "avval ssenariyda yoziladi,",
      "keyin esa ekranda",
      "toʻliq tekshirib koʻriladi.",
      "Yangi gʻoya uchun",
      "qisqa qoʻllanma tayyor.",
      "Muhim maʼlumot bu",
      "joyda aniq koʻrsatiladi.",
      "Subtitrlar ikki qatordan",
      "oshmaydi va kesilmaydi.",
      "Qoʻshimchalar ham yolgʻiz",
      "qolib ketmasligi kerak.",
      "Eʼlon matni tayyor,",
      "taʼlim boʻlimi faol.",
      "Sanʼat va texnologiya",
      "bitta studio ichida.",
      "Fayl Finderʼda saqlanadi",
      "va hech qachon",
      "ustidan yozib yuborilmaydi.",
    ];
    const script = phrases.join(" ");
    const { chunks } = chunkUzbekScript(script, { brandKit });
    expect(chunks.length).toBeGreaterThanOrEqual(20);

    // Deterministic ground-truth start times for every chunk
    const rng = mulberry32(4042026);
    const groundTruthStarts: number[] = [];
    let cursor = 0.35;
    for (let i = 0; i < chunks.length; i++) {
      groundTruthStarts.push(Number(cursor.toFixed(3)));
      cursor += 1.2 + Math.floor(rng() * 6) * 0.15;
    }
    const totalDuration = cursor + 1.5;

    // Case A: Synthetic tap timestamps with realistic human jitter in [-120ms, +120ms]
    const noisyTaps = groundTruthStarts.map((t) => {
      const jitterSec = (rng() * 2 - 1) * 0.12;
      return Math.max(0, t + jitterSec);
    });

    const syncedA = alignCaptionsWithTapSync(chunks, noisyTaps, {
      brandKit,
      durationSeconds: totalDuration,
    });
    expect(syncedA.captions).toHaveLength(chunks.length);

    const evalA = evaluateTapSyncAccuracy(syncedA.captions, groundTruthStarts);
    expect(evalA.count).toBeGreaterThanOrEqual(20);
    expect(evalA.maxErrorMs).toBeLessThanOrEqual(150);
    expect(evalA.passed150msGate).toBe(true);

    // Ensure valid non-overlapping Caption intervals
    for (let i = 0; i < syncedA.captions.length; i++) {
      const cap = syncedA.captions[i]!;
      expect(cap.end).toBeGreaterThan(cap.start);
      expect(cap.source).toBe("manual");
      if (i > 0) {
        expect(cap.start).toBeGreaterThanOrEqual(syncedA.captions[i - 1]!.end);
      }
    }

    // Case B: Synthetic tap data with +90ms systematic human reaction bias + +-50ms jitter,
    // compensated via reactionOffsetMs AND audio speechOnsetsSec snapping
    const biasedTaps = groundTruthStarts.map((t) => {
      const reactionBias = 0.09;
      const jitter = (rng() * 2 - 1) * 0.05;
      return t + reactionBias + jitter;
    });
    let session = createTapSyncSession(chunks, {
      brandKit,
      durationSeconds: totalDuration,
      reactionOffsetMs: 90,
      speechOnsetsSec: groundTruthStarts,
      snapWindowMs: 140,
    });
    // Record taps + test undoLastTap + accidental bounce tap
    for (const tap of biasedTaps) {
      session = recordTapSyncBeat(session, tap);
    }
    session = recordTapSyncBeat(session, biasedTaps[biasedTaps.length - 1]! + 0.03);
    session = undoLastTap(session);
    // Add one extra rapid bounce tap <100ms to test debounce
    session = recordTapSyncBeat(session, biasedTaps[0]! + 0.04);

    const syncedB = finalizeTapSyncSession(session);
    expect(syncedB.captions).toHaveLength(chunks.length);
    const evalB = evaluateTapSyncAccuracy(syncedB.captions, groundTruthStarts);
    expect(evalB.count).toBeGreaterThanOrEqual(20);
    expect(evalB.maxErrorMs).toBeLessThanOrEqual(150);
    expect(evalB.meanErrorMs).toBeLessThan(30);
    expect(evalB.passed150msGate).toBe(true);

    // Case C: Fewer taps (phrase-anchor interpolation) still produces valid non-overlapping captions
    const anchorResult = alignCaptionsWithTapSync(
      chunks.slice(0, 6),
      [
        { timestampSec: 0.4, chunkIndex: 0 },
        { timestampSec: 4.0, chunkIndex: 3 },
      ],
      { brandKit, durationSeconds: 8.0 },
    );
    expect(anchorResult.captions).toHaveLength(6);
    for (let i = 1; i < anchorResult.captions.length; i++) {
      expect(anchorResult.captions[i]!.start).toBeGreaterThanOrEqual(
        anchorResult.captions[i - 1]!.end,
      );
    }
  });

  it("enforces paid ASR safety gate (OFF by default, shows price first) and compares captions vs script", () => {
    const estimate = estimatePaidAsrCost(120, 0.006);
    expect(estimate.estimatedUsd).toBe(0.012);
    expect(estimate.formattedEstimate).toBe("$0.0120");

    const blocked = enforceAsrDisabledGate(
      { paidAsrEnabled: false, paidAsrPricePerMinuteUsd: 0.006 },
      120,
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("ASR_DISABLED_SHOW_PRICE");
      expect(blocked.error.message).toContain("$0.0120");
    }

    const gated = checkPaidAsrAlignmentGate(
      { paidAsrEnabled: false, paidAsrPricePerMinuteUsd: 0.006, paidAsrProvider: "whisper" },
      { durationSeconds: 90, scriptText: "Namuna: yangi oʻzgarish" },
    );
    expect(gated.ok).toBe(false);

    const optedIn = checkPaidAsrAlignmentGate(
      { paidAsrEnabled: true, paidAsrPricePerMinuteUsd: 0.006, paidAsrProvider: "whisper" },
      { durationSeconds: 90, scriptText: "Namuna: yangi oʻzgarish" },
    );
    expect(optedIn.ok).toBe(true);
    if (optedIn.ok) {
      expect(optedIn.scriptAuthoritative).toBe(true);
    }

    // Compare captions vs script: flags ASCII apostrophe under typographic BrandKit + spelling diff
    const brandKit = createDefaultBrandKit({ apostropheStyle: "typographic" });
    const report = compareCaptionsWithScript(
      [
        {
          id: "c1",
          text: "Namuna: yangi o'zgarish",
          start: 0.2,
          end: 1.8,
          emphasis: [],
          source: "srt",
        },
        {
          id: "c2",
          text: "Muhim malumot tayyor",
          start: 1.5,
          end: 3.0,
          emphasis: [],
          source: "srt",
        },
      ],
      "Namuna: yangi oʻzgarish Muhim maʼlumot tayyor",
      { brandKit },
    );
    expect(report.matches).toBe(false);
    expect(report.mismatches.map((m) => m.scriptWord)).toEqual(["ma\u02BClumot"]);
    expect(report.apostropheStyleIssues).toHaveLength(1);
    expect(report.apostropheStyleIssues[0]?.normalized).toBe("Namuna: yangi o\u02BBzgarish");
    expect(report.overlapCount).toBe(1);
  });
});
