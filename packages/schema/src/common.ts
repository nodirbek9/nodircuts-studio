import { z } from "zod/v4";

export const AuthorSchema = z.enum(["owner", "claude", "antigravity"]);
export type Author = z.infer<typeof AuthorSchema>;

export const AgentAuthorSchema = z.enum(["claude", "antigravity"]);
export type AgentAuthor = z.infer<typeof AgentAuthorSchema>;

export const FormatSpecSchema = z.enum([
  "reel_1080x1920",
  "cover_1080x1920",
  "carousel_1080x1350",
  "single_1080x1080",
  "single_1080x1350",
]);
export type FormatSpec = z.infer<typeof FormatSpecSchema>;

export const FORMAT_DIMENSIONS: Record<FormatSpec, { width: number; height: number }> = {
  reel_1080x1920: { width: 1080, height: 1920 },
  cover_1080x1920: { width: 1080, height: 1920 },
  carousel_1080x1350: { width: 1080, height: 1350 },
  single_1080x1080: { width: 1080, height: 1080 },
  single_1080x1350: { width: 1080, height: 1350 },
};

export const FpsSchema = z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(60)]);
export type Fps = z.infer<typeof FpsSchema>;

export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Expected #RRGGBB hex color");
export type HexColor = z.infer<typeof HexColorSchema>;

export const IsoTimestampSchema = z.iso.datetime();
export type IsoTimestamp = z.infer<typeof IsoTimestampSchema>;

export const ApostropheStyleSchema = z.enum(["typographic", "ascii"]);
export type ApostropheStyle = z.infer<typeof ApostropheStyleSchema>;

export const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, "Expected lowercase 64-hex SHA-256");
export type Sha256 = z.infer<typeof Sha256Schema>;

export const EngineErrorCodeSchema = z.enum([
  "STALE_REV",
  "LOCKED_LAYER",
  "FORBIDDEN_PATH",
  "NOT_APPROVED",
  "ASR_DISABLED_SHOW_PRICE",
  "LOW_DISK",
  "NOT_FOUND",
  "ASSET_NOT_FOUND",
  "CAPTION_OVERFLOW",
  "CHECK_FAILED",
  "INVALID_COMMAND",
  "EMPTY_DRAFT",
  "VALIDATION_ERROR",
  "STUDIO_CLOSED",
  "TIMEOUT",
]);
export type EngineErrorCode = z.infer<typeof EngineErrorCodeSchema>;

export const EngineErrorSchema = z.object({
  code: EngineErrorCodeSchema,
  message: z.string().min(1),
  fixHint: z.string().min(1),
  currentRev: z.number().int().nonnegative().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type EngineError = z.infer<typeof EngineErrorSchema>;
