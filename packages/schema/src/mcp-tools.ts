import { z } from "zod/v4";
import { AuthorSchema, FormatSpecSchema, IsoTimestampSchema } from "./common.js";
import { BatchCommandInputSchema, ProjectSchema } from "./commands.js";
import {
  AssetKindSchema,
  BrandKitSchema,
  CaptionSchema,
  ReviewSchema,
} from "./project.js";
import { JobSchema, QualityReportSchema, TemplateSpecSchema } from "./quality-job.js";

export const MCP_TOOL_NAMES = [
  "studio_status",
  "list_projects",
  "create_project",
  "get_project",
  "list_templates",
  "get_brand_kit",
  "import_asset",
  "apply_commands",
  "set_captions",
  "render_frames",
  "check_quality",
  "request_review",
  "get_review",
  "export_project",
  "get_job",
] as const;
export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

// 1. studio_status
export const StudioStatusInputSchema = z.object({});
export const StudioStatusOutputSchema = z.object({
  running: z.boolean(),
  version: z.string(),
  socketPath: z.string(),
  activeProjectId: z.string().nullable(),
  connectedAgents: z.array(z.string()),
  allowedFoldersCount: z.number().int().nonnegative(),
  freeDiskMb: z.number().nonnegative().nullable(),
  activeJobsCount: z.number().int().nonnegative(),
  readiness: z.enum(["ready", "busy", "closed", "low_disk"]),
  message: z.string(),
});

// 2. list_projects
export const ListProjectsInputSchema = z.object({
  limit: z.number().int().positive().max(100).optional(),
  format: FormatSpecSchema.optional(),
});
export const ProjectSummarySchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  format: FormatSpecSchema,
  duration: z.number().positive(),
  rev: z.number().int().nonnegative(),
  approvedRev: z.number().int().nonnegative(),
  pendingDraftCount: z.number().int().nonnegative(),
  templateId: z.string().optional(),
  isSample: z.boolean(),
  updatedAt: IsoTimestampSchema,
});
export const ListProjectsOutputSchema = z.object({
  projects: z.array(ProjectSummarySchema),
  total: z.number().int().nonnegative(),
  hint: z.string().optional(),
});

// 3. create_project
export const CreateProjectInputSchema = z.object({
  title: z.string().min(1),
  format: FormatSpecSchema,
  templateId: z.string().min(1).optional(),
  brandKitId: z.string().min(1).optional(),
  targetFolder: z.string().min(1).optional(),
  scriptPath: z.string().min(1).optional(),
  duration: z.number().positive().optional(),
});
export const CreateProjectOutputSchema = z.object({
  project: ProjectSchema,
  projectFolder: z.string().optional(),
});

// 4. get_project
export const GetProjectInputSchema = z.object({
  projectId: z.string().min(1),
  includeDraft: z.boolean().default(true),
});
export const GetProjectOutputSchema = z.object({
  project: ProjectSchema,
  effectiveProject: ProjectSchema.optional(),
  pendingDraftCount: z.number().int().nonnegative(),
});

// 5. list_templates
export const ListTemplatesInputSchema = z.object({
  format: FormatSpecSchema.optional(),
});
export const ListTemplatesOutputSchema = z.object({
  templates: z.array(TemplateSpecSchema),
});

// 6. get_brand_kit
export const GetBrandKitInputSchema = z.object({
  brandKitId: z.string().min(1).optional(),
  projectId: z.string().min(1).optional(),
});
export const GetBrandKitOutputSchema = z.object({
  brandKit: BrandKitSchema,
});

// 7. import_asset
export const ImportAssetInputSchema = z.object({
  projectId: z.string().min(1),
  path: z.string().min(1),
  kind: AssetKindSchema.optional(),
  sourceAttribution: z.string().optional(),
  permissionConfirmed: z.boolean().optional(),
});
export const ImportAssetOutputSchema = z.object({
  assetId: z.string().min(1),
  kind: AssetKindSchema,
  path: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  rev: z.number().int().nonnegative(),
  warning: z.string().optional(),
});

// 8. apply_commands
export const ApplyCommandsInputSchema = z.object({
  projectId: z.string().min(1),
  author: AuthorSchema.default("claude"),
  expected_rev: z.number().int().nonnegative(),
  dry_run: z.boolean().default(false),
  batch: z.array(BatchCommandInputSchema).min(1),
});
export const ApplyCommandsOutputSchema = z.object({
  rev: z.number().int().nonnegative(),
  approvedRev: z.number().int().nonnegative(),
  dryRun: z.boolean(),
  appliedCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative(),
  appliedIds: z.array(z.string()),
  rejected: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      type: z.string(),
      code: z.string(),
      message: z.string(),
      fixHint: z.string(),
    }),
  ),
  pendingDraftCount: z.number().int().nonnegative(),
  previewDiff: z.array(z.string()),
});

// 9. set_captions
export const SetCaptionsInputSchema = z.object({
  projectId: z.string().min(1),
  author: AuthorSchema.default("claude"),
  expected_rev: z.number().int().nonnegative(),
  scriptText: z.string().optional(),
  srtPath: z.string().min(1).optional(),
  captions: z.array(CaptionSchema).optional(),
  timingMode: z.enum(["srt", "pause", "tap_sync", "manual", "paid_asr"]).optional(),
});
export const SetCaptionsOutputSchema = z.object({
  rev: z.number().int().nonnegative(),
  approvedRev: z.number().int().nonnegative(),
  captionCount: z.number().int().nonnegative(),
  timingModeUsed: z.enum(["srt", "pause", "tap_sync", "manual", "paid_asr"]),
  pendingDraftCount: z.number().int().nonnegative(),
  warnings: z.array(z.string()).default([]),
});

// 10. render_frames (cap <= 6 total frames)
export const RenderFramesInputSchema = z
  .object({
    projectId: z.string().min(1),
    timestamps: z.array(z.number().nonnegative()).max(6).optional(),
    slideIndices: z.array(z.number().int().nonnegative()).max(6).optional(),
    includeDraft: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    const total = (val.timestamps?.length ?? 0) + (val.slideIndices?.length ?? 0);
    if (total > 6) {
      ctx.addIssue({
        code: "custom",
        message: `render_frames allows at most 6 images per call (requested ${total})`,
        path: ["timestamps"],
      });
    }
  });
export const RenderedFrameItemSchema = z.object({
  label: z.string().min(1),
  timestamp: z.number().nonnegative().optional(),
  slideIndex: z.number().int().nonnegative().optional(),
  mimeType: z.enum(["image/png", "image/jpeg"]),
  dataBase64: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  stub: z.boolean().default(false),
});
export const RenderFramesOutputSchema = z.object({
  projectId: z.string().min(1),
  rev: z.number().int().nonnegative(),
  frames: z.array(RenderedFrameItemSchema).max(6).optional(),
  jobId: z.string().min(1).optional(),
  status: z.enum(["completed", "queued"]),
});

// 11. check_quality
export const CheckQualityInputSchema = z.object({
  projectId: z.string().min(1),
  includeDraft: z.boolean().default(true),
  mediaPath: z.string().min(1).optional(),
});
export const CheckQualityOutputSchema = z.object({
  report: QualityReportSchema.optional(),
  jobId: z.string().min(1).optional(),
  status: z.enum(["completed", "queued"]),
});

// 12. request_review
export const RequestReviewInputSchema = z.object({
  projectId: z.string().min(1),
  summary: z.string().min(1),
  highlights: z.array(z.string()).default([]),
  touchedLayerIds: z.array(z.string()).default([]),
});
export const RequestReviewOutputSchema = z.object({
  review: ReviewSchema,
});

// 13. get_review
export const GetReviewInputSchema = z.object({
  projectId: z.string().min(1),
  reviewId: z.string().min(1).optional(),
});
export const GetReviewOutputSchema = z.object({
  review: ReviewSchema.nullable(),
  reviews: z.array(ReviewSchema),
  currentRev: z.number().int().nonnegative().optional(),
  approvedRev: z.number().int().nonnegative().optional(),
});

// 14. export_project
export const ExportProjectInputSchema = z.object({
  projectId: z.string().min(1),
  outputFolder: z.string().min(1).optional(),
  formatOverride: FormatSpecSchema.optional(),
  fileName: z.string().min(1).optional(),
});
export const ExportProjectOutputSchema = z.object({
  jobId: z.string().min(1),
  status: z.enum(["queued", "running"]),
  projectId: z.string().min(1),
  rev: z.number().int().nonnegative(),
  outputPathPreview: z.string().optional(),
});

// 15. get_job
export const GetJobInputSchema = z.object({
  jobId: z.string().min(1),
});
export const GetJobOutputSchema = z.object({
  job: JobSchema,
});

export type StudioStatusInput = z.infer<typeof StudioStatusInputSchema>;
export type StudioStatusOutput = z.infer<typeof StudioStatusOutputSchema>;
export type ListProjectsInput = z.infer<typeof ListProjectsInputSchema>;
export type ListProjectsOutput = z.infer<typeof ListProjectsOutputSchema>;
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;
export type CreateProjectOutput = z.infer<typeof CreateProjectOutputSchema>;
export type GetProjectInput = z.infer<typeof GetProjectInputSchema>;
export type GetProjectOutput = z.infer<typeof GetProjectOutputSchema>;
export type ListTemplatesInput = z.infer<typeof ListTemplatesInputSchema>;
export type ListTemplatesOutput = z.infer<typeof ListTemplatesOutputSchema>;
export type GetBrandKitInput = z.infer<typeof GetBrandKitInputSchema>;
export type GetBrandKitOutput = z.infer<typeof GetBrandKitOutputSchema>;
export type ImportAssetInput = z.infer<typeof ImportAssetInputSchema>;
export type ImportAssetOutput = z.infer<typeof ImportAssetOutputSchema>;
export type ApplyCommandsInput = z.infer<typeof ApplyCommandsInputSchema>;
export type ApplyCommandsOutput = z.infer<typeof ApplyCommandsOutputSchema>;
export type SetCaptionsInput = z.infer<typeof SetCaptionsInputSchema>;
export type SetCaptionsOutput = z.infer<typeof SetCaptionsOutputSchema>;
export type RenderFramesInput = z.infer<typeof RenderFramesInputSchema>;
export type RenderFramesOutput = z.infer<typeof RenderFramesOutputSchema>;
export type CheckQualityInput = z.infer<typeof CheckQualityInputSchema>;
export type CheckQualityOutput = z.infer<typeof CheckQualityOutputSchema>;
export type RequestReviewInput = z.infer<typeof RequestReviewInputSchema>;
export type RequestReviewOutput = z.infer<typeof RequestReviewOutputSchema>;
export type GetReviewInput = z.infer<typeof GetReviewInputSchema>;
export type GetReviewOutput = z.infer<typeof GetReviewOutputSchema>;
export type ExportProjectInput = z.infer<typeof ExportProjectInputSchema>;
export type ExportProjectOutput = z.infer<typeof ExportProjectOutputSchema>;
export type GetJobInput = z.infer<typeof GetJobInputSchema>;
export type GetJobOutput = z.infer<typeof GetJobOutputSchema>;
