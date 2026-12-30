import React, { useCallback, useEffect, useState } from "react";
import type { BatchCommandInput, FormatSpec } from "@nodircuts/schema";
import type {
  MatrixStateMode,
  ScreenId,
  StudioSnapshot,
  TapSyncStepResult,
} from "../shared/ipc.js";
import { BrandScreen } from "./components/BrandScreen.js";
import { CaptionsScreen } from "./components/CaptionsScreen.js";
import {
  CommandPaletteDialog,
  NewProjectDialog,
  ShortcutsDialog,
  TrashConfirmDialog,
} from "./components/Dialogs.js";
import { EditorScreen } from "./components/EditorScreen.js";
import { HomeScreen } from "./components/HomeScreen.js";
import { BrandGlyphIcon } from "./components/Icons.js";
import { ReviewExportScreen } from "./components/ReviewExportScreen.js";
import { SettingsScreen } from "./components/SettingsScreen.js";
import {
  getScreenStateBanner,
  isEditableElement,
  MATRIX_STATE_OPTIONS,
  SCREEN_LABELS,
} from "./utils/uzbek-ui.js";

const SCREENS: ScreenId[] = ["home", "editor", "captions", "brand", "export", "settings"];

export function App(): React.ReactElement {
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [screen, setScreen] = useState<ScreenId>("home");
  const [matrixMode, setMatrixMode] = useState<MatrixStateMode>("live");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("talking-head-reel");
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [shuttleSpeed, setShuttleSpeed] = useState<number>(1);
  const [actionError, setActionError] = useState<string | null>(null);

  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [newProjectOpen, setNewProjectOpen] = useState<boolean>(false);
  const [trashConfirmOpen, setTrashConfirmOpen] = useState<boolean>(false);

  const [tapSyncState, setTapSyncState] = useState<TapSyncStepResult>({
    active: false,
    currentIndex: 0,
    totalLines: 0,
    stampedCount: 0,
    completed: false,
    warnings: [],
  });

  useEffect(() => {
    let mounted = true;
    void window.nodircuts.getSnapshot().then((snap) => {
      if (mounted) setSnapshot(snap);
    });
    const unsub = window.nodircuts.onStateChanged((next) => {
      if (mounted) setSnapshot(next);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!isPlaying || !snapshot?.activeProject) return;
    const dur = Math.max(1, snapshot.activeProject.duration);
    const id = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + 0.1 * shuttleSpeed;
        if (next < 0) return dur;
        if (next > dur) return 0;
        return Number(next.toFixed(2));
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [isPlaying, shuttleSpeed, snapshot?.activeProject]);

  const handleActionResult = useCallback(
    <T extends { ok: boolean; snapshot?: StudioSnapshot; error?: { message: string; fixHint: string } }>(
      res: T,
    ) => {
      if (res.ok) {
        setActionError(null);
        if (res.snapshot) setSnapshot(res.snapshot);
      } else if (res.error) {
        setActionError(`${res.error.message} — ${res.error.fixHint}`);
      }
    },
    [],
  );

  const activeProject = snapshot?.effectiveProject ?? snapshot?.activeProject ?? null;
  const fps = activeProject?.fps ?? 30;
  const duration = Math.max(1, activeProject?.duration ?? 10);

  const stepFrames = useCallback(
    (deltaFrames: number) => {
      setCurrentTime((prev) => {
        const step = deltaFrames / fps;
        const clamped = Math.max(0, Math.min(duration, prev + step));
        return Number(clamped.toFixed(3));
      });
    },
    [fps, duration],
  );

  const handleSplitAtPlayhead = useCallback(async () => {
    if (!activeProject) return;
    const targetCue = activeProject.captions.find(
      (c) => currentTime > c.start + 0.1 && currentTime < c.end - 0.1,
    );
    if (!targetCue) return;
    const res = await window.nodircuts.splitCaption(
      activeProject.id,
      targetCue.id,
      Number(currentTime.toFixed(2)),
    );
    handleActionResult(res);
  }, [activeProject, currentTime, handleActionResult]);

  // 11 Keyboard Shortcut Families with strict editable-focus guard & Ctrl/Cmd Linux alias
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const keyLower = e.key.toLowerCase();

      if (mod && keyLower === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }

      if (mod && keyLower === "z") {
        if (!activeProject) return;
        e.preventDefault();
        if (e.shiftKey) {
          void window.nodircuts.redo(activeProject.id).then(handleActionResult);
        } else {
          void window.nodircuts.undo(activeProject.id).then(handleActionResult);
        }
        return;
      }

      if (mod && keyLower === "e") {
        e.preventDefault();
        setScreen("export");
        return;
      }

      if (mod && e.key === "Enter") {
        if (!activeProject) return;
        e.preventDefault();
        void window.nodircuts.acceptDrafts(activeProject.id).then(handleActionResult);
        return;
      }

      if (isEditableElement(document.activeElement)) return;

      if (!mod && e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        if (tapSyncState.active) {
          void window.nodircuts.stampTapSync(currentTime).then((res) => {
            if (res.ok) {
              setTapSyncState(res.tapSync);
              if (res.snapshot) setSnapshot(res.snapshot);
            } else {
              handleActionResult(res);
            }
          });
        } else {
          setIsPlaying((p) => !p);
          setShuttleSpeed(1);
        }
        return;
      }

      if (!mod && keyLower === "j") {
        e.preventDefault();
        setShuttleSpeed(-2);
        setIsPlaying(true);
        return;
      }
      if (!mod && keyLower === "k") {
        e.preventDefault();
        setIsPlaying(false);
        setShuttleSpeed(1);
        return;
      }
      if (!mod && keyLower === "l") {
        e.preventDefault();
        setShuttleSpeed(2);
        setIsPlaying(true);
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepFrames(e.shiftKey ? -10 : -1);
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        stepFrames(e.shiftKey ? 10 : 1);
        return;
      }

      if (!mod && keyLower === "s") {
        e.preventDefault();
        void handleSplitAtPlayhead();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeProject,
    currentTime,
    handleActionResult,
    handleSplitAtPlayhead,
    stepFrames,
    tapSyncState.active,
  ]);

  if (!snapshot) {
    return (
      <div className="desktop-shell">
        <header className="topbar">
          <div className="topbar-cluster">
            <span className="brand-mark">
              <span className="brand-glyph">
                <BrandGlyphIcon />
              </span>
              <span>Nodircuts Studio</span>
            </span>
          </div>
        </header>
        <main className="page-main">
          <p className="field-hint">Yuklanmoqda…</p>
        </main>
        <footer className="utility-bar" />
      </div>
    );
  }

  const stateBanner = getScreenStateBanner(screen, matrixMode);
  const effectiveAgentConnected =
    matrixMode !== "agent_disconnected" && snapshot.agent.connected;

  return (
    <div className="desktop-shell" data-testid="desktop-shell">
      <header className="topbar" role="banner">
        <div className="topbar-cluster topbar-cluster-left">
          <span className="brand-mark">
            <span className="brand-glyph">
              <BrandGlyphIcon />
            </span>
            <span>Nodircuts Studio</span>
          </span>
          <span className="topbar-divider" aria-hidden="true" />
          <nav className="topbar-nav" aria-label="Asosiy sahifalar">
            {SCREENS.map((id) => (
              <button
                key={id}
                type="button"
                className="nav-btn"
                data-testid={`nav-${id}`}
                aria-current={screen === id ? "page" : undefined}
                onClick={() => setScreen(id)}
              >
                {SCREEN_LABELS[id]}
              </button>
            ))}
          </nav>
          {activeProject && (
            <>
              <span className="topbar-divider" aria-hidden="true" />
              <span className="topbar-title">{activeProject.title}</span>
              {activeProject.isSample && <span className="badge badge-namuna">Namuna</span>}
            </>
          )}
        </div>

        <div className="topbar-cluster">
          <span className="save-status tabular" aria-live="polite" data-testid="save-status">
            {snapshot.saveStatusText}
          </span>
          <span
            className={`badge ${effectiveAgentConnected ? "badge-agent-outline" : "badge-quiet"}`}
            aria-live="polite"
            data-testid="topbar-agent-badge"
          >
            <span
              className={`status-dot ${effectiveAgentConnected ? "is-accent" : ""}`}
              aria-hidden="true"
            />
            <span>
              {effectiveAgentConnected
                ? `${snapshot.agent.agentName} · ulangan`
                : "Agent uzilgan"}
            </span>
          </span>
          <button
            type="button"
            className="btn btn-sm"
            data-testid="btn-open-palette"
            aria-label="Buyruqlar paneli"
            onClick={() => setPaletteOpen(true)}
          >
            <span>Buyruqlar</span>
            <kbd className="kbd">⌘K</kbd>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            data-testid="btn-open-shortcuts"
            aria-label="Klaviatura qisqartmalari"
            onClick={() => setShortcutsOpen(true)}
          >
            ?
          </button>
        </div>
      </header>

      <div className={`screen-viewport ${screen === "editor" || screen === "captions" ? "is-locked" : ""}`}>
        {actionError && (
          <div
            className="state-banner is-error"
            role="alert"
            style={{ margin: "8px 16px 0" }}
            data-testid="action-error-banner"
          >
            <span className="state-banner-icon">{actionError}</span>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => setActionError(null)}
            >
              Yopish
            </button>
          </div>
        )}

        {stateBanner && (
          <div
            className={`state-banner ${
              stateBanner.kind === "error"
                ? "is-error"
                : stateBanner.kind === "low-disk"
                  ? "is-low-disk"
                  : stateBanner.kind === "warn"
                    ? "is-warn"
                    : stateBanner.kind === "agent"
                      ? "is-agent"
                      : ""
            }`}
            role="status"
            style={{ margin: "8px 16px 0" }}
            data-testid="matrix-state-banner"
          >
            <span className="state-banner-text">{stateBanner.text}</span>
          </div>
        )}

        {screen === "home" && (
          <HomeScreen
            snapshot={snapshot}
            matrixMode={matrixMode}
            selectedTemplateId={selectedTemplateId}
            onSelectTemplate={setSelectedTemplateId}
            onOpenNewProjectDialog={() => setNewProjectOpen(true)}
            onOpenProject={async (projectId) => {
              const res = await window.nodircuts.selectProject(projectId);
              handleActionResult(res);
              if (res.ok) setScreen("editor");
            }}
            onImportFilePath={async (filePath) => {
              const res = await window.nodircuts.importLooseFile({ filePath });
              handleActionResult(res);
              if (res.ok) setScreen("editor");
            }}
            onNavigateSettings={() => setScreen("settings")}
          />
        )}

        {screen === "editor" && (
          <EditorScreen
            snapshot={snapshot}
            matrixMode={matrixMode}
            currentTime={currentTime}
            isPlaying={isPlaying}
            onSetCurrentTime={setCurrentTime}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onStepFrames={stepFrames}
            onApplyCommands={async (batch: BatchCommandInput[]) => {
              if (!activeProject) return;
              const res = await window.nodircuts.applyOwnerCommands(activeProject.id, batch);
              handleActionResult(res);
            }}
            onAcceptDrafts={async (draftIds) => {
              if (!activeProject) return;
              const res = await window.nodircuts.acceptDrafts(activeProject.id, draftIds);
              handleActionResult(res);
            }}
            onRejectDrafts={async (draftIds) => {
              if (!activeProject) return;
              const res = await window.nodircuts.rejectDrafts(activeProject.id, draftIds);
              handleActionResult(res);
            }}
            onStopAgent={async () => {
              const res = await window.nodircuts.stopAgent();
              handleActionResult(res);
            }}
            onCheckConnection={async () => {
              const res = await window.nodircuts.checkAgentConnection();
              handleActionResult(res);
            }}
            onOpenCaptions={() => setScreen("captions")}
            onOpenCheck={async () => {
              if (activeProject) {
                const res = await window.nodircuts.runQualityCheck(activeProject.id, true);
                handleActionResult(res);
              }
              setScreen("export");
            }}
            onOpenExport={() => setScreen("export")}
            onUpdateGuides={async (guides) => {
              const res = await window.nodircuts.updatePreviewGuides(guides);
              handleActionResult(res);
            }}
          />
        )}

        {screen === "captions" && (
          <CaptionsScreen
            snapshot={snapshot}
            matrixMode={matrixMode}
            currentTime={currentTime}
            isPlaying={isPlaying}
            tapSyncState={tapSyncState}
            onSetCurrentTime={setCurrentTime}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onNudgeCaption={async (captionId, deltaMs) => {
              if (!activeProject) return;
              const res = await window.nodircuts.nudgeCaption(activeProject.id, captionId, deltaMs);
              handleActionResult(res);
            }}
            onSplitCaption={async (captionId, atSeconds) => {
              if (!activeProject) return;
              const res = await window.nodircuts.splitCaption(
                activeProject.id,
                captionId,
                atSeconds,
              );
              handleActionResult(res);
            }}
            onMergeCaptions={async (firstId, secondId) => {
              if (!activeProject) return;
              const res = await window.nodircuts.mergeCaptions(
                activeProject.id,
                firstId,
                secondId,
              );
              handleActionResult(res);
            }}
            onUpdateCaptionText={async (captionId, text) => {
              if (!activeProject) return;
              const res = await window.nodircuts.updateCaptionText(
                activeProject.id,
                captionId,
                text,
              );
              handleActionResult(res);
            }}
            onSetApostropheStyle={async (style) => {
              if (!activeProject) return;
              const res = await window.nodircuts.setApostropheStyle(activeProject.id, style);
              handleActionResult(res);
            }}
            onAlignScript={async (scriptText, mode) => {
              if (!activeProject) return;
              const res = await window.nodircuts.alignCaptionsFromScript(
                activeProject.id,
                scriptText,
                mode,
              );
              handleActionResult(res);
            }}
            onStartTapSync={async (scriptText) => {
              if (!activeProject) return;
              const res = await window.nodircuts.startTapSync(activeProject.id, scriptText);
              if (res.ok) setTapSyncState(res.tapSync);
              else handleActionResult(res);
            }}
            onStampTapSync={async () => {
              const res = await window.nodircuts.stampTapSync(currentTime);
              if (res.ok) {
                setTapSyncState(res.tapSync);
                if (res.snapshot) setSnapshot(res.snapshot);
              } else {
                handleActionResult(res);
              }
            }}
            onUndoTapSync={async () => {
              const res = await window.nodircuts.undoTapSync();
              if (res.ok) setTapSyncState(res.tapSync);
              else handleActionResult(res);
            }}
            onFinalizeTapSync={async () => {
              const res = await window.nodircuts.finalizeTapSync(duration);
              if (res.ok) {
                setTapSyncState(res.tapSync);
                setSnapshot(res.snapshot);
              } else {
                handleActionResult(res);
              }
            }}
            onCancelTapSync={async () => {
              const res = await window.nodircuts.cancelTapSync();
              if (res.ok) setTapSyncState(res.tapSync);
            }}
          />
        )}

        {screen === "brand" && (
          <BrandScreen
            snapshot={snapshot}
            matrixMode={matrixMode}
            onUpdateBrandKit={async (brandKitId, patch, applyToAll) => {
              const res = await window.nodircuts.updateBrandKit(brandKitId, patch, applyToAll);
              handleActionResult(res);
            }}
          />
        )}

        {screen === "export" && (
          <ReviewExportScreen
            snapshot={snapshot}
            matrixMode={matrixMode}
            onRunQualityCheck={async (projectId) => {
              const res = await window.nodircuts.runQualityCheck(projectId, true);
              handleActionResult(res);
            }}
            onAcceptDrafts={async (projectId) => {
              const res = await window.nodircuts.acceptDrafts(projectId);
              handleActionResult(res);
            }}
            onInsertAiDisclosure={async (projectId) => {
              const res = await window.nodircuts.insertAiDisclosure(projectId);
              handleActionResult(res);
            }}
            onStartExport={async (projectId, fileName) => {
              const res = await window.nodircuts.startExport(projectId, fileName);
              handleActionResult(res);
            }}
            onCancelJob={async (jobId) => {
              const res = await window.nodircuts.cancelJob(jobId);
              handleActionResult(res);
            }}
            onRevealInFinder={async (targetPath) => {
              const res = await window.nodircuts.revealInFinder(targetPath);
              handleActionResult(res);
            }}
          />
        )}

        {screen === "settings" && (
          <SettingsScreen
            snapshot={snapshot}
            matrixMode={matrixMode}
            onAddFolder={async (folderPath) => {
              const res = await window.nodircuts.addAllowedFolder(folderPath);
              handleActionResult(res);
            }}
            onRemoveFolder={async (folderPath) => {
              const res = await window.nodircuts.removeAllowedFolder(folderPath);
              handleActionResult(res);
            }}
            onCheckConnection={async () => {
              const res = await window.nodircuts.checkAgentConnection();
              handleActionResult(res);
            }}
            onUpdateSettings={async (patch) => {
              const res = await window.nodircuts.updateSettings(patch);
              handleActionResult(res);
            }}
            onSaveSecret={async (name, value) => {
              const res = await window.nodircuts.saveSecretKey(name, value);
              handleActionResult(res);
            }}
            onDeleteSecret={async (name) => {
              const res = await window.nodircuts.deleteSecretKey(name);
              handleActionResult(res);
            }}
            onOpenTrashConfirm={() => setTrashConfirmOpen(true)}
          />
        )}
      </div>

      {/* Bottom 9-State Switcher & Telemetry-Free Status Bar */}
      <footer className="utility-bar" aria-label="Ekran holatlari">
        <div className="state-switcher" role="group" aria-label="9 ta ekran holati">
          <span className="state-switcher-label">Holat:</span>
          {MATRIX_STATE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="state-pill"
              data-testid={`state-pill-${opt.id}`}
              aria-pressed={matrixMode === opt.id}
              onClick={() => setMatrixMode(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <span className="utility-meta tabular">
          {snapshot.projects.length} loyiha · {snapshot.freeDiskMb ?? "—"} MB boʻsh
        </span>
      </footer>

      <CommandPaletteDialog
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setScreen}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenNewProject={() => setNewProjectOpen(true)}
        onOpenExport={() => setScreen("export")}
        onAcceptDrafts={() => {
          if (activeProject) {
            void window.nodircuts.acceptDrafts(activeProject.id).then(handleActionResult);
          }
        }}
      />

      <ShortcutsDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <NewProjectDialog
        open={newProjectOpen}
        templates={snapshot.templates}
        defaultTemplateId={selectedTemplateId}
        onClose={() => setNewProjectOpen(false)}
        onCreate={async (title: string, format: FormatSpec, templateId: string) => {
          const res = await window.nodircuts.createProject({
            title,
            format,
            templateId,
          });
          handleActionResult(res);
          if (res.ok) {
            setNewProjectOpen(false);
            setScreen("editor");
          }
        }}
      />

      <TrashConfirmDialog
        open={trashConfirmOpen}
        onClose={() => setTrashConfirmOpen(false)}
        onConfirm={async () => {
          const res = await window.nodircuts.trashCacheOrExports(true);
          handleActionResult(res);
          setTrashConfirmOpen(false);
        }}
      />
    </div>
  );
}
