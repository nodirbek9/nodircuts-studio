import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MCP_TOOL_NAMES } from "@nodircuts/schema";
import { measureLoudness } from "@nodircuts/render";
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
const FIXTURE_VIDEO_10S = path.resolve(
  import.meta.dirname,
  "../../../../tests/fixtures/namuna-10s.mp4",
);

describe("@nodircuts/mcp contract tests over real Unix domain socket", () => {
  let tmpDir: string;
  let allowedDir: string;
  let outsideDir: string;
  let sockPath: string;
  let host: StudioSocketHostHandle | null = null;
  let activeController: { close: () => Promise<void> } | null = null;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "nodircuts-m2-mcp-"));
    allowedDir = path.join(tmpDir, "allowed");
    outsideDir = path.join(tmpDir, "outside");
    await fs.mkdir(allowedDir, { recursive: true });
    await fs.mkdir(outsideDir, { recursive: true });
    sockPath = path.join(tmpDir, "run", "studio.sock");
  });

  afterEach(async () => {
    if (activeController) {
      await activeController.close();
      activeController = null;
    }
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
    activeController = controller;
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

    // 10. render_frames (cap <= 6 enforced; real HyperFrames PNGs, stub: false)
    const frames = await client.call<{
      frames: Array<{ mimeType: string; stub: boolean; dataBase64: string; width: number; height: number }>;
    }>("render_frames", {
      projectId,
      timestamps: [0.5, 2.0, 4.5],
    });
    expect(frames.ok).toBe(true);
    if (!frames.ok) return;
    expect(frames.result.frames).toHaveLength(3);
    expect(frames.result.frames[0]?.mimeType).toBe("image/png");
    expect(frames.result.frames[0]?.stub).toBe(false);
    expect(frames.result.frames[0]?.width).toBeGreaterThan(1);
    const pngBytes = Buffer.from(frames.result.frames[0]!.dataBase64, "base64");
    expect(pngBytes.subarray(0, 4).toString("hex")).toBe("89504e47");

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

    // 11. check_quality (real 12 checks; missing_fonts & contrast measured)
    const qc = await client.call<{
      status: string;
      report: { checks: Array<{ id: string; measured: boolean; status: string }> };
    }>("check_quality", { projectId, includeDraft: true });
    expect(qc.ok).toBe(true);
    if (!qc.ok) return;
    expect(qc.result.status).toBe("completed");
    expect(qc.result.report.checks.length).toBeGreaterThanOrEqual(12);
    const fontsCheck = qc.result.report.checks.find((c) => c.id === "missing_fonts");
    const contrastCheck = qc.result.report.checks.find((c) => c.id === "contrast");
    expect(fontsCheck?.measured).toBe(true);
    expect(fontsCheck?.status).toBe("pass");
    expect(contrastCheck?.measured).toBe(true);
    expect(contrastCheck?.status).toBe("pass");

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
    expect(["queued", "running", "completed"]).toContain(job.result.job.status);
  }, 45_000);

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

  it("exercises all 15 MCP tools end-to-end through real McpServer JSON-RPC (InMemoryTransport)", async () => {
    const sampleScript = path.join(allowedDir, "script.yaml");
    const sampleSrt = path.join(allowedDir, "captions.srt");
    const sampleVideo = path.join(allowedDir, "talk.mp4");
    await fs.copyFile(FIXTURE_SCRIPT, sampleScript);
    await fs.copyFile(FIXTURE_SRT, sampleSrt);
    await fs.writeFile(sampleVideo, Buffer.from("namuna-video-bytes"));

    const controller = createLocalStudioHostHandler({
      socketPath: sockPath,
      settings: { allowedFolders: [allowedDir] },
    });
    activeController = controller;
    host = await createStudioSocketHost(controller.handler, { socketPath: sockPath });

    const mcpServer = createStudioMcpServer({ socketPath: sockPath });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    let nextRpcId = 1;
    const pending = new Map<
      number,
      { resolve: (msg: Record<string, unknown>) => void; reject: (err: Error) => void }
    >();

    clientTransport.onmessage = (msg) => {
      const m = msg as unknown as Record<string, unknown>;
      if (typeof m.id === "number") {
        const waiter = pending.get(m.id);
        if (waiter) {
          pending.delete(m.id);
          waiter.resolve(m);
        }
      }
    };

    const rpc = async (method: string, params: Record<string, unknown> = {}) => {
      const id = nextRpcId++;
      const promise = new Promise<Record<string, unknown>>((resolve, reject) => {
        pending.set(id, { resolve, reject });
      });
      await clientTransport.send({ jsonrpc: "2.0", id, method, params });
      return promise;
    };

    const callTool = async (name: string, args: Record<string, unknown> = {}) => {
      const resp = await rpc("tools/call", { name, arguments: args });
      expect(resp.error).toBeUndefined();
      return resp.result as {
        isError?: boolean;
        content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>;
        structuredContent?: Record<string, unknown>;
      };
    };

    await mcpServer.connect(serverTransport);
    await clientTransport.start();

    try {
      const initResp = await rpc("initialize", {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "contract-test-client", version: "1.0.0" },
      });
      expect((initResp.result as { serverInfo: { name: string } }).serverInfo.name).toBe(
        "nodircuts-studio",
      );
      await clientTransport.send({ jsonrpc: "2.0", method: "notifications/initialized", params: {} });

      // tools/list returns exact 15 tools from docs/ARCHITECTURE.md
      const listResp = await rpc("tools/list", {});
      const tools = (listResp.result as { tools: Array<{ name: string }> }).tools;
      expect(tools.map((t) => t.name).sort()).toEqual([...MCP_TOOL_NAMES].sort());
      expect(tools).toHaveLength(15);

      // 1. studio_status
      const statusRes = await callTool("studio_status");
      expect(statusRes.isError).toBeUndefined();
      expect(statusRes.structuredContent?.running).toBe(true);
      expect(statusRes.structuredContent?.readiness).toBe("ready");

      // 2. list_projects (empty)
      const listEmpty = await callTool("list_projects");
      expect(listEmpty.structuredContent?.total).toBe(0);

      // 3. create_project (and unknown templateId refusal)
      const badTpl = await callTool("create_project", {
        title: "Bad Tpl",
        format: "reel_1080x1920",
        templateId: "nonexistent-template",
      });
      expect(badTpl.isError).toBe(true);
      expect(badTpl.content[0]?.text).toContain("NOT_FOUND");

      const created = await callTool("create_project", {
        title: "Namuna MCP Protocol Test",
        format: "reel_1080x1920",
        templateId: "talking-head-reel",
        targetFolder: allowedDir,
        scriptPath: sampleScript,
      });
      expect(created.isError).toBeUndefined();
      const project = created.structuredContent?.project as { id: string; rev: number };
      expect(project.rev).toBe(0);

      // list_projects now shows 1 project
      const listOne = await callTool("list_projects", { format: "reel_1080x1920", limit: 10 });
      expect(listOne.structuredContent?.total).toBe(1);

      // 4. get_project (missing -> NOT_FOUND, valid -> project)
      const missingProj = await callTool("get_project", { projectId: "missing-id" });
      expect(missingProj.isError).toBe(true);
      expect(missingProj.content[0]?.text).toContain("NOT_FOUND");

      const fetched = await callTool("get_project", { projectId: project.id, includeDraft: true });
      expect((fetched.structuredContent?.project as { id: string }).id).toBe(project.id);

      // 5. list_templates
      const tpls = await callTool("list_templates", {});
      expect(tpls.structuredContent?.templates as unknown[]).toHaveLength(6);

      // 6. get_brand_kit
      const brand = await callTool("get_brand_kit", { projectId: project.id });
      expect((brand.structuredContent?.brandKit as { apostropheStyle: string }).apostropheStyle).toBe(
        "typographic",
      );

      // 7. import_asset
      const imp = await callTool("import_asset", {
        projectId: project.id,
        path: sampleVideo,
        kind: "video",
        sourceAttribution: "Namuna fixture",
        permissionConfirmed: true,
      });
      expect(imp.isError).toBeUndefined();
      let rev = imp.structuredContent?.rev as number;

      // 8. apply_commands (claude + antigravity drafts, dry_run, STALE_REV)
      const dry = await callTool("apply_commands", {
        projectId: project.id,
        author: "antigravity",
        expected_rev: rev,
        dry_run: true,
        batch: [{ type: "project.update", patch: { title: "Dry Title" } }],
      });
      expect(dry.structuredContent?.dryRun).toBe(true);
      expect(dry.structuredContent?.rev).toBe(rev);

      const applied = await callTool("apply_commands", {
        projectId: project.id,
        author: "claude",
        expected_rev: rev,
        dry_run: false,
        batch: [
          { type: "project.update", patch: { title: "Drafted via MCP" } },
          {
            type: "layer.add",
            layer: {
              id: "hook-1",
              type: "text",
              frame: { x: 65, y: 300, width: 800, height: 140, rotation: 0 },
              start: 0,
              end: 3,
              style: {},
              text: "Namuna matn",
              locked: false,
              createdBy: "claude",
            },
          },
        ],
      });
      expect(applied.isError).toBeUndefined();
      const staleRev = rev;
      rev = applied.structuredContent?.rev as number;

      const staleApply = await callTool("apply_commands", {
        projectId: project.id,
        author: "claude",
        expected_rev: staleRev,
        batch: [{ type: "project.update", patch: { duration: 15 } }],
      });
      expect(staleApply.isError).toBe(true);
      expect(staleApply.content[0]?.text).toContain("STALE_REV");

      // 9. set_captions (stale rev refused, captions[] normalized to U+02BB/U+02BC, srtPath works)
      const staleCaps = await callTool("set_captions", {
        projectId: project.id,
        expected_rev: staleRev,
        captions: [
          { id: "c1", text: "o'zgarish ma'lumot", start: 0, end: 1.5, emphasis: [], source: "script" },
        ],
      });
      expect(staleCaps.isError).toBe(true);
      expect(staleCaps.content[0]?.text).toContain("STALE_REV");

      const directCaps = await callTool("set_captions", {
        projectId: project.id,
        expected_rev: rev,
        captions: [
          { id: "c1", text: "o'zgarish ma'lumot", start: 0, end: 1.5, emphasis: [], source: "script" },
        ],
      });
      expect(directCaps.isError).toBeUndefined();
      rev = directCaps.structuredContent?.rev as number;

      const afterCaps = await callTool("get_project", { projectId: project.id, includeDraft: true });
      const effCaptions = (afterCaps.structuredContent?.effectiveProject as { captions: Array<{ text: string }> })
        .captions;
      expect(effCaptions[0]?.text).toBe("o\u02BBzgarish ma\u02BClumot");

      // 10. render_frames (returns real image content blocks + metadata text block; >6 fails schema)
      const rendered = await callTool("render_frames", {
        projectId: project.id,
        timestamps: [0.2, 1.0],
        includeDraft: true,
      });
      expect(rendered.isError).toBeUndefined();
      const imageBlocks = rendered.content.filter((c) => c.type === "image");
      expect(imageBlocks).toHaveLength(2);
      expect(imageBlocks[0]?.mimeType).toBe("image/png");

      const tooManyFrames = await rpc("tools/call", {
        name: "render_frames",
        arguments: { projectId: project.id, timestamps: [0, 1, 2, 3, 4, 5, 6] },
      });
      expect(
        tooManyFrames.error !== undefined ||
          (tooManyFrames.result as { isError?: boolean } | undefined)?.isError === true,
      ).toBe(true);

      // 11. check_quality
      const qc = await callTool("check_quality", { projectId: project.id, includeDraft: true });
      expect(qc.isError).toBeUndefined();
      expect((qc.structuredContent?.report as { checks: unknown[] }).checks.length).toBeGreaterThanOrEqual(
        12,
      );

      // 12. request_review
      const revReq = await callTool("request_review", {
        projectId: project.id,
        summary: "Draft ready",
        highlights: ["Hook + captions"],
        touchedLayerIds: ["hook-1"],
      });
      expect(revReq.isError).toBeUndefined();
      const reviewId = (revReq.structuredContent?.review as { id: string }).id;

      // 13. get_review (missing reviewId -> NOT_FOUND, valid -> review + currentRev/approvedRev)
      const missingRev = await callTool("get_review", {
        projectId: project.id,
        reviewId: "review-does-not-exist",
      });
      expect(missingRev.isError).toBe(true);
      expect(missingRev.content[0]?.text).toContain("NOT_FOUND");

      const gotRev = await callTool("get_review", { projectId: project.id, reviewId });
      expect((gotRev.structuredContent?.review as { id: string }).id).toBe(reviewId);
      expect(gotRev.structuredContent?.currentRev).toBe(rev);

      // 14. export_project (NOT_APPROVED before owner approval, queued after)
      const expBlocked = await callTool("export_project", { projectId: project.id });
      expect(expBlocked.isError).toBe(true);
      expect(expBlocked.content[0]?.text).toContain("NOT_APPROVED");

      controller.approveProjectAsOwner(project.id);
      const expOk = await callTool("export_project", {
        projectId: project.id,
        outputFolder: allowedDir,
        fileName: "out.mp4",
      });
      expect(expOk.isError).toBeUndefined();
      const jobId = expOk.structuredContent?.jobId as string;

      // 15. get_job
      const jobRes = await callTool("get_job", { jobId });
      expect(jobRes.isError).toBeUndefined();
      expect((jobRes.structuredContent?.job as { id: string; status: string }).id).toBe(jobId);

      // Also verify closed-app studio_status via McpServer when socket host stops
      await host.close();
      host = null;
      const closedStatus = await callTool("studio_status");
      expect(closedStatus.isError).toBeUndefined();
      expect(closedStatus.structuredContent?.running).toBe(false);
      expect(closedStatus.structuredContent?.readiness).toBe("closed");
      expect(closedStatus.structuredContent?.message).toContain("Nodircuts Studio");
    } finally {
      await mcpServer.close();
    }
  }, 45_000);

  it("spawns packages/mcp/dist/cli.js over stdio and lists all 15 tools", async () => {
    const cliPath = path.resolve(import.meta.dirname, "../../dist/cli.js");
    const cliExists = await fs
      .access(cliPath)
      .then(() => true)
      .catch(() => false);
    expect(cliExists).toBe(true);

    const child = spawn(process.execPath, [cliPath], {
      env: {
        ...process.env,
        NODIRCUTS_STUDIO_SOCKET: path.join(tmpDir, "missing-cli.sock"),
        HYPERFRAMES_NO_TELEMETRY: "1",
        DO_NOT_TRACK: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });

    const responses: Array<Record<string, unknown>> = [];
    let stdoutBuf = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBuf += chunk.toString("utf8");
      while (true) {
        const idx = stdoutBuf.indexOf("\n");
        if (idx === -1) break;
        const line = stdoutBuf.slice(0, idx).trim();
        stdoutBuf = stdoutBuf.slice(idx + 1);
        if (line) responses.push(JSON.parse(line) as Record<string, unknown>);
      }
    });

    const waitForId = async (id: number) => {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const found = responses.find((r) => r.id === id);
        if (found) return found;
        await new Promise((r) => setTimeout(r, 15));
      }
      throw new Error(`Timed out waiting for stdio JSON-RPC id=${id}`);
    };

    try {
      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "stdio-smoke", version: "1.0.0" },
          },
        })}\n`,
      );
      const init = await waitForId(1);
      expect((init.result as { serverInfo: { name: string } }).serverInfo.name).toBe(
        "nodircuts-studio",
      );

      child.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} })}\n`,
      );
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })}\n`);
      const list = await waitForId(2);
      const toolNames = (list.result as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
      expect(toolNames.sort()).toEqual([...MCP_TOOL_NAMES].sort());

      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "studio_status", arguments: {} },
        })}\n`,
      );
      const status = await waitForId(3);
      const structured = (status.result as { structuredContent: { readiness: string; running: boolean } })
        .structuredContent;
      expect(structured.running).toBe(false);
      expect(structured.readiness).toBe("closed");
    } finally {
      child.stdin.end();
      child.kill();
    }
  });

  it("completes real MCP check_quality (12 measured checks) and export_project (-14 LUFS) with namuna-10s.mp4", async () => {
    const sampleVideo = path.join(allowedDir, "namuna-10s.mp4");
    const sampleSrt = path.join(allowedDir, "captions.srt");
    const sampleScript = path.join(allowedDir, "script.yaml");
    await fs.copyFile(FIXTURE_VIDEO_10S, sampleVideo);
    await fs.copyFile(FIXTURE_SRT, sampleSrt);
    await fs.copyFile(FIXTURE_SCRIPT, sampleScript);

    const controller = createLocalStudioHostHandler({
      socketPath: sockPath,
      settings: { allowedFolders: [allowedDir] },
    });
    activeController = controller;
    host = await createStudioSocketHost(controller.handler, { socketPath: sockPath });

    const client = new StudioSocketClient({ socketPath: sockPath });
    const created = await client.call<{ project: { id: string; rev: number } }>("create_project", {
      title: "Namuna Real Export",
      format: "reel_1080x1920",
      templateId: "talking-head-reel",
      targetFolder: allowedDir,
      scriptPath: sampleScript,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const projectId = created.result.project.id;

    const impVideo = await client.call<{ rev: number }>("import_asset", {
      projectId,
      path: sampleVideo,
      kind: "video",
      sourceAttribution: "Namuna synthetic fixture",
      permissionConfirmed: true,
    });
    expect(impVideo.ok).toBe(true);
    if (!impVideo.ok) return;

    const impScript = await client.call<{ rev: number }>("import_asset", {
      projectId,
      path: sampleScript,
      kind: "script",
    });
    expect(impScript.ok).toBe(true);
    if (!impScript.ok) return;

    const setCaps = await client.call<{ rev: number }>("set_captions", {
      projectId,
      expected_rev: impScript.result.rev,
      srtPath: sampleSrt,
    });
    expect(setCaps.ok).toBe(true);

    const qc = await client.call<{
      status: string;
      report: {
        overallStatus: string;
        checks: Array<{ id: string; status: string; measured: boolean }>;
      };
    }>("check_quality", { projectId, includeDraft: true });
    expect(qc.ok).toBe(true);
    if (!qc.ok) return;
    expect(qc.result.report.checks.length).toBeGreaterThanOrEqual(12);
    for (const checkId of [
      "dimensions",
      "fps",
      "duration",
      "black_frames",
      "frozen_frames",
      "caption_overlap",
      "safe_area",
      "spelling_vs_script",
      "missing_fonts",
      "contrast",
      "loudness_lufs",
      "audio_clipping",
    ]) {
      const item = qc.result.report.checks.find((c) => c.id === checkId);
      expect(item?.measured).toBe(true);
    }

    controller.approveProjectAsOwner(projectId);
    const exp = await client.call<{ jobId: string; status: string }>("export_project", {
      projectId,
      outputFolder: allowedDir,
      fileName: "mcp-real-export.mp4",
    });
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;
    expect(exp.result.status).toBe("queued");

    const doneJob = await controller.exportQueue.waitForJob(exp.result.jobId, 120_000);
    expect(doneJob.status).toBe("completed");
    expect(doneJob.outputPath).toBe(path.join(allowedDir, "mcp-real-export.mp4"));
    expect(doneJob.metadata.stub).toBe(false);

    const jobViaRpc = await client.call<{
      job: { status: string; outputPath: string; outputSha256: string };
    }>("get_job", { jobId: exp.result.jobId });
    expect(jobViaRpc.ok).toBe(true);
    if (!jobViaRpc.ok) return;
    expect(jobViaRpc.result.job.status).toBe("completed");
    expect(jobViaRpc.result.job.outputSha256).toMatch(/^[0-9a-f]{64}$/);

    const loudness = await measureLoudness(doneJob.outputPath!);
    expect(loudness.hasAudio).toBe(true);
    expect(loudness.integratedLufs).not.toBeNull();
    expect(loudness.integratedLufs!).toBeGreaterThan(-15.5);
    expect(loudness.integratedLufs!).toBeLessThan(-12.5);
  }, 150_000);
});

