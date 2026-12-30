import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MCP_TOOL_NAMES } from "@nodircuts/schema";
import {
  createLocalStudioHostHandler,
  createStudioMcpServer,
  createStudioSocketHost,
  StudioSocketClient,
} from "../index.js";
import type { StudioSocketHostHandle } from "../index.js";

const FIXTURE_SCRIPT = path.resolve(
  import.meta.dirname,
  "../../../../tests/fixtures/namuna-script.yaml",
);
const FIXTURE_SRT = path.resolve(
  import.meta.dirname,
  "../../../../tests/fixtures/namuna-captions.srt",
);

describe("@nodircuts/mcp contract tests over real Unix domain socket", () => {
  let tmpDir: string;
  let allowedDir: string;
  let outsideDir: string;
  let sockPath: string;
  let host: StudioSocketHostHandle | null = null;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "nodircuts-m2-mcp-"));
    allowedDir = path.join(tmpDir, "allowed");
    outsideDir = path.join(tmpDir, "outside");
    await fs.mkdir(allowedDir, { recursive: true });
    await fs.mkdir(outsideDir, { recursive: true });
    sockPath = path.join(tmpDir, "run", "studio.sock");
  });

  afterEach(async () => {
    if (host) {
      await host.close();
      host = null;
    }
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("registers the exact 15 MCP tools and omits delete/settings/approve tools", () => {
    const server = createStudioMcpServer({ socketPath: sockPath });
    const internal = server as unknown as {
      _registeredTools?: Record<string, unknown>;
    };
    const registered = Object.keys(internal._registeredTools ?? {}).sort();
    expect(registered).toEqual([...MCP_TOOL_NAMES].sort());
    expect(registered).toHaveLength(15);

    for (const forbidden of [
      "delete_project",
      "remove_project",
      "update_settings",
      "set_settings",
      "approve_project",
      "approve_draft",
      "approve_review",
    ]) {
      expect(registered).not.toContain(forbidden);
    }
  });

  it("creates Unix socket with mode 0600 and exercises all 15 tools end-to-end", async () => {
    const sampleScript = path.join(allowedDir, "script.yaml");
    const sampleSrt = path.join(allowedDir, "captions.srt");
    const sampleVideo = path.join(allowedDir, "talk.mp4");
    await fs.copyFile(FIXTURE_SCRIPT, sampleScript);
    await fs.copyFile(FIXTURE_SRT, sampleSrt);
    await fs.writeFile(sampleVideo, Buffer.from("namuna-video-bytes"));

    const secretOutside = path.join(outsideDir, "secret.mp4");
    await fs.writeFile(secretOutside, Buffer.from("secret"));
    const symlinkEscape = path.join(allowedDir, "escape.mp4");
    await fs.symlink(secretOutside, symlinkEscape);

    const controller = createLocalStudioHostHandler({
      socketPath: sockPath,
      settings: { allowedFolders: [allowedDir] },
    });
    host = await createStudioSocketHost(controller.handler, { socketPath: sockPath });

    // Verify Unix socket mode is strictly 0600
    const stat = await fs.stat(sockPath);
    expect(stat.mode & 0o777).toBe(0o600);

    const client = new StudioSocketClient({ socketPath: sockPath });

    // 1. studio_status
    const status = await client.call<{ running: boolean; readiness: string }>("studio_status");
    expect(status.ok).toBe(true);
    if (!status.ok) return;
    expect(status.result.running).toBe(true);
    expect(status.result.readiness).toBe("ready");

    // 5. list_templates
    const templates = await client.call<{ templates: Array<{ id: string }> }>("list_templates");
    expect(templates.ok).toBe(true);
    if (!templates.ok) return;
    expect(templates.result.templates).toHaveLength(6);

    // 6. get_brand_kit
    const brand = await client.call<{ brandKit: { apostropheStyle: string } }>("get_brand_kit");
    expect(brand.ok).toBe(true);
    if (!brand.ok) return;
    expect(brand.result.brandKit.apostropheStyle).toBe("typographic");

    // 3. create_project
    const created = await client.call<{ project: { id: string; rev: number } }>("create_project", {
      title: "Namuna Scenario A",
      format: "reel_1080x1920",
      templateId: "talking-head-reel",
      targetFolder: allowedDir,
      scriptPath: sampleScript,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const projectId = created.result.project.id;
    let rev = created.result.project.rev;

    // 2. list_projects
    const listed = await client.call<{ total: number }>("list_projects");
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.result.total).toBe(1);

    // 7. import_asset (allowed succeeds, symlink escape rejected with FORBIDDEN_PATH)
    const badImport = await client.call("import_asset", { projectId, path: symlinkEscape });
    expect(badImport.ok).toBe(false);
    if (!badImport.ok) {
      expect(badImport.error.code).toBe("FORBIDDEN_PATH");
    }

    const imported = await client.call<{ assetId: string; rev: number }>("import_asset", {
      projectId,
      path: sampleVideo,
      kind: "video",
      sourceAttribution: "Namuna local fixture",
      permissionConfirmed: true,
    });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    rev = imported.result.rev;

    // 8. apply_commands: dry_run does not advance rev
    const dryRun = await client.call<{ dryRun: boolean; rev: number; appliedCount: number }>(
      "apply_commands",
      {
        projectId,
        author: "claude",
        expected_rev: rev,
        dry_run: true,
        batch: [{ type: "project.update", patch: { title: "Dry Run Title" } }],
      },
    );
    expect(dryRun.ok).toBe(true);
    if (!dryRun.ok) return;
    expect(dryRun.result.dryRun).toBe(true);
    expect(dryRun.result.rev).toBe(rev);
    expect(dryRun.result.appliedCount).toBe(1);

    // apply_commands: real draft batch
    const applied = await client.call<{ rev: number; pendingDraftCount: number }>(
      "apply_commands",
      {
        projectId,
        author: "claude",
        expected_rev: rev,
        dry_run: false,
        batch: [
          { type: "project.update", patch: { title: "Drafted Reel Title" } },
          {
            type: "layer.add",
            layer: {
              id: "hook-layer",
              type: "text",
              frame: { x: 65, y: 300, width: 895, height: 140, rotation: 0 },
              start: 0,
              end: 3,
              style: {},
              text: "Namuna: yangi o\u02BBzgarish",
              locked: false,
              createdBy: "claude",
            },
          },
        ],
      },
    );
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const staleRev = rev;
    rev = applied.result.rev;
    expect(applied.result.pendingDraftCount).toBe(2);

    // stale expected_rev refused with STALE_REV
    const stale = await client.call("apply_commands", {
      projectId,
      author: "claude",
      expected_rev: staleRev,
      batch: [{ type: "project.update", patch: { duration: 12 } }],
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.error.code).toBe("STALE_REV");
      expect(stale.error.currentRev).toBe(rev);
    }

    // 9. set_captions: paid ASR refused by default
    const asrDenied = await client.call("set_captions", {
      projectId,
      expected_rev: rev,
      timingMode: "paid_asr",
    });
    expect(asrDenied.ok).toBe(false);
    if (!asrDenied.ok) {
      expect(asrDenied.error.code).toBe("ASR_DISABLED_SHOW_PRICE");
    }

    // set_captions from allowlisted SRT succeeds
    const capsRes = await client.call<{ rev: number; captionCount: number; timingModeUsed: string }>(
      "set_captions",
      {
        projectId,
        expected_rev: rev,
        srtPath: sampleSrt,
      },
    );
    expect(capsRes.ok).toBe(true);
    if (!capsRes.ok) return;
    rev = capsRes.result.rev;
    expect(capsRes.result.captionCount).toBeGreaterThan(0);
    expect(capsRes.result.timingModeUsed).toBe("srt");

    // 4. get_project
    const fetched = await client.call<{
      pendingDraftCount: number;
      effectiveProject?: { title: string };
    }>("get_project", { projectId, includeDraft: true });
    expect(fetched.ok).toBe(true);
    if (!fetched.ok) return;
    expect(fetched.result.pendingDraftCount).toBeGreaterThan(0);
    expect(fetched.result.effectiveProject?.title).toBe("Drafted Reel Title");

    // 10. render_frames (cap <= 6 enforced)
    const frames = await client.call<{ frames: Array<{ mimeType: string; stub: boolean }> }>(
      "render_frames",
      {
        projectId,
        timestamps: [0.5, 2.0, 4.5],
      },
    );
    expect(frames.ok).toBe(true);
    if (!frames.ok) return;
    expect(frames.result.frames).toHaveLength(3);
    expect(frames.result.frames[0]?.mimeType).toBe("image/png");

    // Test >6 cap via McpServer tool validation path
    const mcp = createStudioMcpServer({ socketPath: sockPath });
    const renderTool = (
      mcp as unknown as {
        _registeredTools: Record<
          string,
          { inputSchema: { safeParse: (v: unknown) => { success: boolean } } }
        >;
      }
    )._registeredTools["render_frames"]!;
    expect(
      renderTool.inputSchema.safeParse({
        projectId,
        timestamps: [0, 1, 2, 3, 4, 5, 6],
      }).success,
    ).toBe(false);

    // 11. check_quality
    const qc = await client.call<{ status: string; report: { checks: unknown[] } }>(
      "check_quality",
      { projectId, includeDraft: true },
    );
    expect(qc.ok).toBe(true);
    if (!qc.ok) return;
    expect(qc.result.status).toBe("completed");
    expect(qc.result.report.checks.length).toBeGreaterThanOrEqual(12);

    // 12. request_review
    const reqRev = await client.call<{ review: { id: string; status: string } }>(
      "request_review",
      {
        projectId,
        summary: "Scenario A draft ready for review",
        highlights: ["Hook added", "Uzbek captions from SRT"],
        touchedLayerIds: ["hook-layer"],
      },
    );
    expect(reqRev.ok).toBe(true);
    if (!reqRev.ok) return;
    expect(reqRev.result.review.status).toBe("pending");

    // 13. get_review
    const getRev = await client.call<{ review: { id: string } | null }>("get_review", {
      projectId,
      reviewId: reqRev.result.review.id,
    });
    expect(getRev.ok).toBe(true);
    if (!getRev.ok) return;
    expect(getRev.result.review?.id).toBe(reqRev.result.review.id);

    // 14. export_project refused before owner approval
    const exportBlocked = await client.call("export_project", { projectId });
    expect(exportBlocked.ok).toBe(false);
    if (!exportBlocked.ok) {
      expect(exportBlocked.error.code).toBe("NOT_APPROVED");
    }

    // Owner approves via desktop/core controller (NOT an MCP tool)
    controller.approveProjectAsOwner(projectId);

    const exported = await client.call<{ jobId: string; status: string }>("export_project", {
      projectId,
      outputFolder: allowedDir,
      fileName: "namuna-final.mp4",
    });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    expect(exported.result.status).toBe("queued");

    // 15. get_job
    const job = await client.call<{ job: { id: string; status: string } }>("get_job", {
      jobId: exported.result.jobId,
    });
    expect(job.ok).toBe(true);
    if (!job.ok) return;
    expect(job.result.job.id).toBe(exported.result.jobId);
    expect(job.result.job.status).toBe("queued");
  });

  it("returns a clear closed-app error offering to open Studio when socket is missing", async () => {
    const missingSock = path.join(tmpDir, "nonexistent.sock");
    const client = new StudioSocketClient({ socketPath: missingSock });
    const res = await client.call("studio_status");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe("STUDIO_CLOSED");
    expect(res.error.message).toContain("Nodircuts Studio");
    expect(res.error.fixHint).toContain("open -a");
  });

  it("enforces request timeout cleanly when host hangs", async () => {
    host = await createStudioSocketHost(
      async () => {
        await new Promise((r) => setTimeout(r, 500));
        return { ok: true, result: { late: true } };
      },
      { socketPath: sockPath },
    );

    const client = new StudioSocketClient({ socketPath: sockPath, timeoutMs: 120 });
    const res = await client.call("studio_status");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error.code).toBe("TIMEOUT");
  });
});
