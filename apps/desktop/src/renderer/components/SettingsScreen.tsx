import React, { useState } from "react";
import type { AppSettings } from "@nodircuts/schema";
import type { MatrixStateMode, StudioSnapshot } from "../../shared/ipc.js";

interface SettingsScreenProps {
  snapshot: StudioSnapshot;
  matrixMode: MatrixStateMode;
  onAddFolder: (folderPath?: string) => Promise<void>;
  onRemoveFolder: (folderPath: string) => Promise<void>;
  onCheckConnection: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onSaveSecret: (name: string, value: string) => Promise<void>;
  onDeleteSecret: (name: string) => Promise<void>;
  onOpenTrashConfirm: () => void;
}

export function SettingsScreen({
  snapshot,
  matrixMode,
  onAddFolder,
  onRemoveFolder,
  onCheckConnection,
  onUpdateSettings,
  onSaveSecret,
  onDeleteSecret,
  onOpenTrashConfirm,
}: SettingsScreenProps): React.ReactElement {
  const [manualFolder, setManualFolder] = useState<string>("");
  const [secretName, setSecretName] = useState<string>("asr_api_key");
  const [secretValue, setSecretValue] = useState<string>("");
  const [showAsrPriceDialog, setShowAsrPriceDialog] = useState<boolean>(false);

  const isLowDisk =
    matrixMode === "low_disk" ||
    (snapshot.freeDiskMb !== null && snapshot.freeDiskMb < snapshot.settings.minFreeDiskMb);

  return (
    <main id="main-content" className="page-main">
      <div className="page-header-row">
        <div>
          <h1>Sozlamalar</h1>
          <p className="page-subtitle">
            Ruxsat etilgan papkalar, MCP ulanishini tekshirish, xotira tozalanishi va Keychain kalitlari.
          </p>
        </div>
      </div>

      <div className="two-col-grid">
        <section className="panel-card" aria-label="Ruxsat etilgan papkalar">
          <div className="section-head">
            <h2>Ruxsat etilgan papkalar</h2>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void onAddFolder()}
            >
              Papka qoʻshish
            </button>
          </div>

          <div className="transport-group">
            <input
              className="input"
              type="text"
              placeholder="/home/.../papkangiz"
              aria-label="Papka yoʻli"
              value={manualFolder}
              onChange={(e) => setManualFolder(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (manualFolder.trim()) {
                  void onAddFolder(manualFolder.trim());
                  setManualFolder("");
                }
              }}
            >
              Qoʻshish
            </button>
          </div>

          {snapshot.settings.allowedFolders.length === 0 || matrixMode === "empty" ? (
            <p className="field-hint">
              Ruxsat etilgan papka yoʻq — agent faqat siz qoʻshgan papkalarni koʻra oladi.
            </p>
          ) : (
            <ul className="layer-list">
              {snapshot.settings.allowedFolders.map((folder) => (
                <li key={folder} className="checklist-row">
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{folder}</span>
                  <button
                    type="button"
                    className="btn btn-xs"
                    onClick={() => void onRemoveFolder(folder)}
                  >
                    Olib tashlash
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="section-head" style={{ marginTop: "8px" }}>
            <h2>Agent ulanishi (MCP Unix socket)</h2>
            <button
              type="button"
              className="btn btn-sm"
              data-testid="settings-btn-check-agent"
              onClick={() => void onCheckConnection()}
            >
              Tekshirish
            </button>
          </div>
          <div className="checklist-row">
            <div>
              <strong>{snapshot.agent.connected ? "Ulanish faol" : "Studio socket uzilgan"}</strong>
              <div className="field-hint">{snapshot.agent.socketPath}</div>
            </div>
            <span className={`badge ${snapshot.agent.connected ? "badge-agent-outline" : "badge-quiet"}`}>
              {snapshot.agent.connected ? "0600 faol" : "Uzilgan"}
            </span>
          </div>
        </section>

        <section className="panel-card" aria-label="Xotira, tarmoq va Keychain">
          <h2>Disk va kesh</h2>
          <div className="checklist-row">
            <div>
              <strong>
                Boʻsh disk: <span className="tabular">{snapshot.freeDiskMb ?? "Nomaʼlum"} MB</span>
              </strong>
              <div className="field-hint tabular">Kesh hajmi: {snapshot.cacheUsageMb} MB</div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${isLowDisk ? "btn-danger" : ""}`}
              data-testid="btn-trash-cache"
              onClick={onOpenTrashConfirm}
            >
              Keshni savatga koʻchirish
            </button>
          </div>

          <h2>Tarmoq va pulli ASR</h2>
          <div className="checklist-row">
            <div>
              <strong>Pulli nutq aniqlash (ASR)</strong>
              <div className="field-hint tabular">
                {snapshot.settings.paidAsrEnabled
                  ? `Yoqilgan · $${snapshot.settings.paidAsrPricePerMinuteUsd}/min`
                  : `Oʻchiq (sukut boʻyicha) · Taxminiy narx: $${snapshot.settings.paidAsrPricePerMinuteUsd}/min`}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (snapshot.settings.paidAsrEnabled) {
                  void onUpdateSettings({ paidAsrEnabled: false });
                } else {
                  setShowAsrPriceDialog(true);
                }
              }}
            >
              {snapshot.settings.paidAsrEnabled ? "Oʻchirish" : "Yoqish…"}
            </button>
          </div>

          {showAsrPriceDialog && (
            <div className="state-banner is-warn" role="status">
              <span className="state-banner-text tabular">
                Pulli ASR narxi: ${snapshot.settings.paidAsrPricePerMinuteUsd}/min. Tasdiqlaysizmi?
              </span>
              <div className="transport-group">
                <button
                  type="button"
                  className="btn btn-xs"
                  onClick={() => setShowAsrPriceDialog(false)}
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  onClick={() => {
                    void onUpdateSettings({ paidAsrEnabled: true });
                    setShowAsrPriceDialog(false);
                  }}
                >
                  Tasdiqlash
                </button>
              </div>
            </div>
          )}

          <h2>Kalit ombori (Async safeStorage)</h2>
          <p className="field-hint">
            Backend: {snapshot.secrets.backend} ·{" "}
            {snapshot.secrets.encryptionAvailable ? "Shifrlash faol" : "Ogohlantirish: keyring cheklangan"}
          </p>
          <div className="prop-grid-2">
            <input
              className="input"
              type="text"
              aria-label="Kalit nomi"
              value={secretName}
              onChange={(e) => setSecretName(e.target.value)}
            />
            <input
              className="input"
              type="password"
              aria-label="Kalit qiymati"
              placeholder="Maxfiy qiymat"
              value={secretValue}
              onChange={(e) => setSecretValue(e.target.value)}
            />
          </div>
          <div className="transport-group">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (secretValue.trim()) {
                  void onSaveSecret(secretName, secretValue);
                  setSecretValue("");
                }
              }}
            >
              Keychainʼda saqlash
            </button>
            {snapshot.secrets.storedKeys.map((k) => (
              <button
                key={k}
                type="button"
                className="btn btn-xs"
                onClick={() => void onDeleteSecret(k)}
              >
                {k} ×
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
