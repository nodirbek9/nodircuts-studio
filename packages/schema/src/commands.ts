import { z } from "zod/v4";
import {
  ApostropheStyleSchema,
  AuthorSchema,
  FormatSpecSchema,
  FpsSchema,
  HexColorSchema,
  IsoTimestampSchema,
} from "./common.js";
import {
  AssetRecordSchema,
  AuditLogEntrySchema,
  BrandKitSchema,
  CaptionSchema,
  CaptionSourceSchema,
  DraftCommandStatusSchema,
  FrameRectSchema,
  LayerSchema,
  ReviewSchema,
  SafeAreaInsetsSchema,
  SlideKindSchema,
  SlideSchema,
  TrackSchema,
} from "./project.js";

export const LayerPatchSchema = z.object({
  frame: FrameRectSchema.optional(),
  start: z.number().nonnegative().optional(),
  end: z.number().positive().optional(),
  style: z.record(z.string(), z.unknown()).optional(),
  text: z.string().optional(),
  assetPath: z.string().min(1).optional(),
  sourceAttribution: z.string().optional(),
  permissionConfirmed: z.boolean().optional(),
  locked: z.boolean().optional(),
  slideIndex: z.number().int().nonnegative().optional(),
  trackId: z.string().min(1).optional(),
});
export type LayerPatch = z.infer<typeof LayerPatchSchema>;

export const CaptionPatchSchema = z.object({
  text: z.string().min(1).optional(),
  start: z.number().nonnegative().optional(),
  end: z.number().positive().optional(),
  emphasis: z.array(z.string()).optional(),
  source: CaptionSourceSchema.optional(),
  styleOverride: z.record(z.string(), z.unknown()).optional(),
});
export type CaptionPatch = z.infer<typeof CaptionPatchSchema>;

export const TrackPatchSchema = z.object({
  muted: z.boolean().optional(),
  locked: z.boolean().optional(),
  label: z.string().optional(),
});
export type TrackPatch = z.infer<typeof TrackPatchSchema>;

export const SlidePatchSchema = z.object({
  kind: SlideKindSchema.optional(),
  title: z.string().min(1).optional(),
  body: z.string().optional(),
  notes: z.string().optional(),
  layerIds: z.array(z.string()).optional(),
});
export type SlidePatch = z.infer<typeof SlidePatchSchema>;

export const BrandKitPatchSchema = z.object({
  name: z.string().min(1).optional(),
  colors: z
    .object({
      bg: HexColorSchema.optional(),
      card: HexColorSchema.optional(),
      line: HexColorSchema.optional(),
      text: HexColorSchema.optional(),
      quiet: HexColorSchema.optional(),
      accent: HexColorSchema.optional(),
      error: HexColorSchema.optional(),
    })
    .optional(),
  fonts: z
    .object({
      primary: z.string().min(1).optional(),
      fallback: z.string().min(1).optional(),
    })
    .optional(),
  captionStyle: z
    .object({
      fontSize: z.number().positive().optional(),
      lineHeight: z.number().positive().optional(),
      textColor: HexColorSchema.optional(),
      highlightColor: HexColorSchema.optional(),
      backgroundColor: z.string().min(1).optional(),
      maxLines: z.number().int().positive().optional(),
      minWords: z.number().int().positive().optional(),
      maxWords: z.number().int().positive().optional(),
    })
    .optional(),
  safeAreas: z
    .object({
      reel: SafeAreaInsetsSchema.optional(),
      reelsRightMarginPx: z.union([z.literal(65), z.literal(120)]).optional(),
    })
    .optional(),
  apostropheStyle: ApostropheStyleSchema.optional(),
  voice: z.string().min(1).optional(),
  forbidden: z.array(z.string()).optional(),
});
export type BrandKitPatch = z.infer<typeof BrandKitPatchSchema>;

export const ProjectPatchSchema = z.object({
  title: z.string().min(1).optional(),
  format: FormatSpecSchema.optional(),
  fps: FpsSchema.optional(),
  duration: z.number().positive().optional(),
  isAvatarVideo: z.boolean().optional(),
  sourceFolder: z.string().min(1).optional(),
});
export type ProjectPatch = z.infer<typeof ProjectPatchSchema>;

const baseCommandFields = {
  id: z.string().min(1),
  author: AuthorSchema,
  time: IsoTimestampSchema,
  expectedRev: z.number().int().nonnegative(),
};

export const CommandPayloadVariants = [
  z.object({ type: z.literal("layer.add"), layer: LayerSchema }),
  z.object({ type: z.literal("layer.update"), layerId: z.string().min(1), patch: LayerPatchSchema }),
  z.object({ type: z.literal("layer.remove"), layerId: z.string().min(1) }),
  z.object({ type: z.literal("caption.set"), captions: z.array(CaptionSchema) }),
  z.object({ type: z.literal("caption.update"), captionId: z.string().min(1), patch: CaptionPatchSchema }),
  z.object({
    type: z.literal("caption.split"),
    captionId: z.string().min(1),
    atSeconds: z.number().nonnegative(),
    newCaptionId: z.string().min(1),
  }),
  z.object({
    type: z.literal("caption.merge"),
    firstCaptionId: z.string().min(1),
    secondCaptionId: z.string().min(1),
  }),
  z.object({
    type: z.literal("caption.nudge"),
    captionId: z.string().min(1),
    deltaMs: z.number(),
  }),
  z.object({ type: z.literal("track.add"), track: TrackSchema }),
  z.object({ type: z.literal("track.update"), trackId: z.string().min(1), patch: TrackPatchSchema }),
  z.object({ type: z.literal("track.remove"), trackId: z.string().min(1) }),
  z.object({ type: z.literal("slide.add"), slide: SlideSchema }),
  z.object({ type: z.literal("slide.update"), slideId: z.string().min(1), patch: SlidePatchSchema }),
  z.object({ type: z.literal("slide.remove"), slideId: z.string().min(1) }),
  z.object({ type: z.literal("slide.reorder"), slideIds: z.array(z.string().min(1)) }),
  z.object({ type: z.literal("brand.apply"), brandKitId: z.string().min(1) }),
  z.object({ type: z.literal("brand.update"), brandKitId: z.string().min(1), patch: BrandKitPatchSchema }),
  z.object({
    type: z.literal("template.apply"),
    templateId: z.string().min(1),
    format: FormatSpecSchema.optional(),
  }),
  z.object({ type: z.literal("project.update"), patch: ProjectPatchSchema }),
] as const;

export const BatchCommandInputSchema = z.discriminatedUnion("type", CommandPayloadVariants);
export type BatchCommandInput = z.infer<typeof BatchCommandInputSchema>;

export const CommandSchema = z.discriminatedUnion("type", [
  CommandPayloadVariants[0].extend(baseCommandFields),
  CommandPayloadVariants[1].extend(baseCommandFields),
  CommandPayloadVariants[2].extend(baseCommandFields),
  CommandPayloadVariants[3].extend(baseCommandFields),
  CommandPayloadVariants[4].extend(baseCommandFields),
  CommandPayloadVariants[5].extend(baseCommandFields),
  CommandPayloadVariants[6].extend(baseCommandFields),
  CommandPayloadVariants[7].extend(baseCommandFields),
  CommandPayloadVariants[8].extend(baseCommandFields),
  CommandPayloadVariants[9].extend(baseCommandFields),
  CommandPayloadVariants[10].extend(baseCommandFields),
  CommandPayloadVariants[11].extend(baseCommandFields),
  CommandPayloadVariants[12].extend(baseCommandFields),
  CommandPayloadVariants[13].extend(baseCommandFields),
  CommandPayloadVariants[14].extend(baseCommandFields),
  CommandPayloadVariants[15].extend(baseCommandFields),
  CommandPayloadVariants[16].extend(baseCommandFields),
  CommandPayloadVariants[17].extend(baseCommandFields),
  CommandPayloadVariants[18].extend(baseCommandFields),
]);
export type Command = z.infer<typeof CommandSchema>;

export const DraftCommandSchema = z.object({
  id: z.string().min(1),
  command: CommandSchema,
  status: DraftCommandStatusSchema.default("pending"),
  targetKeys: z.array(z.string()).default([]),
  createdAt: IsoTimestampSchema,
  resolvedAt: IsoTimestampSchema.optional(),
  resolvedBy: AuthorSchema.optional(),
  note: z.string().optional(),
});
export type DraftCommand = z.infer<typeof DraftCommandSchema>;

export const ProjectSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  id: z.string().min(1),
  title: z.string().min(1),
  format: FormatSpecSchema,
  fps: FpsSchema.default(30),
  duration: z.number().positive(),
  brandKitId: z.string().min(1),
  brandKitOverrides: BrandKitPatchSchema.optional(),
  templateId: z.string().min(1).optional(),
  tracks: z.array(TrackSchema).default([]),
  layers: z.array(LayerSchema).default([]),
  slides: z.array(SlideSchema).default([]),
  captions: z.array(CaptionSchema).default([]),
  assets: z.array(AssetRecordSchema).default([]),
  rev: z.number().int().nonnegative().default(0),
  approvedRev: z.number().int().nonnegative().default(0),
  draftCommands: z.array(DraftCommandSchema).default([]),
  auditLog: z.array(AuditLogEntrySchema).default([]),
  reviews: z.array(ReviewSchema).default([]),
  isAvatarVideo: z.boolean().default(false),
  isSample: z.boolean().default(false),
  sourceFolder: z.string().min(1).optional(),
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type Project = z.infer<typeof ProjectSchema>;

export function createDefaultBrandKit(
  overrides: Partial<z.input<typeof BrandKitSchema>> = {},
) {
  return BrandKitSchema.parse({
    id: "brand-default",
    name: "Nodircuts Default",
    colors: {
      bg: "#030304",
      card: "#151517",
      line: "#2b2b2e",
      text: "#f7f7f5",
      quiet: "#a6a6a2",
      accent: "#d1fe17",
      error: "#ff8f82",
    },
    fonts: {
      primary: "Schibsted Grotesk",
      fallback: "system-ui, sans-serif",
    },
    captionStyle: {
      fontSize: 56,
      lineHeight: 1.18,
      textColor: "#f7f7f5",
      highlightColor: "#d1fe17",
      backgroundColor: "#030304cc",
      maxLines: 2,
      minWords: 2,
      maxWords: 4,
    },
    safeAreas: {
      reel: { top: 270, bottom: 672, left: 65, right: 120 },
      coverGridCrop: "3:4",
      reelsRightMarginPx: 120,
    },
    apostropheStyle: "typographic",
    voice: "Aniq, xotirjam, texnik, oʻzbekcha (lotin).",
    forbidden: [],
    ...overrides,
  });
}

export function createDefaultProject(
  input: Pick<z.input<typeof ProjectSchema>, "id" | "title" | "format" | "createdAt"> &
    Partial<z.input<typeof ProjectSchema>>,
): Project {
  const { createdAt, ...rest } = input;
  return ProjectSchema.parse({
    schemaVersion: 1,
    fps: 30,
    duration: 10,
    brandKitId: "brand-default",
    tracks: [
      { id: "track-video", kind: "video", muted: false, locked: false, label: "Video" },
      { id: "track-captions", kind: "captions", muted: false, locked: false, label: "Subtitrlar" },
      { id: "track-text", kind: "text", muted: false, locked: false, label: "Matn" },
      { id: "track-audio", kind: "audio", muted: false, locked: false, label: "Ovoz" },
    ],
    layers: [],
    slides: [],
    captions: [],
    assets: [],
    rev: 0,
    approvedRev: 0,
    draftCommands: [],
    auditLog: [],
    reviews: [],
    isAvatarVideo: false,
    isSample: false,
    createdAt,
    updatedAt: input.updatedAt ?? createdAt,
    ...rest,
  });
}
