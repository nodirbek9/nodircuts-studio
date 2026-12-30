import React, { useState } from "react";
import type { MatrixStateMode, StudioSnapshot } from "../../shared/ipc.js";

interface ReviewExportScreenProps {
  snapshot: StudioSnapshot;
  matrixMode: MatrixStateMode;
  onRunQualityCheck: (projectId: string) => Promise<void>;
  onAcceptDrafts: (projectId: string) => Promise<void>;
  onInsertAiDisclosure: (projectId: string) => Promise<void>;
  onStartExport: (projectId: string, fileName?: string) => Promise<void>;
  onCancelJob: (jobId: string) => Promise<void>;
  onRevealInFinder: (targetPath: string) => Promise<void>;
}

export function ReviewExportScreen({
  snapshot,
  matrixMode,
  onRunQualityCheck,
  onAcceptDrafts,
  onInsertAiDisclosure,
  onStartExport,
  onCancelJob,
  onRevealInFinder,
}: ReviewExportScreenProps): React.ReactElement {
  const project = snapshot.activeProject;
  const effective = snapshot.effectiveProject;
  const [compareMode, setCompareMode] = useState<"after" | "before">("after");
  const [exportName, setExportName] = useState<string>("");
  const [finderNote, setFinderNote] = useState<string | null>(null);

  if (!project || !effective) {
    return (
      <main id="main-content" className="page-main">
        <div className="empty-projects-box">
          <h3>Tekshiruv hali ishga tushirilmagan</h3>
          <p className="field-hint">Avval Bosh sahifadan loyiha oching.</p>
        </div>
      </main>
    );
  }

  const pendingCount = project.draftCommands.filter((d) => d.status === "pending").length;
  const isApproved = project.approvedRev === project.rev && pendingCount === 0;
  const isLowDisk =
    matrixMode === "low_disk" ||
    (snapshot.freeDiskMb !== null && snapshot.freeDiskMb < snapshot.settings.minFreeDiskMb);
  const report = snapshot.lastQualityReport;

  return (
    <main id="main-content" className="page-main">
      <div className="page-header-row">
        <div>
          <h1>Tekshiruv va eksport</h1>
          <p className="page-subtitle">
            Oldin/Keyin solishtiruv, 12 ta sifat tekshiruvi va ustiga yozmaydigan eksport navbati.
          </p>
        </div>
        <div className="transport-group">
          <button
            type="button"
            className="btn"
            data-testid="btn-run-quality"
            onClick={() => void onRunQualityCheck(project.id)}
          >
            Tekshirish
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="btn-start-export"
            disabled={!isApproved || isLowDisk}
            onClick={() =>
              void onStartExport(
                project.id,
                exportName.trim() ? exportName.trim() : undefined,
              )
            }
          >
            Eksport qilish
          </button>
        </div>
      </div>

      {!isApproved && (
        <div className="state-banner is-error" role="alert">
          <div className="state-banner-text">
            <span className="state-banner-icon">
              Eksport bloklandi: avval qoralamani qabul qiling ({pendingCount} ta kutilmoqda).
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            data-testid="btn-approve-before-export"
            onClick={() => void onAcceptDrafts(project.id)}
          >
            Qabul qilish
          </button>
        </div>
      )}

      {isLowDisk && (
        <div className="state-banner is-low-disk" role="alert">
          <span className="state-banner-icon">
            LOW_DISK — Sozlamalarʼda joy boʻshating ({snapshot.freeDiskMb ?? 0} MB qoldi).
          </span>
        </div>
      )}

      {project.isAvatarVideo && (
        <div className="state-banner is-warn" role="status">
          <span className="state-banner-text">
            Avatar video belgilangan — nashr oldidan AI yorligʻi matnini qoʻshish tavsiya etiladi.
          </span>
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => void onInsertAiDisclosure(project.id)}
          >
            AI yorligʻini qoʻshish
          </button>
        </div>
      )}

      <div className="two-col-grid">
        <section className="panel-card" aria-label="Sifat tekshiruvi">
          <div className="section-head">
            <h2>12 ta sifat tekshiruvi</h2>
            <span className="badge badge-quiet tabular">rev {project.rev}</span>
          </div>

          {!report || matrixMode === "empty" ? (
            <div className="prop-card">
              <span>Tekshiruv hali ishga tushirilmagan</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void onRunQualityCheck(project.id)}
              >
                Tekshirish
              </button>
            </div>
          ) : (
            <div className="layer-list">
              {report.checks.map((c) => {
                const badgeCls =
                  c.status === "pass"
                    ? "badge-well"
                    : c.status === "warn"
                      ? "badge-warn"
                      : c.status === "fail"
                        ? "badge-error"
                        : "badge-quiet";
                const statusUz =
                  c.status === "pass"
                    ? "Mos"
                    : c.status === "warn"
                      ? "Ogohlantirish"
                      : c.status === "fail"
                        ? "Xato"
                        : "Tekshirilmadi (STUB)";
                return (
                  <div key={c.id} className="checklist-row">
                    <div>
                      <strong>{c.label}</strong>
                      <div className="field-hint">{c.message}</div>
                    </div>
                    <span className={`badge ${badgeCls}`}>{statusUz}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel-card" aria-label="Oldin/Keyin va Eksport navbati">
          <div className="section-head">
            <h2>Oldin / Keyin va Eksport navbati</h2>
            <div className="seg-group">
              <button
                type="button"
                className="seg-btn"
                aria-pressed={compareMode === "before"}
                onClick={() => setCompareMode("before")}
              >
                Tasdiqlangan (rev {project.approvedRev})
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={compareMode === "after"}
                onClick={() => setCompareMode("after")}
              >
                Qoralama bilan (rev {project.rev})
              </button>
            </div>
          </div>

          <div className="prop-card">
            <span className="field-label">
              {compareMode === "before" ? "Tasdiqlangan holat" : "Qoralama natijasi"}
            </span>
            <span className="tabular">
              {(compareMode === "before" ? project : effective).captions.length} ta subtitr ·{" "}
              {(compareMode === "before" ? project : effective).layers.length} ta qatlam
            </span>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="export-filename-input">
              Chiqish fayl nomi (ustiga yozilmaydi: name-2)
            </label>
            <input
              id="export-filename-input"
              data-testid="export-filename-input"
              className="input"
              type="text"
              placeholder={`${project.id}.mp4`}
              value={exportName}
              onChange={(e) => setExportName(e.target.value)}
            />
          </div>

          <div className="section-head">
            <h3>Eksport navbati (concurrency = 1)</h3>
            <span className="section-meta tabular">{snapshot.jobs.length} ta vazifa</span>
          </div>

          {snapshot.jobs.length === 0 ? (
            <p className="field-hint">Hali eksport vazifasi yoʻq.</p>
          ) : (
            <ul className="layer-list" data-testid="export-job-list">
              {snapshot.jobs.map((job) => (
                <li key={job.id} className="checklist-row" data-testid={`job-row-${job.id}`}>
                  <div style={{ minWidth: 0 }}>
                    <div className="layer-name">{job.outputPath?.split(/[\\/]/).pop() ?? job.id}</div>
                    <div className="field-hint tabular">
                      {job.status} · {job.progress}%
                      {job.metadata.stub ? " · STUB(M5-core)" : ""}
                    </div>
                  </div>
                  <div className="transport-group">
                    {(job.status === "queued" || job.status === "running") && (
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => void onCancelJob(job.id)}
                      >
                        Bekor qilish
                      </button>
                    )}
                    {job.status === "completed" && job.outputPath && (
                      <button
                        type="button"
                        className="btn btn-xs"
                        data-testid={`btn-reveal-${job.id}`}
                        onClick={() => {
                          void onRevealInFinder(job.outputPath!);
                          setFinderNote(job.outputPath!);
                        }}
                      >
                        Finderʼda koʻrsatish
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {finderNote && (
            <p className="field-hint" data-testid="finder-reveal-note">
              Fayl manzili: {finderNote}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
