import type {
  ApostropheStyle,
  AppSettings,
  Author,
  BatchCommandInput,
  BrandKit,
  BrandKitPatch,
  Caption,
  EngineError,
  FormatSpec,
  Job,
  Project,
  QualityReport,
  TemplateSpec,
} from "@nodircuts/schema";

export type ScreenId =
  | "home"
  | "editor"
  | "captions"
  | "brand"
  | "export"
  | "settings";

export type MatrixStateMode =
  | "live"
  | "empty"
  | "loading"
  | "working_agent"
  | "success"
  | "warning"
  | "error"
  | "missing_file"
  | "low_disk"
  | "agent_disconnected";

export interface ProjectSummary {
  id: string;
  title: string;
  format: FormatSpec;
  duration: number;
  rev: number;
  approvedRev: number;
  pendingDraftCount: number;
  templateId?: string;
  isSample: boolean;
  isAvatarVideo: boolean;
  updatedAt: string;
  projectDir?: string;
  missingFiles: string[];
  hasAttributionWarning: boolean;
}

export interface AgentConnectionState {
  connected: boolean;
  agentName: string;
  socketPath: string;
  socketExists: boolean;
  statusSentence: string;
  stopped: boolean;
  lastCheckedAt: string;
}

export interface SecretStatus {
  encryptionAvailable: boolean;
  backend: string;
  storedKeys: string[];
}

export interface PreviewInfo {
  origin: string;
  previewUrl: string;
  compositionUrl: string;
  runtimeSrc: string;
  playerScriptUrl: string;
  stubNote?: string;
}

export interface StudioSnapshot {
  version: string;
  projects: ProjectSummary[];
  activeProject: Project | null;
  effectiveProject: Project | null;
  brandKits: BrandKit[];
  activeBrandKit: BrandKit;
  templates: TemplateSpec[];
  settings: AppSettings;
  jobs: Job[];
  lastQualityReport: QualityReport | null;
  agent: AgentConnectionState;
  freeDiskMb: number | null;
  cacheUsageMb: number;
  canUndo: boolean;
  canRedo: boolean;
  lastSavedAt: string;
  saveStatusText: string;
  secrets: SecretStatus;
  preview: PreviewInfo | null;
}

export type IpcActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; error: EngineError };

export interface GuideOverlayState {
  reelSafeArea: boolean;
  reelsRightMarginPx: 65 | 120;
  cover3x4: boolean;
  feed4x5: boolean;
  square1x1: boolean;
}

export interface CreateProjectRequest {
  title: string;
  format: FormatSpec;
  templateId?: string;
  brandKitId?: string;
  targetFolder?: string;
  scriptPath?: string;
  mediaPath?: string;
  isSample?: boolean;
}

export interface ImportLooseFileRequest {
  filePath: string;
  projectId?: string;
  sourceAttribution?: string;
  permissionConfirmed?: boolean;
}

export interface TapSyncStepResult {
  active: boolean;
  currentIndex: number;
  totalLines: number;
  stampedCount: number;
  maxErrorMs?: number;
  completed: boolean;
  warnings: string[];
}

export interface NodircutsDesktopApi {
  getSnapshot(): Promise<StudioSnapshot>;
  selectProject(projectId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  createProject(req: CreateProjectRequest): Promise<IpcActionResult<{ projectId: string; snapshot: StudioSnapshot }>>;
  importLooseFile(req: ImportLooseFileRequest): Promise<IpcActionResult<{ projectId: string; kind: string; snapshot: StudioSnapshot }>>;
  applyOwnerCommands(projectId: string, batch: BatchCommandInput[]): Promise<IpcActionResult<{ snapshot: StudioSnapshot; overriddenDraftIds: string[] }>>;
  undo(projectId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  redo(projectId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  acceptDrafts(projectId: string, draftIds?: string[]): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  rejectDrafts(projectId: string, draftIds?: string[], note?: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  stopAgent(projectId?: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  updatePreviewGuides(guides: GuideOverlayState, slideIndex?: number): Promise<IpcActionResult<{ preview: PreviewInfo | null }>>;
  alignCaptionsFromScript(projectId: string, scriptText: string, mode: "pause" | "manual" | "paid_asr"): Promise<IpcActionResult<{ warnings: string[]; snapshot: StudioSnapshot }>>;
  alignCaptionsFromSrt(projectId: string, srtPath: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  nudgeCaption(projectId: string, captionId: string, deltaMs: number): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  splitCaption(projectId: string, captionId: string, atSeconds: number): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  mergeCaptions(projectId: string, firstCaptionId: string, secondCaptionId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  updateCaptionText(projectId: string, captionId: string, text: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  setApostropheStyle(projectId: string, style: ApostropheStyle): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  startTapSync(projectId: string, scriptText: string): Promise<IpcActionResult<{ tapSync: TapSyncStepResult }>>;
  stampTapSync(timestampSec: number): Promise<IpcActionResult<{ tapSync: TapSyncStepResult; snapshot?: StudioSnapshot }>>;
  undoTapSync(): Promise<IpcActionResult<{ tapSync: TapSyncStepResult }>>;
  finalizeTapSync(totalDurationSec: number): Promise<IpcActionResult<{ tapSync: TapSyncStepResult; snapshot: StudioSnapshot }>>;
  cancelTapSync(): Promise<IpcActionResult<{ tapSync: TapSyncStepResult }>>;
  updateBrandKit(brandKitId: string, patch: BrandKitPatch, applyToAllOpen?: boolean): Promise<IpcActionResult<{ updatedCount: number; snapshot: StudioSnapshot }>>;
  runQualityCheck(projectId: string, includeDraft?: boolean): Promise<IpcActionResult<{ report: QualityReport; snapshot: StudioSnapshot }>>;
  insertAiDisclosure(projectId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  startExport(projectId: string, fileName?: string, outputFolder?: string): Promise<IpcActionResult<{ job: Job; snapshot: StudioSnapshot }>>;
  cancelJob(jobId: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  revealInFinder(targetPath: string): Promise<IpcActionResult<{ revealed: boolean; note: string }>>;
  addAllowedFolder(folderPath?: string): Promise<IpcActionResult<{ addedPath?: string; snapshot: StudioSnapshot }>>;
  removeAllowedFolder(folderPath: string): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  checkAgentConnection(): Promise<IpcActionResult<{ agent: AgentConnectionState; snapshot: StudioSnapshot }>>;
  updateSettings(patch: Partial<AppSettings>): Promise<IpcActionResult<{ snapshot: StudioSnapshot }>>;
  saveSecretKey(name: string, value: string): Promise<IpcActionResult<{ secrets: SecretStatus; snapshot: StudioSnapshot }>>;
  deleteSecretKey(name: string): Promise<IpcActionResult<{ secrets: SecretStatus; snapshot: StudioSnapshot }>>;
  trashCacheOrExports(confirm: boolean): Promise<IpcActionResult<{ trashedCount: number; snapshot: StudioSnapshot }>>;
  getPathForFile(file: File): string;
  onStateChanged(cb: (snapshot: StudioSnapshot) => void): () => void;
  /** Read-only security self-report for testing/diagnostics. */
  getSecurityDiagnostics(): Promise<{
    contextIsolation: boolean;
    nodeIntegration: boolean;
    sandbox: boolean;
    blockedExternalAttempts: number;
  }>;
}

declare global {
  interface Window {
    nodircuts: NodircutsDesktopApi;
  }
}
