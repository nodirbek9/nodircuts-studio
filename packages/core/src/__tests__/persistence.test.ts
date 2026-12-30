import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDefaultProject } from "@nodircuts/schema";
import {
  assertAllowedPath,
  atomicWriteJson,
  checkDiskSpace,
  detectContentFolder,
  inspectImmutableAsset,
  loadProject,
  parseScriptYaml,
  resolveExportDestination,
  resolveNonOverwritePath,
  saveProject,
  sha256File,
} from "../index.js";

const FIXTURE_SCRIPT = path.resolve(
  import.meta.dirname,
  "../../../../tests/fixtures/namuna-script.yaml",
);

describe("@nodircuts/core persistence & content folder", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "nodircuts-m2-persist-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("writes atomically so a simulated crash before rename leaves prior project.json intact", async () => {
    const filePath = path.join(tmpDir, "project.json");
    await atomicWriteJson(filePath, { version: 1, title: "Safe" });

    await expect(
      atomicWriteJson(filePath, { version: 2, title: "Corrupted" }, { failBeforeRename: true }),
    ).rejects.toThrow("Simulated write failure before rename");

    const parsed = JSON.parse(await fs.readFile(filePath, "utf8"));
    expect(parsed).toEqual({ version: 1, title: "Safe" });

    // Confirm no leftover .tmp files
    const entries = await fs.readdir(tmpDir);
    expect(entries.some((e) => e.endsWith(".tmp"))).toBe(false);
  });

  it("retains strictly the latest 50 versions in .history/ after 60 saves", async () => {
    const projectDir = path.join(tmpDir, "proj-history");
    let project = createDefaultProject({
      id: "proj-hist",
      title: "Save 0",
      format: "reel_1080x1920",
      createdAt: "2026-12-30T03:00:00.000Z",
    });

    let lastRetained = 0;
    for (let i = 1; i <= 60; i++) {
      project = {
        ...project,
        rev: i,
        title: `Save ${i}`,
        updatedAt: new Date(Date.UTC(2026, 11, 30, 3, 0, i)).toISOString(),
      };
      const res = await saveProject(projectDir, project, { maxHistoryVersions: 50 });
      lastRetained = res.retainedHistoryCount;
    }

    expect(lastRetained).toBe(50);
    const files = (await fs.readdir(path.join(projectDir, ".history"))).sort();
    expect(files).toHaveLength(50);
    expect(files[0]).toMatch(/^000011_/);
    expect(files[49]).toMatch(/^000060_/);

    const loaded = await loadProject(projectDir);
    expect(loaded.rev).toBe(60);
    expect(loaded.title).toBe("Save 60");
  });

  it("keeps source media immutable (SHA-256 unchanged) and rejects traversal & symlink escapes", async () => {
    const allowedDir = path.join(tmpDir, "allowed");
    const outsideDir = path.join(tmpDir, "outside");
    await fs.mkdir(allowedDir, { recursive: true });
    await fs.mkdir(outsideDir, { recursive: true });

    const mediaPath = path.join(allowedDir, "clip.mp4");
    await fs.writeFile(mediaPath, Buffer.from("fake-immutable-media-bytes"));
    const beforeHash = await sha256File(mediaPath);

    const inspectRes = await inspectImmutableAsset(mediaPath, [allowedDir]);
    expect(inspectRes.ok).toBe(true);
    if (!inspectRes.ok) return;
    expect(inspectRes.sha256).toBe(beforeHash);
    expect(await sha256File(mediaPath)).toBe(beforeHash);

    // Path traversal rejected
    const traversal = await assertAllowedPath(`${allowedDir}/../outside/secret.mp4`, [
      allowedDir,
    ]);
    expect(traversal.ok).toBe(false);
    if (traversal.ok) return;
    expect(traversal.error.code).toBe("FORBIDDEN_PATH");

    // Symlink escape rejected
    const secretPath = path.join(outsideDir, "secret.mp4");
    await fs.writeFile(secretPath, "secret");
    const symlinkPath = path.join(allowedDir, "escape.mp4");
    await fs.symlink(secretPath, symlinkPath);

    const symlinkCheck = await assertAllowedPath(symlinkPath, [allowedDir]);
    expect(symlinkCheck.ok).toBe(false);
    if (symlinkCheck.ok) return;
    expect(symlinkCheck.error.code).toBe("FORBIDDEN_PATH");
  });

  it("supports content/<date-slug>/ convention and loose-files fallback with yaml@2.9.1", async () => {
    const fixtureRaw = await fs.readFile(FIXTURE_SCRIPT, "utf8");
    const parsedScript = parseScriptYaml(fixtureRaw);
    expect(parsedScript.isSample).toBe(true);
    expect(parsedScript.apostropheStyle).toBe("typographic");
    expect(parsedScript.segments.length).toBeGreaterThanOrEqual(5);

    const contentDir = path.join(tmpDir, "content", "2026-12-30-namuna");
    await fs.mkdir(contentDir, { recursive: true });
    await fs.writeFile(path.join(contentDir, "script.yaml"), fixtureRaw);
    await fs.writeFile(path.join(contentDir, "talk.mp4"), "video");

    const detected = await detectContentFolder(contentDir);
    expect(detected.mode).toBe("content_folder");
    expect(detected.slug).toBe("2026-12-30-namuna");
    expect(detected.scriptPath).toBe(path.join(contentDir, "script.yaml"));
    expect(detected.videoPath).toBe(path.join(contentDir, "talk.mp4"));

    const fallbackDir = path.join(tmpDir, "exports");
    expect(resolveExportDestination(detected, fallbackDir, "final.mp4")).toBe(
      path.join(contentDir, "final.mp4"),
    );

    const looseDir = path.join(tmpDir, "random-loose-folder");
    await fs.mkdir(looseDir, { recursive: true });
    await fs.writeFile(path.join(looseDir, "clip.mp4"), "video");
    const looseDetected = await detectContentFolder(looseDir);
    expect(looseDetected.mode).toBe("loose_files");
    expect(resolveExportDestination(looseDetected, fallbackDir, "final.mp4")).toBe(
      path.join(fallbackDir, "final.mp4"),
    );
  });

  it("never overwrites exports (name-2, name-3) and checks free disk space", async () => {
    const target = path.join(tmpDir, "reel.mp4");
    expect(await resolveNonOverwritePath(target)).toBe(target);
    await fs.writeFile(target, "v1");
    expect(await resolveNonOverwritePath(target)).toBe(path.join(tmpDir, "reel-2.mp4"));
    await fs.writeFile(path.join(tmpDir, "reel-2.mp4"), "v2");
    expect(await resolveNonOverwritePath(target)).toBe(path.join(tmpDir, "reel-3.mp4"));

    const diskOk = await checkDiskSpace(tmpDir, 1);
    expect(diskOk.ok).toBe(true);

    const diskFail = await checkDiskSpace(tmpDir, Number.MAX_SAFE_INTEGER);
    expect(diskFail.ok).toBe(false);
    if (diskFail.ok) return;
    expect(diskFail.error.code).toBe("LOW_DISK");
  });
});
