import type { ApostropheStyle, AppSettings, Caption, EngineError } from "@nodircuts/schema";

/**
 * STUB(M4a): Reserved module boundary for the Uzbek Captions Engine.
 * M4a (`claude/stage-4a-captions`) replaces this file (+ adds `asr-gate.ts`)
 * without conflicting with `packages/core/src/index.ts`.
 */

const MODIFIER_LETTER_TURNED_COMMA = "\u02BB"; // ʻ (oʻ, gʻ)
const MODIFIER_LETTER_APOSTROPHE = "\u02BC"; // ʼ (tutuq belgisi: maʼlumot, eʼlon)
const APOSTROPHE_VARIANTS = /['\u02BB\u02BC\u2018\u2019`]/g;

/**
 * Normalize Uzbek Latin apostrophes to canonical typographic (`U+02BB`/`U+02BC`)
 * or ASCII (`'`). Matches all input apostrophe variants equally.
 */
export function normalizeUzbekApostrophes(
  text: string,
  style: ApostropheStyle = "typographic",
): string {
  if (style === "ascii") {
    return text.replace(APOSTROPHE_VARIANTS, "'");
  }
  return text
    .replace(/([oOgG])['\u02BB\u02BC\u2018\u2019`]/g, `$1${MODIFIER_LETTER_TURNED_COMMA}`)
    .replace(/['\u2018\u2019`]/g, MODIFIER_LETTER_APOSTROPHE);
}

/**
 * Produce a comparison key where all Uzbek apostrophe variants are treated as equal.
 */
export function uzbekMatchKey(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(APOSTROPHE_VARIANTS, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseSrtTimestamp(value: string): number | null {
  const m = /^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})$/.exec(value.trim());
  if (!m) return null;
  const [, hh, mm, ss, ms] = m;
  return Number(hh) * 3600 + Number(mm) * 60 + Number(ss) + Number(ms) / 1000;
}

/**
 * Minimal SRT parser returning typed Caption[] entries.
 * STUB(M4a): full script-authoritative alignment, pause detection, orphan-suffix
 * protection, and Tap Sync arrive in M4a.
 */
export function parseSrtCaptions(
  srtContent: string,
  apostropheStyle: ApostropheStyle = "typographic",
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
      .trim();
    if (!text) continue;

    captions.push({
      id: `cap-${idx++}`,
      text: normalizeUzbekApostrophes(text, apostropheStyle),
      start,
      end,
      emphasis: [],
      source: "srt",
    });
  }

  return captions;
}

/**
 * Enforce the paid ASR safety gate: off by default and must show estimated price first.
 */
export function enforceAsrDisabledGate(
  settings: Pick<AppSettings, "paidAsrEnabled" | "paidAsrPricePerMinuteUsd">,
  durationSeconds = 60,
): { ok: true } | { ok: false; error: EngineError } {
  if (settings.paidAsrEnabled) {
    return { ok: true };
  }
  const minutes = Math.max(0.1, durationSeconds / 60);
  const estimatedUsd = (minutes * settings.paidAsrPricePerMinuteUsd).toFixed(4);
  return {
    ok: false,
    error: {
      code: "ASR_DISABLED_SHOW_PRICE",
      message: `Paid speech recognition is disabled by default. Estimated cost: $${estimatedUsd} (~$${settings.paidAsrPricePerMinuteUsd.toFixed(3)}/min).`,
      fixHint:
        "Use free timing modes ('srt', 'pause', or 'tap_sync'), or enable Paid ASR in Sozlamalar after reviewing the price.",
      details: {
        paidAsrEnabled: false,
        estimatedUsd: Number(estimatedUsd),
        pricePerMinuteUsd: settings.paidAsrPricePerMinuteUsd,
      },
    },
  };
}
