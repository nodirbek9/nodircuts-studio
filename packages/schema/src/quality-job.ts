import { z } from "zod/v4";
import { ApostropheStyleSchema, FormatSpecSchema, IsoTimestampSchema, Sha256Schema } from "./common.js";

export const QualityCheckStatusSchema = z.enum([
  "pass",
  "warn",
  "fail",
  "not_evaluated",
]);
export type QualityCheckStatus = z.infer<typeof QualityCheckStatusSchema>;

export const QualityCheckIdSchema = z.enum([
  "dimensions",
  "fps",
  "duration",
  "black_frames",
  "frozen_frames",
  "caption_overlap",
  "safe_area",
  "spelling_vs_script",
  "missing_fonts",
  "contrast",
  "loudness_lufs",
  "audio_clipping",
  "attribution_warning",
  "ai_disclosure_warning",
]);
export type QualityCheckId = z.infer<typeof QualityCheckIdSchema>;

export const QualityCheckItemSchema = z.object({
  id: QualityCheckIdSchema,
  label: z.string().min(1),
  status: QualityCheckStatusSchema,
  measured: z.boolean(),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
  threshold: z.string().optional(),
  message: z.string().min(1),
  fixHint: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type QualityCheckItem = z.infer<typeof QualityCheckItemSchema>;

export const QualityReportSchema = z.object({
  projectId: z.string().min(1),
  rev: z.number().int().nonnegative(),
  checkedAt: IsoTimestampSchema,
  overallStatus: z.enum(["pass", "warn", "fail"]),
  checks: z.array(QualityCheckItemSchema).min(1),
  warnings: z.array(z.string()).default([]),
  mediaSha256: Sha256Schema.optional(),
});
export type QualityReport = z.infer<typeof QualityReportSchema>;

export const JobKindSchema = z.enum(["render_frames", "check_quality", "export", "import_asset"]);
export type JobKind = z.infer<typeof JobKindSchema>;

export const JobStatusSchema = z.enum(["queued", "running", "completed", "failed", "cancelled"]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const JobSchema = z.object({
  id: z.string().min(1),
  kind: JobKindSchema,
  projectId: z.string().min(1),
  status: JobStatusSchema,
  progress: z.number().min(0).max(100).default(0),
  createdAt: IsoTimestampSchema,
  startedAt: IsoTimestampSchema.optional(),
  finishedAt: IsoTimestampSchema.optional(),
  outputPath: z.string().optional(),
  outputSha256: Sha256Schema.optional(),
  error: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
});
export type Job = z.infer<typeof JobSchema>;

export const AppSettingsSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  allowedFolders: z.array(z.string().min(1)).default([]),
  defaultBrandKitId: z.string().min(1).default("brand-default"),
  apostropheStyle: ApostropheStyleSchema.default("typographic"),
  paidAsrEnabled: z.boolean().default(false),
  paidAsrPricePerMinuteUsd: z.number().nonnegative().default(0.006),
  paidAsrProvider: z.string().optional(),
  minFreeDiskMb: z.number().int().positive().default(1024),
  maxHistoryVersions: z.number().int().positive().default(50),
  socketPath: z.string().min(1).optional(),
  lowMemoryMode: z.boolean().optional(),
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const TemplateSlotSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(["video", "image", "text", "captions", "logo", "slide"]),
  required: z.boolean().default(false),
  maxLength: z.number().int().positive().optional(),
});
export type TemplateSlot = z.infer<typeof TemplateSlotSchema>;

export const TemplateSpecSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  supportedFormats: z.array(FormatSpecSchema).min(1),
  defaultDuration: z.number().positive(),
  isSample: z.boolean().default(false),
  slots: z.array(TemplateSlotSchema).default([]),
  supportsCropGuides: z.boolean().default(false),
});
export type TemplateSpec = z.infer<typeof TemplateSpecSchema>;
