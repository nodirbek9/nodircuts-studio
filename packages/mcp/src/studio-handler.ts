import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
  applyAgentBatch,
  assertAllowedPath,
  canExportProject,
  checkDiskSpace,
  countPendingDrafts,
  createReviewRequest,
  enforceAsrDisabledGate,
  getFreeDiskMb,
  getTemplateById,
  inspectImmutableAsset,
  listTemplates,
  materializeDraftProject,
  normalizeUzbekApostrophes,
  parseScriptYaml,
  parseSrtCaptions,
  resolveNonOverwritePath,
} from "@nodircuts/core";
import type {
  AppSettings,
  AssetKind,
  BrandKit,
  Caption,
  EngineError,
  Job,
  Project,
  QualityCheckItem,
  QualityReport,
} from "@nodircuts/schema";
import {
  ApplyCommandsInputSchema,
  AppSettingsSchema,
  CheckQualityInputSchema,
  createDefaultBrandKit,
  createDefaultProject,
  CreateProjectInputSchema,
  ExportProjectInputSchema,
  FORMAT_DIMENSIONS,
  GetBrandKitInputSchema,
  GetJobInputSchema,
  GetProjectInputSchema,
  GetReviewInputSchema,
  ImportAssetInputSchema,
  ListProjectsInputSchema,
  ListTemplatesInputSchema,
  RenderFramesInputSchema,
  RequestReviewInputSchema,
  SetCaptionsInputSchema,
} from "@nodircuts/schema";
import type { z } from "zod/v4";
import type { StudioRpcHandler, StudioRpcResult } from "./socket-host.js";

// Valid 1x1 dark (#030304) PNG used only as a headless stub until M5-core plugs HyperFrames into Electron main.
const STUB_PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNgYmBgAAAAAwABwQ4A+gAAAABJRU5ErkJggg==";

export interface LocalStudioState {
  version: string;
  socketPath: string;
  settings: AppSettings;
  projects: Map<string, Project>;
  brandKits: Map<string, BrandKit>;
  jobs: Map<string, Job>;
  activeProjectId: string | null;
  connectedAgents: Set<string>;
}

export interface LocalStudioHostController {
  state: LocalStudioState;
  handler: StudioRpcHandler;
  /** Test/UI helper representing owner accepting all drafts & approving rev (NOT an MCP tool). */
  approveProjectAsOwner(projectId: string): Project;
}

function errResult(
  code: EngineError["code"],
  message: string,
  fixHint: string,
  extra?: Partial<Pick<EngineError, "currentRev" | "details">>,
): StudioRpcResult {
  return { ok: false, error: { code, message, fixHint, ...extra } };
}

function parseInput<T>(
  schema: z.ZodType<T>,
  rawParams: unknown,
  toolName: string,
): { ok: true; data: T } | { ok: false; errorResult: StudioRpcResult } {
  const parsed = schema.safeParse(rawParams ?? {});
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
      .join("; ");
    return {
      ok: false,
      errorResult: errResult(
        "VALIDATION_ERROR",
        `Invalid arguments for '${toolName}': ${detail}`,
        `Fix the input arguments to match the '${toolName}' tool schema.`,
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

function inferAssetKind(filePath: string): AssetKind {
  const ext = path.extname(filePath).toLowerCase();
  if ([".mp4", ".mov", ".webm", ".mkv"].includes(ext)) return "video";
  if ([".png", ".jpg", ".jpeg", ".webp", ".svg"].includes(ext)) return "image";
  if ([".mp3", ".wav", ".m4a", ".aac", ".ogg"].includes(ext)) return "audio";
  if (ext === ".srt") return "srt";
  return "script";
}

function buildHeadlessQualityChecks(project: Project): QualityCheckItem[] {
  const dims = FORMAT_DIMENSIONS[project.format];
  const hasCaptionOverlap = (() => {
    const sorted = [...project.captions].sort((a, b) => a.start - b.start);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.start < sorted[i - 1]!.end) return true;
    }
    return false;
  })();

  const missingAttribution = project.layers.some(
    (l) => (l.type === "image" || l.type === "video") && !l.sourceAttribution && !l.permissionConfirmed,
  );

  return [
    {
      id: "dimensions",
      label: "Dimensions",
      status: "pass",
      measured: true,
      value: `${dims.width}x${dims.height}`,
      threshold: `${dims.width}x${dims.height}`,
      message: `Format matches ${project.format}.`,
    },
    {
      id: "fps",
      label: "Frame rate",
      status: "pass",
      measured: true,
      value: project.fps,
      threshold: "24|25|30|60",
      message: `FPS set to ${project.fps}.`,
    },
    {
      id: "duration",
      label: "Duration",
      status: project.duration > 0 ? "pass" : "fail",
      measured: true,
      value: project.duration,
      message: `Duration is ${project.duration}s.`,
    },
    {
      id: "black_frames",
      label: "Black frames",
      status: "not_evaluated",
      measured: false,
      message: "Media scan runs in packages/render (M5-core).",
    },
    {
      id: "frozen_frames",
      label: "Frozen frames",
      status: "not_evaluated",
      measured: false,
      message: "Media scan runs in packages/render (M5-core).",
    },
    {
      id: "caption_overlap",
      label: "Caption overlap",
      status: hasCaptionOverlap ? "fail" : "pass",
      measured: true,
      value: hasCaptionOverlap,
      message: hasCaptionOverlap
        ? "One or more captions overlap in time."
        : "No caption timing overlap detected.",
      ...(hasCaptionOverlap
        ? { fixHint: "Adjust overlapping caption start/end times via set_captions or apply_commands." }
        : {}),
    },
    {
      id: "safe_area",
      label: "Safe area",
      status: (() => {
        if (project.format !== "reel_1080x1920") return "not_evaluated" as const;
        const dimsLocal = FORMAT_DIMENSIONS[project.format];
        const minX = 65;
        const maxX = dimsLocal.width - 120;
        const minY = 270;
        const maxY = dimsLocal.height - 672;
        const outOfBounds = project.layers.some(
          (l) =>
            (l.type === "text" || l.type === "captions") &&
            (l.frame.x < minX ||
              l.frame.y < minY ||
              l.frame.x + l.frame.width > maxX ||
              l.frame.y + l.frame.height > maxY),
        );
        return outOfBounds ? ("warn" as const) : ("pass" as const);
      })(),
      measured: project.format === "reel_1080x1920",
      value: project.format === "reel_1080x1920",
      message:
        project.format === "reel_1080x1920"
          ? "Text/caption layer bounding boxes checked against Reels safe area (65/120/270/672)."
          : "Rendered safe-area check runs in packages/render (M5-core).",
    },
    {
      id: "spelling_vs_script",
      label: "Spelling vs script",
      status: "not_evaluated",
      measured: false,
      message: "STUB(M4a): Full script diff runs with Uzbek caption engine (M4a/M5-core).",
    },
    {
      id: "missing_fonts",
      label: "Fonts",
      status: "not_evaluated",
      measured: false,
      message: "STUB(M5-core): Chromium document.fonts verification runs in packages/render (M5-core).",
    },
    {
      id: "contrast",
      label: "Contrast",
      status: "not_evaluated",
      measured: false,
      threshold: ">=4.5:1",
      message: "STUB(M5-core): Rendered contrast verification runs in packages/render (M5-core).",
    },
    {
      id: "loudness_lufs",
      label: "Audio loudness",
      status: "not_evaluated",
      measured: false,
      threshold: "-14 LUFS",
      message: "FFmpeg ebur128 loudness check runs in packages/render (M5-core).",
    },
    {
      id: "audio_clipping",
      label: "Audio clipping",
      status: "not_evaluated",
      measured: false,
      message: "FFmpeg astats clipping check runs in packages/render (M5-core).",
    },
    ...(missingAttribution
      ? [
          {
            id: "attribution_warning" as const,
            label: "Source attribution",
            status: "warn" as const,
            measured: true,
            value: true,
            message: "One or more media layers lack source attribution or permission confirmation.",
            fixHint: "Add sourceAttribution or confirm permissionConfirmed on imported media layers.",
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
          },
        ]
      : []),
  ];
}

/**
 * Create a headless/in-process Studio RPC handler backed by `@nodircuts/core`.
 * Reused by MCP contract tests and as a template for Electron Main's socket host.
 */
export function createLocalStudioHostHandler(options?: {
  socketPath?: string;
  settings?: Partial<AppSettings>;
  version?: string;
}): LocalStudioHostController {
  const defaultBrand = createDefaultBrandKit();
  const state: LocalStudioState = {
    version: options?.version ?? "0.1.0",
    socketPath: options?.socketPath ?? "~/.nodircuts-studio/studio.sock",
    settings: AppSettingsSchema.parse(options?.settings ?? {}),
    projects: new Map(),
    brandKits: new Map([[defaultBrand.id, defaultBrand]]),
    jobs: new Map(),
    activeProjectId: null,
    connectedAgents: new Set(["mcp"]),
  };

  let idCounter = 1;
  const makeId = (prefix: string) => `${prefix}-${idCounter++}-${randomUUID().slice(0, 6)}`;
  const nowIso = () => new Date().toISOString();

  const handler: StudioRpcHandler = async (method, rawParams): Promise<StudioRpcResult> => {
    switch (method) {
      case "studio_status": {
        const probeDir = state.settings.allowedFolders[0] ?? process.cwd();
        const freeDiskMb = await getFreeDiskMb(probeDir);
        const activeJobsCount = Array.from(state.jobs.values()).filter(
          (j) => j.status === "queued" || j.status === "running",
        ).length;
        const lowDisk = freeDiskMb !== null && freeDiskMb < state.settings.minFreeDiskMb;
        return {
          ok: true,
          result: {
            running: true,
            version: state.version,
            socketPath: state.socketPath,
            activeProjectId: state.activeProjectId,
            connectedAgents: Array.from(state.connectedAgents),
            allowedFoldersCount: state.settings.allowedFolders.length,
            freeDiskMb,
            activeJobsCount,
            readiness: lowDisk ? "low_disk" : activeJobsCount > 0 ? "busy" : "ready",
            message: lowDisk
              ? "Nodircuts Studio is running, but disk space is low."
              : "Nodircuts Studio is running and ready.",
          },
        };
      }

      case "list_projects": {
        const parsed = parseInput(ListProjectsInputSchema, rawParams, "list_projects");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        let list = Array.from(state.projects.values());
        if (input.format) {
          list = list.filter((p) => p.format === input.format);
        }
        list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        const total = list.length;
        if (input.limit) list = list.slice(0, input.limit);
        const hint =
          state.settings.allowedFolders.length === 0 && total === 0
            ? "No allowed folders configured. Add a project folder in Sozlamalar first."
            : undefined;
        return {
          ok: true,
          result: {
            projects: list.map((p) => ({
              id: p.id,
              title: p.title,
              format: p.format,
              duration: p.duration,
              rev: p.rev,
              approvedRev: p.approvedRev,
              pendingDraftCount: countPendingDrafts(p),
              templateId: p.templateId,
              isSample: p.isSample,
              updatedAt: p.updatedAt,
            })),
            total,
            ...(hint ? { hint } : {}),
          },
        };
      }

      case "create_project": {
        const parsed = parseInput(CreateProjectInputSchema, rawParams, "create_project");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        if (input.templateId && !getTemplateById(input.templateId)) {
          return errResult(
            "NOT_FOUND",
            `Template '${input.templateId}' was not found.`,
            "Call list_templates to inspect valid v1 template IDs.",
          );
        }
        if (input.brandKitId && !state.brandKits.has(input.brandKitId)) {
          return errResult(
            "NOT_FOUND",
            `BrandKit '${input.brandKitId}' was not found.`,
            "Call get_brand_kit to inspect available brand kit IDs.",
          );
        }
        if (input.targetFolder) {
          const check = await assertAllowedPath(input.targetFolder, state.settings.allowedFolders);
          if (!check.ok) return check;
        }
        let duration = input.duration ?? 10;
        let isSample = false;
        if (input.scriptPath) {
          const check = await assertAllowedPath(input.scriptPath, state.settings.allowedFolders);
          if (!check.ok) return check;
          try {
            const rawYaml = await fs.readFile(check.realPath, "utf8");
            const script = parseScriptYaml(rawYaml);
            if (script.durationSeconds) duration = script.durationSeconds;
            isSample = script.isSample;
          } catch (err) {
            return errResult(
              "VALIDATION_ERROR",
              `Failed to read script YAML: ${err instanceof Error ? err.message : String(err)}`,
              "Provide a valid script.yaml file matching the Nodircuts schema.",
            );
          }
        }

        const project = createDefaultProject({
          id: makeId("proj"),
          title: input.title,
          format: input.format,
          duration,
          brandKitId: input.brandKitId ?? state.settings.defaultBrandKitId,
          templateId: input.templateId,
          sourceFolder: input.targetFolder,
          isSample,
          createdAt: nowIso(),
        });
        state.projects.set(project.id, project);
        state.activeProjectId = project.id;
        return {
          ok: true,
          result: {
            project,
            ...(input.targetFolder ? { projectFolder: input.targetFolder } : {}),
          },
        };
      }

      case "get_project": {
        const parsed = parseInput(GetProjectInputSchema, rawParams, "get_project");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const project = state.projects.get(input.projectId);
        if (!project) {
          return errResult(
            "NOT_FOUND",
            `Project '${input.projectId}' was not found.`,
            "Call list_projects to inspect valid project IDs.",
          );
        }
        return {
          ok: true,
          result: {
            project,
            ...(input.includeDraft ? { effectiveProject: materializeDraftProject(project) } : {}),
            pendingDraftCount: countPendingDrafts(project),
          },
        };
      }

      case "list_templates": {
        const parsed = parseInput(ListTemplatesInputSchema, rawParams, "list_templates");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        return {
          ok: true,
          result: {
            templates: listTemplates(input.format),
          },
        };
      }

      case "get_brand_kit": {
        const parsed = parseInput(GetBrandKitInputSchema, rawParams, "get_brand_kit");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        let kitId = input.brandKitId ?? state.settings.defaultBrandKitId;
        if (input.projectId) {
          const project = state.projects.get(input.projectId);
          if (!project) {
            return errResult(
              "NOT_FOUND",
              `Project '${input.projectId}' was not found.`,
              "Call list_projects to inspect valid project IDs.",
            );
          }
          kitId = project.brandKitId;
        }
        const kit = state.brandKits.get(kitId);
        if (!kit && input.brandKitId) {
          return errResult(
            "NOT_FOUND",
            `BrandKit '${input.brandKitId}' was not found.`,
            "Call get_brand_kit without brandKitId to retrieve the active default BrandKit.",
          );
        }
        return {
          ok: true,
          result: { brandKit: kit ?? defaultBrand },
        };
      }

      case "import_asset": {
        const parsed = parseInput(ImportAssetInputSchema, rawParams, "import_asset");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const project = state.projects.get(input.projectId);
        if (!project) {
          return errResult(
            "NOT_FOUND",
            `Project '${input.projectId}' was not found.`,
            "Call list_projects to inspect valid project IDs.",
          );
        }
        const inspected = await inspectImmutableAsset(input.path, state.settings.allowedFolders);
        if (!inspected.ok) return inspected;

        const kind = input.kind ?? inferAssetKind(inspected.realPath);
        const assetId = makeId("asset");
        const nextProject: Project = {
          ...project,
          assets: [
            ...project.assets,
            {
              id: assetId,
              kind,
              path: inspected.realPath,
              sha256: inspected.sha256,
              ...(input.sourceAttribution ? { sourceAttribution: input.sourceAttribution } : {}),
              ...(input.permissionConfirmed !== undefined
                ? { permissionConfirmed: input.permissionConfirmed }
                : {}),
              importedAt: nowIso(),
            },
          ],
          rev: project.rev + 1,
          updatedAt: nowIso(),
        };
        state.projects.set(project.id, nextProject);

        const warning =
          !input.sourceAttribution && !input.permissionConfirmed && (kind === "image" || kind === "video" || kind === "audio")
            ? "No source attribution or permission noted for this media asset."
            : undefined;

        return {
          ok: true,
          result: {
            assetId,
            kind,
            path: inspected.realPath,
            sha256: inspected.sha256,
            rev: nextProject.rev,
            ...(warning ? { warning } : {}),
          },
        };
      }

      case "apply_commands": {
        const parsed = parseInput(ApplyCommandsInputSchema, rawParams, "apply_commands");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const project = state.projects.get(input.projectId);
        if (!project) {
          return errResult(
            "NOT_FOUND",
            `Project '${input.projectId}' was not found.`,
            "Call list_projects to inspect valid project IDs.",
          );
        }
        const res = applyAgentBatch(project, {
          author: input.author,
          expected_rev: input.expected_rev,
          dry_run: input.dry_run,
          batch: input.batch,
          now: nowIso(),
          makeId,
        });
        if (!res.ok) return res;

        if (!res.dryRun) {
          state.projects.set(project.id, res.project);
        }

        return {
          ok: true,
          result: {
            rev: res.rev,
            approvedRev: res.approvedRev,
            dryRun: res.dryRun,
            appliedCount: res.appliedCount,
            rejectedCount: res.rejectedCount,
            appliedIds: res.appliedIds,
            rejected: res.rejected,
            pendingDraftCount: res.pendingDraftCount,
            previewDiff: res.previewDiff,
          },
        };
      }

      case "set_captions": {
        const parsed = parseInput(SetCaptionsInputSchema, rawParams, "set_captions");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const project = state.projects.get(input.projectId);
        if (!project) {
          return errResult(
            "NOT_FOUND",
            `Project '${input.projectId}' was not found.`,
            "Call list_projects to inspect valid project IDs.",
          );
        }
        if (input.timingMode === "paid_asr") {
          const gate = enforceAsrDisabledGate(state.settings, project.duration);
          if (!gate.ok) return gate;
        }

        const brandKit = state.brandKits.get(project.brandKitId) ?? defaultBrand;
        let captions: Caption[] = input.captions
          ? input.captions.map((c) => ({
              ...c,
              text: normalizeUzbekApostrophes(c.text, brandKit.apostropheStyle),
              emphasis: c.emphasis.map((e) =>
                normalizeUzbekApostrophes(e, brandKit.apostropheStyle),
              ),
            }))
          : [];
        let timingModeUsed: "srt" | "pause" | "tap_sync" | "manual" | "paid_asr" =
          input.timingMode ?? "manual";
        const warnings: string[] = [];

        if (input.srtPath) {
          const check = await assertAllowedPath(input.srtPath, state.settings.allowedFolders);
          if (!check.ok) return check;
          const srtContent = await fs.readFile(check.realPath, "utf8");
          captions = parseSrtCaptions(srtContent, brandKit.apostropheStyle);
          timingModeUsed = "srt";
        } else if (!input.captions && input.scriptText) {
          warnings.push("STUB(M4a): pause-based alignment arrives in M4a; pass captions or srtPath.");
          timingModeUsed = input.timingMode ?? "pause";
        }

        const batchRes = applyAgentBatch(project, {
          author: input.author,
          expected_rev: input.expected_rev,
          dry_run: false,
          batch: [{ type: "caption.set", captions }],
          now: nowIso(),
          makeId,
        });
        if (!batchRes.ok) return batchRes;

        state.projects.set(project.id, batchRes.project);
        return {
          ok: true,
          result: {
            rev: batchRes.rev,
            approvedRev: batchRes.approvedRev,
            captionCount: captions.length,
            timingModeUsed,
            pendingDraftCount: batchRes.pendingDraftCount,
            warnings,
          },
        };
      }

      case "render_frames": {
        const parsed = parseInput(RenderFramesInputSchema, rawParams, "render_frames");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const project = state.projects.get(input.projectId);
        if (!project) {
          return errResult(
            "NOT_FOUND",
            `Project '${input.projectId}' was not found.`,
            "Call list_projects to inspect valid project IDs.",
          );
        }
        const effective = input.includeDraft ? materializeDraftProject(project) : project;
        const dims = FORMAT_DIMENSIONS[effective.format];
        const targets: Array<{ label: string; timestamp?: number; slideIndex?: number }> = [];

        for (const ts of input.timestamps ?? []) {
          targets.push({ label: `t=${ts.toFixed(2)}s`, timestamp: ts });
        }
        for (const si of input.slideIndices ?? []) {
          targets.push({ label: `slide=${si}`, slideIndex: si });
        }
        if (targets.length === 0) {
          targets.push({ label: "t=0.00s", timestamp: 0 });
        }

        const frames = targets.slice(0, 6).map((t) => ({
          label: t.label,
          ...(t.timestamp !== undefined ? { timestamp: t.timestamp } : {}),
          ...(t.slideIndex !== undefined ? { slideIndex: t.slideIndex } : {}),
          mimeType: "image/png" as const,
          dataBase64: STUB_PNG_1X1_BASE64,
          width: dims.width,
          height: dims.height,
          stub: true,
        }));

        return {
          ok: true,
          result: {
            projectId: project.id,
            rev: project.rev,
            status: "completed",
            frames,
          },
        };
      }

      case "check_quality": {
        const parsed = parseInput(CheckQualityInputSchema, rawParams, "check_quality");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const project = state.projects.get(input.projectId);
        if (!project) {
          return errResult(
            "NOT_FOUND",
            `Project '${input.projectId}' was not found.`,
            "Call list_projects to inspect valid project IDs.",
          );
        }
        if (input.mediaPath) {
          const check = await assertAllowedPath(input.mediaPath, state.settings.allowedFolders);
          if (!check.ok) return check;
        }
        const effective = input.includeDraft ? materializeDraftProject(project) : project;
        const checks = buildHeadlessQualityChecks(effective);
        const hasFail = checks.some((c) => c.status === "fail");
        const hasWarn = checks.some((c) => c.status === "warn");
        const report: QualityReport = {
          projectId: project.id,
          rev: project.rev,
          checkedAt: nowIso(),
          overallStatus: hasFail ? "fail" : hasWarn ? "warn" : "pass",
          checks,
          warnings: checks.filter((c) => c.status === "warn").map((c) => c.message),
        };
        return {
          ok: true,
          result: {
            status: "completed",
            report,
          },
        };
      }

      case "request_review": {
        const parsed = parseInput(RequestReviewInputSchema, rawParams, "request_review");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const project = state.projects.get(input.projectId);
        if (!project) {
          return errResult(
            "NOT_FOUND",
            `Project '${input.projectId}' was not found.`,
            "Call list_projects to inspect valid project IDs.",
          );
        }
        const pendingDrafts = project.draftCommands.filter((d) => d.status === "pending");
        const lastAuthor = pendingDrafts[pendingDrafts.length - 1]?.command.author ?? "claude";
        const res = createReviewRequest(project, {
          reviewId: makeId("review"),
          requestedBy: lastAuthor,
          now: nowIso(),
          summary: input.summary,
          highlights: input.highlights,
          touchedLayerIds: input.touchedLayerIds,
        });
        if (!res.ok) return res;
        state.projects.set(project.id, res.state);
        return {
          ok: true,
          result: { review: res.review },
        };
      }

      case "get_review": {
        const parsed = parseInput(GetReviewInputSchema, rawParams, "get_review");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const project = state.projects.get(input.projectId);
        if (!project) {
          return errResult(
            "NOT_FOUND",
            `Project '${input.projectId}' was not found.`,
            "Call list_projects to inspect valid project IDs.",
          );
        }
        if (input.reviewId) {
          const found = project.reviews.find((r) => r.id === input.reviewId);
          if (!found) {
            return errResult(
              "NOT_FOUND",
              `Review '${input.reviewId}' was not found on project '${project.id}'.`,
              "Call get_review without reviewId to inspect existing reviews.",
            );
          }
          return {
            ok: true,
            result: {
              review: found,
              reviews: project.reviews,
              currentRev: project.rev,
              approvedRev: project.approvedRev,
            },
          };
        }
        const review = project.reviews[project.reviews.length - 1] ?? null;
        return {
          ok: true,
          result: {
            review,
            reviews: project.reviews,
            currentRev: project.rev,
            approvedRev: project.approvedRev,
          },
        };
      }

      case "export_project": {
        const parsed = parseInput(ExportProjectInputSchema, rawParams, "export_project");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const project = state.projects.get(input.projectId);
        if (!project) {
          return errResult(
            "NOT_FOUND",
            `Project '${input.projectId}' was not found.`,
            "Call list_projects to inspect valid project IDs.",
          );
        }

        const gate = canExportProject(project);
        if (!gate.ok) return gate;

        let outputDir = state.settings.allowedFolders[0] ?? process.cwd();
        if (input.outputFolder) {
          const check = await assertAllowedPath(input.outputFolder, state.settings.allowedFolders);
          if (!check.ok) return check;
          outputDir = check.realPath;
        }

        const diskCheck = await checkDiskSpace(outputDir, state.settings.minFreeDiskMb);
        if (!diskCheck.ok) return diskCheck;

        const fileName = input.fileName ?? `${project.id}.mp4`;
        const outputPathPreview = await resolveNonOverwritePath(path.join(outputDir, path.basename(fileName)));

        const jobId = makeId("job");
        const job: Job = {
          id: jobId,
          kind: "export",
          projectId: project.id,
          status: "queued",
          progress: 0,
          createdAt: nowIso(),
          outputPath: outputPathPreview,
          metadata: {
            rev: project.rev,
            format: input.formatOverride ?? project.format,
            stub: true,
            note: "STUB(M5-core): export job queued; HyperFrames/FFmpeg render worker plugs in during M5-core.",
          },
        };
        state.jobs.set(jobId, job);

        return {
          ok: true,
          result: {
            jobId,
            status: "queued",
            projectId: project.id,
            rev: project.rev,
            outputPathPreview,
          },
        };
      }

      case "get_job": {
        const parsed = parseInput(GetJobInputSchema, rawParams, "get_job");
        if (!parsed.ok) return parsed.errorResult;
        const input = parsed.data;
        const job = state.jobs.get(input.jobId);
        if (!job) {
          return errResult(
            "NOT_FOUND",
            `Job '${input.jobId}' was not found.`,
            "Verify the jobId returned by export_project, render_frames, or check_quality.",
          );
        }
        return {
          ok: true,
          result: { job },
        };
      }

      default:
        return errResult(
          "INVALID_COMMAND",
          `Unknown RPC method '${method}'.`,
          "Use one of the 15 supported Nodircuts Studio MCP tools.",
        );
    }
  };

  return {
    state,
    handler,
    approveProjectAsOwner(projectId: string): Project {
      const project = state.projects.get(projectId);
      if (!project) {
        throw new Error(`Project '${projectId}' not found`);
      }
      const materialized = materializeDraftProject(project);
      const approved: Project = {
        ...materialized,
        rev: project.rev + 1,
        approvedRev: project.rev + 1,
        draftCommands: project.draftCommands.map((d) =>
          d.status === "pending"
            ? { ...d, status: "accepted", resolvedAt: nowIso(), resolvedBy: "owner" }
            : d,
        ),
        reviews: project.reviews.map((r) =>
          r.status === "pending" ? { ...r, status: "approved", reviewedAt: nowIso() } : r,
        ),
        updatedAt: nowIso(),
      };
      state.projects.set(projectId, approved);
      return approved;
    },
  };
}
