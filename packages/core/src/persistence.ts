import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { EngineError, Project } from "@nodircuts/schema";
import { ProjectSchema } from "@nodircuts/schema";

export const DEFAULT_MAX_HISTORY_VERSIONS = 50;
export const DEFAULT_MIN_FREE_DISK_MB = 1024;

export interface AtomicWriteOptions {
  /** Test hook to simulate a crash before rename */
  failBeforeRename?: boolean;
}

/**
 * Atomic file write: write temp file in same directory -> fsync -> close -> rename -> best-effort dir fsync.
 */
export async function atomicWriteFile(
  targetPath: string,
  data: string | Uint8Array,
  options?: AtomicWriteOptions,
): Promise<void> {
  const dir = path.dirname(targetPath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(targetPath)}.${process.pid}.${randomUUID()}.tmp`,
  );

  let fh: fs.FileHandle | null = null;
  try {
    fh = await fs.open(tmpPath, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_TRUNC, 0o600);
    await fh.writeFile(data);
    await fh.sync();
    await fh.close();
    fh = null;

    if (options?.failBeforeRename) {
      throw new Error("Simulated write failure before rename");
    }

    await fs.rename(tmpPath, targetPath);

    try {
      const dirFh = await fs.open(dir, "r");
      await dirFh.sync();
      await dirFh.close();
    } catch {
      // Directory fsync is best-effort on filesystems that disallow it.
    }
  } catch (err) {
    if (fh) {
      await fh.close().catch(() => undefined);
    }
    await fs.unlink(tmpPath).catch(() => undefined);
    throw err;
  }
}

export async function atomicWriteJson(
  targetPath: string,
  value: unknown,
  options?: AtomicWriteOptions,
): Promise<void> {
  const json = `${JSON.stringify(value, null, 2)}\n`;
  await atomicWriteFile(targetPath, json, options);
}

/**
 * Save project.json atomically and record a snapshot inside .history/,
 * pruning oldest versions so at most `maxHistoryVersions` (default 50) remain.
 */
export async function saveProject(
  projectDir: string,
  project: Project,
  options?: { maxHistoryVersions?: number; failBeforeRename?: boolean },
): Promise<{ projectJsonPath: string; historyPath: string; retainedHistoryCount: number }> {
  const validated = ProjectSchema.parse(project);
  const projectJsonPath = path.join(projectDir, "project.json");
  const historyDir = path.join(projectDir, ".history");
  const maxHistory = options?.maxHistoryVersions ?? DEFAULT_MAX_HISTORY_VERSIONS;

  await atomicWriteJson(projectJsonPath, validated, {
    failBeforeRename: options?.failBeforeRename,
  });

  await fs.mkdir(historyDir, { recursive: true });
  const existing = (await fs.readdir(historyDir))
    .filter((name) => name.endsWith(".json"))
    .sort();

  const lastFile = existing[existing.length - 1];
  const lastSeq = lastFile ? Number.parseInt(lastFile.split("_")[0] ?? "0", 10) || 0 : 0;
  const nextSeq = String(lastSeq + 1).padStart(6, "0");
  const safeIso = validated.updatedAt.replace(/[:.]/g, "-");
  const historyPath = path.join(historyDir, `${nextSeq}_${safeIso}.json`);

  await atomicWriteJson(historyPath, validated);

  const updated = (await fs.readdir(historyDir))
    .filter((name) => name.endsWith(".json"))
    .sort();

  if (updated.length > maxHistory) {
    const toRemove = updated.slice(0, updated.length - maxHistory);
    for (const fileName of toRemove) {
      await fs.unlink(path.join(historyDir, fileName)).catch(() => undefined);
    }
  }

  const finalHistory = (await fs.readdir(historyDir)).filter((name) => name.endsWith(".json"));
  return {
    projectJsonPath,
    historyPath,
    retainedHistoryCount: finalHistory.length,
  };
}

export async function loadProject(projectDir: string): Promise<Project> {
  const projectJsonPath = path.join(projectDir, "project.json");
  const raw = await fs.readFile(projectJsonPath, "utf8");
  return ProjectSchema.parse(JSON.parse(raw));
}

async function resolveDeepestExistingRealpath(inputPath: string): Promise<string> {
  const resolved = path.resolve(inputPath);
  const trailingParts: string[] = [];
  let current = resolved;

  while (true) {
    try {
      const real = await fs.realpath(current);
      return trailingParts.length > 0
        ? path.join(real, ...trailingParts.reverse())
        : real;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) {
        return resolved;
      }
      trailingParts.push(path.basename(current));
      current = parent;
    }
  }
}

function isInsideRoot(candidate: string, root: string): boolean {
  const normalizedRoot = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  return candidate === root || candidate.startsWith(normalizedRoot);
}

/**
 * Enforce owner-added folder allowlist using realpath resolution (blocks ../ and symlink escapes).
 */
export async function assertAllowedPath(
  targetPath: string,
  allowedFolders: readonly string[],
): Promise<{ ok: true; realPath: string } | { ok: false; error: EngineError }> {
  if (allowedFolders.length === 0) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN_PATH",
        message: "No allowed folders are configured in Nodircuts Studio.",
        fixHint: "Add at least one folder in Sozlamalar before accessing local files.",
      },
    };
  }

  if (targetPath.split(/[\\/]/).includes("..")) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN_PATH",
        message: `Path traversal ('..') is forbidden: ${targetPath}`,
        fixHint: "Pass an absolute path inside an owner-added allowed folder.",
      },
    };
  }

  const candidateReal = await resolveDeepestExistingRealpath(targetPath);

  for (const folder of allowedFolders) {
    try {
      const rootReal = await fs.realpath(folder);
      if (isInsideRoot(candidateReal, rootReal)) {
        return { ok: true, realPath: candidateReal };
      }
    } catch {
      // Ignore missing allowlist root when checking other roots.
    }
  }

  return {
    ok: false,
    error: {
      code: "FORBIDDEN_PATH",
      message: `Access denied: '${targetPath}' is outside owner-added allowed folders.`,
      fixHint: "Move the file into an allowed folder or add its parent folder in Sozlamalar.",
    },
  };
}

export async function sha256File(filePath: string): Promise<string> {
  const buf = await fs.readFile(filePath);
  return createHash("sha256").update(buf).digest("hex");
}

/**
 * Record an immutable source asset by allowlist verification + SHA-256 digest.
 * Source media is never modified.
 */
export async function inspectImmutableAsset(
  filePath: string,
  allowedFolders: readonly string[],
): Promise<{ ok: true; realPath: string; sha256: string; sizeBytes: number } | { ok: false; error: EngineError }> {
  const check = await assertAllowedPath(filePath, allowedFolders);
  if (!check.ok) return check;

  try {
    const stat = await fs.stat(check.realPath);
    if (!stat.isFile()) {
      return {
        ok: false,
        error: {
          code: "ASSET_NOT_FOUND",
          message: `Asset path is not a regular file: ${check.realPath}`,
          fixHint: "Provide the path to an existing media, SRT, or script file.",
        },
      };
    }
    const sha256 = await sha256File(check.realPath);
    return { ok: true, realPath: check.realPath, sha256, sizeBytes: stat.size };
  } catch {
    return {
      ok: false,
      error: {
        code: "ASSET_NOT_FOUND",
        message: `Asset file not found: ${filePath}`,
        fixHint: "Verify the file path exists inside an owner-added allowed folder.",
      },
    };
  }
}

/**
 * Non-overwrite export filename resolver: reel.mp4 -> reel-2.mp4 -> reel-3.mp4.
 */
export async function resolveNonOverwritePath(desiredPath: string): Promise<string> {
  const parsed = path.parse(desiredPath);
  let candidate = desiredPath;
  let counter = 2;

  while (true) {
    try {
      await fs.access(candidate);
      candidate = path.join(parsed.dir, `${parsed.name}-${counter}${parsed.ext}`);
      counter += 1;
    } catch {
      return candidate;
    }
  }
}

export async function getFreeDiskMb(targetDir: string): Promise<number | null> {
  try {
    const statfs = await fs.statfs(targetDir);
    return Math.floor((statfs.bavail * statfs.bsize) / (1024 * 1024));
  } catch {
    return null;
  }
}

export async function checkDiskSpace(
  targetDir: string,
  minFreeMb: number = DEFAULT_MIN_FREE_DISK_MB,
): Promise<{ ok: true; freeDiskMb: number | null } | { ok: false; error: EngineError }> {
  const freeDiskMb = await getFreeDiskMb(targetDir);
  if (freeDiskMb !== null && freeDiskMb < minFreeMb) {
    return {
      ok: false,
      error: {
        code: "LOW_DISK",
        message: `Low disk space: ${freeDiskMb} MB free (minimum required: ${minFreeMb} MB).`,
        fixHint: "Free disk space or clean old exports in Sozlamalar before exporting.",
        details: { freeDiskMb, minFreeMb },
      },
    };
  }
  return { ok: true, freeDiskMb };
}
