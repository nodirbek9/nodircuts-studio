import React, { useEffect, useRef, useState } from "react";
import type { FormatSpec, TemplateSpec } from "@nodircuts/schema";
import type { ScreenId } from "../../shared/ipc.js";
import { SHORTCUT_LIST } from "../utils/uzbek-ui.js";

interface PaletteDialogProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (screen: ScreenId) => void;
  onOpenShortcuts: () => void;
  onOpenNewProject: () => void;
  onOpenExport: () => void;
  onAcceptDrafts: () => void;
}

export function CommandPaletteDialog({
  open,
  onClose,
  onNavigate,
  onOpenShortcuts,
  onOpenNewProject,
  onOpenExport,
  onAcceptDrafts,
}: PaletteDialogProps): React.ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setQuery("");
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const commands = [
    { id: "home", label: "Bosh sahifa", hint: "Ekran", run: () => onNavigate("home") },
    { id: "editor", label: "Muharrir", hint: "Ekran", run: () => onNavigate("editor") },
    { id: "captions", label: "Subtitrlar (Tap Sync)", hint: "Ekran", run: () => onNavigate("captions") },
    { id: "brand", label: "Brend", hint: "Ekran", run: () => onNavigate("brand") },
    { id: "export-screen", label: "Tekshiruv va eksport", hint: "Ekran", run: () => onNavigate("export") },
    { id: "settings", label: "Sozlamalar", hint: "Ekran", run: () => onNavigate("settings") },
    { id: "new", label: "Yangi loyiha", hint: "Amal", run: onOpenNewProject },
    { id: "accept", label: "Agent qoralamasini qabul qilish", hint: "⌘Enter", run: onAcceptDrafts },
    { id: "export", label: "Eksport oynasini ochish", hint: "⌘E", run: onOpenExport },
    { id: "shortcuts", label: "Klaviatura qisqartmalari", hint: "?", run: onOpenShortcuts },
  ].filter(
    (c) =>
      !query.trim() ||
      c.label.toLowerCase().includes(query.trim().toLowerCase()) ||
      c.hint.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <dialog
      ref={ref}
      id="dialog-palette"
      aria-labelledby="palette-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-head">
        <h1 id="palette-title" className="dialog-title">
          Buyruqlar paneli
        </h1>
        <button type="button" className="btn btn-xs btn-icon" onClick={onClose} aria-label="Yopish">
          ×
        </button>
      </div>
      <div className="dialog-body">
        <label className="sr-only" htmlFor="palette-search">
          Buyruq qidirish
        </label>
        <input
          id="palette-search"
          className="input"
          type="search"
          autoFocus
          placeholder="Ekran yoki amal qidiring…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ul className="layer-list" role="listbox" aria-label="Buyruqlar">
          {commands.map((c) => (
            <li key={c.id} className="layer-row" role="option" aria-selected={false}>
              <button
                type="button"
                className="layer-select-btn"
                onClick={() => {
                  onClose();
                  c.run();
                }}
              >
                <span className="layer-text">
                  <span className="layer-name">{c.label}</span>
                  <span className="layer-sub">{c.hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="dialog-foot">
        <span className="field-hint">Esc bilan yopish</span>
      </div>
    </dialog>
  );
}

export function ShortcutsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}): React.ReactElement {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      id="dialog-shortcuts"
      className="dialog-wide"
      aria-labelledby="shortcuts-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-head">
        <h1 id="shortcuts-title" className="dialog-title">
          Klaviatura qisqartmalari
        </h1>
        <button type="button" className="btn btn-xs btn-icon" onClick={onClose} aria-label="Yopish">
          ×
        </button>
      </div>
      <div className="dialog-body">
        <div className="shortcut-grid">
          {SHORTCUT_LIST.map((s) => (
            <div key={s.key} className="shortcut-row">
              <span>{s.label}</span>
              <kbd className="kbd tabular">{s.key}</kbd>
            </div>
          ))}
        </div>
      </div>
      <div className="dialog-foot">
        <button type="button" className="btn btn-sm" autoFocus onClick={onClose}>
          Yopish
        </button>
      </div>
    </dialog>
  );
}

export function NewProjectDialog({
  open,
  templates,
  defaultTemplateId,
  onClose,
  onCreate,
}: {
  open: boolean;
  templates: TemplateSpec[];
  defaultTemplateId: string;
  onClose: () => void;
  onCreate: (title: string, format: FormatSpec, templateId: string) => Promise<void>;
}): React.ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("Yangi Reel");
  const [format, setFormat] = useState<FormatSpec>("reel_1080x1920");
  const [templateId, setTemplateId] = useState(defaultTemplateId);

  useEffect(() => {
    setTemplateId(defaultTemplateId);
  }, [defaultTemplateId]);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      id="dialog-new-project"
      aria-labelledby="new-project-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void onCreate(title, format, templateId);
        }}
      >
        <div className="dialog-head">
          <h1 id="new-project-title" className="dialog-title">
            Yangi loyiha
          </h1>
          <button type="button" className="btn btn-xs btn-icon" onClick={onClose} aria-label="Yopish">
            ×
          </button>
        </div>
        <div className="dialog-body">
          <div className="field">
            <label className="field-label" htmlFor="np-title">
              Loyiha nomi
            </label>
            <input
              id="np-title"
              className="input"
              type="text"
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="prop-grid-2">
            <div className="field">
              <label className="field-label" htmlFor="np-format">
                Format
              </label>
              <select
                id="np-format"
                className="select"
                value={format}
                onChange={(e) => setFormat(e.target.value as FormatSpec)}
              >
                <option value="reel_1080x1920">Reel · 1080×1920</option>
                <option value="cover_1080x1920">Muqova · 1080×1920</option>
                <option value="carousel_1080x1350">Karusel · 1080×1350</option>
                <option value="single_1080x1080">Bitta rasm · 1080×1080</option>
                <option value="single_1080x1350">Bitta rasm · 1080×1350</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="np-template">
                Shablon
              </label>
              <select
                id="np-template"
                className="select"
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="field-hint">
            Manba media fayllari oʻzgartirilmaydi; loyiha atomik tarzda saqlanadi.
          </p>
        </div>
        <div className="dialog-foot">
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Bekor qilish
          </button>
          <button type="submit" className="btn btn-sm btn-primary">
            Muharrirda ochish
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function TrashConfirmDialog({
  open,
  onClose,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}): React.ReactElement {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      id="dialog-trash-confirm"
      aria-labelledby="trash-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-head">
        <h1 id="trash-title" className="dialog-title">
          Keshni savatga koʻchirish
        </h1>
        <button type="button" className="btn btn-xs btn-icon" onClick={onClose} aria-label="Yopish">
          ×
        </button>
      </div>
      <div className="dialog-body">
        <p>Vaqtinchalik kesh fayllari tizim savatiga (Trash) koʻchirilsinmi?</p>
      </div>
      <div className="dialog-foot">
        <button type="button" className="btn btn-sm" autoFocus onClick={onClose}>
          Yoʻq
        </button>
        <button
          type="button"
          className="btn btn-sm btn-danger"
          data-testid="btn-confirm-trash-yes"
          onClick={() => void onConfirm()}
        >
          Ha
        </button>
      </div>
    </dialog>
  );
}
