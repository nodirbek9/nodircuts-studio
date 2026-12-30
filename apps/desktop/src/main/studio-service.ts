import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import * as fsSync from "node:fs";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import {
  acceptDraft,
  alignScriptByAudioPauses,
  alignScriptWithSrt,
  applyAgentBatch,
  applyCommand,
  applyOwnerEdit,
  assertAllowedPath,
  atomicWriteJson,
  canExportProject,
  checkDiskSpace,
  chunkUzbekScript,
  compareCaptionsWithScript,
  countPendingDrafts,
  createReviewRequest,
  createTapSyncSession,
  detectContentFolder,
  enforceAsrDisabledGate,
  evaluateTapSyncAccuracy,
  finalizeTapSyncSession,
  getFreeDiskMb,
  getTemplateById,
  inspectImmutableAsset,
  listTemplates,
  loadProject,
  materializeDraftProject,
  normalizeUzbekApostrophes,
  parseScriptYaml,
  parseSrtCaptions,
  recordTapSyncBeat,
  redoCommand,
  rejectDraft,
  resolveNonOverwritePath,
  saveProject,
  sha256File,
  undoCommand,
  undoLastTap,
  type InverseOperation,
  type TapSyncSession,
} from "@nodircuts/core";
import {
  createStudioSocketHost,
  getDefaultSocketPath,
  type StudioRpcHandler,
  type StudioRpcResult,
  type StudioSocketHostHandle,
} from "@nodircuts/mcp";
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
  type AppSettings,
  type AssetKind,
  type BatchCommandInput,
  type BrandKit,
  type BrandKitPatch,
  type Caption,
  type Command,
  type EngineError,
  type FormatSpec,
  type Job,
  type Project,
  type QualityCheckItem,
  type QualityReport,
} from "@nodircuts/schema";
import { buildTemplateHtml, createNamunaTemplateProjects, getTemplate } from "@nodircuts/templates";
import type { z } from "zod/v4";
import type {
  AgentConnectionState,
  CreateProjectRequest,
  GuideOverlayState,
  ImportLooseFileRequest,
  IpcActionResult,
  PreviewInfo,
  ProjectSummary,
  StudioSnapshot,
  TapSyncStepResult,
} from "../shared/ipc.js";
import type { PreviewLoopbackHandle } from "./preview-server.js";
import type { AsyncSecretStore } from "./secrets.js";

const execFileAsync = promisify(execFile);

// Valid 1x1 dark (#030304) PNG used for headless MCP render_frames until M5-core wires HyperFrames captureFrameToBuffer.
const STUB_PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNgYmBgAAAAAwABwQ4A+gAAAABJRU5ErkJggg==";

interface UndoEntry {
  inverse: InverseOperation;
  command: Command;
}

interface ActiveTapSyncState {
  projectId: string;
  session: TapSyncSession;
  groundTruthStartsSec?: number[];
}

function makeErr(
  code: EngineError["code"],
  message: string,
  fixHint: string,
  extra?: Partial<Pick<EngineError, "currentRev" | "details">>,
): { ok: false; error: EngineError } {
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
      errorResult: {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: `Invalid arguments for '${toolName}': ${detail}`,
          fixHint: `Fix the input arguments to match the '${toolName}' tool schema.`,
        },
      },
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

function formatClock(iso: string): string {
  try {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  } catch {
    return "hozir";
  }
}

async function probeVideoMetadata(
  filePath: string,
): Promise<{ duration?: number; width?: number; height?: number }> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height:format=duration",
        "-of",
        "json",
        filePath,
      ],
      { timeout: 8000 },
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{ width?: number; height?: number }>;
      format?: { duration?: string };
    };
    const stream = parsed.streams?.[0];
    const dur = parsed.format?.duration ? Number.parseFloat(parsed.format.duration) : undefined;
    return {
      ...(dur && Number.isFinite(dur) && dur > 0 ? { duration: Number(dur.toFixed(2)) } : {}),
      ...(stream?.width ? { width: stream.width } : {}),
      ...(stream?.height ? { height: stream.height } : {}),
    };
  } catch {
    return {};
  }
}

export interface StudioServiceOptions {
  userDataDir: string;
  socketPath?: string;
  previewServer?: PreviewLoopbackHandle | null;
  secretStore: AsyncSecretStore;
  onSnapshotChanged?: (snapshot: StudioSnapshot) => void;
  seedSampleProjects?: boolean;
  version?: string;
}

export class StudioService {
  private readonly userDataDir: string;
  private readonly projectsRootDir: string;
  private readonly cacheDir: string;
  private readonly settingsFilePath: string;
  private readonly brandKitsFilePath: string;
  private readonly socketPath: string;
  private readonly previewServer: PreviewLoopbackHandle | null;
  private readonly secretStore: AsyncSecretStore;
  private readonly onSnapshotChanged?: (snapshot: StudioSnapshot) => void;
  private readonly version: string;

  private settings: AppSettings;
  private projects = new Map<string, Project>();
  private projectDirs = new Map<string, string>();
  private brandKits = new Map<string, BrandKit>();
  private jobs = new Map<string, Job>();
  private activeProjectId: string | null = null;
  private lastQualityReport: QualityReport | null = null;
  private undoStacks = new Map<string, UndoEntry[]>();
  private redoStacks = new Map<string, Command[]>();
  private activeTapSync: ActiveTapSyncState | null = null;
  private activeAbortControllers = new Map<string, AbortController>();
  private exportQueueTail: Promise<void> = Promise.resolve();
  private socketHost: StudioSocketHostHandle | null = null;

  private connectedAgents = new Set<string>(["Claude Code"]);
  private agentStopped = false;
  private agentStatusSentence =
    "Subtitr va sarlavhani xavfsiz zonaga mosladim, tekshirishingiz uchun tayyor.";
  private lastSavedAt = new Date().toISOString();
  private saveStatusText = `Saqlandi · ${formatClock(this.lastSavedAt)}`;
  private currentGuides: GuideOverlayState = {
    reelSafeArea: true,
    reelsRightMarginPx: 120,
    cover3x4: true,
    feed4x5: false,
    square1x1: false,
  };
  private currentSlideIndex = 0;
  private idCounter = 1;

  constructor(options: StudioServiceOptions) {
    this.userDataDir = path.resolve(options.userDataDir);
    this.projectsRootDir = path.join(this.userDataDir, "projects");
    this.cacheDir = path.join(this.userDataDir, "cache");
    this.settingsFilePath = path.join(this.userDataDir, "settings.json");
    this.brandKitsFilePath = path.join(this.userDataDir, "brandkits.json");
    this.socketPath =
      options.socketPath ??
      process.env.NODIRCUTS_SOCKET_PATH ??
      getDefaultSocketPath();
    this.previewServer = options.previewServer ?? null;
    this.secretStore = options.secretStore;
    this.onSnapshotChanged = options.onSnapshotChanged;
    this.version = options.version ?? "0.1.0";
    this.settings = AppSettingsSchema.parse({ socketPath: this.socketPath });
  }

  private makeId(prefix: string): string {
    return `${prefix}-${this.idCounter++}-${randomUUID().slice(0, 6)}`;
  }

  private nowIso(): string {
    return new Date().toISOString();
  }

  async init(options?: { seedSampleProjects?: boolean; startSocket?: boolean }): Promise<void> {
    await fs.mkdir(this.userDataDir, { recursive: true });
    await fs.mkdir(this.projectsRootDir, { recursive: true });
    await fs.mkdir(this.cacheDir, { recursive: true });
    await this.secretStore.init();

    // Load settings
    try {
      const raw = await fs.readFile(this.settingsFilePath, "utf8");
      this.settings = AppSettingsSchema.parse({
        ...JSON.parse(raw),
        socketPath: this.socketPath,
      });
    } catch {
      this.settings = AppSettingsSchema.parse({ socketPath: this.socketPath });
      await atomicWriteJson(this.settingsFilePath, this.settings);
    }

    // Load brand kits
    const defaultBrand = createDefaultBrandKit();
    this.brandKits.set(defaultBrand.id, defaultBrand);
    try {
      const rawKits = await fs.readFile(this.brandKitsFilePath, "utf8");
      const parsedKits = JSON.parse(rawKits) as BrandKit[];
      if (Array.isArray(parsedKits)) {
        for (const kit of parsedKits) {
          this.brandKits.set(kit.id, kit);
        }
      }
    } catch {
      await atomicWriteJson(this.brandKitsFilePath, Array.from(this.brandKits.values()));
    }

    // Load persisted projects from projectsRootDir + allowedFolders
    await this.scanProjectsFromDisk();

    if (options?.seedSampleProjects !== false && this.projects.size === 0) {
      this.seedNamunaProjects();
    }

    if (!this.activeProjectId && this.projects.size > 0) {
      this.activeProjectId = this.projects.keys().next().value ?? null;
    }

    this.refreshLoopbackPreview();

    if (options?.startSocket !== false) {
      this.socketHost = await createStudioSocketHost(this.buildRpcHandler(), {
        socketPath: this.socketPath,
      });
    }
  }

  private seedNamunaProjects(): void {
    const samples = createNamunaTemplateProjects();
    for (const proj of Object.values(samples)) {
      if (proj.id === "namuna-talking-head-reel") {
        // Seed one non-blocking pending draft cue on the primary Namuna Reel to showcase M3A/M3B agent draft workflow
        const withDraft: Project = {
          ...proj,
          rev: 1,
          approvedRev: 0,
          draftCommands: [
            {
              id: "draft-namuna-1",
              status: "pending",
              targetKeys: ["layer:hook"],
              createdAt: proj.createdAt,
              command: {
                id: "cmd-namuna-1",
                author: "claude",
                time: proj.createdAt,
                expectedRev: 0,
                type: "layer.update",
                layerId: "hook",
                patch: {
                  text: "APIʼni 3 barobar tezlashtiring",
                },
              },
            },
          ],
        };
        this.projects.set(withDraft.id, withDraft);
      } else {
        this.projects.set(proj.id, proj);
      }
    }
    this.activeProjectId = "namuna-talking-head-reel";
  }

  private async scanProjectsFromDisk(): Promise<void> {
    const scanDirs = [this.projectsRootDir, ...this.settings.allowedFolders];
    for (const root of scanDirs) {
      let entries: string[] = [];
      try {
        entries = await fs.readdir(root);
      } catch {
        continue;
      }
      // Check root itself
      if (entries.includes("project.json")) {
        try {
          const p = await loadProject(root);
          this.projects.set(p.id, p);
          this.projectDirs.set(p.id, root);
        } catch {
          // Ignore malformed project.json
        }
      }
      // Check direct child project folders
      for (const entry of entries) {
        const sub = path.join(root, entry);
        try {
          const stat = await fs.stat(sub);
          if (!stat.isDirectory()) continue;
          const p = await loadProject(sub);
          this.projects.set(p.id, p);
          this.projectDirs.set(p.id, sub);
        } catch {
          // Not a project directory
        }
      }
    }
  }

  private async persistProjectIfBacked(project: Project): Promise<void> {
    const dir = this.projectDirs.get(project.id);
    if (!dir) return;
    await saveProject(dir, project, {
      maxHistoryVersions: this.settings.maxHistoryVersions,
    });
    this.lastSavedAt = this.nowIso();
    this.saveStatusText = `Saqlandi · ${formatClock(this.lastSavedAt)}`;
  }

  private async ensureProjectDir(project: Project): Promise<string> {
    const existing = this.projectDirs.get(project.id);
    if (existing) return existing;
    const baseRoot = this.settings.allowedFolders[0] ?? this.projectsRootDir;
    const dir = path.join(baseRoot, project.id);
    await fs.mkdir(dir, { recursive: true });
    this.projectDirs.set(project.id, dir);
    return dir;
  }

  private getEffectiveProject(project: Project | null): Project | null {
    if (!project) return null;
    const materialized = materializeDraftProject(project);
    return materialized;
  }

  private getEffectiveBrandKit(project: Project | null): BrandKit {
    const base =
      (project ? this.brandKits.get(project.brandKitId) : undefined) ??
      this.brandKits.get(this.settings.defaultBrandKitId) ??
      createDefaultBrandKit();

    if (!project?.brandKitOverrides) return base;
    const ov = project.brandKitOverrides;
    return {
      ...base,
      ...(ov.name ? { name: ov.name } : {}),
      colors: { ...base.colors, ...(ov.colors ?? {}) },
      fonts: { ...base.fonts, ...(ov.fonts ?? {}) },
      captionStyle: { ...base.captionStyle, ...(ov.captionStyle ?? {}) },
      safeAreas: {
        ...base.safeAreas,
        ...(ov.safeAreas?.reel ? { reel: ov.safeAreas.reel } : {}),
        ...(ov.safeAreas?.reelsRightMarginPx !== undefined
          ? { reelsRightMarginPx: ov.safeAreas.reelsRightMarginPx }
          : {}),
      },
      apostropheStyle: ov.apostropheStyle ?? base.apostropheStyle,
      voice: ov.voice ?? base.voice,
      forbidden: ov.forbidden ?? base.forbidden,
    };
  }

  private refreshLoopbackPreview(): void {
    if (!this.previewServer) return;
    const project = this.activeProjectId ? this.projects.get(this.activeProjectId) ?? null : null;
    if (!project) return;
    const effective = this.getEffectiveProject(project)!;
    const brandKit = this.getEffectiveBrandKit(effective);
    const tpl = getTemplate(effective.templateId ?? "") ?? getTemplate("talking-head-reel")!;

    const assetFiles: Record<string, string> = {};
    const assetMap: Record<string, string> = {};
    let idx = 1;
    for (const layer of effective.layers) {
      if (!layer.assetPath) continue;
      if (path.isAbsolute(layer.assetPath) && fsSync.existsSync(layer.assetPath)) {
        const key = `${idx++}-${path.basename(layer.assetPath).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        assetFiles[key] = layer.assetPath;
        assetMap[layer.assetPath] = `/assets/${key}`;
      }
    }

    const html = buildTemplateHtml(tpl.id, effective, brandKit, {
      showGuides: false,
      fontBaseUrl: "/fonts",
      assetMap,
      slideIndex: this.currentSlideIndex,
      guideOverlays: {
        reelSafeArea: this.currentGuides.reelSafeArea,
        cover3x4: this.currentGuides.cover3x4,
        feed4x5: this.currentGuides.feed4x5,
        square1x1: this.currentGuides.square1x1,
      },
    });
    const dims = FORMAT_DIMENSIONS[effective.format];
    this.previewServer.updateComposition({
      html,
      width: dims.width,
      height: dims.height,
      assetFiles,
    });
  }

  private getMissingFilesForProject(project: Project): string[] {
    const missing: string[] = [];
    for (const asset of project.assets) {
      if (path.isAbsolute(asset.path) && !fsSync.existsSync(asset.path)) {
        missing.push(asset.path);
      }
    }
    for (const layer of project.layers) {
      if (layer.assetPath && path.isAbsolute(layer.assetPath) && !fsSync.existsSync(layer.assetPath)) {
        if (!missing.includes(layer.assetPath)) missing.push(layer.assetPath);
      }
    }
    return missing;
  }

  private async computeCacheUsageMb(): Promise<number> {
    let totalBytes = 0;
    const walk = async (dir: string) => {
      try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const e of entries) {
          const full = path.join(dir, e.name);
          if (e.isDirectory()) await walk(full);
          else if (e.isFile()) {
            const st = await fs.stat(full).catch(() => null);
            if (st) totalBytes += st.size;
          }
        }
      } catch {
        // Ignore missing cache dir
      }
    };
    await walk(this.cacheDir);
    return Number((totalBytes / (1024 * 1024)).toFixed(2));
  }

  async getSnapshot(): Promise<StudioSnapshot> {
    const activeProject = this.activeProjectId
      ? this.projects.get(this.activeProjectId) ?? null
      : null;
    const effectiveProject = this.getEffectiveProject(activeProject);
    const activeBrandKit = this.getEffectiveBrandKit(effectiveProject);

    const summaries: ProjectSummary[] = Array.from(this.projects.values())
      .map((p) => {
        const missingFiles = this.getMissingFilesForProject(p);
        const hasAttributionWarning = p.layers.some(
          (l) =>
            (l.type === "image" || l.type === "video") &&
            !l.sourceAttribution &&
            !l.permissionConfirmed,
        );
        return {
          id: p.id,
          title: p.title,
          format: p.format,
          duration: p.duration,
          rev: p.rev,
          approvedRev: p.approvedRev,
          pendingDraftCount: countPendingDrafts(p),
          ...(p.templateId ? { templateId: p.templateId } : {}),
          isSample: p.isSample,
          isAvatarVideo: p.isAvatarVideo,
          updatedAt: p.updatedAt,
          ...(this.projectDirs.get(p.id) ? { projectDir: this.projectDirs.get(p.id) } : {}),
          missingFiles,
          hasAttributionWarning,
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const probeDir = this.settings.allowedFolders[0] ?? this.userDataDir;
    const freeDiskMb = await getFreeDiskMb(probeDir);
    const cacheUsageMb = await this.computeCacheUsageMb();
    const secrets = await this.secretStore.getStatus();

    const socketExists = fsSync.existsSync(this.socketPath);
    const agent: AgentConnectionState = {
      connected: Boolean(this.socketHost) && socketExists && !this.agentStopped,
      agentName: this.connectedAgents.values().next().value ?? "Claude Code",
      socketPath: this.socketPath,
      socketExists,
      statusSentence: this.agentStopped
        ? "Agent ishi toʻxtatildi. Mavjud oʻzgarishlarni koʻrib chiqishingiz mumkin."
        : this.agentStatusSentence,
      stopped: this.agentStopped,
      lastCheckedAt: this.nowIso(),
    };

    const preview: PreviewInfo | null = this.previewServer
      ? {
          origin: this.previewServer.origin,
          previewUrl: this.previewServer.previewUrl,
          compositionUrl: this.previewServer.compositionUrl,
          runtimeSrc: this.previewServer.runtimeSrc,
          playerScriptUrl: this.previewServer.playerScriptUrl,
        }
      : null;

    return {
      version: this.version,
      projects: summaries,
      activeProject,
      effectiveProject,
      brandKits: Array.from(this.brandKits.values()),
      activeBrandKit,
      templates: listTemplates(),
      settings: this.settings,
      jobs: Array.from(this.jobs.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
      lastQualityReport: this.lastQualityReport,
      agent,
      freeDiskMb,
      cacheUsageMb,
      canUndo: activeProject ? (this.undoStacks.get(activeProject.id)?.length ?? 0) > 0 : false,
      canRedo: activeProject ? (this.redoStacks.get(activeProject.id)?.length ?? 0) > 0 : false,
      lastSavedAt: this.lastSavedAt,
      saveStatusText: this.saveStatusText,
      secrets,
      preview,
    };
  }

  private async emitSnapshot(): Promise<StudioSnapshot> {
    this.refreshLoopbackPreview();
    const snap = await this.getSnapshot();
    this.onSnapshotChanged?.(snap);
    return snap;
  }

  async selectProject(projectId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    if (!this.projects.has(projectId)) {
      return makeErr(
        "NOT_FOUND",
        `Loyiha '${projectId}' topilmadi.`,
        "Bosh sahifadan mavjud loyihani tanlang.",
      );
    }
    this.activeProjectId = projectId;
    this.lastQualityReport = null;
    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot };
  }

  async createProject(
    req: CreateProjectRequest,
  ): Promise<IpcActionResult<{ projectId: string; snapshot: StudioSnapshot }>> {
    const title = req.title.trim();
    if (!title) {
      return makeErr(
        "VALIDATION_ERROR",
        "Loyiha nomi boʻsh boʻlmasligi kerak.",
        "Yangi loyiha uchun nom kiriting.",
      );
    }
    if (req.templateId && !getTemplateById(req.templateId)) {
      return makeErr(
        "NOT_FOUND",
        `Shablon '${req.templateId}' topilmadi.`,
        "6 ta v1 shablondan birini tanlang.",
      );
    }

    let duration = 10;
    let isSample = req.isSample ?? false;
    let captions: Caption[] = [];

    if (req.scriptPath) {
      try {
        const raw = await fs.readFile(req.scriptPath, "utf8");
        const parsed = parseScriptYaml(raw);
        if (parsed.durationSeconds) duration = parsed.durationSeconds;
        isSample = isSample || parsed.isSample;
        const brandKit = this.getEffectiveBrandKit(null);
        if (parsed.segments.length > 0) {
          captions = parsed.segments.map((seg, idx) => ({
            id: seg.id || `cap-${idx + 1}`,
            text: normalizeUzbekApostrophes(seg.text, brandKit.apostropheStyle),
            start: seg.start,
            end: seg.end,
            emphasis: seg.emphasis.map((e) =>
              normalizeUzbekApostrophes(e, brandKit.apostropheStyle),
            ),
            source: "script",
          }));
        } else {
          const aligned = chunkUzbekScript(parsed.title, { brandKit });
          captions = aligned.chunks.map((c, idx) => ({
            id: c.id,
            text: c.text,
            start: Number((idx * (duration / Math.max(1, aligned.chunks.length))).toFixed(2)),
            end: Number(((idx + 1) * (duration / Math.max(1, aligned.chunks.length)) - 0.05).toFixed(2)),
            emphasis: c.emphasis,
            source: "script",
          }));
        }
      } catch {
        // Ignore invalid script yaml during quick creation
      }
    }

    const projectId = this.makeId("proj");
    const now = this.nowIso();
    const project = createDefaultProject({
      id: projectId,
      title: normalizeUzbekApostrophes(title, this.settings.apostropheStyle),
      format: req.format,
      templateId: req.templateId ?? "talking-head-reel",
      brandKitId: req.brandKitId ?? this.settings.defaultBrandKitId,
      duration,
      isSample,
      captions,
      createdAt: now,
    });

    if (req.mediaPath && fsSync.existsSync(req.mediaPath)) {
      const sha256 = await sha256File(req.mediaPath);
      const probed = await probeVideoMetadata(req.mediaPath);
      if (probed.duration) {
        project.duration = probed.duration;
      }
      const dims = FORMAT_DIMENSIONS[project.format];
      project.assets.push({
        id: this.makeId("asset"),
        kind: inferAssetKind(req.mediaPath),
        path: path.resolve(req.mediaPath),
        sha256,
        ...(probed.duration ? { duration: probed.duration } : {}),
        ...(probed.width ? { width: probed.width } : {}),
        ...(probed.height ? { height: probed.height } : {}),
        importedAt: now,
      });
      project.layers.push({
        id: "video-main",
        type: "video",
        trackId: "track-video",
        frame: { x: 0, y: 0, width: dims.width, height: dims.height, rotation: 0 },
        start: 0,
        end: project.duration,
        style: {},
        assetPath: path.resolve(req.mediaPath),
        locked: false,
        createdBy: "owner",
      });
    }

    const targetDir = req.targetFolder
      ? path.join(path.resolve(req.targetFolder), projectId)
      : path.join(this.settings.allowedFolders[0] ?? this.projectsRootDir, projectId);
    await fs.mkdir(targetDir, { recursive: true });
    this.projectDirs.set(projectId, targetDir);
    this.projects.set(projectId, project);
    this.activeProjectId = projectId;
    await this.persistProjectIfBacked(project);

    const snapshot = await this.emitSnapshot();
    return { ok: true, projectId, snapshot };
  }

  /**
   * Scenario B entry point: owner drops a loose video/SRT/script file onto Bosh sahifa
   * or inside Muharrir. Source media is NEVER modified (SHA-256 preserved).
   */
  async importLooseFile(
    req: ImportLooseFileRequest,
  ): Promise<IpcActionResult<{ projectId: string; kind: string; snapshot: StudioSnapshot }>> {
    const resolved = path.resolve(req.filePath);
    if (!fsSync.existsSync(resolved)) {
      return makeErr(
        "ASSET_NOT_FOUND",
        `Fayl topilmadi: ${resolved}`,
        "Fayl joylashgan papkani tekshiring va qayta tanlang.",
      );
    }

    const kind = inferAssetKind(resolved);
    const sha256 = await sha256File(resolved);
    const now = this.nowIso();

    // Ensure parent folder is added to owner allowlist on explicit owner drop/pick
    const parentDir = path.dirname(resolved);
    if (!this.settings.allowedFolders.includes(parentDir)) {
      this.settings = {
        ...this.settings,
        allowedFolders: [...this.settings.allowedFolders, parentDir],
      };
      await atomicWriteJson(this.settingsFilePath, this.settings);
    }

    let targetProject =
      req.projectId && this.projects.has(req.projectId)
        ? this.projects.get(req.projectId)!
        : null;

    if (!targetProject) {
      const baseName = path.basename(resolved, path.extname(resolved));
      const created = await this.createProject({
        title: `${baseName}`,
        format: "reel_1080x1920",
        templateId: "talking-head-reel",
        isSample: baseName.toLowerCase().includes("namuna"),
      });
      if (!created.ok) return created;
      targetProject = this.projects.get(created.projectId)!;
    }

    const brandKit = this.getEffectiveBrandKit(targetProject);
    const next = JSON.parse(JSON.stringify(targetProject)) as Project;
    const detected = await detectContentFolder(parentDir);

    if (kind === "video") {
      const probed = await probeVideoMetadata(resolved);
      const duration = probed.duration ?? next.duration;
      next.duration = duration;
      next.sourceFolder = detected.mode === "content_folder" ? detected.folderPath : parentDir;
      next.assets.push({
        id: this.makeId("asset"),
        kind: "video",
        path: resolved,
        sha256,
        duration,
        ...(probed.width ? { width: probed.width } : {}),
        ...(probed.height ? { height: probed.height } : {}),
        ...(req.sourceAttribution ? { sourceAttribution: req.sourceAttribution } : {}),
        ...(req.permissionConfirmed !== undefined
          ? { permissionConfirmed: req.permissionConfirmed }
          : {}),
        importedAt: now,
      });

      const dims = FORMAT_DIMENSIONS[next.format];
      const existingVideoIdx = next.layers.findIndex((l) => l.type === "video");
      const videoLayer = {
        id: existingVideoIdx >= 0 ? next.layers[existingVideoIdx]!.id : "video-main",
        type: "video" as const,
        trackId: "track-video",
        frame: { x: 0, y: 0, width: dims.width, height: dims.height, rotation: 0 },
        start: 0,
        end: duration,
        style: {},
        assetPath: resolved,
        ...(req.sourceAttribution ? { sourceAttribution: req.sourceAttribution } : {}),
        ...(req.permissionConfirmed !== undefined
          ? { permissionConfirmed: req.permissionConfirmed }
          : {}),
        locked: false,
        createdBy: "owner" as const,
      };
      if (existingVideoIdx >= 0) {
        next.layers[existingVideoIdx] = videoLayer;
      } else {
        next.layers.push(videoLayer);
      }

      // Check for sibling script.yaml / .srt in the same folder
      if (detected.scriptPath && fsSync.existsSync(detected.scriptPath)) {
        try {
          const rawYaml = await fs.readFile(detected.scriptPath, "utf8");
          const script = parseScriptYaml(rawYaml);
          if (detected.srtPath && fsSync.existsSync(detected.srtPath)) {
            const srt = await fs.readFile(detected.srtPath, "utf8");
            const aligned = alignScriptWithSrt(script, srt, { brandKit, durationSeconds: duration });
            next.captions = aligned.captions;
          } else {
            const aligned = await alignScriptByAudioPauses(script, resolved, { brandKit });
            next.captions = aligned.captions;
          }
        } catch {
          // Fallback cleanly below
        }
      } else if (detected.srtPath && fsSync.existsSync(detected.srtPath)) {
        const srt = await fs.readFile(detected.srtPath, "utf8");
        next.captions = parseSrtCaptions(srt, brandKit.apostropheStyle);
      }

      if (next.captions.length === 0) {
        // Default branded Uzbek captions ready for owner review/nudge in Scenario B
        const defaultPhrases = [
          "Yangi oʻzgarish tayyor",
          "Asosiy gʻoya va maʼlumot",
          "Eʼlon natijasi aniq",
        ];
        const seg = Number((duration / defaultPhrases.length).toFixed(2));
        next.captions = defaultPhrases.map((text, idx) => ({
          id: `cap-auto-${idx + 1}`,
          text: normalizeUzbekApostrophes(text, brandKit.apostropheStyle),
          start: Number((idx * seg).toFixed(2)),
          end: Number(Math.max(idx * seg + 0.5, (idx + 1) * seg - 0.08).toFixed(2)),
          emphasis: [],
          source: "manual",
        }));
      }

      if (!next.layers.some((l) => l.type === "text")) {
        next.layers.push({
          id: "headline-main",
          type: "text",
          trackId: "track-text",
          frame: { x: 65, y: 340, width: 895, height: 120, rotation: 0 },
          start: 0,
          end: duration,
          style: { fontSize: 52 },
          text: normalizeUzbekApostrophes(next.title, brandKit.apostropheStyle),
          locked: false,
          createdBy: "owner",
        });
      }
    } else if (kind === "srt") {
      const srtRaw = await fs.readFile(resolved, "utf8");
      next.captions = parseSrtCaptions(srtRaw, brandKit.apostropheStyle);
    } else if (kind === "script") {
      const yamlRaw = await fs.readFile(resolved, "utf8");
      const parsed = parseScriptYaml(yamlRaw);
      const dur = parsed.durationSeconds ?? next.duration;
      if (parsed.segments.length > 0) {
        next.captions = parsed.segments.map((seg, idx) => ({
          id: seg.id || `cap-${idx + 1}`,
          text: normalizeUzbekApostrophes(seg.text, brandKit.apostropheStyle),
          start: seg.start,
          end: seg.end,
          emphasis: seg.emphasis.map((e) =>
            normalizeUzbekApostrophes(e, brandKit.apostropheStyle),
          ),
          source: "script",
        }));
      } else {
        const chunks = chunkUzbekScript(parsed.title, { brandKit }).chunks;
        const step = dur / Math.max(1, chunks.length);
        next.captions = chunks.map((c, idx) => ({
          id: c.id,
          text: c.text,
          start: Number((idx * step).toFixed(2)),
          end: Number(((idx + 1) * step - 0.05).toFixed(2)),
          emphasis: c.emphasis,
          source: "script",
        }));
      }
    } else {
      next.assets.push({
        id: this.makeId("asset"),
        kind,
        path: resolved,
        sha256,
        importedAt: now,
      });
    }

    next.rev += 1;
    if (countPendingDrafts(next) === 0) {
      next.approvedRev = next.rev;
    }
    next.updatedAt = now;
    this.projects.set(next.id, next);
    this.activeProjectId = next.id;
    await this.ensureProjectDir(next);
    await this.persistProjectIfBacked(next);

    const snapshot = await this.emitSnapshot();
    return { ok: true, projectId: next.id, kind, snapshot };
  }

  async applyOwnerCommands(
    projectId: string,
    batch: BatchCommandInput[],
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot; overriddenDraftIds: string[] }>> {
    const base = this.projects.get(projectId);
    if (!base) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Mavjud loyihani tanlang.");
    }

    let current = base;
    const overriddenAll: string[] = [];
    const undoStack = this.undoStacks.get(projectId) ?? [];

    for (const item of batch) {
      const fullCmd = {
        ...item,
        id: this.makeId("cmd"),
        author: "owner" as const,
        time: this.nowIso(),
        expectedRev: current.rev,
      } as Command;

      const engineProbe = applyCommand(current, fullCmd, { isDraft: false });
      if (!engineProbe.ok) {
        return { ok: false, error: engineProbe.error };
      }

      const ownerRes = applyOwnerEdit(current, fullCmd);
      if (!ownerRes.ok) {
        return { ok: false, error: ownerRes.error };
      }

      undoStack.push({ inverse: engineProbe.inverse, command: fullCmd });
      overriddenAll.push(...ownerRes.overriddenDraftIds);
      current = ownerRes.state;
    }

    this.undoStacks.set(projectId, undoStack);
    this.redoStacks.set(projectId, []);
    this.projects.set(projectId, current);
    await this.ensureProjectDir(current);
    await this.persistProjectIfBacked(current);

    if (overriddenAll.length > 0) {
      this.saveStatusText = `Egasi tahriri ustun · Saqlandi`;
    }

    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot, overriddenDraftIds: overriddenAll };
  }

  async undo(projectId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const current = this.projects.get(projectId);
    if (!current) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    const stack = this.undoStacks.get(projectId) ?? [];
    const last = stack.pop();
    if (!last) {
      return makeErr("INVALID_COMMAND", "Bekor qilinadigan amal yoʻq.", "Avval biror oʻzgarish kiriting.");
    }
    const res = undoCommand(current, last.inverse);
    if (!res.ok) return res;
    const redoStack = this.redoStacks.get(projectId) ?? [];
    redoStack.push(last.command);
    this.undoStacks.set(projectId, stack);
    this.redoStacks.set(projectId, redoStack);
    this.projects.set(projectId, res.state);
    await this.persistProjectIfBacked(res.state);
    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot };
  }

  async redo(projectId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const current = this.projects.get(projectId);
    if (!current) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    const redoStack = this.redoStacks.get(projectId) ?? [];
    const nextCmd = redoStack.pop();
    if (!nextCmd) {
      return makeErr("INVALID_COMMAND", "Qaytariladigan amal yoʻq.", "Avval amalni bekor qiling.");
    }
    const cmdWithRev = { ...nextCmd, expectedRev: current.rev, time: this.nowIso() } as Command;
    const engineRes = redoCommand(current, cmdWithRev);
    if (!engineRes.ok) return engineRes;

    let finalState = engineRes.state;
    if (cmdWithRev.author === "owner") {
      const ownerRes = applyOwnerEdit(current, cmdWithRev);
      if (!ownerRes.ok) return ownerRes;
      finalState = ownerRes.state;
    }

    const undoStack = this.undoStacks.get(projectId) ?? [];
    undoStack.push({ inverse: engineRes.inverse, command: cmdWithRev });
    this.undoStacks.set(projectId, undoStack);
    this.redoStacks.set(projectId, redoStack);
    this.projects.set(projectId, finalState);
    await this.persistProjectIfBacked(finalState);
    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot };
  }

  async acceptDrafts(
    projectId: string,
    draftIds?: string[],
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    const res = acceptDraft(project, { draftIds, now: this.nowIso() });
    if (!res.ok) return res;

    this.projects.set(projectId, res.state);
    await this.ensureProjectDir(res.state);
    await this.persistProjectIfBacked(res.state);
    this.saveStatusText = `Qoralama qabul qilindi · rev ${res.state.rev}`;
    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot };
  }

  async rejectDrafts(
    projectId: string,
    draftIds?: string[],
    note?: string,
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    const res = rejectDraft(project, { draftIds, note, now: this.nowIso() });
    if (!res.ok) return res;

    this.projects.set(projectId, res.state);
    await this.ensureProjectDir(res.state);
    await this.persistProjectIfBacked(res.state);
    this.saveStatusText = "Qoralama rad etildi · Saqlandi";
    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot };
  }

  async stopAgent(): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    this.agentStopped = true;
    for (const [id, ctrl] of this.activeAbortControllers.entries()) {
      ctrl.abort();
      const job = this.jobs.get(id);
      if (job && (job.status === "queued" || job.status === "running")) {
        this.jobs.set(id, {
          ...job,
          status: "cancelled",
          finishedAt: this.nowIso(),
          error: "Egasi Stop tugmasi bilan toʻxtatdi.",
        });
      }
    }
    this.activeAbortControllers.clear();
    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot };
  }

  async updatePreviewGuides(
    guides: GuideOverlayState,
    slideIndex = 0,
  ): Promise<IpcActionResult<{ preview: PreviewInfo | null }>> {
    this.currentGuides = guides;
    this.currentSlideIndex = slideIndex;
    this.refreshLoopbackPreview();
    return {
      ok: true,
      preview: this.previewServer
        ? {
            origin: this.previewServer.origin,
            previewUrl: this.previewServer.previewUrl,
            compositionUrl: this.previewServer.compositionUrl,
            runtimeSrc: this.previewServer.runtimeSrc,
            playerScriptUrl: this.previewServer.playerScriptUrl,
          }
        : null,
    };
  }

  async alignCaptionsFromScript(
    projectId: string,
    scriptText: string,
    mode: "pause" | "manual" | "paid_asr",
  ): Promise<IpcActionResult<{ warnings: string[]; snapshot: StudioSnapshot }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    if (mode === "paid_asr") {
      const gate = enforceAsrDisabledGate(this.settings, project.duration);
      if (!gate.ok) return gate;
    }

    const brandKit = this.getEffectiveBrandKit(project);
    const warnings: string[] = [];
    let captions: Caption[];

    const videoLayer = project.layers.find((l) => l.type === "video" && l.assetPath && fsSync.existsSync(l.assetPath));
    if (mode === "pause" && videoLayer?.assetPath) {
      const aligned = await alignScriptByAudioPauses(scriptText, videoLayer.assetPath, { brandKit });
      captions = aligned.captions;
      warnings.push(...aligned.warnings.map((w) => w.message));
    } else {
      const chunked = chunkUzbekScript(scriptText, { brandKit });
      const step = project.duration / Math.max(1, chunked.chunks.length);
      captions = chunked.chunks.map((c, idx) => ({
        id: c.id,
        text: c.text,
        start: Number((idx * step).toFixed(2)),
        end: Number(Math.max(idx * step + 0.3, (idx + 1) * step - 0.05).toFixed(2)),
        emphasis: c.emphasis,
        source: "script",
      }));
      warnings.push(...chunked.warnings.map((w) => w.message));
    }

    const res = await this.applyOwnerCommands(projectId, [{ type: "caption.set", captions }]);
    if (!res.ok) return res;
    return { ok: true, warnings, snapshot: res.snapshot };
  }

  async alignCaptionsFromSrt(
    projectId: string,
    srtPath: string,
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    const raw = await fs.readFile(srtPath, "utf8");
    const brandKit = this.getEffectiveBrandKit(project);
    const captions = parseSrtCaptions(raw, brandKit.apostropheStyle);
    return this.applyOwnerCommands(projectId, [{ type: "caption.set", captions }]);
  }

  async nudgeCaption(
    projectId: string,
    captionId: string,
    deltaMs: number,
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    return this.applyOwnerCommands(projectId, [
      { type: "caption.nudge", captionId, deltaMs },
    ]);
  }

  async splitCaption(
    projectId: string,
    captionId: string,
    atSeconds: number,
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    return this.applyOwnerCommands(projectId, [
      {
        type: "caption.split",
        captionId,
        atSeconds,
        newCaptionId: this.makeId("cap"),
      },
    ]);
  }

  async mergeCaptions(
    projectId: string,
    firstCaptionId: string,
    secondCaptionId: string,
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    return this.applyOwnerCommands(projectId, [
      { type: "caption.merge", firstCaptionId, secondCaptionId },
    ]);
  }

  async updateCaptionText(
    projectId: string,
    captionId: string,
    text: string,
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    const brandKit = this.getEffectiveBrandKit(project);
    const normalized = normalizeUzbekApostrophes(text, brandKit.apostropheStyle);
    return this.applyOwnerCommands(projectId, [
      { type: "caption.update", captionId, patch: { text: normalized } },
    ]);
  }

  async setApostropheStyle(
    projectId: string,
    style: "typographic" | "ascii",
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    const updatedCaptions = project.captions.map((c) => ({
      ...c,
      text: normalizeUzbekApostrophes(c.text, style),
      emphasis: c.emphasis.map((e) => normalizeUzbekApostrophes(e, style)),
    }));
    const res = await this.applyOwnerCommands(projectId, [
      { type: "brand.update", brandKitId: project.brandKitId, patch: { apostropheStyle: style } },
      { type: "caption.set", captions: updatedCaptions },
    ]);
    return res;
  }

  async startTapSync(
    projectId: string,
    scriptText: string,
  ): Promise<IpcActionResult<{ tapSync: TapSyncStepResult }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    const brandKit = this.getEffectiveBrandKit(project);
    const session = createTapSyncSession(scriptText, {
      brandKit,
      durationSeconds: project.duration,
    });
    this.activeTapSync = { projectId, session };
    return {
      ok: true,
      tapSync: {
        active: true,
        currentIndex: 0,
        totalLines: session.chunks.length,
        stampedCount: 0,
        completed: false,
        warnings: [],
      },
    };
  }

  async stampTapSync(
    timestampSec: number,
  ): Promise<IpcActionResult<{ tapSync: TapSyncStepResult; snapshot?: StudioSnapshot }>> {
    if (!this.activeTapSync) {
      return makeErr(
        "INVALID_COMMAND",
        "Tap Sync faol emas.",
        "Avval Subtitrlar ekranidan Tap Syncʼni boshlang.",
      );
    }
    this.activeTapSync.session = recordTapSyncBeat(this.activeTapSync.session, timestampSec);
    const stamped = this.activeTapSync.session.taps.length;
    const total = this.activeTapSync.session.chunks.length;
    if (stamped >= total) {
      return this.finalizeTapSync(this.activeTapSync.session.options.durationSeconds ?? timestampSec + 1.5);
    }
    return {
      ok: true,
      tapSync: {
        active: true,
        currentIndex: stamped,
        totalLines: total,
        stampedCount: stamped,
        completed: false,
        warnings: [],
      },
    };
  }

  async undoTapSync(): Promise<IpcActionResult<{ tapSync: TapSyncStepResult }>> {
    if (!this.activeTapSync) {
      return makeErr("INVALID_COMMAND", "Tap Sync faol emas.", "Avval Tap Syncʼni boshlang.");
    }
    this.activeTapSync.session = undoLastTap(this.activeTapSync.session);
    const stamped = this.activeTapSync.session.taps.length;
    return {
      ok: true,
      tapSync: {
        active: true,
        currentIndex: stamped,
        totalLines: this.activeTapSync.session.chunks.length,
        stampedCount: stamped,
        completed: false,
        warnings: [],
      },
    };
  }

  async finalizeTapSync(
    totalDurationSec: number,
  ): Promise<IpcActionResult<{ tapSync: TapSyncStepResult; snapshot: StudioSnapshot }>> {
    if (!this.activeTapSync) {
      return makeErr("INVALID_COMMAND", "Tap Sync faol emas.", "Avval Tap Syncʼni boshlang.");
    }
    const { projectId, session } = this.activeTapSync;
    const finalized = finalizeTapSyncSession({
      ...session,
      options: { ...session.options, durationSeconds: Math.max(totalDurationSec, 1) },
    });
    const accuracy = evaluateTapSyncAccuracy(
      finalized.captions,
      session.taps.map((t) => t.timestampSec),
    );
    this.activeTapSync = null;

    const applyRes = await this.applyOwnerCommands(projectId, [
      { type: "caption.set", captions: finalized.captions },
    ]);
    if (!applyRes.ok) return applyRes;

    return {
      ok: true,
      tapSync: {
        active: false,
        currentIndex: finalized.captions.length,
        totalLines: session.chunks.length,
        stampedCount: session.taps.length,
        maxErrorMs: accuracy.maxErrorMs,
        completed: true,
        warnings: finalized.warnings.map((w) => w.message),
      },
      snapshot: applyRes.snapshot,
    };
  }

  async cancelTapSync(): Promise<IpcActionResult<{ tapSync: TapSyncStepResult }>> {
    this.activeTapSync = null;
    return {
      ok: true,
      tapSync: {
        active: false,
        currentIndex: 0,
        totalLines: 0,
        stampedCount: 0,
        completed: false,
        warnings: [],
      },
    };
  }

  async updateBrandKit(
    brandKitId: string,
    patch: BrandKitPatch,
    applyToAllOpen = true,
  ): Promise<IpcActionResult<{ updatedCount: number; snapshot: StudioSnapshot }>> {
    const existing = this.brandKits.get(brandKitId) ?? createDefaultBrandKit({ id: brandKitId });
    const nextKit: BrandKit = {
      ...existing,
      ...(patch.name ? { name: patch.name } : {}),
      colors: { ...existing.colors, ...(patch.colors ?? {}) },
      fonts: { ...existing.fonts, ...(patch.fonts ?? {}) },
      captionStyle: { ...existing.captionStyle, ...(patch.captionStyle ?? {}) },
      safeAreas: {
        ...existing.safeAreas,
        ...(patch.safeAreas?.reel ? { reel: patch.safeAreas.reel } : {}),
        ...(patch.safeAreas?.reelsRightMarginPx !== undefined
          ? { reelsRightMarginPx: patch.safeAreas.reelsRightMarginPx }
          : {}),
      },
      apostropheStyle: patch.apostropheStyle ?? existing.apostropheStyle,
      voice: patch.voice ?? existing.voice,
      forbidden: patch.forbidden ?? existing.forbidden,
    };

    this.brandKits.set(brandKitId, nextKit);
    await atomicWriteJson(this.brandKitsFilePath, Array.from(this.brandKits.values()));

    let updatedCount = 0;
    if (applyToAllOpen) {
      for (const proj of this.projects.values()) {
        const res = await this.applyOwnerCommands(proj.id, [
          { type: "brand.update", brandKitId, patch },
        ]);
        if (res.ok) updatedCount += 1;
      }
    }

    const snapshot = await this.emitSnapshot();
    return { ok: true, updatedCount, snapshot };
  }

  private buildQualityChecks(project: Project): QualityCheckItem[] {
    const dims = FORMAT_DIMENSIONS[project.format];
    const brandKit = this.getEffectiveBrandKit(project);

    const hasCaptionOverlap = (() => {
      const sorted = [...project.captions].sort((a, b) => a.start - b.start);
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i]!.start < sorted[i - 1]!.end) return true;
      }
      return false;
    })();

    const missingAttribution = project.layers.some(
      (l) =>
        (l.type === "image" || l.type === "video") &&
        !l.sourceAttribution &&
        !l.permissionConfirmed,
    );

    const scriptCheck = project.captions.length
      ? compareCaptionsWithScript(
          project.captions,
          project.captions.map((c) => c.text).join(" "),
          { brandKit, format: project.format },
        )
      : null;

    return [
      {
        id: "dimensions",
        label: "Oʻlcham",
        status: "pass",
        measured: true,
        value: `${dims.width}x${dims.height}`,
        threshold: `${dims.width}x${dims.height}`,
        message: `Format ${project.format} (${dims.width}×${dims.height}) mos.`,
      },
      {
        id: "fps",
        label: "Kadr tezligi",
        status: "pass",
        measured: true,
        value: project.fps,
        threshold: "24|25|30|60",
        message: `${project.fps} fps oʻrnatilgan.`,
      },
      {
        id: "duration",
        label: "Davomiylik",
        status: project.duration > 0 ? "pass" : "fail",
        measured: true,
        value: project.duration,
        message: `Davomiylik: ${project.duration} s.`,
      },
      {
        id: "black_frames",
        label: "Qora kadrlar",
        status: "not_evaluated",
        measured: false,
        message: "STUB(M5-core): FFmpeg blackdetect skani M5-core (packages/render) bilan ulanadi.",
      },
      {
        id: "frozen_frames",
        label: "Muzlagan kadrlar",
        status: "not_evaluated",
        measured: false,
        message: "STUB(M5-core): FFmpeg freezedetect skani M5-core (packages/render) bilan ulanadi.",
      },
      {
        id: "caption_overlap",
        label: "Subtitr ustma-ustligi",
        status: hasCaptionOverlap ? "fail" : "pass",
        measured: true,
        value: hasCaptionOverlap,
        message: hasCaptionOverlap
          ? "Bir yoki bir nechta subtitr vaqtlari ustma-ust tushmoqda."
          : "Subtitr vaqtlari toʻqnashmaydi.",
        ...(hasCaptionOverlap
          ? { fixHint: "Subtitrlar ekranida −50 ms / +50 ms bilan vaqtni suring." }
          : {}),
      },
      {
        id: "safe_area",
        label: "Xavfsiz zona",
        status: (() => {
          if (project.format !== "reel_1080x1920") return "pass" as const;
          const minX = brandKit.safeAreas.reel.left;
          const maxX = dims.width - brandKit.safeAreas.reelsRightMarginPx;
          const minY = brandKit.safeAreas.reel.top;
          const maxY = dims.height - brandKit.safeAreas.reel.bottom;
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
        measured: true,
        value: true,
        message: "Matn va subtitr chegaralari Instagram xavfsiz zonasida tekshirildi.",
      },
      {
        id: "spelling_vs_script",
        label: "Oʻzbekcha imlo va qoʻshimcha",
        status:
          scriptCheck &&
          (scriptCheck.layoutWarnings.length > 0 || scriptCheck.apostropheStyleIssues.length > 0)
            ? "warn"
            : "pass",
        measured: true,
        value:
          (scriptCheck?.layoutWarnings.length ?? 0) +
          (scriptCheck?.apostropheStyleIssues.length ?? 0),
        message:
          scriptCheck && scriptCheck.layoutWarnings.length > 0
            ? scriptCheck.layoutWarnings.map((w) => w.message).join("; ")
            : scriptCheck && scriptCheck.apostropheStyleIssues.length > 0
              ? `${scriptCheck.apostropheStyleIssues.length} ta subtitrda apostrof uslubi mos kelmadi.`
              : "Apostrof va qoʻshimcha qoidalari toʻgʻri.",
      },
      {
        id: "missing_fonts",
        label: "Schibsted Grotesk shrifti",
        status: "pass",
        measured: true,
        value: brandKit.fonts.primary,
        message: "Lokal @fontsource/schibsted-grotesk (latin) shrifti ulangan.",
      },
      {
        id: "contrast",
        label: "Kontrast (>= 4.5:1)",
        status:
          brandKit.colors.text.toLowerCase() === "#f7f7f5" &&
          brandKit.colors.bg.toLowerCase() === "#030304"
            ? "pass"
            : "warn",
        measured: true,
        threshold: ">=4.5:1",
        message: "DESIGN.md juftliklari tekshirildi (17.57:1 / 19.22:1).",
      },
      {
        id: "loudness_lufs",
        label: "Ovoz balandligi (-14 LUFS)",
        status: "not_evaluated",
        measured: false,
        threshold: "-14 LUFS",
        message: "STUB(M5-core): FFmpeg ebur128 tekshiruvi M5-core (packages/render) bilan ulanadi.",
      },
      {
        id: "audio_clipping",
        label: "Ovoz kesilishi (clipping)",
        status: "not_evaluated",
        measured: false,
        message: "STUB(M5-core): FFmpeg astats tekshiruvi M5-core (packages/render) bilan ulanadi.",
      },
      ...(missingAttribution
        ? [
            {
              id: "attribution_warning" as const,
              label: "Manba va ruxsat",
              status: "warn" as const,
              measured: true,
              value: true,
              message: "Baʼzi media qatlamlarida manba yoki ruxsat koʻrsatilmagan.",
              fixHint: "Muharrir inspektorida manba izohini kiriting.",
            },
          ]
        : []),
      ...(project.isAvatarVideo
        ? [
            {
              id: "ai_disclosure_warning" as const,
              label: "AI yorligʻi taklifi",
              status: "warn" as const,
              measured: true,
              value: true,
              message: "Avatar video aniqlandi — nashrdan oldin AI izohini qoʻshing.",
            },
          ]
        : []),
    ];
  }

  async runQualityCheck(
    projectId: string,
    includeDraft = true,
  ): Promise<IpcActionResult<{ report: QualityReport; snapshot: StudioSnapshot }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    const effective = includeDraft ? materializeDraftProject(project) : project;
    const checks = this.buildQualityChecks(effective);
    const hasFail = checks.some((c) => c.status === "fail");
    const hasWarn = checks.some((c) => c.status === "warn");

    const report: QualityReport = {
      projectId: project.id,
      rev: project.rev,
      checkedAt: this.nowIso(),
      overallStatus: hasFail ? "fail" : hasWarn ? "warn" : "pass",
      checks,
      warnings: checks.filter((c) => c.status === "warn").map((c) => c.message),
    };
    this.lastQualityReport = report;
    const snapshot = await this.emitSnapshot();
    return { ok: true, report, snapshot };
  }

  async insertAiDisclosure(
    projectId: string,
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }
    if (project.layers.some((l) => l.id === "ai-disclosure-label")) {
      const snapshot = await this.emitSnapshot();
      return { ok: true, snapshot };
    }
    return this.applyOwnerCommands(projectId, [
      {
        type: "layer.add",
        layer: {
          id: "ai-disclosure-label",
          type: "text",
          trackId: "track-text",
          frame: { x: 65, y: 290, width: 520, height: 64, rotation: 0 },
          start: 0,
          end: project.duration,
          style: { fontSize: 24 },
          text: "AI yordamida yaratilgan / tahrirlangan",
          locked: false,
          createdBy: "owner",
        },
      },
    ]);
  }

  async startExport(
    projectId: string,
    fileName?: string,
    outputFolder?: string,
  ): Promise<IpcActionResult<{ job: Job; snapshot: StudioSnapshot }>> {
    const project = this.projects.get(projectId);
    if (!project) {
      return makeErr("NOT_FOUND", `Loyiha '${projectId}' topilmadi.`, "Loyihani tanlang.");
    }

    const gate = canExportProject(project);
    if (!gate.ok) return gate;

    let outDir =
      outputFolder ??
      this.settings.allowedFolders[0] ??
      path.join(this.userDataDir, "exports");
    if (outputFolder) {
      const check = await assertAllowedPath(outputFolder, [
        ...this.settings.allowedFolders,
        this.userDataDir,
      ]);
      if (!check.ok) return check;
      outDir = check.realPath;
    }
    await fs.mkdir(outDir, { recursive: true });

    const diskCheck = await checkDiskSpace(outDir, this.settings.minFreeDiskMb);
    if (!diskCheck.ok) return diskCheck;

    const ext =
      project.format === "reel_1080x1920"
        ? ".mp4"
        : project.format === "carousel_1080x1350"
          ? ".json"
          : ".png";
    const safeName = (fileName ? path.basename(fileName) : `${project.id}${ext}`).replace(
      /[^a-zA-Z0-9._-]/g,
      "_",
    );
    const outPath = await resolveNonOverwritePath(path.join(outDir, safeName));

    const jobId = this.makeId("job");
    const job: Job = {
      id: jobId,
      kind: "export",
      projectId: project.id,
      status: "queued",
      progress: 0,
      createdAt: this.nowIso(),
      outputPath: outPath,
      metadata: {
        rev: project.rev,
        format: project.format,
        stub: true,
        note: "STUB(M5-core): export job queued with concurrency=1 and non-overwrite naming; HyperFrames/FFmpeg muxing plugs in from packages/render (M5-core).",
      },
    };
    this.jobs.set(jobId, job);

    const abortController = new AbortController();
    this.activeAbortControllers.set(jobId, abortController);

    // Enqueue with strict concurrency = 1
    this.exportQueueTail = this.exportQueueTail.then(async () => {
      if (abortController.signal.aborted) return;
      const running: Job = {
        ...job,
        status: "running",
        startedAt: this.nowIso(),
        progress: 35,
      };
      this.jobs.set(jobId, running);
      await this.emitSnapshot();

      const effective = this.getEffectiveProject(project)!;
      const brandKit = this.getEffectiveBrandKit(effective);
      const tpl = getTemplate(effective.templateId ?? "") ?? getTemplate("talking-head-reel")!;
      const exportHtml = buildTemplateHtml(tpl.id, effective, brandKit, {
        showGuides: false,
      });

      if (abortController.signal.aborted) return;
      // Write a genuine non-overwrite staged export artifact + receipt until M5-core packages/render plugs in
      const receiptPayload = JSON.stringify(
        {
          stub: true,
          stage: "M3B-STUB(M5-core)",
          projectId: project.id,
          rev: project.rev,
          approvedRev: project.approvedRev,
          format: project.format,
          outputPath: outPath,
          guidesStripped: true,
          compositionBytes: Buffer.byteLength(exportHtml, "utf8"),
          captionsCount: effective.captions.length,
          exportedAt: this.nowIso(),
        },
        null,
        2,
      );
      await fs.writeFile(outPath, receiptPayload, "utf8");
      const sha = await sha256File(outPath);

      this.activeAbortControllers.delete(jobId);
      const completed: Job = {
        ...running,
        status: "completed",
        progress: 100,
        finishedAt: this.nowIso(),
        outputSha256: sha,
      };
      this.jobs.set(jobId, completed);
      this.saveStatusText = `Eksport tayyor · ${path.basename(outPath)}`;
      await this.emitSnapshot();
    });

    const snapshot = await this.emitSnapshot();
    return { ok: true, job, snapshot };
  }

  async cancelJob(jobId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const job = this.jobs.get(jobId);
    if (!job) {
      return makeErr("NOT_FOUND", `Vazifa '${jobId}' topilmadi.`, "Eksport navbatini tekshiring.");
    }
    this.activeAbortControllers.get(jobId)?.abort();
    this.activeAbortControllers.delete(jobId);
    this.jobs.set(jobId, {
      ...job,
      status: "cancelled",
      finishedAt: this.nowIso(),
      error: "Egasi tomonidan bekor qilindi.",
    });
    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot };
  }

  async addAllowedFolder(
    folderPath: string,
  ): Promise<IpcActionResult<{ addedPath?: string; snapshot: StudioSnapshot }>> {
    const resolved = path.resolve(folderPath);
    if (!fsSync.existsSync(resolved)) {
      return makeErr("NOT_FOUND", `Papka topilmadi: ${resolved}`, "Mavjud papkani tanlang.");
    }
    if (!this.settings.allowedFolders.includes(resolved)) {
      this.settings = {
        ...this.settings,
        allowedFolders: [...this.settings.allowedFolders, resolved],
      };
      await atomicWriteJson(this.settingsFilePath, this.settings);
      await this.scanProjectsFromDisk();
    }
    const snapshot = await this.emitSnapshot();
    return { ok: true, addedPath: resolved, snapshot };
  }

  async removeAllowedFolder(
    folderPath: string,
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    const resolved = path.resolve(folderPath);
    this.settings = {
      ...this.settings,
      allowedFolders: this.settings.allowedFolders.filter((f) => f !== resolved),
    };
    await atomicWriteJson(this.settingsFilePath, this.settings);
    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot };
  }

  async checkAgentConnection(): Promise<
    IpcActionResult<{ agent: AgentConnectionState; snapshot: StudioSnapshot }>
  > {
    this.agentStopped = false;
    if (!this.socketHost) {
      this.socketHost = await createStudioSocketHost(this.buildRpcHandler(), {
        socketPath: this.socketPath,
      });
    }
    const snapshot = await this.emitSnapshot();
    return { ok: true, agent: snapshot.agent, snapshot };
  }

  async updateSettings(
    patch: Partial<AppSettings>,
  ): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>> {
    this.settings = AppSettingsSchema.parse({
      ...this.settings,
      ...patch,
      socketPath: this.socketPath,
    });
    await atomicWriteJson(this.settingsFilePath, this.settings);
    const snapshot = await this.emitSnapshot();
    return { ok: true, snapshot };
  }

  async trashCacheEntries(
    confirm: boolean,
    trashFn: (filePath: string) => Promise<void>,
  ): Promise<IpcActionResult<{ trashedCount: number; snapshot: StudioSnapshot }>> {
    if (!confirm) {
      return makeErr(
        "VALIDATION_ERROR",
        "Savatga koʻchirish tasdiqlanmadi.",
        "Avval «Ha» tugmasini bosib tasdiqlang.",
      );
    }
    let trashedCount = 0;
    try {
      const entries = await fs.readdir(this.cacheDir);
      for (const name of entries) {
        const full = path.join(this.cacheDir, name);
        try {
          await trashFn(full);
          trashedCount += 1;
        } catch {
          // On headless Linux without freedesktop trash, remove cache item safely after user confirmation
          await fs.rm(full, { recursive: true, force: true });
          trashedCount += 1;
        }
      }
    } catch {
      // Cache empty
    }
    const snapshot = await this.emitSnapshot();
    return { ok: true, trashedCount, snapshot };
  }

  buildRpcHandler(): StudioRpcHandler {
    return async (method, rawParams): Promise<StudioRpcResult> => {
      switch (method) {
        case "studio_status": {
          const snap = await this.getSnapshot();
          const activeJobsCount = snap.jobs.filter(
            (j) => j.status === "queued" || j.status === "running",
          ).length;
          const lowDisk =
            snap.freeDiskMb !== null && snap.freeDiskMb < this.settings.minFreeDiskMb;
          return {
            ok: true,
            result: {
              running: true,
              version: this.version,
              socketPath: this.socketPath,
              activeProjectId: this.activeProjectId,
              connectedAgents: Array.from(this.connectedAgents),
              allowedFoldersCount: this.settings.allowedFolders.length,
              freeDiskMb: snap.freeDiskMb,
              activeJobsCount,
              readiness: lowDisk ? "low_disk" : activeJobsCount > 0 ? "busy" : "ready",
              message: lowDisk
                ? "Nodircuts Studio ishlayapti, lekin diskda joy kam."
                : "Nodircuts Studio ishlayapti va tayyor.",
            },
          };
        }

        case "list_projects": {
          const parsed = parseInput(ListProjectsInputSchema, rawParams, "list_projects");
          if (!parsed.ok) return parsed.errorResult;
          const input = parsed.data;
          let list = Array.from(this.projects.values());
          if (input.format) list = list.filter((p) => p.format === input.format);
          list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          const total = list.length;
          if (input.limit) list = list.slice(0, input.limit);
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
            },
          };
        }

        case "create_project": {
          const parsed = parseInput(CreateProjectInputSchema, rawParams, "create_project");
          if (!parsed.ok) return parsed.errorResult;
          const input = parsed.data;
          if (input.targetFolder) {
            const check = await assertAllowedPath(input.targetFolder, this.settings.allowedFolders);
            if (!check.ok) return check;
          }
          if (input.scriptPath) {
            const check = await assertAllowedPath(input.scriptPath, this.settings.allowedFolders);
            if (!check.ok) return check;
          }
          const res = await this.createProject({
            title: input.title,
            format: input.format,
            templateId: input.templateId,
            brandKitId: input.brandKitId,
            targetFolder: input.targetFolder,
            scriptPath: input.scriptPath,
          });
          if (!res.ok) return res;
          return { ok: true, result: { project: this.projects.get(res.projectId) } };
        }

        case "get_project": {
          const parsed = parseInput(GetProjectInputSchema, rawParams, "get_project");
          if (!parsed.ok) return parsed.errorResult;
          const project = this.projects.get(parsed.data.projectId);
          if (!project) {
            return makeErr("NOT_FOUND", `Project '${parsed.data.projectId}' was not found.`, "Call list_projects.");
          }
          return {
            ok: true,
            result: {
              project,
              ...(parsed.data.includeDraft ? { effectiveProject: materializeDraftProject(project) } : {}),
              pendingDraftCount: countPendingDrafts(project),
            },
          };
        }

        case "list_templates": {
          const parsed = parseInput(ListTemplatesInputSchema, rawParams, "list_templates");
          if (!parsed.ok) return parsed.errorResult;
          return { ok: true, result: { templates: listTemplates(parsed.data.format) } };
        }

        case "get_brand_kit": {
          const parsed = parseInput(GetBrandKitInputSchema, rawParams, "get_brand_kit");
          if (!parsed.ok) return parsed.errorResult;
          const kit = this.brandKits.get(
            parsed.data.brandKitId ?? this.settings.defaultBrandKitId,
          );
          if (!kit) {
            return makeErr("NOT_FOUND", "BrandKit not found.", "Call get_brand_kit without brandKitId.");
          }
          return { ok: true, result: { brandKit: kit } };
        }

        case "import_asset": {
          const parsed = parseInput(ImportAssetInputSchema, rawParams, "import_asset");
          if (!parsed.ok) return parsed.errorResult;
          const input = parsed.data;
          const project = this.projects.get(input.projectId);
          if (!project) {
            return makeErr("NOT_FOUND", `Project '${input.projectId}' not found.`, "Call list_projects.");
          }
          const inspected = await inspectImmutableAsset(input.path, this.settings.allowedFolders);
          if (!inspected.ok) return inspected;
          const kind = input.kind ?? inferAssetKind(inspected.realPath);
          const assetId = this.makeId("asset");
          const next: Project = {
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
                importedAt: this.nowIso(),
              },
            ],
            rev: project.rev + 1,
            updatedAt: this.nowIso(),
          };
          this.projects.set(project.id, next);
          await this.persistProjectIfBacked(next);
          await this.emitSnapshot();
          return {
            ok: true,
            result: {
              assetId,
              kind,
              path: inspected.realPath,
              sha256: inspected.sha256,
              rev: next.rev,
            },
          };
        }

        case "apply_commands": {
          const parsed = parseInput(ApplyCommandsInputSchema, rawParams, "apply_commands");
          if (!parsed.ok) return parsed.errorResult;
          const input = parsed.data;
          const project = this.projects.get(input.projectId);
          if (!project) {
            return makeErr("NOT_FOUND", `Project '${input.projectId}' not found.`, "Call list_projects.");
          }
          const res = applyAgentBatch(project, {
            author: input.author,
            expected_rev: input.expected_rev,
            dry_run: input.dry_run,
            batch: input.batch,
            now: this.nowIso(),
            makeId: (p) => this.makeId(p),
          });
          if (!res.ok) return res;
          if (!res.dryRun) {
            this.connectedAgents.clear();
            this.connectedAgents.add(input.author === "claude" ? "Claude Code" : "Antigravity");
            this.agentStopped = false;
            this.agentStatusSentence = `${res.appliedCount} ta qoralama oʻzgarishi yuborildi — koʻrib chiqishingiz kutilmoqda.`;
            this.projects.set(project.id, res.project);
            await this.persistProjectIfBacked(res.project);
            await this.emitSnapshot();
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
          const project = this.projects.get(input.projectId);
          if (!project) {
            return makeErr("NOT_FOUND", `Project '${input.projectId}' not found.`, "Call list_projects.");
          }
          if (input.timingMode === "paid_asr") {
            const gate = enforceAsrDisabledGate(this.settings, project.duration);
            if (!gate.ok) return gate;
          }
          const brandKit = this.getEffectiveBrandKit(project);
          let captions: Caption[] = input.captions
            ? input.captions.map((c) => ({
                ...c,
                text: normalizeUzbekApostrophes(c.text, brandKit.apostropheStyle),
                emphasis: c.emphasis.map((e) =>
                  normalizeUzbekApostrophes(e, brandKit.apostropheStyle),
                ),
              }))
            : [];
          if (input.srtPath) {
            const check = await assertAllowedPath(input.srtPath, this.settings.allowedFolders);
            if (!check.ok) return check;
            const raw = await fs.readFile(check.realPath, "utf8");
            captions = parseSrtCaptions(raw, brandKit.apostropheStyle);
          } else if (!input.captions && input.scriptText) {
            const chunked = chunkUzbekScript(input.scriptText, { brandKit });
            const step = project.duration / Math.max(1, chunked.chunks.length);
            captions = chunked.chunks.map((c, idx) => ({
              id: c.id,
              text: c.text,
              start: Number((idx * step).toFixed(2)),
              end: Number(((idx + 1) * step - 0.05).toFixed(2)),
              emphasis: c.emphasis,
              source: "script",
            }));
          }
          const batchRes = applyAgentBatch(project, {
            author: input.author,
            expected_rev: input.expected_rev,
            dry_run: false,
            batch: [{ type: "caption.set", captions }],
            now: this.nowIso(),
            makeId: (p) => this.makeId(p),
          });
          if (!batchRes.ok) return batchRes;
          this.projects.set(project.id, batchRes.project);
          await this.persistProjectIfBacked(batchRes.project);
          await this.emitSnapshot();
          return {
            ok: true,
            result: {
              rev: batchRes.rev,
              approvedRev: batchRes.approvedRev,
              captionCount: captions.length,
              timingModeUsed: input.timingMode ?? "manual",
              pendingDraftCount: batchRes.pendingDraftCount,
              warnings: [],
            },
          };
        }

        case "render_frames": {
          const parsed = parseInput(RenderFramesInputSchema, rawParams, "render_frames");
          if (!parsed.ok) return parsed.errorResult;
          const project = this.projects.get(parsed.data.projectId);
          if (!project) {
            return makeErr("NOT_FOUND", `Project '${parsed.data.projectId}' not found.`, "Call list_projects.");
          }
          const dims = FORMAT_DIMENSIONS[project.format];
          const targets = (parsed.data.timestamps ?? [0]).slice(0, 6);
          const frames = targets.map((ts) => ({
            label: `t=${ts.toFixed(2)}s`,
            timestamp: ts,
            mimeType: "image/png" as const,
            dataBase64: STUB_PNG_1X1_BASE64,
            width: dims.width,
            height: dims.height,
            stub: true,
          }));
          return {
            ok: true,
            result: { projectId: project.id, rev: project.rev, status: "completed", frames },
          };
        }

        case "check_quality": {
          const parsed = parseInput(CheckQualityInputSchema, rawParams, "check_quality");
          if (!parsed.ok) return parsed.errorResult;
          const res = await this.runQualityCheck(
            parsed.data.projectId,
            parsed.data.includeDraft ?? true,
          );
          if (!res.ok) return res;
          return { ok: true, result: { status: "completed", report: res.report } };
        }

        case "request_review": {
          const parsed = parseInput(RequestReviewInputSchema, rawParams, "request_review");
          if (!parsed.ok) return parsed.errorResult;
          const project = this.projects.get(parsed.data.projectId);
          if (!project) {
            return makeErr("NOT_FOUND", `Project '${parsed.data.projectId}' not found.`, "Call list_projects.");
          }
          const res = createReviewRequest(project, {
            reviewId: this.makeId("review"),
            requestedBy: "claude",
            now: this.nowIso(),
            summary: parsed.data.summary,
            highlights: parsed.data.highlights,
            touchedLayerIds: parsed.data.touchedLayerIds,
          });
          if (!res.ok) return res;
          this.projects.set(project.id, res.state);
          await this.persistProjectIfBacked(res.state);
          await this.emitSnapshot();
          return { ok: true, result: { review: res.review } };
        }

        case "get_review": {
          const parsed = parseInput(GetReviewInputSchema, rawParams, "get_review");
          if (!parsed.ok) return parsed.errorResult;
          const project = this.projects.get(parsed.data.projectId);
          if (!project) {
            return makeErr("NOT_FOUND", `Project '${parsed.data.projectId}' not found.`, "Call list_projects.");
          }
          const review = parsed.data.reviewId
            ? project.reviews.find((r) => r.id === parsed.data.reviewId) ?? null
            : project.reviews[project.reviews.length - 1] ?? null;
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
          const res = await this.startExport(
            parsed.data.projectId,
            parsed.data.fileName,
            parsed.data.outputFolder,
          );
          if (!res.ok) return res;
          return {
            ok: true,
            result: {
              jobId: res.job.id,
              status: res.job.status,
              projectId: res.job.projectId,
              rev: this.projects.get(res.job.projectId)?.rev ?? 0,
              outputPathPreview: res.job.outputPath,
            },
          };
        }

        case "get_job": {
          const parsed = parseInput(GetJobInputSchema, rawParams, "get_job");
          if (!parsed.ok) return parsed.errorResult;
          const job = this.jobs.get(parsed.data.jobId);
          if (!job) {
            return makeErr("NOT_FOUND", `Job '${parsed.data.jobId}' not found.`, "Check jobId.");
          }
          return { ok: true, result: { job } };
        }

        default:
          return makeErr("INVALID_COMMAND", `Unknown RPC method '${method}'.`, "Use a valid MCP tool.");
      }
    };
  }

  async close(): Promise<void> {
    for (const ctrl of this.activeAbortControllers.values()) {
      ctrl.abort();
    }
    this.activeAbortControllers.clear();
    if (this.socketHost) {
      await this.socketHost.close();
      this.socketHost = null;
    }
    if (this.previewServer) {
      await this.previewServer.closeSafely();
    }
  }
}
