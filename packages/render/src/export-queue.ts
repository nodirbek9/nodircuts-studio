import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import {
  captureFrameToBuffer,
  closeCaptureSession,
  createCaptureSession,
  createFileServer,
  createRenderJob,
  executeRenderJob,
  initializeSession,
} from "@hyperframes/producer";
import type { CaptureSession, FileServerHandle } from "@hyperframes/producer";
import {
  atomicWriteFile,
  canExportProject,
  checkDiskSpace,
  resolveNonOverwritePath,
  sha256File,
} from "@nodircuts/core";
import type { BrandKit, FormatSpec, Job, Project } from "@nodircuts/schema";
import { FORMAT_DIMENSIONS } from "@nodircuts/schema";
import { buildCompositionHtml, stageCompositionDir } from "./composition.js";
import {
  applyOfflineRenderEnv,
  closeFileServerSafely,
  getAppScratchRoot,
} from "./env.js";
import { normalizeLoudnessToMinus14Lufs } from "./ffmpeg.js";

export interface EnqueueExportRequest {
  jobId: string;
  project: Project;
  brandKit: BrandKit;
  outputDir: string;
  fileName: string;
  formatOverride?: FormatSpec;
  quality?: "draft" | "standard" | "high";
  minFreeDiskMb?: number;
  compositionHtml?: string;
}

interface QueuedExportTask {
  request: EnqueueExportRequest;
  abortController: AbortController;
  waiters: Array<{
    resolve: (job: Job) => void;
    reject: (err: Error) => void;
  }>;
}

function defaultFileExt(format: FormatSpec): string {
  if (format === "reel_1080x1920") return ".mp4";
  return ".png";
}

function normalizeOutputFileName(fileName: string, format: FormatSpec): string {
  const base = path.basename(fileName);
  return path.extname(base) ? base : `${base}${defaultFileExt(format)}`;
}

/**
 * Strictly concurrency=1 FIFO export queue (8 GB M2 RAM constraint).
 * Renders via HyperFrames and applies FFmpeg -14 LUFS loudness normalization,
 * writing outputs atomically with non-overwrite name-2 collision handling.
 */
export class ExportQueue {
  private readonly jobs: Map<string, Job>;
  private readonly pendingQueue: QueuedExportTask[] = [];
  private readonly tasksById = new Map<string, QueuedExportTask>();
  private activeTask: QueuedExportTask | null = null;
  private pumpScheduled = false;
  private shuttingDown = false;

  constructor(jobsMap?: Map<string, Job>) {
    this.jobs = jobsMap ?? new Map<string, Job>();
  }

  getJob(jobId: string): Job | undefined {
    return this.jobs.get(jobId);
  }

  getActiveJobCount(): number {
    let count = 0;
    for (const job of this.jobs.values()) {
      if (job.status === "queued" || job.status === "running") count++;
    }
    return count;
  }

  async enqueueExport(request: EnqueueExportRequest): Promise<{ job: Job; outputPathPreview: string }> {
    if (this.shuttingDown) {
      throw new Error("ExportQueue is shutting down and cannot accept new export jobs.");
    }

    const gate = canExportProject(request.project);
    if (!gate.ok) {
      throw new Error(gate.error.message);
    }

    const disk = await checkDiskSpace(request.outputDir, request.minFreeDiskMb);
    if (!disk.ok) {
      throw new Error(disk.error.message);
    }

    const targetFormat = request.formatOverride ?? request.project.format;
    const normalizedName = normalizeOutputFileName(request.fileName, targetFormat);
    const outputPathPreview = await resolveNonOverwritePath(
      path.join(request.outputDir, normalizedName),
    );

    const job: Job = {
      id: request.jobId,
      kind: "export",
      projectId: request.project.id,
      status: "queued",
      progress: 0,
      createdAt: new Date().toISOString(),
      outputPath: outputPathPreview,
      metadata: {
        rev: request.project.rev,
        format: targetFormat,
        stub: false,
      },
    };
    this.jobs.set(job.id, job);

    const task: QueuedExportTask = {
      request: { ...request, fileName: normalizedName },
      abortController: new AbortController(),
      waiters: [],
    };
    this.tasksById.set(job.id, task);
    this.pendingQueue.push(task);
    this.schedulePump();

    return { job, outputPathPreview };
  }

  cancelJob(jobId: string): boolean {
    const task = this.tasksById.get(jobId);
    const job = this.jobs.get(jobId);
    if (!task || !job) return false;
    if (job.status === "completed" || job.status === "failed" || job.status === "cancelled") {
      return false;
    }

    task.abortController.abort(new Error("Export cancelled"));

    // If still queued (not yet running), resolve waiters immediately.
    if (this.activeTask !== task) {
      const idx = this.pendingQueue.indexOf(task);
      if (idx >= 0) this.pendingQueue.splice(idx, 1);
      job.status = "cancelled";
      job.finishedAt = new Date().toISOString();
      job.error = "Cancelled before execution.";
      this.notifyWaiters(task, job);
      this.tasksById.delete(jobId);
    }
    return true;
  }

  async waitForJob(jobId: string, timeoutMs = 300_000): Promise<Job> {
    const existing = this.jobs.get(jobId);
    if (!existing) {
      throw new Error(`Job '${jobId}' not found.`);
    }
    if (
      existing.status === "completed" ||
      existing.status === "failed" ||
      existing.status === "cancelled"
    ) {
      return existing;
    }

    const task = this.tasksById.get(jobId);
    if (!task) return existing;

    return new Promise<Job>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for export job '${jobId}' after ${timeoutMs}ms.`));
      }, timeoutMs);
      timer.unref?.();

      task.waiters.push({
        resolve: (j) => {
          clearTimeout(timer);
          resolve(j);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
    });
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    const queuedIds = this.pendingQueue.map((t) => t.request.jobId);
    for (const id of queuedIds) {
      this.cancelJob(id);
    }
    if (this.activeTask) {
      const activeId = this.activeTask.request.jobId;
      this.cancelJob(activeId);
      await this.waitForJob(activeId, 15_000).catch(() => undefined);
    }
  }

  private schedulePump(): void {
    if (this.pumpScheduled || this.activeTask !== null) return;
    this.pumpScheduled = true;
    const timer = setTimeout(() => {
      this.pumpScheduled = false;
      void this.pump();
    }, 10);
    timer.unref?.();
  }

  private notifyWaiters(task: QueuedExportTask, job: Job): void {
    const snapshot = { ...job, metadata: { ...job.metadata } };
    for (const waiter of task.waiters) {
      waiter.resolve(snapshot);
    }
    task.waiters.length = 0;
  }

  private async pump(): Promise<void> {
    if (this.activeTask !== null) return;
    const nextTask = this.pendingQueue.shift();
    if (!nextTask) return;

    this.activeTask = nextTask;
    const job = this.jobs.get(nextTask.request.jobId)!;

    try {
      await this.runTask(nextTask, job);
    } finally {
      this.activeTask = null;
      this.tasksById.delete(nextTask.request.jobId);
      this.notifyWaiters(nextTask, job);
      if (this.pendingQueue.length > 0 && !this.shuttingDown) {
        this.schedulePump();
      }
    }
  }

  private async runTask(task: QueuedExportTask, job: Job): Promise<void> {
    const { request, abortController } = task;
    const startedMs = Date.now();
    job.status = "running";
    job.startedAt = new Date().toISOString();
    job.progress = 5;

    applyOfflineRenderEnv();

    const targetFormat = request.formatOverride ?? request.project.format;
    const ext = path.extname(request.fileName).toLowerCase();
    const isStillExport =
      ext === ".png" || (targetFormat !== "reel_1080x1920" && ext !== ".mp4");

    const scratchBase = getAppScratchRoot();
    await fs.mkdir(scratchBase, { recursive: true });
    const workDir = await fs.mkdtemp(
      path.join(scratchBase, `export-${job.id.slice(0, 12)}-${randomUUID().slice(0, 6)}-`),
    );

    try {
      if (abortController.signal.aborted) {
        throw new Error("Export cancelled");
      }

      const staged = await stageCompositionDir(workDir, request.project, request.brandKit, {
        // Export NEVER includes UI guide overlays.
        showGuides: false,
      });
      if (request.compositionHtml) {
        await fs.writeFile(staged.indexHtmlPath, request.compositionHtml, "utf8");
      }
      job.progress = 15;

      await fs.mkdir(request.outputDir, { recursive: true });

      if (isStillExport) {
        const dims = FORMAT_DIMENSIONS[targetFormat];
        const captureOutDir = path.join(workDir, "capture");
        await fs.mkdir(captureOutDir, { recursive: true });

        const slideTargets =
          targetFormat === "carousel_1080x1350" && request.project.slides.length > 0
            ? request.project.slides.map((s) => s.index)
            : [0];

        const outputs: string[] = [];
        for (let idx = 0; idx < slideTargets.length; idx++) {
          const slideIdx = slideTargets[idx]!;
          if (!request.compositionHtml && request.project.slides.length > 0) {
            const slideHtml = buildCompositionHtml(request.project, request.brandKit, {
              slideIndex: slideIdx,
              showGuides: false,
              baseFontHref: "./fonts",
              assetUrlMap: staged.assetUrlMap,
            });
            await fs.writeFile(staged.indexHtmlPath, slideHtml, "utf8");
          }

          let fileServer: FileServerHandle | null = null;
          let session: CaptureSession | null = null;
          try {
            fileServer = await createFileServer({
              projectDir: workDir,
              fps: { num: request.project.fps, den: 1 },
              allowOutsideProjectAssets: true,
            });
            session = await createCaptureSession(
              fileServer.url,
              captureOutDir,
              {
                width: dims.width,
                height: dims.height,
                fps: { num: request.project.fps, den: 1 },
                format: "png",
                compositionDurationSeconds: Math.max(0.1, request.project.duration),
                captureBeyondViewport: true,
              },
              null,
              { signal: abortController.signal },
            );
            await initializeSession(session);
            const captured = await captureFrameToBuffer(session, 0, 0);

            const parsed = path.parse(request.fileName);
            const candidateName =
              slideTargets.length > 1
                ? `${parsed.name}-slide-${slideIdx + 1}${parsed.ext || ".png"}`
                : `${parsed.name}${parsed.ext || ".png"}`;
            const finalPath = await resolveNonOverwritePath(
              path.join(request.outputDir, candidateName),
            );
            await atomicWriteFile(finalPath, captured.buffer);
            outputs.push(finalPath);
          } finally {
            if (session) await closeCaptureSession(session).catch(() => undefined);
            closeFileServerSafely(fileServer, "export-still");
          }
          job.progress = Math.min(95, 20 + Math.round(((idx + 1) / slideTargets.length) * 75));
        }

        const primaryOut = outputs[0]!;
        const sha256 = await sha256File(primaryOut);
        job.status = "completed";
        job.progress = 100;
        job.outputPath = primaryOut;
        job.outputSha256 = sha256;
        job.finishedAt = new Date().toISOString();
        job.metadata = {
          ...job.metadata,
          outputs,
          elapsedMs: Date.now() - startedMs,
          stub: false,
        };
        return;
      }

      // MP4 Video Export via HyperFrames + FFmpeg -14 LUFS loudnorm
      const rawMp4 = path.join(workDir, "raw-render.mp4");
      const normalizedMp4 = path.join(workDir, "normalized-render.mp4");

      const hfJob = createRenderJob({
        fps: request.project.fps,
        quality: request.quality ?? "standard",
        format: "mp4",
        workers: 1,
        strictness: "best-effort",
      });

      await executeRenderJob(
        hfJob,
        workDir,
        rawMp4,
        (progress) => {
          if (typeof progress.progress === "number") {
            job.progress = Math.min(82, 15 + Math.round(progress.progress * 67));
          }
        },
        abortController.signal,
      );

      if (abortController.signal.aborted) {
        throw new Error("Export cancelled");
      }

      job.progress = 85;
      const loudnorm = await normalizeLoudnessToMinus14Lufs(rawMp4, normalizedMp4, {
        signal: abortController.signal,
      });

      job.progress = 95;
      const finalPath = await resolveNonOverwritePath(
        path.join(request.outputDir, request.fileName),
      );
      const stagedFinalTmp = path.join(
        request.outputDir,
        `.${path.basename(finalPath)}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`,
      );
      try {
        await fs.copyFile(normalizedMp4, stagedFinalTmp);
        const fh = await fs.open(stagedFinalTmp, "r");
        await fh.sync().catch(() => undefined);
        await fh.close();
        await fs.rename(stagedFinalTmp, finalPath);
      } catch (moveErr) {
        await fs.unlink(stagedFinalTmp).catch(() => undefined);
        throw moveErr;
      }

      const outputSha256 = await sha256File(finalPath);
      job.status = "completed";
      job.progress = 100;
      job.outputPath = finalPath;
      job.outputSha256 = outputSha256;
      job.finishedAt = new Date().toISOString();
      job.metadata = {
        ...job.metadata,
        elapsedMs: Date.now() - startedMs,
        loudnormMethod: loudnorm.method,
        loudnessNormalized: loudnorm.normalized,
        measuredLufsBefore: loudnorm.measuredBefore.integratedLufs,
        measuredLufsAfter: loudnorm.measuredAfter.integratedLufs,
        truePeakDbfs: loudnorm.measuredAfter.truePeakDbfs,
        stub: false,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (abortController.signal.aborted) {
        job.status = "cancelled";
        job.error = msg;
      } else {
        job.status = "failed";
        job.error = msg;
      }
      job.finishedAt = new Date().toISOString();
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
