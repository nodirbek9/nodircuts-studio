import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type {
  ApostropheStyle,
  BrandKit,
  Caption,
  FormatSpec,
} from "@nodircuts/schema";
import { FORMAT_DIMENSIONS } from "@nodircuts/schema";
import type { ScriptYaml } from "./content-folder.js";

export * from "./asr-gate.js";

const execFileAsync = promisify(execFile);

export const MODIFIER_LETTER_TURNED_COMMA = "\u02BB"; // ʻ (oʻ, gʻ)
export const MODIFIER_LETTER_APOSTROPHE = "\u02BC"; // ʼ (tutuq belgisi: maʼlumot, eʼlon)
export const APOSTROPHE_VARIANTS_REGEX = /['\u02BB\u02BC\u2018\u2019`]/g;

const LEADING_OR_TRAILING_PUNCT_RE = /^[\s"«»„“”()[\]{}.,!?;:—–-]+|[\s"«»„“”()[\]{}.,!?;:—–-]+$/g;

/**
 * Uzbek enclitics, particles, postpositions, and hyphenated suffix fragments
 * that must never be stranded alone as an orphan caption or orphan line 2.
 */
export const UZBEK_ORPHAN_TOKENS = new Set<string>([
  // Bare or hyphenated suffixes
  "da",
  "ga",
  "ka",
  "qa",
  "ning",
  "lar",
  "dan",
  "tan",
  "ni",
  "chi",
  "ku",
  "yu",
  "mi",
  "oq",
  "yoq",
  "ta",
  "dagi",
  "niki",
  // Enclitics & particles
  "ham",
  "axir",
  "hatto",
  "faqat",
  "gina",
  // Postpositions (koʻmakchilar)
  "uchun",
  "bilan",
  "kabi",
  "singari",
  "orqali",
  "haqida",
  "haqda",
  "to'g'risida",
  "bo'yicha",
  "qadar",
  "tomon",
  "tomondan",
  "sababli",
  "tufayli",
  "keyin",
  "oldin",
  "avval",
  "so'ng",
  "boshqa",
  "tashqari",
  "qarab",
  "ko'ra",
  "yarasha",
  "sari",
  "uzra",
  "bo'ylab",
  "deya",
  "deb",
]);

export interface CaptionWarning {
  code:
    | "CAPTION_OVERFLOW"
    | "ORPHAN_SUFFIX"
    | "BELOW_MIN_WORDS"
    | "ABOVE_MAX_WORDS"
    | "EXCEEDS_MAX_LINES"
    | "APOSTROPHE_INCONSISTENCY"
    | "SPELLING_MISMATCH"
    | "EMPTY_SCRIPT"
    | "TAP_SYNC_FALLBACK"
    | "TAP_SYNC_DEBOUNCED";
  message: string;
  captionId?: string;
  details?: Record<string, unknown>;
}

export interface UzbekCaptionChunk {
  id: string;
  text: string;
  lines: string[];
  words: string[];
  fontSizePx: number;
  maxLineWidthPx: number;
  overflow: boolean;
  hasOrphanRisk: boolean;
  emphasis: string[];
}

export interface CaptionLayoutOptions {
  brandKit?: Pick<BrandKit, "apostropheStyle" | "captionStyle" | "safeAreas">;
  apostropheStyle?: ApostropheStyle;
  format?: FormatSpec;
  minWords?: number;
  maxWords?: number;
  maxLines?: number;
  fontSizePx?: number;
  minFontSizePx?: number;
  maxWidthPx?: number;
  emphasisWords?: readonly string[];
}

export interface WrappedCaptionLines {
  lines: string[];
  lineCount: number;
  fontSizePx: number;
  maxLineWidthPx: number;
  overflow: boolean;
  orphanOnSecondLine: boolean;
}

export interface TimeInterval {
  start: number;
  end: number;
}

export interface SilenceDetectionResult {
  pauses: TimeInterval[];
  speechIntervals: TimeInterval[];
  durationSeconds: number;
}

export interface SpellingDiff {
  index: number;
  captionId?: string;
  scriptWord: string;
  observedWord: string;
}

export interface AlignmentResult {
  captions: Caption[];
  chunks: UzbekCaptionChunk[];
  warnings: CaptionWarning[];
  spellingDiffs: SpellingDiff[];
}

export interface TapSyncBeat {
  timestampSec: number;
  endSec?: number;
  chunkIndex?: number;
}

export interface TapSyncOptions extends CaptionLayoutOptions {
  durationSeconds?: number;
  reactionOffsetMs?: number;
  speechOnsetsSec?: readonly number[];
  audioPauses?: readonly TimeInterval[];
  gapSeconds?: number;
  minDurationSeconds?: number;
  debounceMs?: number;
  snapWindowMs?: number;
}

export interface TapSyncSession {
  id: string;
  chunks: UzbekCaptionChunk[];
  taps: TapSyncBeat[];
  options: Required<
    Pick<
      TapSyncOptions,
      | "reactionOffsetMs"
      | "gapSeconds"
      | "minDurationSeconds"
      | "debounceMs"
      | "snapWindowMs"
    >
  > &
    Omit<
      TapSyncOptions,
      "reactionOffsetMs" | "gapSeconds" | "minDurationSeconds" | "debounceMs" | "snapWindowMs"
    >;
}

export interface TapSyncAccuracyReport {
  count: number;
  maxErrorMs: number;
  meanErrorMs: number;
  p95ErrorMs: number;
  errorsMs: number[];
  passed150msGate: boolean;
}

export interface ScriptComparisonReport {
  matches: boolean;
  mismatches: SpellingDiff[];
  apostropheStyleIssues: Array<{
    captionId: string;
    text: string;
    normalized: string;
  }>;
  layoutWarnings: CaptionWarning[];
  overlapCount: number;
}

export function resolveApostropheStyle(
  styleOrBrandKit?: ApostropheStyle | Pick<BrandKit, "apostropheStyle">,
): ApostropheStyle {
  if (!styleOrBrandKit) return "typographic";
  if (typeof styleOrBrandKit === "string") return styleOrBrandKit;
  return styleOrBrandKit.apostropheStyle;
}

/**
 * Normalize Uzbek Latin apostrophes to canonical typographic (`U+02BB`/`U+02BC`)
 * or ASCII (`'`). Handles all 6 input variants (`'`, `’`, `‘`, `` ` ``, `ʻ`, `ʼ`)
 * equally and toggles ASCII output via BrandKit.apostropheStyle.
 */
export function normalizeUzbekApostrophes(
  text: string,
  styleOrBrandKit: ApostropheStyle | Pick<BrandKit, "apostropheStyle"> = "typographic",
): string {
  const style = resolveApostropheStyle(styleOrBrandKit);
  if (style === "ascii") {
    return text.replace(APOSTROPHE_VARIANTS_REGEX, "'");
  }
  return text
    .replace(/([oOgG])['\u02BB\u02BC\u2018\u2019`]/g, `$1${MODIFIER_LETTER_TURNED_COMMA}`)
    .replace(/(?<=\p{L})(?<![oOgG])['\u02BB\u02BC\u2018\u2019`]/gu, MODIFIER_LETTER_APOSTROPHE)
    .replace(/['\u2018\u2019`]/g, MODIFIER_LETTER_APOSTROPHE);
}

/**
 * Produce a comparison key where all Uzbek apostrophe variants are treated as equal.
 */
export function uzbekMatchKey(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(APOSTROPHE_VARIANTS_REGEX, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Token comparison key stripping surrounding punctuation while treating all 6 apostrophes equally.
 */
export function uzbekTokenKey(token: string): string {
  return uzbekMatchKey(token).replace(LEADING_OR_TRAILING_PUNCT_RE, "");
}

/**
 * Determine whether a token is an Uzbek suffix, enclitic, or postposition
 * that should not be orphaned alone on a line or caption.
 */
export function isUzbekOrphanToken(token: string): boolean {
  const cleaned = uzbekTokenKey(token);
  if (!cleaned) return false;
  const rawLower = uzbekMatchKey(token);
  if (/^-[\p{L}0-9]+/u.test(rawLower)) {
    return true;
  }
  return UZBEK_ORPHAN_TOKENS.has(cleaned);
}

/**
 * Estimate rendered width in pixels calibrated to static `@fontsource/schibsted-grotesk@6.0.1`
 * (bold caption weight) without requiring a DOM.
 */
export function estimateUzbekTextWidthPx(text: string, fontSizePx = 56): number {
  let units = 0;
  for (const ch of text) {
    if (ch === " ") {
      units += 0.27;
    } else if ("ilIj!.,:;|'\u02BB\u02BC\u2018\u2019`".includes(ch)) {
      units += 0.3;
    } else if ("frt-()[]".includes(ch)) {
      units += 0.38;
    } else if ("mwMW".includes(ch)) {
      units += 0.83;
    } else if (ch >= "A" && ch <= "Z") {
      units += 0.68;
    } else {
      units += 0.55;
    }
  }
  return Number((units * fontSizePx).toFixed(2));
}

export function resolveSafeCaptionWidthPx(options?: CaptionLayoutOptions): number {
  if (options?.maxWidthPx && options.maxWidthPx > 0) {
    return options.maxWidthPx;
  }
  const format = options?.format ?? "reel_1080x1920";
  const dims = FORMAT_DIMENSIONS[format];
  const boxPaddingPx = 48;
  if (format === "reel_1080x1920" || format === "cover_1080x1920") {
    const safeReel = options?.brandKit?.safeAreas.reel ?? {
      top: 270,
      bottom: 672,
      left: 65,
      right: 120,
    };
    const rightMargin = options?.brandKit?.safeAreas.reelsRightMarginPx ?? safeReel.right;
    return Math.max(240, dims.width - safeReel.left - rightMargin - boxPaddingPx);
  }
  return Math.max(240, dims.width - 160 - boxPaddingPx);
}

/**
 * Wrap a caption phrase into <= maxLines lines inside safe-area width.
 * Never splits a word mid-word. Steps font size down inside a readable floor
 * for long agglutinative Uzbek words; signals overflow if even minFontSizePx
 * cannot fit.
 */
export function wrapUzbekCaptionLines(
  text: string,
  options?: CaptionLayoutOptions,
): WrappedCaptionLines {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    const fs = options?.fontSizePx ?? options?.brandKit?.captionStyle.fontSize ?? 56;
    return {
      lines: [],
      lineCount: 0,
      fontSizePx: fs,
      maxLineWidthPx: 0,
      overflow: false,
      orphanOnSecondLine: false,
    };
  }

  const words = normalized.split(" ");
  const baseFontSize = options?.fontSizePx ?? options?.brandKit?.captionStyle.fontSize ?? 56;
  const minFontSize = Math.min(baseFontSize, options?.minFontSizePx ?? 36);
  const maxLines = Math.max(1, options?.maxLines ?? options?.brandKit?.captionStyle.maxLines ?? 2);
  const maxWidthPx = resolveSafeCaptionWidthPx(options);

  for (let fs = baseFontSize; fs >= minFontSize; fs -= 2) {
    const singleWidth = estimateUzbekTextWidthPx(normalized, fs);
    if (singleWidth <= maxWidthPx) {
      return {
        lines: [normalized],
        lineCount: 1,
        fontSizePx: fs,
        maxLineWidthPx: singleWidth,
        overflow: false,
        orphanOnSecondLine: false,
      };
    }

    if (maxLines >= 2 && words.length >= 2) {
      let bestSplit: {
        lines: [string, string];
        score: number;
        maxW: number;
        orphanOnSecondLine: boolean;
      } | null = null;

      for (let splitIdx = 1; splitIdx < words.length; splitIdx++) {
        const line1 = words.slice(0, splitIdx).join(" ");
        const line2 = words.slice(splitIdx).join(" ");
        const w1 = estimateUzbekTextWidthPx(line1, fs);
        const w2 = estimateUzbekTextWidthPx(line2, fs);
        if (w1 > maxWidthPx || w2 > maxWidthPx) continue;

        const orphanOnSecond =
          words.length - splitIdx === 1 && isUzbekOrphanToken(words[splitIdx] ?? "");
        const balancePenalty = Math.abs(w1 - w2);
        const score = balancePenalty + (orphanOnSecond ? 5000 : 0);
        if (!bestSplit || score < bestSplit.score) {
          bestSplit = {
            lines: [line1, line2],
            score,
            maxW: Math.max(w1, w2),
            orphanOnSecondLine: orphanOnSecond,
          };
        }
      }

      if (bestSplit && !bestSplit.orphanOnSecondLine) {
        return {
          lines: bestSplit.lines,
          lineCount: 2,
          fontSizePx: fs,
          maxLineWidthPx: bestSplit.maxW,
          overflow: false,
          orphanOnSecondLine: false,
        };
      }
      if (bestSplit && fs === minFontSize) {
        return {
          lines: bestSplit.lines,
          lineCount: 2,
          fontSizePx: fs,
          maxLineWidthPx: bestSplit.maxW,
          overflow: false,
          orphanOnSecondLine: bestSplit.orphanOnSecondLine,
        };
      }
    }
  }

  // Greedy whole-word wrapping at minFontSize (never break mid-word)
  const lines: string[] = [];
  let current = "";
  let widest = 0;
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    const candidateW = estimateUzbekTextWidthPx(candidate, minFontSize);
    if (current && candidateW > maxWidthPx) {
      widest = Math.max(widest, estimateUzbekTextWidthPx(current, minFontSize));
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) {
    widest = Math.max(widest, estimateUzbekTextWidthPx(current, minFontSize));
    lines.push(current);
  }

  const overflow = lines.length > maxLines || widest > maxWidthPx;
  const orphanOnSecondLine =
    lines.length === 2 &&
    (lines[1]?.split(" ").length ?? 0) === 1 &&
    isUzbekOrphanToken(lines[1] ?? "");

  return {
    lines,
    lineCount: lines.length,
    fontSizePx: minFontSize,
    maxLineWidthPx: widest,
    overflow,
    orphanOnSecondLine,
  };
}

function tokenizeScriptWords(text: string): string[] {
  const rawTokens = text
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((t) => t.length > 0);

  // Merge any detached leading-hyphen suffix like "tayyor -ku" -> "tayyor-ku"
  const merged: string[] = [];
  for (const tok of rawTokens) {
    if (/^-[\p{L}0-9]+$/u.test(tok) && merged.length > 0) {
      merged[merged.length - 1] = `${merged[merged.length - 1]}${tok}`;
    } else {
      merged.push(tok);
    }
  }
  return merged;
}

/**
 * Group Uzbek script text into 2-4 word, <=2 line captions inside the active
 * safe area with zero mid-word breaks and orphan-suffix protection.
 */
export function chunkUzbekScript(
  scriptText: string,
  options?: CaptionLayoutOptions,
): { chunks: UzbekCaptionChunk[]; warnings: CaptionWarning[] } {
  const style = options?.apostropheStyle ?? options?.brandKit?.apostropheStyle ?? "typographic";
  const normalizedScript = normalizeUzbekApostrophes(scriptText, style);
  const words = tokenizeScriptWords(normalizedScript);
  const warnings: CaptionWarning[] = [];

  if (words.length === 0) {
    warnings.push({
      code: "EMPTY_SCRIPT",
      message: "Script text is empty; no Uzbek captions could be grouped.",
    });
    return { chunks: [], warnings };
  }

  const minWords = Math.max(1, options?.minWords ?? options?.brandKit?.captionStyle.minWords ?? 2);
  const maxWords = Math.max(
    minWords,
    options?.maxWords ?? options?.brandKit?.captionStyle.maxWords ?? 4,
  );
  const maxLines = Math.max(1, options?.maxLines ?? options?.brandKit?.captionStyle.maxLines ?? 2);
  const baseFontSize = options?.fontSizePx ?? options?.brandKit?.captionStyle.fontSize ?? 56;
  const emphasisSet = new Set(
    (options?.emphasisWords ?? []).map((w) => uzbekTokenKey(w)).filter(Boolean),
  );

  const n = words.length;
  const dpCost = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
  const dpNext = new Array<number>(n + 1).fill(-1);
  const dpWrap = new Array<WrappedCaptionLines | null>(n + 1).fill(null);
  dpCost[n] = 0;

  for (let i = n - 1; i >= 0; i--) {
    for (let len = 1; len <= maxWords && i + len <= n; len++) {
      const j = i + len;
      const slice = words.slice(i, j);
      const phrase = slice.join(" ");
      const wrapped = wrapUzbekCaptionLines(phrase, options);

      let cost = 0;
      if (len < minWords && n >= minWords) {
        cost += 1200;
      }
      if (i > 0 && isUzbekOrphanToken(slice[0] ?? "")) {
        cost += 900;
      }
      if (len === 1 && isUzbekOrphanToken(slice[0] ?? "")) {
        cost += 1500;
      }
      if (wrapped.overflow) {
        cost += 5000;
      }
      if (wrapped.lineCount > maxLines) {
        cost += 4000;
      }
      if (wrapped.orphanOnSecondLine) {
        cost += 400;
      }

      // Mild font step-down penalty so normal chunks stay at full size
      cost += (baseFontSize - wrapped.fontSizePx) * 0.4;

      // Prefer 3 words slightly over 2 or 4 when all else is equal
      if (len === 3) cost += 0;
      else if (len === 2 || len === 4) cost += 1.5;
      else cost += 20;

      // Natural clause-boundary bonus (comma, period, colon, etc.)
      const lastWord = slice[slice.length - 1] ?? "";
      if (j < n && /[.,!?;:]$/.test(lastWord)) {
        cost -= 4;
      }
      // Slight penalty for ending right before an orphan token so it attaches to this chunk if possible
      if (j < n && isUzbekOrphanToken(words[j] ?? "")) {
        cost += 300;
      }

      const totalCost = cost + (dpCost[j] ?? Number.POSITIVE_INFINITY);
      if (totalCost < (dpCost[i] ?? Number.POSITIVE_INFINITY)) {
        dpCost[i] = totalCost;
        dpNext[i] = j;
        dpWrap[i] = wrapped;
      }
    }
  }

  const chunks: UzbekCaptionChunk[] = [];
  let cursor = 0;
  let seq = 1;

  while (cursor < n) {
    const nextIdx = dpNext[cursor] !== -1 ? dpNext[cursor]! : Math.min(n, cursor + maxWords);
    const slice = words.slice(cursor, nextIdx);
    const phrase = slice.join(" ");
    const wrapped = dpWrap[cursor] ?? wrapUzbekCaptionLines(phrase, options);
    const id = `cap-${seq++}`;

    const hasOrphanRisk =
      (slice.length === 1 && isUzbekOrphanToken(slice[0] ?? "")) ||
      (chunks.length > 0 && isUzbekOrphanToken(slice[0] ?? "")) ||
      wrapped.orphanOnSecondLine;

    const emphasis = slice.filter((w) => emphasisSet.has(uzbekTokenKey(w)));

    chunks.push({
      id,
      text: phrase,
      lines: wrapped.lines,
      words: slice,
      fontSizePx: wrapped.fontSizePx,
      maxLineWidthPx: wrapped.maxLineWidthPx,
      overflow: wrapped.overflow,
      hasOrphanRisk,
      emphasis,
    });

    if (wrapped.overflow) {
      warnings.push({
        code: "CAPTION_OVERFLOW",
        captionId: id,
        message: `Caption '${phrase}' overflows safe area (${wrapped.maxLineWidthPx}px / ${wrapped.lineCount} lines) even at ${wrapped.fontSizePx}px without breaking words.`,
        details: {
          maxLineWidthPx: wrapped.maxLineWidthPx,
          lineCount: wrapped.lineCount,
          fontSizePx: wrapped.fontSizePx,
        },
      });
    }
    if (slice.length < minWords && n >= minWords) {
      warnings.push({
        code: "BELOW_MIN_WORDS",
        captionId: id,
        message: `Caption '${phrase}' has ${slice.length} word(s), below minWords=${minWords}.`,
      });
    }
    if (hasOrphanRisk) {
      warnings.push({
        code: "ORPHAN_SUFFIX",
        captionId: id,
        message: `Caption '${phrase}' has potential orphan suffix/enclitic placement.`,
      });
    }

    cursor = nextIdx;
  }

  return { chunks, warnings };
}

function parseSrtTimestamp(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})$/.exec(value.trim());
  if (!m) return null;
  const [, hh, mm, ss, ms] = m;
  return Number(hh) * 3600 + Number(mm) * 60 + Number(ss) + Number(ms) / 1000;
}

export function formatSrtTimestamp(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const totalMs = Math.round(clamped * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function exportCaptionsToSrt(
  captions: readonly Caption[],
  styleOrBrandKit: ApostropheStyle | Pick<BrandKit, "apostropheStyle"> = "typographic",
): string {
  return captions
    .map((c, idx) => {
      const normalizedText = normalizeUzbekApostrophes(c.text, styleOrBrandKit);
      return `${idx + 1}\n${formatSrtTimestamp(c.start)} --> ${formatSrtTimestamp(c.end)}\n${normalizedText}`;
    })
    .join("\n\n")
    .concat(captions.length > 0 ? "\n" : "");
}

/**
 * Parse SRT content into Caption[] with normalized Uzbek apostrophes.
 */
export function parseSrtCaptions(
  srtContent: string,
  styleOrBrandKit: ApostropheStyle | Pick<BrandKit, "apostropheStyle"> = "typographic",
): Caption[] {
  const blocks = srtContent.replace(/\r\n/g, "\n").split(/\n{2,}/);
  const captions: Caption[] = [];
  let idx = 1;

  for (const rawBlock of blocks) {
    const lines = rawBlock
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) continue;

    const timingLineIndex = lines[0]?.includes("-->") ? 0 : 1;
    const timingLine = lines[timingLineIndex];
    if (!timingLine || !timingLine.includes("-->")) continue;

    const [rawStart, rawEnd] = timingLine.split("-->");
    const start = rawStart ? parseSrtTimestamp(rawStart) : null;
    const end = rawEnd ? parseSrtTimestamp(rawEnd) : null;
    if (start === null || end === null || end <= start) continue;

    const text = lines
      .slice(timingLineIndex + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;

    captions.push({
      id: `cap-${idx++}`,
      text: normalizeUzbekApostrophes(text, styleOrBrandKit),
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      emphasis: [],
      source: "srt",
    });
  }

  return captions;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[b.length] ?? 0;
}

function wordSimilarity(a: string, b: string): number {
  const ka = uzbekTokenKey(a);
  const kb = uzbekTokenKey(b);
  if (!ka && !kb) return 1;
  if (!ka || !kb) return 0;
  if (ka === kb) return 1;
  const maxLen = Math.max(ka.length, kb.length);
  const dist = levenshteinDistance(ka, kb);
  return 1 - dist / maxLen;
}

interface TimedWord {
  word: string;
  start: number;
  end: number;
}

function expandTimedCuesToWords(cues: readonly Caption[]): TimedWord[] {
  const out: TimedWord[] = [];
  for (const cue of cues) {
    const words = cue.text.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    const weights = words.map((w) => Math.max(1, w.length));
    const totalW = weights.reduce((acc, v) => acc + v, 0);
    const span = cue.end - cue.start;
    let t = cue.start;
    for (let i = 0; i < words.length; i++) {
      const frac = (weights[i] ?? 1) / totalW;
      const wordEnd = i === words.length - 1 ? cue.end : t + span * frac;
      out.push({
        word: words[i]!,
        start: t,
        end: Math.max(t + 0.01, wordEnd),
      });
      t = wordEnd;
    }
  }
  return out;
}

function alignWordsSequence(
  scriptWords: readonly string[],
  observedWords: readonly TimedWord[],
): Array<number | null> {
  const n = scriptWords.length;
  const m = observedWords.length;
  const mapping = new Array<number | null>(n).fill(null);
  if (n === 0 || m === 0) return mapping;

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const trace: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));

  for (let i = 1; i <= n; i++) {
    dp[i]![0] = -i * 0.4;
    trace[i]![0] = 1; // up (skip script word)
  }
  for (let j = 1; j <= m; j++) {
    dp[0]![j] = -j * 0.4;
    trace[0]![j] = 2; // left (skip observed word)
  }

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const sim = wordSimilarity(scriptWords[i - 1]!, observedWords[j - 1]!.word);
      const matchScore = sim >= 0.45 ? 1.5 * sim : -0.8;
      const diag = (dp[i - 1]![j - 1] ?? 0) + matchScore;
      const up = (dp[i - 1]![j] ?? 0) - 0.4;
      const left = (dp[i]![j - 1] ?? 0) - 0.4;

      if (diag >= up && diag >= left) {
        dp[i]![j] = diag;
        trace[i]![j] = 0;
      } else if (up >= left) {
        dp[i]![j] = up;
        trace[i]![j] = 1;
      } else {
        dp[i]![j] = left;
        trace[i]![j] = 2;
      }
    }
  }

  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const dir = trace[i]![j];
    if (dir === 0) {
      mapping[i - 1] = j - 1;
      i--;
      j--;
    } else if (dir === 1) {
      i--;
    } else {
      j--;
    }
  }

  return mapping;
}

function roundMs(seconds: number): number {
  return Number(Math.max(0, seconds).toFixed(3));
}

function finalizeNonOverlappingTimings(
  rawWindows: Array<{ start: number; end: number }>,
  minDuration = 0.08,
): TimeInterval[] {
  const out: TimeInterval[] = [];
  for (let i = 0; i < rawWindows.length; i++) {
    const cur = rawWindows[i]!;
    const prevEnd = i > 0 ? out[i - 1]!.end : 0;
    const start = Math.max(prevEnd, Math.max(0, cur.start));
    let end = Math.max(start + minDuration, cur.end);
    const next = rawWindows[i + 1];
    if (next && next.start > start + 0.02 && end > next.start) {
      end = Math.max(start + 0.02, next.start);
    }
    out.push({ start: roundMs(start), end: roundMs(end) });
  }
  return out;
}

function extractScriptTextAndChunks(
  scriptInput: string | ScriptYaml,
  options?: CaptionLayoutOptions,
): {
  scriptText: string;
  chunks: UzbekCaptionChunk[];
  warnings: CaptionWarning[];
  segmentChunkCounts?: number[];
  segmentTimings?: TimeInterval[];
} {
  if (typeof scriptInput === "string") {
    const { chunks, warnings } = chunkUzbekScript(scriptInput, options);
    return { scriptText: scriptInput, chunks, warnings };
  }

  const style = options?.apostropheStyle ?? options?.brandKit?.apostropheStyle ?? scriptInput.apostropheStyle ?? "typographic";
  const mergedOptions: CaptionLayoutOptions = {
    ...options,
    apostropheStyle: style,
  };

  if (scriptInput.segments.length === 0) {
    return {
      scriptText: "",
      chunks: [],
      warnings: [{ code: "EMPTY_SCRIPT", message: "ScriptYaml contains no segments." }],
    };
  }

  const allChunks: UzbekCaptionChunk[] = [];
  const allWarnings: CaptionWarning[] = [];
  const segmentChunkCounts: number[] = [];
  const segmentTimings: TimeInterval[] = [];
  let seq = 1;

  for (const seg of scriptInput.segments) {
    const res = chunkUzbekScript(seg.text, {
      ...mergedOptions,
      emphasisWords: [...(options?.emphasisWords ?? []), ...(seg.emphasis ?? [])],
    });
    for (const c of res.chunks) {
      allChunks.push({ ...c, id: `cap-${seq++}` });
    }
    allWarnings.push(...res.warnings);
    segmentChunkCounts.push(res.chunks.length);
    segmentTimings.push({ start: seg.start, end: seg.end });
  }

  return {
    scriptText: scriptInput.segments.map((s) => s.text).join(" "),
    chunks: allChunks,
    warnings: allWarnings,
    segmentChunkCounts,
    segmentTimings,
  };
}

/**
 * Align authoritative Uzbek script words to SRT timestamps.
 * Rule: Words ALWAYS come from the script; SRT supplies timestamps only and
 * never overwrites script text. Reports spelling differences (ignoring pure
 * apostrophe style differences).
 */
export function alignScriptWithSrt(
  scriptInput: string | ScriptYaml,
  srtContent: string,
  options?: CaptionLayoutOptions & { durationSeconds?: number },
): AlignmentResult {
  const style =
    options?.apostropheStyle ??
    options?.brandKit?.apostropheStyle ??
    (typeof scriptInput !== "string" ? scriptInput.apostropheStyle : "typographic");

  const extracted = extractScriptTextAndChunks(scriptInput, {
    ...options,
    apostropheStyle: style,
  });
  const srtCues = parseSrtCaptions(srtContent, style);
  const warnings = [...extracted.warnings];
  const spellingDiffs: SpellingDiff[] = [];

  if (extracted.chunks.length === 0) {
    return { captions: [], chunks: [], warnings, spellingDiffs };
  }

  const scriptWords = extracted.chunks.flatMap((c) => c.words);
  const srtWords = expandTimedCuesToWords(srtCues);

  if (srtWords.length === 0) {
    const fallbackDuration = options?.durationSeconds ?? Math.max(2, extracted.chunks.length * 1.8);
    const interval: TimeInterval = { start: 0, end: fallbackDuration };
    const timed = distributeChunksAcrossIntervals(extracted.chunks, [interval]);
    return {
      captions: timed.map((w, i) => ({
        id: extracted.chunks[i]!.id,
        text: extracted.chunks[i]!.text,
        start: w.start,
        end: w.end,
        emphasis: extracted.chunks[i]!.emphasis,
        source: "script",
      })),
      chunks: extracted.chunks,
      warnings,
      spellingDiffs,
    };
  }

  const wordMap = alignWordsSequence(scriptWords, srtWords);

  // Map each script word index to its chunk index for spelling diff reporting
  const wordToChunkId: string[] = [];
  for (const chunk of extracted.chunks) {
    for (let k = 0; k < chunk.words.length; k++) {
      wordToChunkId.push(chunk.id);
    }
  }

  for (let i = 0; i < scriptWords.length; i++) {
    const obsIdx = wordMap[i];
    if (obsIdx === null || obsIdx === undefined) continue;
    const sw = scriptWords[i]!;
    const ow = srtWords[obsIdx]!.word;
    if (uzbekTokenKey(sw) !== uzbekTokenKey(ow)) {
      spellingDiffs.push({
        index: i,
        captionId: wordToChunkId[i],
        scriptWord: sw,
        observedWord: ow,
      });
    }
  }

  if (spellingDiffs.length > 0) {
    warnings.push({
      code: "SPELLING_MISMATCH",
      message: `${spellingDiffs.length} word(s) differed between SRT and script; authoritative script text preserved.`,
      details: { count: spellingDiffs.length, diffs: spellingDiffs },
    });
  }

  // Assign each chunk start/end from matched SRT words, interpolating unmapped boundaries
  const firstObservedStart = srtWords[0]!.start;
  const lastObservedEnd = srtWords[srtWords.length - 1]!.end;
  const rawWindows: Array<{ start: number; end: number }> = [];

  let wordOffset = 0;
  for (let cIdx = 0; cIdx < extracted.chunks.length; cIdx++) {
    const chunk = extracted.chunks[cIdx]!;
    const startW = wordOffset;
    const endW = wordOffset + chunk.words.length - 1;
    wordOffset += chunk.words.length;

    let matchedStart: number | null = null;
    let matchedEnd: number | null = null;
    for (let wi = startW; wi <= endW; wi++) {
      const mIdx = wordMap[wi];
      if (mIdx !== null && mIdx !== undefined) {
        if (matchedStart === null) matchedStart = srtWords[mIdx]!.start;
        matchedEnd = srtWords[mIdx]!.end;
      }
    }

    if (matchedStart !== null && matchedEnd !== null) {
      rawWindows.push({ start: matchedStart, end: matchedEnd });
    } else {
      const ratioA = startW / Math.max(1, scriptWords.length);
      const ratioB = (endW + 1) / Math.max(1, scriptWords.length);
      const span = Math.max(0.5, lastObservedEnd - firstObservedStart);
      rawWindows.push({
        start: firstObservedStart + span * ratioA,
        end: firstObservedStart + span * ratioB,
      });
    }
  }

  const normalizedWindows = finalizeNonOverlappingTimings(rawWindows);
  const captions: Caption[] = extracted.chunks.map((chunk, i) => ({
    id: chunk.id,
    text: chunk.text,
    start: normalizedWindows[i]!.start,
    end: normalizedWindows[i]!.end,
    emphasis: chunk.emphasis,
    source: "script",
  }));

  return {
    captions,
    chunks: extracted.chunks,
    warnings,
    spellingDiffs,
  };
}

/**
 * Parse FFmpeg `silencedetect` stderr output into pause and speech intervals,
 * clamping silence_end to media duration (e.g. AAC priming past nominal duration).
 */
export function parseSilenceDetectOutput(
  stderr: string,
  durationSeconds?: number,
  options?: { minSpeechSeconds?: number },
): SilenceDetectionResult {
  const minSpeechSeconds = options?.minSpeechSeconds ?? 0.12;
  const pauses: TimeInterval[] = [];
  let pendingStart: number | null = null;
  let inferredEnd = 0;

  for (const line of stderr.split(/\r?\n/)) {
    const startMatch = /silence_start:\s*([0-9]+(?:\.[0-9]+)?)/.exec(line);
    if (startMatch) {
      pendingStart = Number(startMatch[1]);
      inferredEnd = Math.max(inferredEnd, pendingStart);
      continue;
    }

    const endMatch = /silence_end:\s*([0-9]+(?:\.[0-9]+)?)/.exec(line);
    if (endMatch) {
      const rawEnd = Number(endMatch[1]);
      const start = pendingStart ?? Math.max(0, rawEnd);
      const clampedEnd = durationSeconds !== undefined ? Math.min(rawEnd, durationSeconds) : rawEnd;
      if (durationSeconds === undefined || start < durationSeconds) {
        if (clampedEnd > start) {
          pauses.push({ start: roundMs(start), end: roundMs(clampedEnd) });
        }
      }
      inferredEnd = Math.max(inferredEnd, clampedEnd);
      pendingStart = null;
    }
  }

  const effectiveDuration =
    durationSeconds !== undefined ? durationSeconds : Math.max(inferredEnd, 0);

  if (pendingStart !== null && effectiveDuration > pendingStart) {
    pauses.push({ start: roundMs(pendingStart), end: roundMs(effectiveDuration) });
  }

  const speechIntervals = deriveSpeechIntervals(pauses, effectiveDuration, minSpeechSeconds);
  return {
    pauses,
    speechIntervals,
    durationSeconds: roundMs(effectiveDuration),
  };
}

export function deriveSpeechIntervals(
  pauses: readonly TimeInterval[],
  durationSeconds: number,
  minSpeechSeconds = 0.12,
): TimeInterval[] {
  const sorted = [...pauses]
    .filter((p) => p.end > p.start && p.start < durationSeconds)
    .map((p) => ({
      start: Math.max(0, p.start),
      end: Math.min(durationSeconds, p.end),
    }))
    .sort((a, b) => a.start - b.start);

  const merged: TimeInterval[] = [];
  for (const p of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && p.start <= prev.end) {
      prev.end = Math.max(prev.end, p.end);
    } else {
      merged.push({ ...p });
    }
  }

  const speech: TimeInterval[] = [];
  let cursor = 0;
  for (const pause of merged) {
    if (pause.start - cursor >= minSpeechSeconds) {
      speech.push({ start: roundMs(cursor), end: roundMs(pause.start) });
    }
    cursor = Math.max(cursor, pause.end);
  }
  if (durationSeconds - cursor >= minSpeechSeconds) {
    speech.push({ start: roundMs(cursor), end: roundMs(durationSeconds) });
  }
  return speech;
}

/**
 * Pure PCM RMS energy pause detector (zero external binary dependency).
 * Detects silent regions below `noiseDb` (default -35 dBFS) lasting >= `minSilenceSeconds`.
 */
export function detectPausesFromPcm(
  samples: ArrayLike<number>,
  sampleRate: number,
  options?: {
    noiseDb?: number;
    minSilenceSeconds?: number;
    windowMs?: number;
    minSpeechSeconds?: number;
  },
): SilenceDetectionResult {
  const noiseDb = options?.noiseDb ?? -35;
  const minSilenceSeconds = options?.minSilenceSeconds ?? 0.25;
  const windowMs = options?.windowMs ?? 20;
  const minSpeechSeconds = options?.minSpeechSeconds ?? 0.12;

  const durationSeconds = sampleRate > 0 ? samples.length / sampleRate : 0;
  const frameSize = Math.max(1, Math.round((sampleRate * windowMs) / 1000));
  const frameDuration = sampleRate > 0 ? frameSize / sampleRate : 0;
  const thresholdLinear = Math.pow(10, noiseDb / 20);

  const pauses: TimeInterval[] = [];
  let silentStart: number | null = null;

  for (let offset = 0; offset < samples.length; offset += frameSize) {
    const endIdx = Math.min(samples.length, offset + frameSize);
    let sumSq = 0;
    for (let i = offset; i < endIdx; i++) {
      const s = samples[i] ?? 0;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, endIdx - offset));
    const tStart = offset / sampleRate;
    const tEnd = endIdx / sampleRate;

    if (rms <= thresholdLinear) {
      if (silentStart === null) {
        silentStart = tStart;
      }
    } else if (silentStart !== null) {
      if (tStart - silentStart >= minSilenceSeconds) {
        pauses.push({ start: roundMs(silentStart), end: roundMs(tStart) });
      }
      silentStart = null;
    }

    if (endIdx === samples.length && silentStart !== null) {
      if (tEnd - silentStart >= minSilenceSeconds && frameDuration > 0) {
        pauses.push({ start: roundMs(silentStart), end: roundMs(tEnd) });
      }
    }
  }

  const speechIntervals = deriveSpeechIntervals(pauses, durationSeconds, minSpeechSeconds);
  return {
    pauses,
    speechIntervals,
    durationSeconds: roundMs(durationSeconds),
  };
}

/**
 * Run FFmpeg `silencedetect` and `ffprobe` via `execFile` array args (never shell interpolation).
 */
export async function detectAudioPausesWithFfmpeg(
  mediaPath: string,
  options?: {
    ffmpegBin?: string;
    ffprobeBin?: string;
    noiseDb?: number;
    minSilenceSeconds?: number;
    minSpeechSeconds?: number;
  },
): Promise<SilenceDetectionResult> {
  const ffmpegBin = options?.ffmpegBin ?? "ffmpeg";
  const ffprobeBin = options?.ffprobeBin ?? "ffprobe";
  const noiseDb = options?.noiseDb ?? -35;
  const minSilenceSeconds = options?.minSilenceSeconds ?? 0.25;

  const probeRes = await execFileAsync(ffprobeBin, [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    mediaPath,
  ]);
  const parsedDur = Number.parseFloat(probeRes.stdout.trim());
  const durationSeconds = Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : undefined;

  const { stderr } = await execFileAsync(ffmpegBin, [
    "-hide_banner",
    "-i",
    mediaPath,
    "-af",
    `silencedetect=noise=${noiseDb}dB:d=${minSilenceSeconds}`,
    "-f",
    "null",
    "-",
  ]);

  return parseSilenceDetectOutput(stderr, durationSeconds, {
    minSpeechSeconds: options?.minSpeechSeconds,
  });
}

function distributeChunksAcrossIntervals(
  chunks: readonly UzbekCaptionChunk[],
  intervals: readonly TimeInterval[],
): TimeInterval[] {
  if (chunks.length === 0) return [];
  const validIntervals =
    intervals.length > 0 ? intervals : [{ start: 0, end: Math.max(2, chunks.length * 1.8) }];

  const chunkWeights = chunks.map((c) => Math.max(3, c.text.replace(/\s+/g, "").length));
  const totalWeight = chunkWeights.reduce((a, b) => a + b, 0);
  const totalSpeech = validIntervals.reduce((acc, iv) => acc + Math.max(0.1, iv.end - iv.start), 0);

  // Map cumulative weight [0..totalWeight] onto active speech intervals
  const mapSpeechPos = (weightPos: number): number => {
    const targetSpeechTime = (weightPos / totalWeight) * totalSpeech;
    let acc = 0;
    for (const iv of validIntervals) {
      const len = Math.max(0.1, iv.end - iv.start);
      if (targetSpeechTime <= acc + len) {
        return iv.start + (targetSpeechTime - acc);
      }
      acc += len;
    }
    return validIntervals[validIntervals.length - 1]!.end;
  };

  const raw: TimeInterval[] = [];
  let wCursor = 0;
  for (let i = 0; i < chunks.length; i++) {
    const w = chunkWeights[i]!;
    const start = mapSpeechPos(wCursor);
    wCursor += w;
    const end = mapSpeechPos(wCursor);
    raw.push({ start, end });
  }
  return finalizeNonOverlappingTimings(raw);
}

/**
 * Align Uzbek script text or ScriptYaml segments to speech intervals derived from audio pauses.
 */
export function alignScriptToSpeechIntervals(
  scriptInput: string | ScriptYaml,
  speechIntervals: readonly TimeInterval[],
  options?: CaptionLayoutOptions & { durationSeconds?: number },
): AlignmentResult {
  const extracted = extractScriptTextAndChunks(scriptInput, options);
  const warnings = [...extracted.warnings];
  if (extracted.chunks.length === 0) {
    return { captions: [], chunks: [], warnings, spellingDiffs: [] };
  }

  const fallbackEnd =
    options?.durationSeconds ??
    (typeof scriptInput !== "string" ? scriptInput.durationSeconds : undefined) ??
    Math.max(2, extracted.chunks.length * 1.8);

  const effectiveIntervals =
    speechIntervals.length > 0 ? speechIntervals : [{ start: 0, end: fallbackEnd }];

  let windows: TimeInterval[];
  if (
    extracted.segmentChunkCounts &&
    extracted.segmentChunkCounts.length === effectiveIntervals.length
  ) {
    // 1-to-1 segment-to-speech-interval alignment (subdivides multi-chunk segments proportionally)
    windows = [];
    let chunkCursor = 0;
    for (let sIdx = 0; sIdx < extracted.segmentChunkCounts.length; sIdx++) {
      const count = extracted.segmentChunkCounts[sIdx]!;
      const segChunks = extracted.chunks.slice(chunkCursor, chunkCursor + count);
      chunkCursor += count;
      windows.push(...distributeChunksAcrossIntervals(segChunks, [effectiveIntervals[sIdx]!]));
    }
    windows = finalizeNonOverlappingTimings(windows);
  } else {
    windows = distributeChunksAcrossIntervals(extracted.chunks, effectiveIntervals);
  }

  const captions: Caption[] = extracted.chunks.map((chunk, i) => ({
    id: chunk.id,
    text: chunk.text,
    start: windows[i]!.start,
    end: windows[i]!.end,
    emphasis: chunk.emphasis,
    source: "script",
  }));

  return {
    captions,
    chunks: extracted.chunks,
    warnings,
    spellingDiffs: [],
  };
}

/**
 * End-to-end free offline pause alignment: runs FFmpeg silencedetect on `mediaPath`
 * and aligns authoritative Uzbek script chunks to detected speech intervals.
 */
export async function alignScriptByAudioPauses(
  scriptInput: string | ScriptYaml,
  mediaPath: string,
  options?: CaptionLayoutOptions & {
    ffmpegBin?: string;
    ffprobeBin?: string;
    noiseDb?: number;
    minSilenceSeconds?: number;
    minSpeechSeconds?: number;
  },
): Promise<AlignmentResult & { silenceDetection: SilenceDetectionResult }> {
  const silenceDetection = await detectAudioPausesWithFfmpeg(mediaPath, options);
  const aligned = alignScriptToSpeechIntervals(scriptInput, silenceDetection.speechIntervals, {
    ...options,
    durationSeconds: silenceDetection.durationSeconds,
  });
  return {
    ...aligned,
    silenceDetection,
  };
}

/**
 * Create an offline Tap Sync session for a script or pre-grouped Uzbek chunks.
 * Tap Sync always works offline when SRT/recognition are missing or inaccurate.
 */
export function createTapSyncSession(
  scriptOrChunks: string | ScriptYaml | readonly UzbekCaptionChunk[],
  options?: TapSyncOptions,
): TapSyncSession {
  const chunks = Array.isArray(scriptOrChunks)
    ? [...scriptOrChunks]
    : extractScriptTextAndChunks(scriptOrChunks as string | ScriptYaml, options).chunks;

  return {
    id: `tapsync-${Date.now()}`,
    chunks,
    taps: [],
    options: {
      reactionOffsetMs: options?.reactionOffsetMs ?? 0,
      gapSeconds: options?.gapSeconds ?? 0.04,
      minDurationSeconds: options?.minDurationSeconds ?? 0.15,
      debounceMs: options?.debounceMs ?? 100,
      snapWindowMs: options?.snapWindowMs ?? 140,
      ...options,
    },
  };
}

export function recordTapSyncBeat(
  session: TapSyncSession,
  timestampSec: number,
  opts?: { endSec?: number; chunkIndex?: number },
): TapSyncSession {
  const beat: TapSyncBeat = {
    timestampSec: Math.max(0, timestampSec),
    ...(opts?.endSec !== undefined ? { endSec: opts.endSec } : {}),
    ...(opts?.chunkIndex !== undefined ? { chunkIndex: opts.chunkIndex } : {}),
  };
  return {
    ...session,
    taps: [...session.taps, beat],
  };
}

export function undoLastTap(session: TapSyncSession): TapSyncSession {
  if (session.taps.length === 0) return session;
  return {
    ...session,
    taps: session.taps.slice(0, -1),
  };
}

function snapTimestampToSpeechOnset(
  tSec: number,
  onsetsSec: readonly number[] | undefined,
  snapWindowSec: number,
): number {
  if (!onsetsSec || onsetsSec.length === 0 || snapWindowSec <= 0) return tSec;
  let best = tSec;
  let bestDist = snapWindowSec;
  for (const onset of onsetsSec) {
    const dist = Math.abs(onset - tSec);
    if (dist <= bestDist) {
      bestDist = dist;
      best = onset;
    }
  }
  return best;
}

function findPauseEndBetween(
  startSec: number,
  nextStartSec: number,
  pauses: readonly TimeInterval[] | undefined,
  minDurationSec: number,
): number | null {
  if (!pauses || pauses.length === 0) return null;
  for (const p of pauses) {
    if (p.start >= startSec + minDurationSec && p.start <= nextStartSec) {
      return p.start;
    }
  }
  return null;
}

/**
 * Finalize a Tap Sync session into non-overlapping authoritative Uzbek Caption[].
 */
export function finalizeTapSyncSession(session: TapSyncSession): AlignmentResult {
  const { chunks, options } = session;
  const warnings: CaptionWarning[] = [];

  if (chunks.length === 0) {
    warnings.push({
      code: "EMPTY_SCRIPT",
      message: "No caption chunks available for Tap Sync.",
    });
    return { captions: [], chunks: [], warnings, spellingDiffs: [] };
  }

  const reactionOffsetSec = options.reactionOffsetMs / 1000;
  const snapWindowSec = options.snapWindowMs / 1000;
  const gapSec = options.gapSeconds;
  const minDur = options.minDurationSeconds;

  const speechOnsets: number[] = [...(options.speechOnsetsSec ?? [])];
  if (speechOnsets.length === 0 && options.audioPauses && options.durationSeconds) {
    const speech = deriveSpeechIntervals(options.audioPauses, options.durationSeconds);
    for (const s of speech) speechOnsets.push(s.start);
  }

  let taps = [...session.taps].sort((a, b) => a.timestampSec - b.timestampSec);

  if (taps.length === 0) {
    const fallbackDuration = options.durationSeconds ?? Math.max(2, chunks.length * 1.8);
    warnings.push({
      code: "TAP_SYNC_FALLBACK",
      message: "No tap timestamps recorded; distributed captions evenly across duration.",
    });
    const windows = distributeChunksAcrossIntervals(chunks, [{ start: 0, end: fallbackDuration }]);
    return {
      captions: chunks.map((c, i) => ({
        id: c.id,
        text: c.text,
        start: windows[i]!.start,
        end: windows[i]!.end,
        emphasis: c.emphasis,
        source: "manual",
      })),
      chunks,
      warnings,
      spellingDiffs: [],
    };
  }

  // Debounce accidental rapid double-taps only when extra taps exist
  if (taps.length > chunks.length) {
    const debounceSec = options.debounceMs / 1000;
    const deduped: TapSyncBeat[] = [];
    for (let idx = 0; idx < taps.length; idx++) {
      const tap = taps[idx]!;
      const prev = deduped[deduped.length - 1];
      const remaining = taps.length - idx - 1;
      if (prev && tap.timestampSec - prev.timestampSec < debounceSec && deduped.length + remaining >= chunks.length) {
        continue;
      }
      deduped.push(tap);
    }
    if (deduped.length < taps.length) {
      warnings.push({
        code: "TAP_SYNC_DEBOUNCED",
        message: `Filtered ${taps.length - deduped.length} bounce tap(s) under ${options.debounceMs}ms.`,
      });
    }
    taps = deduped.slice(0, chunks.length);
  }

  const adjustTap = (rawSec: number): number => {
    const compensated = Math.max(0, rawSec - reactionOffsetSec);
    return snapTimestampToSpeechOnset(compensated, speechOnsets, snapWindowSec);
  };

  let startTimes: number[];
  if (taps.length === chunks.length) {
    startTimes = taps.map((t) => adjustTap(t.timestampSec));
  } else {
    // Fewer taps than chunks: treat taps as phrase anchors and distribute intermediate chunks proportionally
    startTimes = new Array<number>(chunks.length).fill(0);
    const anchors = taps.map((t, idx) => ({
      chunkIdx:
        t.chunkIndex !== undefined
          ? Math.max(0, Math.min(chunks.length - 1, t.chunkIndex))
          : Math.min(chunks.length - 1, Math.round((idx * chunks.length) / taps.length)),
      timeSec: adjustTap(t.timestampSec),
    }));
    anchors[0]!.chunkIdx = 0;

    const totalDur =
      options.durationSeconds ??
      Math.max(anchors[anchors.length - 1]!.timeSec + 2.0, chunks.length * 1.5);

    for (let a = 0; a < anchors.length; a++) {
      const startChunk = anchors[a]!.chunkIdx;
      const startTime = anchors[a]!.timeSec;
      const endChunk = a + 1 < anchors.length ? anchors[a + 1]!.chunkIdx : chunks.length;
      const endTime = a + 1 < anchors.length ? anchors[a + 1]!.timeSec : totalDur;
      const spanChunks = chunks.slice(startChunk, endChunk);
      const weights = spanChunks.map((c) => Math.max(3, c.text.length));
      const sumW = weights.reduce((x, y) => x + y, 0);
      let accW = 0;
      for (let k = 0; k < spanChunks.length; k++) {
        startTimes[startChunk + k] = startTime + ((endTime - startTime) * accW) / Math.max(1, sumW);
        accW += weights[k]!;
      }
    }
  }

  // Enforce strict monotonicity on start times without distorting accurate taps
  for (let i = 1; i < startTimes.length; i++) {
    if (startTimes[i]! <= startTimes[i - 1]!) {
      startTimes[i] = startTimes[i - 1]! + 0.02;
    }
  }

  const maxDuration =
    options.durationSeconds ??
    Math.max(
      (startTimes[startTimes.length - 1] ?? 0) + 2.5,
      taps[taps.length - 1]?.endSec ?? 0,
    );

  const captions: Caption[] = chunks.map((chunk, i) => {
    const start = roundMs(startTimes[i]!);
    const nextStart = i + 1 < startTimes.length ? startTimes[i + 1]! : maxDuration;
    const tapForChunk = taps.length === chunks.length ? taps[i] : undefined;

    let end: number;
    if (tapForChunk?.endSec !== undefined && tapForChunk.endSec > start) {
      end = Math.min(tapForChunk.endSec, i + 1 < startTimes.length ? nextStart : maxDuration);
    } else {
      const pauseEnd = findPauseEndBetween(start, nextStart, options.audioPauses, minDur);
      if (pauseEnd !== null) {
        end = pauseEnd;
      } else if (i + 1 < startTimes.length) {
        const candidate = nextStart - gapSec;
        end = candidate > start + 0.02 ? candidate : nextStart;
      } else {
        const readingDur = Math.max(0.9, Math.min(2.8, chunk.words.length * 0.55));
        end = Math.min(maxDuration, start + readingDur);
      }
    }

    if (end <= start) {
      end = start + 0.05;
    }

    return {
      id: chunk.id,
      text: chunk.text,
      start: roundMs(start),
      end: roundMs(end),
      emphasis: chunk.emphasis,
      source: "manual",
    };
  });

  return {
    captions,
    chunks,
    warnings,
    spellingDiffs: [],
  };
}

export function alignCaptionsWithTapSync(
  scriptOrChunks: string | ScriptYaml | readonly UzbekCaptionChunk[],
  taps: readonly (number | TapSyncBeat)[],
  options?: TapSyncOptions,
): AlignmentResult {
  let session = createTapSyncSession(scriptOrChunks, options);
  for (const t of taps) {
    if (typeof t === "number") {
      session = recordTapSyncBeat(session, t);
    } else {
      session = recordTapSyncBeat(session, t.timestampSec, {
        endSec: t.endSec,
        chunkIndex: t.chunkIndex,
      });
    }
  }
  return finalizeTapSyncSession(session);
}

/**
 * Evaluate Tap Sync timing accuracy against ground-truth caption start timestamps.
 * Stage 4 acceptance gate: max start error <= 150 ms across 20 sampled captions.
 */
export function evaluateTapSyncAccuracy(
  captions: readonly Pick<Caption, "start">[],
  groundTruthStartsSec: readonly number[],
): TapSyncAccuracyReport {
  const count = Math.min(captions.length, groundTruthStartsSec.length);
  if (count === 0) {
    return {
      count: 0,
      maxErrorMs: 0,
      meanErrorMs: 0,
      p95ErrorMs: 0,
      errorsMs: [],
      passed150msGate: false,
    };
  }

  const errorsMs: number[] = [];
  for (let i = 0; i < count; i++) {
    const errMs = Math.abs(captions[i]!.start - groundTruthStartsSec[i]!) * 1000;
    errorsMs.push(Number(errMs.toFixed(2)));
  }

  const sorted = [...errorsMs].sort((a, b) => a - b);
  const maxErrorMs = sorted[sorted.length - 1] ?? 0;
  const meanErrorMs = Number(
    (errorsMs.reduce((a, b) => a + b, 0) / errorsMs.length).toFixed(2),
  );
  const p95Idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  const p95ErrorMs = sorted[p95Idx] ?? 0;

  return {
    count,
    maxErrorMs,
    meanErrorMs,
    p95ErrorMs,
    errorsMs,
    passed150msGate: maxErrorMs <= 150,
  };
}

/**
 * Validate captions against an authoritative script and BrandKit layout/apostrophe rules.
 * Used by check_quality (`spelling_vs_script`, `caption_overlap`, apostrophe consistency).
 */
export function compareCaptionsWithScript(
  captions: readonly Caption[],
  scriptText: string,
  options?: CaptionLayoutOptions,
): ScriptComparisonReport {
  const style = options?.apostropheStyle ?? options?.brandKit?.apostropheStyle ?? "typographic";
  const minWords = options?.minWords ?? options?.brandKit?.captionStyle.minWords ?? 2;
  const maxWords = options?.maxWords ?? options?.brandKit?.captionStyle.maxWords ?? 4;
  const maxLines = options?.maxLines ?? options?.brandKit?.captionStyle.maxLines ?? 2;

  const scriptWords = tokenizeScriptWords(normalizeUzbekApostrophes(scriptText, style));
  const captionTimedWords: TimedWord[] = [];
  const wordCaptionIds: string[] = [];

  for (const cap of captions) {
    const ws = tokenizeScriptWords(cap.text);
    for (const w of ws) {
      captionTimedWords.push({ word: w, start: cap.start, end: cap.end });
      wordCaptionIds.push(cap.id);
    }
  }

  const mismatches: SpellingDiff[] = [];
  if (scriptWords.length > 0 && captionTimedWords.length === 0) {
    for (let i = 0; i < scriptWords.length; i++) {
      mismatches.push({
        index: i,
        scriptWord: scriptWords[i]!,
        observedWord: "",
      });
    }
  } else if (scriptWords.length > 0 && captionTimedWords.length > 0) {
    const map = alignWordsSequence(scriptWords, captionTimedWords);
    for (let i = 0; i < scriptWords.length; i++) {
      const obsIdx = map[i];
      if (obsIdx === null || obsIdx === undefined) {
        mismatches.push({
          index: i,
          scriptWord: scriptWords[i]!,
          observedWord: "",
        });
        continue;
      }
      const sw = scriptWords[i]!;
      const ow = captionTimedWords[obsIdx]!.word;
      if (uzbekTokenKey(sw) !== uzbekTokenKey(ow)) {
        mismatches.push({
          index: i,
          captionId: wordCaptionIds[obsIdx],
          scriptWord: sw,
          observedWord: ow,
        });
      }
    }
  }

  const apostropheStyleIssues: ScriptComparisonReport["apostropheStyleIssues"] = [];
  const layoutWarnings: CaptionWarning[] = [];

  for (const cap of captions) {
    const expected = normalizeUzbekApostrophes(cap.text, style);
    if (expected !== cap.text) {
      apostropheStyleIssues.push({
        captionId: cap.id,
        text: cap.text,
        normalized: expected,
      });
    }

    const words = tokenizeScriptWords(cap.text);
    if (words.length > maxWords) {
      layoutWarnings.push({
        code: "ABOVE_MAX_WORDS",
        captionId: cap.id,
        message: `Caption '${cap.text}' has ${words.length} words (max ${maxWords}).`,
      });
    } else if (words.length < minWords && captions.length > 1) {
      layoutWarnings.push({
        code: "BELOW_MIN_WORDS",
        captionId: cap.id,
        message: `Caption '${cap.text}' has ${words.length} word (min ${minWords}).`,
      });
    }

    const wrapped = wrapUzbekCaptionLines(cap.text, options);
    if (wrapped.lineCount > maxLines) {
      layoutWarnings.push({
        code: "EXCEEDS_MAX_LINES",
        captionId: cap.id,
        message: `Caption '${cap.text}' wraps to ${wrapped.lineCount} lines (max ${maxLines}).`,
      });
    }
    if (wrapped.overflow) {
      layoutWarnings.push({
        code: "CAPTION_OVERFLOW",
        captionId: cap.id,
        message: `Caption '${cap.text}' overflows safe area (${wrapped.maxLineWidthPx}px).`,
      });
    }
    if (wrapped.orphanOnSecondLine) {
      layoutWarnings.push({
        code: "ORPHAN_SUFFIX",
        captionId: cap.id,
        message: `Caption '${cap.text}' leaves an orphan suffix/enclitic on line 2.`,
      });
    }
  }

  const sorted = [...captions].sort((a, b) => a.start - b.start);
  let overlapCount = 0;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.start < sorted[i - 1]!.end) {
      overlapCount += 1;
    }
  }

  return {
    matches: mismatches.length === 0,
    mismatches,
    apostropheStyleIssues,
    layoutWarnings,
    overlapCount,
  };
}
