import type { AppSettings, EngineError } from "@nodircuts/schema";

export const DEFAULT_PAID_ASR_PRICE_PER_MINUTE_USD = 0.006;

export interface AsrCostEstimate {
  durationSeconds: number;
  billableMinutes: number;
  pricePerMinuteUsd: number;
  estimatedUsd: number;
  formattedEstimate: string;
}

export interface PaidAsrAlignmentRequest {
  durationSeconds: number;
  scriptText?: string;
  language?: string;
}

export interface PaidAsrGateApproval {
  ok: true;
  scriptAuthoritative: true;
  estimate: AsrCostEstimate;
  provider: string;
}

export interface PaidAsrGateBlocked {
  ok: false;
  error: EngineError;
  estimate: AsrCostEstimate;
}

export function estimatePaidAsrCost(
  durationSeconds: number,
  pricePerMinuteUsd: number = DEFAULT_PAID_ASR_PRICE_PER_MINUTE_USD,
): AsrCostEstimate {
  const safeDuration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  const safePrice =
    Number.isFinite(pricePerMinuteUsd) && pricePerMinuteUsd >= 0
      ? pricePerMinuteUsd
      : DEFAULT_PAID_ASR_PRICE_PER_MINUTE_USD;
  const billableMinutes = Math.max(0.1, safeDuration / 60);
  const estimatedUsd = Number((billableMinutes * safePrice).toFixed(4));
  return {
    durationSeconds: safeDuration,
    billableMinutes,
    pricePerMinuteUsd: safePrice,
    estimatedUsd,
    formattedEstimate: `$${estimatedUsd.toFixed(4)}`,
  };
}

/**
 * Enforce the paid ASR safety gate: off by default and must show estimated price
 * before explicit owner opt-in in Sozlamalar.
 */
export function enforceAsrDisabledGate(
  settings: Pick<AppSettings, "paidAsrEnabled" | "paidAsrPricePerMinuteUsd">,
  durationSeconds = 60,
): { ok: true } | { ok: false; error: EngineError } {
  if (settings.paidAsrEnabled) {
    return { ok: true };
  }
  const estimate = estimatePaidAsrCost(durationSeconds, settings.paidAsrPricePerMinuteUsd);
  return {
    ok: false,
    error: {
      code: "ASR_DISABLED_SHOW_PRICE",
      message: `Paid speech recognition is disabled by default. Estimated cost: ${estimate.formattedEstimate} (~$${estimate.pricePerMinuteUsd.toFixed(3)}/min).`,
      fixHint:
        "Use free offline timing modes ('srt', 'pause', or 'tap_sync'), or enable Paid ASR in Sozlamalar after reviewing the price.",
      details: {
        paidAsrEnabled: false,
        estimatedUsd: estimate.estimatedUsd,
        pricePerMinuteUsd: estimate.pricePerMinuteUsd,
        durationSeconds: estimate.durationSeconds,
      },
    },
  };
}

/**
 * Validate a paid ASR timing request. Even when explicitly enabled by the owner,
 * speech recognition may supply timestamps only and never replace script words.
 */
export function checkPaidAsrAlignmentGate(
  settings: Pick<AppSettings, "paidAsrEnabled" | "paidAsrPricePerMinuteUsd" | "paidAsrProvider">,
  request: PaidAsrAlignmentRequest,
): PaidAsrGateApproval | PaidAsrGateBlocked {
  const estimate = estimatePaidAsrCost(request.durationSeconds, settings.paidAsrPricePerMinuteUsd);
  const gate = enforceAsrDisabledGate(settings, request.durationSeconds);
  if (!gate.ok) {
    return {
      ok: false,
      error: gate.error,
      estimate,
    };
  }
  return {
    ok: true,
    scriptAuthoritative: true,
    estimate,
    provider: settings.paidAsrProvider ?? "unconfigured",
  };
}
