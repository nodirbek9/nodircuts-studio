import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { StudioSocketClient } from "@nodircuts/mcp";
import { startPreviewLoopbackServer } from "../preview-server.js";
import type { AsyncSecretStore } from "../secrets.js";
import {
  CSP_POLICY,
  createHardenedWebPreferences,
  isAllowedElectronUrl,
} from "../security.js";
import { StudioService } from "../studio-service.js";

function createMockSecretStore(): AsyncSecretStore {
  const entries = new Map<string, string>();
  return {
    async init() {},
    async getStatus() {
      return {
        encryptionAvailable: true,
        backend: "mock-test",
        storedKeys: Array.from(entries.keys()).sort(),
      };
    },
    async setSecret(key: string, value: string) {
      entries.set(key, value);
      return {
        ok: true as const,
        status: {
          encryptionAvailable: true,
          backend: "mock-test",
          storedKeys: Array.from(entries.keys()).sort(),
        },
      };
    },
    async getSecret(key: string) {
      return entries.get(key) ?? null;
    },
    async deleteSecret(key: string) {
      entries.delete(key);
      return {
        encryptionAvailable: true,
        backend: "mock-test",
        storedKeys: Array.from(entries.keys()).sort(),
      };
    },
  } as unknown as AsyncSecretStore;
}

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe("Electron Desktop Security & Loopback Hardening", () => {
  it("enforces contextIsolation, sandbox, and nodeIntegration=false", () => {
    const prefs = createHardenedWebPreferences("/tmp/preload.cjs");
    expect(prefs.contextIsolation).toBe(true);
    expect(prefs.nodeIntegration).toBe(false);
    expect(prefs.sandbox).toBe(true);
    expect(prefs.webSecurity).toBe(true);
    expect(prefs.allowRunningInsecureContent).toBe(false);
    expect(prefs.webviewTag).toBe(false);
  });

  it("blocks remote URLs and allows only local/loopback schemes", () => {
    expect(isAllowedElectronUrl("http://127.0.0.1:4321/preview.html")).toBe(true);
    expect(isAllowedElectronUrl("http://localhost:5173/index.html")).toBe(true);
    expect(isAllowedElectronUrl("file:///app/index.html")).toBe(true);
    expect(isAllowedElectronUrl("data:image/png;base64,AAA")).toBe(true);
    expect(isAllowedElectronUrl("blob:http://127.0.0.1:4321/123")).toBe(true);

    expect(isAllowedElectronUrl("https://cdn.jsdelivr.net/npm/@hyperframes/core")).toBe(false);
    expect(isAllowedElectronUrl("https://fonts.googleapis.com/css2")).toBe(false);
    expect(isAllowedElectronUrl("http://example.com/payload.js")).toBe(false);
    expect(isAllowedElectronUrl("wss://evil.example/ws")).toBe(false);

    expect(CSP_POLICY).toContain("object-src 'none'");
    expect(CSP_POLICY).toContain("base-uri 'none'");
    expect(CSP_POLICY).not.toContain("https:");
  });

  it("serves HyperFrames player, runtime, and Schibsted Grotesk WOFF2 over 127.0.0.1 loopback and closes safely", async () => {
    const srv = await startPreviewLoopbackServer();
    try {
      const previewRes = await fetch(srv.previewUrl);
      expect(previewRes.status).toBe(200);
      const previewHtml = await previewRes.text();
      expect(previewHtml).toContain("/preview-host.js");
      expect(previewHtml).not.toContain("jsdelivr");

      const hostJsRes = await fetch(`${srv.origin}/preview-host.js`);
      expect(hostJsRes.status).toBe(200);
      const hostJs = await hostJsRes.text();
      expect(hostJs).toContain(srv.runtimeSrc);
      expect(hostJs).not.toContain("jsdelivr");

      const runtimeRes = await fetch(srv.runtimeSrc);
      expect(runtimeRes.status).toBe(200);

      const fontRes = await fetch(`${srv.origin}/fonts/schibsted-grotesk-latin-400-normal.woff2`);
      expect(fontRes.status).toBe(200);
    } finally {
      await srv.closeSafely();
      await srv.closeSafely();
    }
  });
});

describe("StudioService Core, Owner-Wins, Scenario D & MCP Unix Socket Integration", () => {
  it("runs owner edits, undo/redo, owner-wins preemption, Scenario D restyle, approval gate, and MCP socket RPC", async () => {
    const userDataDir = await makeTempDir("nc-desktop-ud-");
    const mediaDir = await makeTempDir("nc-desktop-media-");
    const socketPath = path.join(userDataDir, "studio.sock");

    const fixtureVideo = path.resolve(
      import.meta.dirname,
      "../../../../../tests/fixtures/namuna-10s.mp4",
    );
    const copiedVideo = path.join(mediaDir, "namuna-10s.mp4");
    await fs.copyFile(fixtureVideo, copiedVideo);
    const shaBefore = createHash("sha256")
      .update(await fs.readFile(copiedVideo))
      .digest("hex");

    const service = new StudioService({
      userDataDir,
      socketPath,
      secretStore: createMockSecretStore(),
    });
    await service.init({ seedSampleProjects: true, startSocket: true });

    try {
      // 1. Verify Unix socket chmod 0600 and MCP studio_status
      const stat = await fs.stat(socketPath);
      expect(stat.mode & 0o777).toBe(0o600);

      const rpcClient = new StudioSocketClient({ socketPath });
      const statusRes = await rpcClient.call("studio_status", {});
      expect(statusRes.ok).toBe(true);

      // 2. Import loose video (Scenario B) -> source SHA-256 unchanged
      const importRes = await service.importLooseFile({ filePath: copiedVideo });
      expect(importRes.ok).toBe(true);
      if (!importRes.ok) return;

      const shaAfterImport = createHash("sha256")
        .update(await fs.readFile(copiedVideo))
        .digest("hex");
      expect(shaAfterImport).toBe(shaBefore);

      // 3. Agent applies draft via MCP socket -> export blocked until approved -> owner-wins overrides draft
      const projId = importRes.projectId;
      const projBeforeAgent = (await service.getSnapshot()).activeProject!;
      const mcpDraft = await rpcClient.call("apply_commands", {
        projectId: projId,
        author: "claude",
        expected_rev: projBeforeAgent.rev,
        batch: [
          {
            type: "layer.update",
            layerId: "headline-main",
            patch: { text: "Agent sarlavhasi" },
          },
        ],
      });
      expect(mcpDraft.ok).toBe(true);

      const blockedExport = await service.startExport(projId, "test-out.mp4", mediaDir);
      expect(blockedExport.ok).toBe(false);
      if (!blockedExport.ok) {
        expect(blockedExport.error.code).toBe("NOT_APPROVED");
      }

      // Owner edits the same layer -> owner wins and marks draft overridden_by_owner
      const ownerRes = await service.applyOwnerCommands(projId, [
        {
          type: "layer.update",
          layerId: "headline-main",
          patch: { text: "Egasining sarlavhasi — oʻzgarish" },
        },
      ]);
      expect(ownerRes.ok).toBe(true);
      if (ownerRes.ok) {
        expect(ownerRes.overriddenDraftIds.length).toBe(1);
        expect(ownerRes.snapshot.activeProject?.rev).toBe(
          ownerRes.snapshot.activeProject?.approvedRev,
        );
      }

      // 4. Undo & Redo work cleanly
      const undoRes = await service.undo(projId);
      expect(undoRes.ok).toBe(true);
      const redoRes = await service.redo(projId);
      expect(redoRes.ok).toBe(true);

      // 5. Scenario D global BrandKit restyle
      const brandRes = await service.updateBrandKit(
        "brand-default",
        { apostropheStyle: "typographic", captionStyle: { fontSize: 60 } },
        true,
      );
      expect(brandRes.ok).toBe(true);
      if (brandRes.ok) {
        expect(brandRes.updatedCount).toBeGreaterThanOrEqual(1);
      }

      // 6. Export after approval creates non-overwrite files (test-out.mp4 then test-out-2.mp4)
      const exp1 = await service.startExport(projId, "test-out.mp4", mediaDir);
      expect(exp1.ok).toBe(true);
      // Wait for queue to settle
      await new Promise((r) => setTimeout(r, 80));
      const exp2 = await service.startExport(projId, "test-out.mp4", mediaDir);
      expect(exp2.ok).toBe(true);
      if (exp2.ok) {
        expect(path.basename(exp2.job.outputPath!)).toBe("test-out-2.mp4");
      }
    } finally {
      await service.close();
    }
  });
});
