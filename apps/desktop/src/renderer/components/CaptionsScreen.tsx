import React, { useState } from "react";
import type { ApostropheStyle } from "@nodircuts/schema";
import type { MatrixStateMode, StudioSnapshot, TapSyncStepResult } from "../../shared/ipc.js";
import { diagnoseUzbekCue, formatTimecode } from "../utils/uzbek-ui.js";

interface CaptionsScreenProps {
  snapshot: StudioSnapshot;
  matrixMode: MatrixStateMode;
  currentTime: number;
  isPlaying: boolean;
  tapSyncState: TapSyncStepResult;
  onSetCurrentTime: (t: number) => void;
  onTogglePlay: () => void;
  onNudgeCaption: (captionId: string, deltaMs: number) => Promise<void>;
  onSplitCaption: (captionId: string, atSeconds: number) => Promise<void>;
  onMergeCaptions: (firstId: string, secondId: string) => Promise<void>;
  onUpdateCaptionText: (captionId: string, text: string) => Promise<void>;
  onSetApostropheStyle: (style: ApostropheStyle) => Promise<void>;
  onAlignScript: (scriptText: string, mode: "pause" | "manual") => Promise<void>;
  onStartTapSync: (scriptText: string) => Promise<void>;
  onStampTapSync: () => Promise<void>;
  onUndoTapSync: () => Promise<void>;
  onFinalizeTapSync: () => Promise<void>;
  onCancelTapSync: () => Promise<void>;
}

export function CaptionsScreen({
  snapshot,
  matrixMode,
  currentTime,
  isPlaying,
  tapSyncState,
  onSetCurrentTime,
  onTogglePlay,
  onNudgeCaption,
  onSplitCaption,
  onMergeCaptions,
  onUpdateCaptionText,
  onSetApostropheStyle,
  onAlignScript,
  onStartTapSync,
  onStampTapSync,
  onUndoTapSync,
  onFinalizeTapSync,
  onCancelTapSync,
}: CaptionsScreenProps): React.ReactElement {
  const project = snapshot.effectiveProject ?? snapshot.activeProject;
  const captions = project?.captions ?? [];
  const style = snapshot.activeBrandKit.apostropheStyle;

  const [selectedCueId, setSelectedCueId] = useState<string>(captions[0]?.id ?? "");
  const [scriptDraft, setScriptDraft] = useState<string>(
    captions.map((c) => c.text).join(" ") || "Yangi oʻzgarish va gʻoya haqida maʼlumot",
  );
  const [showScriptInput, setShowScriptInput] = useState<boolean>(false);

  const activeCue =
    captions.find((c) => currentTime >= c.start && currentTime <= c.end) ??
    captions.find((c) => c.id === selectedCueId) ??
    captions[0];

  const totalWarnings = captions.reduce(
    (sum, c) => sum + diagnoseUzbekCue(c).length,
    0,
  );

  const isEmpty = matrixMode === "empty" || (matrixMode === "live" && captions.length === 0);

  return (
    <div className="captions-shell">
      <div className="captions-subbar" role="toolbar" aria-label="Subtitr asboblari">
        <div className="transport-group">
          <span className="badge badge-quiet">Manba: ssenariy + Tap Sync</span>
          <span className="badge badge-well tabular">{captions.length} ta qator</span>
          <span className={`badge ${totalWarnings > 0 ? "badge-warn" : "badge-well"}`}>
            {totalWarnings > 0 ? `${totalWarnings} ta ogohlantirish` : "Xatosiz"}
          </span>
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => setShowScriptInput((v) => !v)}
          >
            Ssenariy joylash
          </button>
        </div>

        <div className="transport-group">
          <div className="seg-group" role="group" aria-label="Apostrof uslubi">
            <button
              type="button"
              className="seg-btn"
              aria-pressed={style === "typographic"}
              data-testid="btn-apostrophe-typographic"
              onClick={() => void onSetApostropheStyle("typographic")}
            >
              Tipografik ʻ / ʼ
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-pressed={style === "ascii"}
              data-testid="btn-apostrophe-ascii"
              onClick={() => void onSetApostropheStyle("ascii")}
            >
              ASCII &apos;
            </button>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            aria-pressed={tapSyncState.active}
            data-testid="btn-toggle-tapsync"
            onClick={() => {
              if (tapSyncState.active) {
                void onCancelTapSync();
              } else {
                const txt = captions.length
                  ? captions.map((c) => c.text).join(" ")
                  : scriptDraft;
                void onStartTapSync(txt);
              }
            }}
          >
            Tap Sync
          </button>
        </div>
      </div>

      <div className="captions-workspace">
        <aside className="captions-preview-col" aria-label="Video oldindan koʻrish">
          <div className="canvas-viewport">
            <div className="canvas-frame" role="region" aria-label="Subtitrli video koʻrinishi">
              {snapshot.preview && (
                <iframe
                  className="canvas-player-iframe"
                  src={snapshot.preview.previewUrl}
                  title="Subtitr koʻrinishi"
                />
              )}
              {project?.isSample && <span className="canvas-namuna-chip">Namuna</span>}
              {activeCue && (
                <div
                  className="canvas-caption-layer"
                  style={{ bottom: "36.5%", fontSize: "13px" }}
                  aria-live="polite"
                >
                  {activeCue.text}
                </div>
              )}
            </div>
          </div>

          <div className="captions-transport">
            <div className="transport-group">
              <button
                type="button"
                className="btn btn-xs"
                aria-pressed={isPlaying}
                onClick={onTogglePlay}
              >
                {isPlaying ? "Pauza" : "Play"}
              </button>
              <button
                type="button"
                className="btn btn-xs"
                aria-label="Oldingi subtitr"
                onClick={() => {
                  const idx = Math.max(
                    0,
                    captions.findIndex((c) => c.id === activeCue?.id) - 1,
                  );
                  if (captions[idx]) {
                    setSelectedCueId(captions[idx]!.id);
                    onSetCurrentTime(captions[idx]!.start);
                  }
                }}
              >
                ‹
              </button>
              <button
                type="button"
                className="btn btn-xs"
                aria-label="Keyingi subtitr"
                onClick={() => {
                  const idx = Math.min(
                    captions.length - 1,
                    captions.findIndex((c) => c.id === activeCue?.id) + 1,
                  );
                  if (captions[idx]) {
                    setSelectedCueId(captions[idx]!.id);
                    onSetCurrentTime(captions[idx]!.start);
                  }
                }}
              >
                ›
              </button>
            </div>
            <span className="badge badge-quiet tabular">
              {formatTimecode(currentTime)} / {formatTimecode(project?.duration ?? 10)}
            </span>
          </div>
        </aside>

        <main className="captions-list-col" aria-label="Subtitrlar roʻyxati">
          {tapSyncState.active && (
            <div className="tapsync-bar" role="region" aria-label="Tap Sync boshqaruv paneli">
              <div>
                <div className="tapsync-title">
                  Tap Sync faol — har bir iborada Space bosing
                </div>
                <div className="field-hint tabular">
                  Navbatdagi qator: #{Math.min(tapSyncState.currentIndex + 1, tapSyncState.totalLines)} ·{" "}
                  {tapSyncState.stampedCount} / {tapSyncState.totalLines} belgilandi
                </div>
              </div>
              <div className="transport-group">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  data-testid="btn-tapsync-stamp"
                  onClick={() => void onStampTapSync()}
                >
                  Belgilash <kbd className="kbd">Space</kbd>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void onUndoTapSync()}
                >
                  Orqaga
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void onFinalizeTapSync()}
                >
                  Tugatish
                </button>
              </div>
            </div>
          )}

          {showScriptInput && (
            <div className="panel-card" style={{ margin: "12px 16px 0" }}>
              <div className="field">
                <label className="field-label" htmlFor="script-paste-area">
                  Ssenariy matni (soʻzlar doim ssenariydan olinadi)
                </label>
                <textarea
                  id="script-paste-area"
                  className="textarea"
                  rows={3}
                  value={scriptDraft}
                  onChange={(e) => setScriptDraft(e.target.value)}
                />
              </div>
              <div className="transport-group">
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    void onAlignScript(scriptDraft, "pause");
                    setShowScriptInput(false);
                  }}
                >
                  Pauza boʻyicha joylash
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    void onAlignScript(scriptDraft, "manual");
                    setShowScriptInput(false);
                  }}
                >
                  Tekis boʻlish
                </button>
              </div>
            </div>
          )}

          <div className="cue-list-scroll" role="list" aria-label="Subtitr qatorlari">
            {isEmpty ? (
              <div className="empty-projects-box">
                <h3>Subtitr yoʻq — ssenariy joylang yoki Tap Syncʼni boshlang</h3>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setShowScriptInput(true)}
                >
                  Ssenariy joylash
                </button>
              </div>
            ) : (
              captions.map((cue, idx) => {
                const diags = diagnoseUzbekCue(cue);
                const hasErr = diags.some((d) => d.type === "error");
                return (
                  <article
                    key={cue.id}
                    className={`cue-row ${cue.id === activeCue?.id ? "is-selected" : ""} ${hasErr ? "is-error" : ""}`}
                    role="listitem"
                    data-testid={`cue-row-${cue.id}`}
                  >
                    <div className="cue-row-top">
                      <div className="cue-meta-left">
                        <button
                          type="button"
                          className="cue-index tabular"
                          aria-label={`${idx + 1}-qatorga oʻtish`}
                          onClick={() => {
                            setSelectedCueId(cue.id);
                            onSetCurrentTime(cue.start);
                          }}
                        >
                          {idx + 1}
                        </button>
                        <span className="cue-timecode tabular" data-testid={`cue-time-${cue.id}`}>
                          {formatTimecode(cue.start)} → {formatTimecode(cue.end)}
                        </span>
                      </div>
                      <div className="cue-controls">
                        <button
                          type="button"
                          className="btn btn-xs tabular"
                          data-testid={`cue-nudge-minus-${cue.id}`}
                          aria-label="50 ms orqaga"
                          onClick={() => void onNudgeCaption(cue.id, -50)}
                        >
                          −50 ms
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs tabular"
                          data-testid={`cue-nudge-plus-${cue.id}`}
                          aria-label="50 ms oldinga"
                          onClick={() => void onNudgeCaption(cue.id, 50)}
                        >
                          +50 ms
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs"
                          data-testid={`cue-split-${cue.id}`}
                          onClick={() =>
                            void onSplitCaption(
                              cue.id,
                              Number(((cue.start + cue.end) / 2).toFixed(2)),
                            )
                          }
                        >
                          Boʻlish
                        </button>
                        <button
                          type="button"
                          className="btn btn-xs"
                          data-testid={`cue-merge-${cue.id}`}
                          disabled={idx >= captions.length - 1}
                          onClick={() => {
                            const next = captions[idx + 1];
                            if (next) void onMergeCaptions(cue.id, next.id);
                          }}
                        >
                          Birlashtirish
                        </button>
                      </div>
                    </div>
                    <label className="sr-only" htmlFor={`cue-text-${cue.id}`}>
                      {idx + 1}-subtitr matni
                    </label>
                    <textarea
                      id={`cue-text-${cue.id}`}
                      data-testid={`cue-input-${cue.id}`}
                      className="cue-textarea"
                      rows={1}
                      value={cue.text}
                      onChange={(e) => void onUpdateCaptionText(cue.id, e.target.value)}
                    />
                    <div className="cue-row-foot">
                      <div className="cue-diag-list">
                        {diags.length > 0 ? (
                          diags.map((d, di) => (
                            <span
                              key={di}
                              className={d.type === "error" ? "cue-note-error" : "cue-note-warn"}
                            >
                              {d.msg}
                            </span>
                          ))
                        ) : (
                          <span className="cue-hint">2–4 soʻz · xavfsiz zonaga mos</span>
                        )}
                      </div>
                      <span className="cue-hint tabular">
                        {(cue.end - cue.start).toFixed(2)} s
                      </span>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
