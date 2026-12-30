import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { NodircutsDesktopApi, StudioSnapshot } from "../shared/ipc.js";

const api: NodircutsDesktopApi = {
  getSnapshot: () => ipcRenderer.invoke("studio:get-snapshot"),
  selectProject: (projectId) => ipcRenderer.invoke("studio:select-project", projectId),
  createProject: (req) => ipcRenderer.invoke("studio:create-project", req),
  importLooseFile: (req) => ipcRenderer.invoke("studio:import-loose-file", req),
  applyOwnerCommands: (projectId, batch) =>
    ipcRenderer.invoke("studio:apply-owner-commands", projectId, batch),
  undo: (projectId) => ipcRenderer.invoke("studio:undo", projectId),
  redo: (projectId) => ipcRenderer.invoke("studio:redo", projectId),
  acceptDrafts: (projectId, draftIds) =>
    ipcRenderer.invoke("studio:accept-drafts", projectId, draftIds),
  rejectDrafts: (projectId, draftIds, note) =>
    ipcRenderer.invoke("studio:reject-drafts", projectId, draftIds, note),
  stopAgent: () => ipcRenderer.invoke("studio:stop-agent"),
  updatePreviewGuides: (guides, slideIndex) =>
    ipcRenderer.invoke("studio:update-preview-guides", guides, slideIndex),
  alignCaptionsFromScript: (projectId, scriptText, mode) =>
    ipcRenderer.invoke("studio:align-captions-script", projectId, scriptText, mode),
  alignCaptionsFromSrt: (projectId, srtPath) =>
    ipcRenderer.invoke("studio:align-captions-srt", projectId, srtPath),
  nudgeCaption: (projectId, captionId, deltaMs) =>
    ipcRenderer.invoke("studio:nudge-caption", projectId, captionId, deltaMs),
  splitCaption: (projectId, captionId, atSeconds) =>
    ipcRenderer.invoke("studio:split-caption", projectId, captionId, atSeconds),
  mergeCaptions: (projectId, firstCaptionId, secondCaptionId) =>
    ipcRenderer.invoke("studio:merge-captions", projectId, firstCaptionId, secondCaptionId),
  updateCaptionText: (projectId, captionId, text) =>
    ipcRenderer.invoke("studio:update-caption-text", projectId, captionId, text),
  setApostropheStyle: (projectId, style) =>
    ipcRenderer.invoke("studio:set-apostrophe-style", projectId, style),
  startTapSync: (projectId, scriptText) =>
    ipcRenderer.invoke("studio:start-tapsync", projectId, scriptText),
  stampTapSync: (timestampSec) => ipcRenderer.invoke("studio:stamp-tapsync", timestampSec),
  undoTapSync: () => ipcRenderer.invoke("studio:undo-tapsync"),
  finalizeTapSync: (totalDurationSec) =>
    ipcRenderer.invoke("studio:finalize-tapsync", totalDurationSec),
  cancelTapSync: () => ipcRenderer.invoke("studio:cancel-tapsync"),
  updateBrandKit: (brandKitId, patch, applyToAllOpen) =>
    ipcRenderer.invoke("studio:update-brand-kit", brandKitId, patch, applyToAllOpen),
  runQualityCheck: (projectId, includeDraft) =>
    ipcRenderer.invoke("studio:run-quality-check", projectId, includeDraft),
  insertAiDisclosure: (projectId) =>
    ipcRenderer.invoke("studio:insert-ai-disclosure", projectId),
  startExport: (projectId, fileName, outputFolder) =>
    ipcRenderer.invoke("studio:start-export", projectId, fileName, outputFolder),
  cancelJob: (jobId) => ipcRenderer.invoke("studio:cancel-job", jobId),
  revealInFinder: (targetPath) => ipcRenderer.invoke("studio:reveal-in-finder", targetPath),
  addAllowedFolder: (folderPath) =>
    ipcRenderer.invoke("studio:add-allowed-folder", folderPath),
  removeAllowedFolder: (folderPath) =>
    ipcRenderer.invoke("studio:remove-allowed-folder", folderPath),
  checkAgentConnection: () => ipcRenderer.invoke("studio:check-agent-connection"),
  updateSettings: (patch) => ipcRenderer.invoke("studio:update-settings", patch),
  saveSecretKey: (name, value) => ipcRenderer.invoke("studio:save-secret-key", name, value),
  deleteSecretKey: (name) => ipcRenderer.invoke("studio:delete-secret-key", name),
  trashCacheOrExports: (confirm) => ipcRenderer.invoke("studio:trash-cache", confirm),
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return "";
    }
  },
  onStateChanged: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: StudioSnapshot) => {
      cb(snapshot);
    };
    ipcRenderer.on("studio:state-changed", listener);
    return () => {
      ipcRenderer.removeListener("studio:state-changed", listener);
    };
  },
  getSecurityDiagnostics: () => ipcRenderer.invoke("studio:security-diagnostics"),
};

contextBridge.exposeInMainWorld("nodircuts", api);
