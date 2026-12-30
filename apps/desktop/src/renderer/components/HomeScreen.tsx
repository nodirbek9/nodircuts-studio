import React, { useRef, useState } from "react";
import type { MatrixStateMode, ProjectSummary, StudioSnapshot } from "../../shared/ipc.js";
import { formatFormatLabel, formatTimecode } from "../utils/uzbek-ui.js";
import { PlusIcon, TemplateThumbnail, UploadIcon } from "./Icons.js";

interface HomeScreenProps {
  snapshot: StudioSnapshot;
  matrixMode: MatrixStateMode;
  selectedTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
  onOpenNewProjectDialog: () => void;
  onOpenProject: (projectId: string) => Promise<void>;
  onImportFilePath: (filePath: string) => Promise<void>;
  onNavigateSettings: () => void;
}

export function HomeScreen({
  snapshot,
  matrixMode,
  selectedTemplateId,
  onSelectTemplate,
  onOpenNewProjectDialog,
  onOpenProject,
  onImportFilePath,
  onNavigateSettings,
}: HomeScreenProps): React.ReactElement {
  const [isDragOver, setIsDragOver] = useState(false);
  const [dropMessage, setDropMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isEmpty =
    matrixMode === "empty" || (matrixMode === "live" && snapshot.projects.length === 0);
  const isLoading = matrixMode === "loading";
  const projects: ProjectSummary[] = snapshot.projects.slice(0, 4);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const resolvedPath = window.nodircuts.getPathForFile(file);
    if (!resolvedPath) {
      setDropMessage(`Tanlandi: ${file.name} (yoʻl aniqlanmadi — Sozlamalarʼdan papka qoʻshing)`);
      return;
    }
    setDropMessage(`Yuklanmoqda: ${file.name}`);
    await onImportFilePath(resolvedPath);
    setDropMessage(`Tayyor: ${file.name} (manba fayl oʻzgartirilmadi)`);
  };

  return (
    <main id="main-content" className="page-main">
      <div className="page-header-row">
        <div>
          <h1>Bosh sahifa</h1>
          <p className="page-subtitle">
            Yangi Reel, muqova yoki karuselni boshlang — sintetik namunalar &ldquo;Namuna&rdquo; deb belgilangan.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          data-testid="btn-new-project"
          onClick={onOpenNewProjectDialog}
        >
          <PlusIcon />
          <span>Yangi loyiha</span>
        </button>
      </div>

      {matrixMode === "low_disk" && (
        <div className="state-banner is-low-disk" role="status">
          <div className="state-banner-text">
            <span className="state-banner-icon">Diskda joy kam — eksportdan oldin keshni tozalang.</span>
            <div className="disk-bar-track" aria-hidden="true">
              <div className="disk-bar-fill" style={{ width: "92%" }} />
            </div>
            <span className="tabular field-hint">92%</span>
          </div>
          <button type="button" className="btn btn-xs" onClick={onNavigateSettings}>
            Tozalash
          </button>
        </div>
      )}

      <section className="home-upper" aria-label="Oxirgi loyihalar va fayl tashlash zonasi">
        <div className="section-block">
          <div className="section-head">
            <h2>Oxirgi loyihalar</h2>
            <span className="section-meta tabular">
              {isLoading
                ? "Yuklanmoqda…"
                : isEmpty
                  ? "0 ta loyiha"
                  : `${snapshot.projects.length} ta loyiha`}
            </span>
          </div>

          {isEmpty ? (
            <div className="empty-projects-box" data-testid="home-empty-box">
              <h3>Hali loyiha yoʻq — birinchi Reelʼni boshlang</h3>
              <p className="field-hint">
                &ldquo;Yangi loyiha&rdquo; tugmasini bosing yoki oʻngdagi zonaga video va ssenariy tashlang.
              </p>
              <button type="button" className="btn btn-sm btn-primary" onClick={onOpenNewProjectDialog}>
                Yangi loyiha
              </button>
            </div>
          ) : isLoading ? (
            <div className="projects-grid" aria-busy="true">
              {[1, 2, 3, 4].map((n) => (
                <div className="skeleton-card" key={n}>
                  <div className="skeleton-thumb" />
                  <div className="skeleton-body">
                    <div className="skeleton-bar" />
                    <div className="skeleton-bar is-short" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="projects-grid">
              {projects.map((p, idx) => {
                const showAgent =
                  (matrixMode === "working_agent" && idx === 0) ||
                  (matrixMode === "live" && p.pendingDraftCount > 0);
                const showMissing =
                  (matrixMode === "missing_file" && idx === 0) || p.missingFiles.length > 0;
                const showWarn =
                  (matrixMode === "warning" && idx === 0) || p.hasAttributionWarning;
                const cardCls = [
                  "project-card",
                  showAgent ? "is-agent-active" : "",
                  showMissing ? "is-missing" : "",
                ]
                  .filter(Boolean)
                  .join(" ");

                return (
                  <button
                    type="button"
                    key={p.id}
                    className={cardCls}
                    data-testid={`project-card-${p.id}`}
                    onClick={() => void onOpenProject(p.id)}
                  >
                    <div className="project-thumb">
                      <TemplateThumbnail templateId={p.templateId} />
                      <div className="thumb-overlay-top">
                        <span className="thumb-chip tabular">{formatTimecode(p.duration).slice(0, 5)}</span>
                        {p.isSample && <span className="thumb-chip">Namuna</span>}
                      </div>
                      {showMissing && (
                        <div className="thumb-overlay-missing">
                          <span className="badge badge-error">Fayl topilmadi</span>
                          <span className="btn btn-xs">Qayta bogʻlash</span>
                        </div>
                      )}
                    </div>
                    <div className="project-info">
                      <div className="project-title">{p.title}</div>
                      <div className="project-meta tabular">{formatFormatLabel(p.format)}</div>
                      <div className="project-foot">
                        {showAgent ? (
                          <span className="badge badge-agent-outline">Agent ishlamoqda</span>
                        ) : showMissing ? (
                          <span className="badge badge-error">Qayta bogʻlash</span>
                        ) : showWarn ? (
                          <span className="badge badge-warn">Manba yoʻq</span>
                        ) : p.isSample ? (
                          <span className="badge badge-namuna">Namuna</span>
                        ) : (
                          <span className="badge badge-well">Loyiha tayyor</span>
                        )}
                        <span className="field-hint tabular">rev {p.rev}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className="section-block" aria-label="Video yoki ssenariy tashlash">
          <div
            data-testid="home-dropzone"
            className={`dropzone ${isDragOver ? "is-dragover" : ""}`}
            tabIndex={0}
            role="region"
            aria-label="Fayl tashlash zonasi"
            onDragEnter={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsDragOver(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              const file = e.dataTransfer?.files?.[0];
              void handleFile(file);
            }}
          >
            <div className="dropzone-icon" aria-hidden="true">
              <UploadIcon />
            </div>
            <h3>Faylni shu yerga tashlang</h3>
            <p>MP4, MOV, SRT yoki script.yaml — alohida fayllar bilan ham ishlaydi.</p>
            <input
              ref={fileInputRef}
              data-testid="home-file-input"
              type="file"
              accept=".mp4,.mov,.webm,.srt,.yaml,.yml,.png,.jpg"
              className="sr-only"
              aria-label="Fayl tanlash"
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleFile(file);
              }}
            />
            <button
              type="button"
              className="btn btn-sm"
              data-testid="btn-pick-file"
              onClick={() => fileInputRef.current?.click()}
            >
              Fayl tanlash
            </button>
            {dropMessage && (
              <div className="dropzone-result" aria-live="polite" data-testid="dropzone-result">
                {dropMessage}
              </div>
            )}
          </div>
        </aside>
      </section>

      <section className="section-block" aria-labelledby="templates-heading">
        <div className="section-head">
          <h2 id="templates-heading">Shablonlar</h2>
          <span className="section-meta">{snapshot.templates.length} ta tayyor shablon</span>
        </div>
        <div className="templates-grid" role="list" aria-label="Shablonlar roʻyxati">
          {snapshot.templates.map((t) => {
            const pressed = t.id === selectedTemplateId;
            return (
              <button
                type="button"
                key={t.id}
                className="template-card"
                role="listitem"
                aria-pressed={pressed}
                data-testid={`template-card-${t.id}`}
                onClick={() => onSelectTemplate(t.id)}
              >
                <span className="template-thumb">
                  <TemplateThumbnail templateId={t.id} />
                </span>
                <span className="template-body">
                  <span className="template-title">{t.name}</span>
                  <span className="template-dims tabular">
                    {formatFormatLabel(t.supportedFormats[0] ?? "reel_1080x1920")}
                  </span>
                  <span className="template-desc">{t.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}
