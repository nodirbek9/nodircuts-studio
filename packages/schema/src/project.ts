import { z } from "zod/v4";
import {
  ApostropheStyleSchema,
  AuthorSchema,
  FormatSpecSchema,
  FpsSchema,
  HexColorSchema,
  IsoTimestampSchema,
  Sha256Schema,
} from "./common.js";

export const TrackKindSchema = z.enum(["video", "captions", "text", "audio"]);
export type TrackKind = z.infer<typeof TrackKindSchema>;

export const TrackSchema = z.object({
  id: z.string().min(1),
  kind: TrackKindSchema,
  muted: z.boolean().default(false),
  locked: z.boolean().default(false),
  label: z.string().optional(),
});
export type Track = z.infer<typeof TrackSchema>;

export const FrameRectSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
  rotation: z.number().default(0),
});
export type FrameRect = z.infer<typeof FrameRectSchema>;

export const LayerTypeSchema = z.enum(["video", "image", "text", "shape", "logo", "captions"]);
export type LayerType = z.infer<typeof LayerTypeSchema>;

export const LayerSchema = z
  .object({
    id: z.string().min(1),
    type: LayerTypeSchema,
    slideIndex: z.number().int().nonnegative().optional(),
    trackId: z.string().min(1).optional(),
    frame: FrameRectSchema,
    start: z.number().nonnegative(),
    end: z.number().positive(),
    style: z.record(z.string(), z.unknown()).default({}),
    text: z.string().optional(),
    assetPath: z.string().min(1).optional(),
    sourceAttribution: z.string().optional(),
    permissionConfirmed: z.boolean().optional(),
    locked: z.boolean().default(false),
    createdBy: AuthorSchema,
  })
  .refine((l) => l.end > l.start, {
    message: "Layer end must be greater than start",
    path: ["end"],
  });
export type Layer = z.infer<typeof LayerSchema>;

export const SlideKindSchema = z.enum(["cover", "body", "summary"]);
export type SlideKind = z.infer<typeof SlideKindSchema>;

export const SlideSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  kind: SlideKindSchema,
  title: z.string().min(1),
  body: z.string().optional(),
  notes: z.string().optional(),
  layerIds: z.array(z.string()).default([]),
});
export type Slide = z.infer<typeof SlideSchema>;

export const CaptionSourceSchema = z.enum(["script", "srt", "manual"]);
export type CaptionSource = z.infer<typeof CaptionSourceSchema>;

export const CaptionSchema = z
  .object({
    id: z.string().min(1),
    text: z.string().min(1),
    start: z.number().nonnegative(),
    end: z.number().positive(),
    emphasis: z.array(z.string()).default([]),
    source: CaptionSourceSchema,
    styleOverride: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((c) => c.end > c.start, {
    message: "Caption end must be greater than start",
    path: ["end"],
  });
export type Caption = z.infer<typeof CaptionSchema>;

export const AssetKindSchema = z.enum(["video", "image", "audio", "srt", "script"]);
export type AssetKind = z.infer<typeof AssetKindSchema>;

export const AssetRecordSchema = z.object({
  id: z.string().min(1),
  kind: AssetKindSchema,
  path: z.string().min(1),
  sha256: Sha256Schema,
  duration: z.number().nonnegative().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  sourceAttribution: z.string().optional(),
  permissionConfirmed: z.boolean().optional(),
  importedAt: IsoTimestampSchema,
});
export type AssetRecord = z.infer<typeof AssetRecordSchema>;

export const SafeAreaInsetsSchema = z.object({
  top: z.number().nonnegative(),
  bottom: z.number().nonnegative(),
  left: z.number().nonnegative(),
  right: z.number().nonnegative(),
});
export type SafeAreaInsets = z.infer<typeof SafeAreaInsetsSchema>;

export const BrandKitSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  colors: z.object({
    bg: HexColorSchema,
    card: HexColorSchema,
    line: HexColorSchema,
    text: HexColorSchema,
    quiet: HexColorSchema,
    accent: HexColorSchema,
    error: HexColorSchema,
  }),
  fonts: z.object({
    primary: z.string().min(1).default("Schibsted Grotesk"),
    fallback: z.string().min(1).default("system-ui, sans-serif"),
  }),
  logo: z
    .object({
      assetPath: z.string().min(1),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      position: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]).optional(),
    })
    .optional(),
  captionStyle: z.object({
    fontSize: z.number().positive().default(56),
    lineHeight: z.number().positive().default(1.18),
    textColor: HexColorSchema.default("#f7f7f5"),
    highlightColor: HexColorSchema.default("#d1fe17"),
    backgroundColor: z.string().min(1).default("#030304cc"),
    maxLines: z.number().int().positive().default(2),
    minWords: z.number().int().positive().default(2),
    maxWords: z.number().int().positive().default(4),
  }),
  safeAreas: z.object({
    reel: SafeAreaInsetsSchema.default({
      top: 270,
      bottom: 672,
      left: 65,
      right: 120,
    }),
    coverGridCrop: z.literal("3:4").default("3:4"),
    reelsRightMarginPx: z.union([z.literal(65), z.literal(120)]).default(120),
  }),
  apostropheStyle: ApostropheStyleSchema.default("typographic"),
  voice: z.string().min(1),
  forbidden: z.array(z.string()).default([]),
});
export type BrandKit = z.infer<typeof BrandKitSchema>;

export const DraftCommandStatusSchema = z.enum([
  "pending",
  "accepted",
  "rejected",
  "overridden_by_owner",
]);
export type DraftCommandStatus = z.infer<typeof DraftCommandStatusSchema>;

export const AuditLogEntrySchema = z.object({
  id: z.string().min(1),
  commandId: z.string().min(1),
  commandType: z.string().min(1),
  author: AuthorSchema,
  time: IsoTimestampSchema,
  revBefore: z.number().int().nonnegative(),
  revAfter: z.number().int().nonnegative(),
  summary: z.string().min(1),
  targetKeys: z.array(z.string()).default([]),
  isDraft: z.boolean().default(false),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const ReviewStatusSchema = z.enum(["pending", "approved", "changes_requested"]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const ReviewSchema = z.object({
  id: z.string().min(1),
  projectId: z.string().min(1),
  rev: z.number().int().nonnegative(),
  requestedBy: AuthorSchema,
  requestedAt: IsoTimestampSchema,
  summary: z.string().min(1),
  highlights: z.array(z.string()).default([]),
  touchedLayerIds: z.array(z.string()).default([]),
  status: ReviewStatusSchema.default("pending"),
  reviewerComment: z.string().optional(),
  reviewedAt: IsoTimestampSchema.optional(),
});
export type Review = z.infer<typeof ReviewSchema>;
