import * as fsSync from "node:fs";
import * as path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, session, shell } from "electron";
import { startPreviewLoopbackServer } from "./preview-server.js";
import { AsyncSecretStore } from "./secrets.js";
import {
  createHardenedWebPreferences,
  hardenBrowserWindow,
  installSessionSecurity,
} from "./security.js";
import { StudioService } from "./studio-service.js";

process.env.HYPERFRAMES_NO_TELEMETRY = "1";
process.env.DO_NOT_TRACK = "1";

let mainWindow: BrowserWindow | null = null;
let studioService: StudioService | null = null;

async function bootstrap(): Promise<void> {
  const userDataOverride = process.env.NODIRCUTS_USER_DATA;
  const userDataDir = userDataOverride
    ? path.resolve(userDataOverride)
    : app.getPath("userData");
  fsSync.mkdirSync(userDataDir, { recursive: true });

  const secController = installSessionSecurity(session.defaultSession);
  const previewServer = await startPreviewLoopbackServer();
  const secretStore = new AsyncSecretStore(userDataDir);

  studioService = new StudioService({
    userDataDir,
    previewServer,
    secretStore,
    version: app.getVersion() || "0.1.0",
    onSnapshotChanged(snapshot) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("studio:state-changed", snapshot);
      }
    },
  });

  await studioService.init({
    seedSampleProjects: process.env.NODIRCUTS_NO_SEED !== "1",
    startSocket: process.env.NODIRCUTS_NO_SOCKET !== "1",
  });

  const preloadPath = path.join(__dirname, "../preload/index.cjs");

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 740,
    backgroundColor: "#030304",
    title: "Nodircuts Studio",
    show: process.env.NODIRCUTS_HIDDEN !== "1",
    webPreferences: createHardenedWebPreferences(preloadPath),
  });

  hardenBrowserWindow(mainWindow);

  // Register typed IPC handlers
  ipcMain.handle("studio:get-snapshot", () => studioService!.getSnapshot());
  ipcMain.handle("studio:select-project", (_e, id: string) =>
    studioService!.selectProject(id),
  );
  ipcMain.handle("studio:create-project", (_e, req) =>
    studioService!.createProject(req),
  );
  ipcMain.handle("studio:import-loose-file", (_e, req) =>
    studioService!.importLooseFile(req),
  );
  ipcMain.handle("studio:apply-owner-commands", (_e, projectId: string, batch) =>
    studioService!.applyOwnerCommands(projectId, batch),
  );
  ipcMain.handle("studio:undo", (_e, projectId: string) =>
    studioService!.undo(projectId),
  );
  ipcMain.handle("studio:redo", (_e, projectId: string) =>
    studioService!.redo(projectId),
  );
  ipcMain.handle("studio:accept-drafts", (_e, projectId: string, draftIds?: string[]) =>
    studioService!.acceptDrafts(projectId, draftIds),
  );
  ipcMain.handle(
    "studio:reject-drafts",
    (_e, projectId: string, draftIds?: string[], note?: string) =>
      studioService!.rejectDrafts(projectId, draftIds, note),
  );
  ipcMain.handle("studio:stop-agent", () => studioService!.stopAgent());
  ipcMain.handle("studio:update-preview-guides", (_e, guides, slideIndex?: number) =>
    studioService!.updatePreviewGuides(guides, slideIndex),
  );
  ipcMain.handle(
    "studio:align-captions-script",
    (_e, projectId: string, scriptText: string, mode: "pause" | "manual" | "paid_asr") =>
      studioService!.alignCaptionsFromScript(projectId, scriptText, mode),
  );
  ipcMain.handle("studio:align-captions-srt", (_e, projectId: string, srtPath: string) =>
    studioService!.alignCaptionsFromSrt(projectId, srtPath),
  );
  ipcMain.handle("studio:nudge-caption", (_e, projectId: string, captionId: string, deltaMs: number) =>
    studioService!.nudgeCaption(projectId, captionId, deltaMs),
  );
  ipcMain.handle("studio:split-caption", (_e, projectId: string, captionId: string, atSeconds: number) =>
    studioService!.splitCaption(projectId, captionId, atSeconds),
  );
  ipcMain.handle(
    "studio:merge-captions",
    (_e, projectId: string, firstCaptionId: string, secondCaptionId: string) =>
      studioService!.mergeCaptions(projectId, firstCaptionId, secondCaptionId),
  );
  ipcMain.handle("studio:update-caption-text", (_e, projectId: string, captionId: string, text: string) =>
    studioService!.updateCaptionText(projectId, captionId, text),
  );
  ipcMain.handle("studio:set-apostrophe-style", (_e, projectId: string, style: "typographic" | "ascii") =>
    studioService!.setApostropheStyle(projectId, style),
  );
  ipcMain.handle("studio:start-tapsync", (_e, projectId: string, scriptText: string) =>
    studioService!.startTapSync(projectId, scriptText),
  );
  ipcMain.handle("studio:stamp-tapsync", (_e, ts: number) =>
    studioService!.stampTapSync(ts),
  );
  ipcMain.handle("studio:undo-tapsync", () => studioService!.undoTapSync());
  ipcMain.handle("studio:finalize-tapsync", (_e, dur: number) =>
    studioService!.finalizeTapSync(dur),
  );
  ipcMain.handle("studio:cancel-tapsync", () => studioService!.cancelTapSync());
  ipcMain.handle(
    "studio:update-brand-kit",
    (_e, brandKitId: string, patch, applyToAllOpen?: boolean) =>
      studioService!.updateBrandKit(brandKitId, patch, applyToAllOpen),
  );
  ipcMain.handle("studio:run-quality-check", (_e, projectId: string, includeDraft?: boolean) =>
    studioService!.runQualityCheck(projectId, includeDraft),
  );
  ipcMain.handle("studio:insert-ai-disclosure", (_e, projectId: string) =>
    studioService!.insertAiDisclosure(projectId),
  );
  ipcMain.handle(
    "studio:start-export",
    (_e, projectId: string, fileName?: string, outputFolder?: string) =>
      studioService!.startExport(projectId, fileName, outputFolder),
  );
  ipcMain.handle("studio:cancel-job", (_e, jobId: string) =>
    studioService!.cancelJob(jobId),
  );
  ipcMain.handle("studio:reveal-in-finder", async (_e, targetPath: string) => {
    try {
      if (!fsSync.existsSync(targetPath)) {
        return { ok: true, revealed: false, note: `Fayl topilmadi: ${targetPath}` };
      }
      if (process.platform === "linux" && !process.env.XDG_CURRENT_DESKTOP) {
        return {
          ok: true,
          revealed: false,
          note: `Headless muhitda koʻrsatish cheklangan: ${targetPath}`,
        };
      }
      shell.showItemInFolder(targetPath);
      return { ok: true, revealed: true, note: targetPath };
    } catch {
      return {
        ok: true,
        revealed: false,
        note: `Headless muhitda koʻrsatish cheklangan: ${targetPath}`,
      };
    }
  });
  ipcMain.handle("studio:add-allowed-folder", async (_e, folderPath?: string) => {
    let target = folderPath;
    if (!target) {
      const picked = await dialog.showOpenDialog(mainWindow!, {
        properties: ["openDirectory"],
        title: "Ruxsat etilgan papka tanlang",
      });
      if (picked.canceled || !picked.filePaths[0]) {
        const snapshot = await studioService!.getSnapshot();
        return { ok: true, snapshot };
      }
      target = picked.filePaths[0];
    }
    return studioService!.addAllowedFolder(target);
  });
  ipcMain.handle("studio:remove-allowed-folder", (_e, folderPath: string) =>
    studioService!.removeAllowedFolder(folderPath),
  );
  ipcMain.handle("studio:check-agent-connection", () =>
    studioService!.checkAgentConnection(),
  );
  ipcMain.handle("studio:update-settings", (_e, patch) =>
    studioService!.updateSettings(patch),
  );
  ipcMain.handle("studio:save-secret-key", async (_e, name: string, value: string) => {
    const res = await secretStore.setSecret(name, value);
    if (!res.ok) return res;
    const snapshot = await studioService!.getSnapshot();
    return { ok: true, secrets: res.status, snapshot };
  });
  ipcMain.handle("studio:delete-secret-key", async (_e, name: string) => {
    const secrets = await secretStore.deleteSecret(name);
    const snapshot = await studioService!.getSnapshot();
    return { ok: true, secrets, snapshot };
  });
  ipcMain.handle("studio:trash-cache", (_e, confirm: boolean) =>
    studioService!.trashCacheEntries(confirm, (p) => shell.trashItem(p)),
  );
  ipcMain.handle("studio:security-diagnostics", () => ({
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    blockedExternalAttempts: secController.getBlockedAttempts(),
  }));

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl) {
    await mainWindow.loadURL(rendererUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(() => {
  void bootstrap();
});

let closingPromise: Promise<void> | null = null;

function shutdownCleanly(): Promise<void> {
  if (!closingPromise) {
    closingPromise = (async () => {
      if (studioService) {
        await Promise.race([
          studioService.close().catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 1000)),
        ]);
      }
    })();
  }
  return closingPromise;
}

app.on("will-quit", () => {
  void shutdownCleanly();
});

app.on("window-all-closed", () => {
  void shutdownCleanly().finally(() => {
    if (process.platform !== "darwin") {
      app.exit(0);
    }
  });
});
