import React, { useEffect, useMemo, useRef, useState } from "react";
import { FORMAT_DIMENSIONS, type BatchCommandInput, type FormatSpec, type Layer } from "@nodircuts/schema";
import type { GuideOverlayState, MatrixStateMode, StudioSnapshot } from "../../shared/ipc.js";
import { formatTimecode } from "../utils/uzbek-ui.js";
import { AgentPanel } from "./AgentPanel.js";
import { GuidesIcon } from "./Icons.js";

interface EditorScreenProps {
  snapshot: StudioSnapshot;
  matrixMode: MatrixStateMode;
  currentTime: number;
  isPlaying: boolean;
  onSetCurrentTime: (time: number) => void;
  onTogglePlay: () => void;
  onStepFrames: (deltaFrames: number) => void;
  onApplyCommands: (batch: BatchCommandInput[]) => Promise<void>;
  onAcceptDrafts: (draftIds?: string[]) => Promise<void>;
  onRejectDrafts: (draftIds?: string[]) => Promise<void>;
  onStopAgent: () => Promise<void>;
  onCheckConnection: () => Promise<void>;
  onOpenCaptions: () => void;
  onOpenCheck: () => void;
  onOpenExport: () => void;
  onUpdateGuides: (guides: GuideOverlayState) => Promise<void>;
}

export function EditorScreen({
  snapshot,
  matrixMode,
  currentTime,
  isPlaying,
  onSetCurrentTime,
  onTogglePlay,
  onStepFrames,
  onApplyCommands,
  onAcceptDrafts,
  onRejectDrafts,
  onStopAgent,
  onCheckConnection,
  onOpenCaptions,
  onOpenCheck,
  onOpenExport,
  onUpdateGuides,
}: EditorScreenProps): React.ReactElement {
  const project = snapshot.effectiveProject ?? snapshot.activeProject;
  const baseProject = snapshot.activeProject;

  const [leftTab, setLeftTab] = useState<"layers" | "media">("layers");
  const [selectedLayerId, setSelectedLayerId] = useState<string>("hook");
  const [agentOpen, setAgentOpen] = useState<boolean>(true);
  const [guidesOpen, setGuidesOpen] = useState<boolean>(false);
  const [guides, setGuides] = useState<GuideOverlayState>({
    reelSafeArea: true,
    reelsRightMarginPx: 120,
    cover3x4: project?.format === "cover_1080x1920",
    feed4x5: false,
    square1x1: false,
  });

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const guidesBtnRef = useRef<HTMLButtonElement>(null);

  const pendingDraftLayerIds = useMemo(() => {
    const set = new Set<string>();
    for (const d of baseProject?.draftCommands ?? []) {
      if (d.status !== "pending") continue;
      for (const k of d.targetKeys) {
        if (k.startsWith("layer:")) set.add(k.slice("layer:".length));
      }
    }
    return set;
  }, [baseProject]);

  const layers: Layer[] = project?.layers ?? [];
  const selectedLayer =
    layers.find((l) => l.id === selectedLayerId) ?? layers[0] ?? null;

  useEffect(() => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        { type: "seek", time: currentTime },
        snapshot.preview?.origin ?? "*",
      );
    }
  }, [currentTime, snapshot.preview?.origin]);

  useEffect(() => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        { type: isPlaying ? "play" : "pause" },
        snapshot.preview?.origin ?? "*",
      );
    }
  }, [isPlaying, snapshot.preview?.origin]);

  if (!project) {
    return (
      <main className="page-main">
        <div className="empty-projects-box">
          <h3>Qatlam qoʻshish uchun media tashlang</h3>
          <p className="field-hint">Bosh sahifadan loyiha tanlang yoki yangi loyiha yarating.</p>
        </div>
      </main>
    );
  }

  const dims = FORMAT_DIMENSIONS[project.format];
  const duration = Math.max(1, project.duration);

  const activeCaption =
    project.captions.find((c) => currentTime >= c.start && currentTime <= c.end) ??
    project.captions[0];

  const textLayers = layers.filter((l) => l.type === "text");
  const primaryTextLayer = textLayers[0] ?? null;

  const updateGuideState = async (patch: Partial<GuideOverlayState>) => {
    const next = { ...guides, ...patch };
    setGuides(next);
    await onUpdateGuides(next);
  };

  const frameClass = [
    "canvas-frame",
    project.format === "carousel_1080x1350" || project.format === "single_1080x1350"
      ? "is-carousel"
      : project.format === "single_1080x1080"
        ? "is-square"
        : "",
  ]
    .filter(Boolean)
    .join(" ");

  const activeGuideNames: string[] = [];
  if (guides.reelSafeArea) activeGuideNames.push("Reels");
  if (guides.cover3x4) activeGuideNames.push("3:4");
  if (guides.feed4x5) activeGuideNames.push("4:5");
  if (guides.square1x1) activeGuideNames.push("1:1");

  return (
    <div className="editor-shell">
      <div className={`editor-workspace ${agentOpen ? "" : "agent-hidden"}`}>
        {/* Left Pane: Qatlamlar + Media */}
        <aside className="pane pane-left" aria-label="Qatlamlar va media">
          <div className="pane-head">
            <div className="seg-group" role="tablist" aria-label="Chap panel boʻlimi">
              <button
                type="button"
                className="seg-btn"
                role="tab"
                aria-selected={leftTab === "layers"}
                onClick={() => setLeftTab("layers")}
              >
                Qatlamlar
              </button>
              <button
                type="button"
                className="seg-btn"
                role="tab"
                aria-selected={leftTab === "media"}
                onClick={() => setLeftTab("media")}
              >
                Media
              </button>
            </div>
            <span className="badge badge-quiet tabular">{layers.length}</span>
          </div>

          <div className="pane-body">
            {leftTab === "layers" ? (
              layers.length === 0 || matrixMode === "empty" ? (
                <p className="field-hint">Qatlam qoʻshish uchun media tashlang.</p>
              ) : (
                <ul className="layer-list" aria-label="Qatlamlar roʻyxati">
                  {layers.map((l) => {
                    const isTouched = pendingDraftLayerIds.has(l.id);
                    const isSelected = selectedLayer?.id === l.id;
                    return (
                      <li
                        key={l.id}
                        className={`layer-row ${isSelected ? "is-selected" : ""} ${isTouched ? "is-agent-touched" : ""}`}
                      >
                        <button
                          type="button"
                          className="layer-select-btn"
                          onClick={() => setSelectedLayerId(l.id)}
                        >
                          <span className="layer-text">
                            <span className="layer-name">{l.id}</span>
                            <span className="layer-sub">
                              {l.type} · {l.createdBy}
                              {isTouched ? " · qoralama" : ""}
                            </span>
                          </span>
                        </button>
                        <span className="layer-actions">
                          <button
                            type="button"
                            className="layer-toggle"
                            aria-pressed={l.locked}
                            aria-label={`${l.id} qulfini almashtirish`}
                            onClick={() =>
                              void onApplyCommands([
                                {
                                  type: "layer.update",
                                  layerId: l.id,
                                  patch: { locked: !l.locked },
                                },
                              ])
                            }
                          >
                            {l.locked ? "Q" : "O"}
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : (
              <div className="media-list">
                {project.assets.length === 0 ? (
                  <p className="field-hint">Hali media import qilinmagan.</p>
                ) : (
                  project.assets.map((a) => (
                    <div key={a.id} className="media-item">
                      <div className="layer-text">
                        <span className="layer-name">{a.path.split(/[\\/]/).pop()}</span>
                        <span className="layer-sub tabular">
                          {a.kind} · {a.sha256.slice(0, 8)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
                <p className="field-hint">
                  Manba fayllar oʻzgartirilmaydi. Barcha tahrirlar project.jsonʼda saqlanadi.
                </p>
              </div>
            )}
          </div>
        </aside>

        {/* Center Canvas Stage */}
        <main id="canvas-stage" className="stage" aria-label="Kanvas">
          <div className="stage-readout" style={{ width: "100%", justifyContent: "space-between" }}>
            <div className="transport-group">
              <select
                className="select select-compact tabular"
                aria-label="Loyiha formati"
                value={project.format}
                onChange={(e) =>
                  void onApplyCommands([
                    {
                      type: "project.update",
                      patch: { format: e.target.value as FormatSpec },
                    },
                  ])
                }
              >
                <option value="reel_1080x1920">Reel · 1080×1920</option>
                <option value="cover_1080x1920">Muqova · 1080×1920</option>
                <option value="carousel_1080x1350">Karusel · 1080×1350</option>
                <option value="single_1080x1080">Bitta rasm · 1080×1080</option>
                <option value="single_1080x1350">Bitta rasm · 1080×1350</option>
              </select>

              <button
                ref={guidesBtnRef}
                type="button"
                className={`btn btn-xs ${guides.reelSafeArea || guides.cover3x4 ? "is-active-lime" : ""}`}
                aria-expanded={guidesOpen}
                aria-pressed={guides.reelSafeArea || guides.cover3x4}
                onClick={() => setGuidesOpen((v) => !v)}
              >
                <GuidesIcon />
                <span>Zona</span>
              </button>

              <button
                type="button"
                className={`btn btn-xs ${agentOpen ? "is-active-lime" : ""}`}
                aria-pressed={agentOpen}
                data-testid="btn-toggle-agent"
                onClick={() => setAgentOpen((v) => !v)}
              >
                <span>Agent</span>
              </button>
            </div>

            <div className="transport-group">
              <button type="button" className="btn btn-xs" onClick={onOpenCheck}>
                Tekshirish
              </button>
              <button
                type="button"
                className="btn btn-xs btn-primary"
                data-testid="editor-btn-export"
                onClick={onOpenExport}
              >
                Eksport
              </button>
            </div>
          </div>

          <div className="canvas-viewport">
            <div className={frameClass} role="region" aria-label="Oldindan koʻrish kanvasi">
              {snapshot.preview && (
                <iframe
                  ref={iframeRef}
                  className="canvas-player-iframe"
                  src={snapshot.preview.previewUrl}
                  title="HyperFrames kompozitsiya koʻrinishi"
                />
              )}

              {project.isSample && <span className="canvas-namuna-chip">Namuna</span>}

              {primaryTextLayer && (
                <button
                  type="button"
                  className={`canvas-headline-layer ${pendingDraftLayerIds.has(primaryTextLayer.id) ? "is-agent-touched" : ""}`}
                  style={{ top: "24%", fontSize: "14px" }}
                  onClick={() => setSelectedLayerId(primaryTextLayer.id)}
                >
                  {pendingDraftLayerIds.has(primaryTextLayer.id) && (
                    <span className="agent-tag">{snapshot.agent.agentName}</span>
                  )}
                  <span>{primaryTextLayer.text || primaryTextLayer.id}</span>
                </button>
              )}

              {activeCaption && (
                <button
                  type="button"
                  className={`canvas-caption-layer ${pendingDraftLayerIds.has("captions") ? "is-agent-touched" : ""}`}
                  style={{ bottom: "36.5%", fontSize: "12px" }}
                  onClick={onOpenCaptions}
                >
                  <span>{activeCaption.text}</span>
                </button>
              )}

              <div
                className={`guide-layer ${guides.reelsRightMarginPx === 65 ? "is-meta-65" : ""}`}
                aria-hidden="true"
              >
                {guides.reelSafeArea && (
                  <>
                    <div className="guide-reels-top">
                      <span className="guide-pill guide-pill-top tabular">270 px</span>
                    </div>
                    <div className="guide-reels-bottom">
                      <span className="guide-pill guide-pill-bottom tabular">672 px · UI zona</span>
                    </div>
                    <div className="guide-reels-left" />
                    <div className="guide-reels-right">
                      <span className="guide-pill guide-pill-right tabular">
                        {guides.reelsRightMarginPx} px
                      </span>
                    </div>
                  </>
                )}
                {guides.cover3x4 && (
                  <div className="guide-crop-3x4">
                    <span className="guide-crop-label tabular">3:4 profil · y=240..1680</span>
                  </div>
                )}
                {guides.feed4x5 && <div className="guide-crop-4x5" />}
                {guides.square1x1 && <div className="guide-crop-1x1" />}
              </div>
            </div>
          </div>

          <div className="stage-readout tabular">
            <span>
              {dims.width}×{dims.height}
            </span>
            <span>·</span>
            <span>
              {formatTimecode(currentTime)} / {formatTimecode(duration)}
            </span>
            <span>·</span>
            <span>
              {activeGuideNames.length > 0
                ? `${activeGuideNames.join(" + ")} (eksportda yashirin)`
                : "Chiziqlar yashirin"}
            </span>
          </div>

          {guidesOpen && (
            <div
              className="popover-panel"
              style={{ top: "86px", left: "48%" }}
              role="dialog"
              aria-label="Xavfsiz zona va qirqim chiziqlari"
            >
              <div className="popover-row">
                <div>
                  <label htmlFor="ed-guide-reels">Reels UI zonasi</label>
                  <small>Yuqori 270 px, pastki 672 px</small>
                </div>
                <input
                  id="ed-guide-reels"
                  type="checkbox"
                  checked={guides.reelSafeArea}
                  onChange={(e) => void updateGuideState({ reelSafeArea: e.target.checked })}
                />
              </div>
              <div className="popover-row">
                <div>
                  <label htmlFor="ed-guide-meta65">Meta 65 px oʻng chegara</label>
                  <small>Standart: 120 px</small>
                </div>
                <input
                  id="ed-guide-meta65"
                  type="checkbox"
                  checked={guides.reelsRightMarginPx === 65}
                  onChange={(e) =>
                    void updateGuideState({
                      reelsRightMarginPx: e.target.checked ? 65 : 120,
                    })
                  }
                />
              </div>
              <div className="popover-row">
                <div>
                  <label htmlFor="ed-guide-3x4">3:4 profil qirqimi</label>
                  <small>1080×1440 (y=240..1680)</small>
                </div>
                <input
                  id="ed-guide-3x4"
                  type="checkbox"
                  checked={guides.cover3x4}
                  onChange={(e) => void updateGuideState({ cover3x4: e.target.checked })}
                />
              </div>
              <div className="popover-row">
                <div>
                  <label htmlFor="ed-guide-4x5">4:5 lenta qirqimi</label>
                  <small>1080×1350</small>
                </div>
                <input
                  id="ed-guide-4x5"
                  type="checkbox"
                  checked={guides.feed4x5}
                  onChange={(e) => void updateGuideState({ feed4x5: e.target.checked })}
                />
              </div>
              <div className="popover-row">
                <div>
                  <label htmlFor="ed-guide-1x1">1:1 eski qirqim</label>
                  <small>1080×1080</small>
                </div>
                <input
                  id="ed-guide-1x1"
                  type="checkbox"
                  checked={guides.square1x1}
                  onChange={(e) => void updateGuideState({ square1x1: e.target.checked })}
                />
              </div>
            </div>
          )}
        </main>

        {/* Right Selected-Item Inspector */}
        <aside className="pane pane-right" aria-label="Tanlangan qatlam xususiyatlari">
          <div className="pane-head">
            <h2 className="pane-title">Xususiyatlar</h2>
            <span className="badge badge-quiet">
              {selectedLayer ? selectedLayer.createdBy : "Boʻsh"}
            </span>
          </div>
          <div className="pane-body">
            {!selectedLayer ? (
              <p className="field-hint">Tahrirlash uchun qatlam tanlang.</p>
            ) : selectedLayer.type === "video" ? (
              <>
                <div className="prop-card">
                  <span className="field-label">Media fayl</span>
                  <strong>{selectedLayer.assetPath?.split(/[\\/]/).pop() ?? selectedLayer.id}</strong>
                  <span className="field-hint tabular">
                    {dims.width}×{dims.height} · {project.fps} fps · {formatTimecode(duration)}
                  </span>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="insp-attr">
                    Manba va ruxsat izohi
                  </label>
                  <input
                    id="insp-attr"
                    className="input"
                    type="text"
                    value={selectedLayer.sourceAttribution ?? ""}
                    placeholder="Masalan: Egasi olgan video"
                    onChange={(e) =>
                      void onApplyCommands([
                        {
                          type: "layer.update",
                          layerId: selectedLayer.id,
                          patch: {
                            sourceAttribution: e.target.value,
                            permissionConfirmed: e.target.value.trim().length > 0,
                          },
                        },
                      ])
                    }
                  />
                </div>
                <p className="field-hint">Manba video fayli hech qachon oʻzgartirilmaydi.</p>
              </>
            ) : (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="insp-text">
                    Matn ({selectedLayer.id})
                  </label>
                  <textarea
                    id="insp-text"
                    data-testid="inspector-text-input"
                    className="textarea"
                    rows={3}
                    disabled={selectedLayer.locked}
                    value={selectedLayer.text ?? ""}
                    onChange={(e) =>
                      void onApplyCommands([
                        {
                          type: "layer.update",
                          layerId: selectedLayer.id,
                          patch: { text: e.target.value },
                        },
                      ])
                    }
                  />
                </div>
                <div className="prop-grid-2">
                  <div className="field">
                    <label className="field-label" htmlFor="insp-x">
                      X (px)
                    </label>
                    <input
                      id="insp-x"
                      className="input tabular"
                      type="number"
                      disabled={selectedLayer.locked}
                      value={Math.round(selectedLayer.frame.x)}
                      onChange={(e) =>
                        void onApplyCommands([
                          {
                            type: "layer.update",
                            layerId: selectedLayer.id,
                            patch: {
                              frame: {
                                ...selectedLayer.frame,
                                x: Number(e.target.value) || 0,
                              },
                            },
                          },
                        ])
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="insp-y">
                      Y (px)
                    </label>
                    <input
                      id="insp-y"
                      className="input tabular"
                      type="number"
                      disabled={selectedLayer.locked}
                      value={Math.round(selectedLayer.frame.y)}
                      onChange={(e) =>
                        void onApplyCommands([
                          {
                            type: "layer.update",
                            layerId: selectedLayer.id,
                            patch: {
                              frame: {
                                ...selectedLayer.frame,
                                y: Number(e.target.value) || 0,
                              },
                            },
                          },
                        ])
                      }
                    />
                  </div>
                </div>
                <div className="prop-card">
                  <span className="field-label">Holat</span>
                  <span>
                    {pendingDraftLayerIds.has(selectedLayer.id)
                      ? "Agent qoralamasi (tahriringiz ustun)"
                      : "Tasdiqlangan qatlam"}
                  </span>
                </div>
              </>
            )}
          </div>
        </aside>

        {/* Collapsible Agent Panel */}
        {agentOpen && (
          <AgentPanel
            agent={snapshot.agent}
            rev={project.rev}
            approvedRev={project.approvedRev}
            drafts={baseProject?.draftCommands ?? []}
            matrixMode={matrixMode}
            onHide={() => setAgentOpen(false)}
            onAcceptOne={(id) => onAcceptDrafts([id])}
            onRejectOne={(id) => onRejectDrafts([id])}
            onAcceptAll={() => onAcceptDrafts()}
            onRejectAll={() => onRejectDrafts()}
            onStop={onStopAgent}
            onCheckConnection={onCheckConnection}
          />
        )}
      </div>

      {/* Bottom 4-Track Timeline */}
      <section className="timeline" aria-label="Taymlayn">
        <div className="timeline-toolbar">
          <div className="transport-group">
            <button
              type="button"
              className="btn btn-xs"
              aria-label="1 kadr orqaga"
              onClick={() => onStepFrames(-1)}
            >
              ‹
            </button>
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
              aria-label="1 kadr oldinga"
              onClick={() => onStepFrames(1)}
            >
              ›
            </button>
            <span className="badge badge-quiet tabular">{formatTimecode(currentTime)}</span>
          </div>
          <div className="transport-group">
            <button type="button" className="btn btn-xs" onClick={onOpenCaptions}>
              Subtitrlar
            </button>
          </div>
        </div>

        <div className="timeline-grid">
          <div className="timeline-ruler-row">
            <div />
            <div
              className="ruler-lane"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
                onSetCurrentTime(Number((ratio * duration).toFixed(2)));
              }}
            >
              <span className="ruler-tick tabular" style={{ left: "0%" }}>
                00:00
              </span>
              <span className="ruler-tick tabular" style={{ left: "50%" }}>
                {formatTimecode(duration / 2).slice(0, 5)}
              </span>
              <span className="ruler-tick tabular" style={{ left: "100%" }}>
                {formatTimecode(duration).slice(0, 5)}
              </span>
            </div>
          </div>

          <div className="track-row">
            <div className="track-label">Video</div>
            <div className="track-lane">
              {layers
                .filter((l) => l.type === "video" || l.type === "image")
                .map((l) => (
                  <button
                    type="button"
                    key={l.id}
                    className={`clip ${selectedLayer?.id === l.id ? "is-selected" : ""}`}
                    style={{
                      left: `${(l.start / duration) * 100}%`,
                      width: `${Math.max(4, ((l.end - l.start) / duration) * 100)}%`,
                    }}
                    onClick={() => setSelectedLayerId(l.id)}
                  >
                    {l.assetPath?.split(/[\\/]/).pop() ?? l.id}
                  </button>
                ))}
            </div>
          </div>

          <div className="track-row">
            <div className="track-label">Subtitr</div>
            <div className="track-lane">
              {project.captions.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  className={`clip ${pendingDraftLayerIds.has("captions") ? "is-agent-touched" : ""}`}
                  style={{
                    left: `${(c.start / duration) * 100}%`,
                    width: `${Math.max(3, ((c.end - c.start) / duration) * 100)}%`,
                  }}
                  onClick={() => {
                    onSetCurrentTime(c.start);
                    onOpenCaptions();
                  }}
                >
                  {c.text}
                </button>
              ))}
            </div>
          </div>

          <div className="track-row">
            <div className="track-label">Matn</div>
            <div className="track-lane">
              {textLayers.map((l) => (
                <button
                  type="button"
                  key={l.id}
                  className={`clip ${selectedLayer?.id === l.id ? "is-selected" : ""} ${pendingDraftLayerIds.has(l.id) ? "is-agent-touched" : ""}`}
                  style={{
                    left: `${(l.start / duration) * 100}%`,
                    width: `${Math.max(6, ((l.end - l.start) / duration) * 100)}%`,
                  }}
                  onClick={() => setSelectedLayerId(l.id)}
                >
                  {l.text ?? l.id}
                </button>
              ))}
            </div>
          </div>

          <div className="track-row">
            <div className="track-label">Ovoz</div>
            <div className="track-lane">
              <div
                className="clip"
                style={{ left: "0%", width: "100%" }}
                aria-label="Ovoz yoʻlagi -14 LUFS"
              >
                Ovoz · -14.0 LUFS maqsadi
              </div>
            </div>
          </div>

          <div
            className="playhead-line"
            style={{
              left: `calc(86px + (100% - 86px) * ${Math.min(1, Math.max(0, currentTime / duration))})`,
            }}
          />
        </div>
      </section>
    </div>
  );
}
