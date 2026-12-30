import React from "react";
import type { DraftCommand } from "@nodircuts/schema";
import type { AgentConnectionState, MatrixStateMode } from "../../shared/ipc.js";

interface AgentPanelProps {
  agent: AgentConnectionState;
  rev: number;
  approvedRev: number;
  drafts: DraftCommand[];
  matrixMode: MatrixStateMode;
  onHide: () => void;
  onAcceptOne: (draftId: string) => Promise<void>;
  onRejectOne: (draftId: string) => Promise<void>;
  onAcceptAll: () => Promise<void>;
  onRejectAll: () => Promise<void>;
  onStop: () => Promise<void>;
  onCheckConnection: () => Promise<void>;
}

export function AgentPanel({
  agent,
  rev,
  approvedRev,
  drafts,
  matrixMode,
  onHide,
  onAcceptOne,
  onRejectOne,
  onAcceptAll,
  onRejectAll,
  onStop,
  onCheckConnection,
}: AgentPanelProps): React.ReactElement {
  const pendingDrafts = drafts.filter((d) => d.status === "pending");
  const isDisconnected = matrixMode === "agent_disconnected" || !agent.connected;

  let statusLine = agent.statusSentence;
  if (matrixMode === "empty" || (matrixMode === "live" && drafts.length === 0)) {
    statusLine = "Hozircha agent taklifi yoʻq.";
  } else if (matrixMode === "loading") {
    statusLine = "Agent holati yuklanmoqda…";
  } else if (matrixMode === "error") {
    statusLine = "Eskirgan rev rad etildi — agent qayta oʻqishi kerak.";
  } else if (matrixMode === "low_disk") {
    statusLine = "Agent eksport boshlay olmaydi — diskda joy boʻshating.";
  } else if (isDisconnected) {
    statusLine = `Agent ulanmagan (${agent.socketPath}) — Tekshirish bilan qayta tekshiring.`;
  } else if (matrixMode === "success" || (pendingDrafts.length === 0 && drafts.length > 0)) {
    statusLine = "Barcha oʻzgarishlar qabul qilindi.";
  }

  return (
    <aside id="agent-panel" className="pane pane-agent" aria-label="Agent paneli" data-testid="agent-panel">
      <div className="pane-head">
        <h2 className="pane-title">Agent paneli</h2>
        <button
          type="button"
          className="btn btn-xs btn-icon"
          onClick={onHide}
          aria-label="Agent panelini yopish"
        >
          ×
        </button>
      </div>
      <div className="pane-body">
        <div className="agent-status-card" aria-live="polite">
          <div className="agent-status-top">
            <span className="agent-identity">
              <span
                className={`status-dot ${isDisconnected ? "" : "is-accent"}`}
                aria-hidden="true"
              />
              <span>
                {isDisconnected
                  ? "Agent ulanmagan"
                  : agent.stopped
                    ? `${agent.agentName} · toʻxtatildi`
                    : agent.agentName}
              </span>
            </span>
            <span className="badge badge-quiet tabular">
              rev {rev} / {approvedRev}
            </span>
          </div>
          <p className="agent-sentence">{statusLine}</p>
          <div className="draft-actions">
            <button
              type="button"
              className="btn btn-xs btn-danger-outline"
              data-testid="btn-agent-stop"
              onClick={() => void onStop()}
            >
              Stop
            </button>
            <button
              type="button"
              className="btn btn-xs"
              data-testid="btn-agent-check"
              onClick={() => void onCheckConnection()}
            >
              Tekshirish
            </button>
          </div>
        </div>

        <div className="section-head">
          <h3 className="pane-title">Oʻzgarishlar</h3>
          <span className="section-meta tabular">
            {pendingDrafts.length > 0
              ? `${pendingDrafts.length} ta kutilmoqda`
              : "Kutilayotgan yoʻq"}
          </span>
        </div>

        {drafts.length === 0 ? (
          <p className="field-hint">Hozircha agent taklifi yoʻq.</p>
        ) : (
          <ul className="draft-list" aria-label="Agent takliflari">
            {drafts.map((d) => {
              const isPending = d.status === "pending";
              let badge = null;
              if (d.status === "accepted") {
                badge = <span className="badge badge-well">Qabul qilingan</span>;
              } else if (d.status === "rejected") {
                badge = <span className="badge badge-quiet">Rad etilgan</span>;
              } else if (d.status === "overridden_by_owner") {
                badge = <span className="badge badge-warn">Egasi bekor qildi</span>;
              }

              return (
                <li
                  key={d.id}
                  className={`draft-card ${isPending ? "is-pending" : ""}`}
                >
                  <div className="draft-card-head">
                    <span className="draft-card-title">{d.command.type}</span>
                    {badge}
                  </div>
                  <p className="draft-card-detail">
                    {d.command.author} · {d.targetKeys.join(", ") || "loyiha"}
                  </p>
                  {isPending && (
                    <div className="draft-actions">
                      <button
                        type="button"
                        className="btn btn-xs btn-primary"
                        onClick={() => void onAcceptOne(d.id)}
                      >
                        Qabul qilish
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={() => void onRejectOne(d.id)}
                      >
                        Rad etish
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="agent-bulk-bar">
          <div className="draft-actions">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              data-testid="btn-accept-all"
              disabled={pendingDrafts.length === 0}
              onClick={() => void onAcceptAll()}
            >
              Barchasini qabul qilish
            </button>
            <button
              type="button"
              className="btn btn-sm"
              data-testid="btn-reject-all"
              disabled={pendingDrafts.length === 0}
              onClick={() => void onRejectAll()}
            >
              Rad etish
            </button>
          </div>
          <p className="field-hint">
            Istalgan qatlamni oʻzingiz tahrirlashingiz mumkin — sizning tahriringiz doim ustun.
          </p>
        </div>
      </div>
    </aside>
  );
}
