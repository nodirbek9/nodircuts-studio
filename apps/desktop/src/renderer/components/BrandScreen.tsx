import React, { useState } from "react";
import type { ApostropheStyle, BrandKitPatch } from "@nodircuts/schema";
import type { MatrixStateMode, StudioSnapshot } from "../../shared/ipc.js";

interface BrandScreenProps {
  snapshot: StudioSnapshot;
  matrixMode: MatrixStateMode;
  onUpdateBrandKit: (
    brandKitId: string,
    patch: BrandKitPatch,
    applyToAllOpen: boolean,
  ) => Promise<void>;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function BrandScreen({
  snapshot,
  matrixMode,
  onUpdateBrandKit,
}: BrandScreenProps): React.ReactElement {
  const kit = snapshot.activeBrandKit;
  const [accentColor, setAccentColor] = useState<string>(kit.colors.accent);
  const [textColor, setTextColor] = useState<string>(kit.colors.text);
  const [captionSize, setCaptionSize] = useState<number>(kit.captionStyle.fontSize);
  const [apostropheStyle, setApostropheStyle] = useState<ApostropheStyle>(kit.apostropheStyle);
  const [voice, setVoice] = useState<string>(kit.voice);
  const [forbiddenRaw, setForbiddenRaw] = useState<string>(kit.forbidden.join(", "));
  const [compareAfter, setCompareAfter] = useState<boolean>(true);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const hexError =
    matrixMode === "error" || !HEX_COLOR_RE.test(accentColor) || !HEX_COLOR_RE.test(textColor)
      ? "Notoʻgʻri rang kodi — #RRGGBB formatida kiriting"
      : null;

  const handleApplyAll = async () => {
    if (!HEX_COLOR_RE.test(accentColor) || !HEX_COLOR_RE.test(textColor)) {
      setStatusNote("Notoʻgʻri rang kodi — #RRGGBB formatida kiriting");
      return;
    }
    await onUpdateBrandKit(
      kit.id,
      {
        colors: { accent: accentColor, text: textColor },
        captionStyle: { fontSize: captionSize, textColor, highlightColor: accentColor },
        apostropheStyle,
        voice,
        forbidden: forbiddenRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      },
      true,
    );
    setStatusNote(
      `Brend uslubi ${snapshot.projects.length} ta ochiq loyihaga tatbiq etildi`,
    );
  };

  return (
    <main id="main-content" className="page-main">
      <div className="page-header-row">
        <div>
          <h1>Brend</h1>
          <p className="page-subtitle">
            Ranglar, Schibsted Grotesk shrifti, subtitr uslubi va barcha loyihalarga bir vaqtda qoʻllash (D ssenariy).
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          data-testid="btn-apply-brand-all"
          onClick={() => void handleApplyAll()}
        >
          Barcha ochiq loyihalarga qoʻllash
        </button>
      </div>

      {statusNote && (
        <div className="state-banner" role="status" aria-live="polite">
          <span className="state-banner-text">{statusNote}</span>
        </div>
      )}

      {hexError && (
        <div className="state-banner is-error" role="alert">
          <span className="state-banner-icon">{hexError}</span>
        </div>
      )}

      <div className="two-col-grid">
        <section className="panel-card" aria-label="Brend parametrlari">
          <h2>Uslub sozlamalari</h2>

          <div className="prop-grid-2">
            <div className="field">
              <label className="field-label" htmlFor="brand-accent-hex">
                Asosiy urgʻu rangi (#RRGGBB)
              </label>
              <input
                id="brand-accent-hex"
                className="input tabular"
                type="text"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="brand-text-hex">
                Matn rangi (#RRGGBB)
              </label>
              <input
                id="brand-text-hex"
                className="input tabular"
                type="text"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
              />
            </div>
          </div>

          <div className="prop-grid-2">
            <div className="field">
              <label className="field-label" htmlFor="brand-font-name">
                Asosiy shrift
              </label>
              <input
                id="brand-font-name"
                className="input"
                type="text"
                value={kit.fonts.primary}
                readOnly
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="brand-cap-size">
                Subtitr oʻlchami (px)
              </label>
              <input
                id="brand-cap-size"
                className="input tabular"
                type="number"
                min={28}
                max={96}
                value={captionSize}
                onChange={(e) => setCaptionSize(Number(e.target.value) || 56)}
              />
            </div>
          </div>

          <div className="field">
            <span className="field-label">Apostrof uslubi</span>
            <div className="seg-group" role="group" aria-label="Brend apostrof uslubi">
              <button
                type="button"
                className="seg-btn"
                aria-pressed={apostropheStyle === "typographic"}
                onClick={() => setApostropheStyle("typographic")}
              >
                Tipografik ʻ / ʼ
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={apostropheStyle === "ascii"}
                onClick={() => setApostropheStyle("ascii")}
              >
                ASCII &apos;
              </button>
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="brand-voice">
              Ohang va uslub (voice)
            </label>
            <input
              id="brand-voice"
              className="input"
              type="text"
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="brand-forbidden">
              Taqiqlangan soʻzlar (vergul bilan)
            </label>
            <input
              id="brand-forbidden"
              className="input"
              type="text"
              value={forbiddenRaw}
              onChange={(e) => setForbiddenRaw(e.target.value)}
              placeholder="Masalan: clickbait, kafolat 100%"
            />
          </div>
        </section>

        <section className="panel-card" aria-label="Jonli misol va Oldin / Keyin">
          <div className="section-head">
            <h2>Jonli namuna (Oldin / Keyin)</h2>
            <div className="seg-group" role="group" aria-label="Oldin va keyin almashtirgich">
              <button
                type="button"
                className="seg-btn"
                aria-pressed={!compareAfter}
                onClick={() => setCompareAfter(false)}
              >
                Oldin
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={compareAfter}
                onClick={() => setCompareAfter(true)}
              >
                Keyin
              </button>
            </div>
          </div>

          <div
            className="prop-card"
            style={{
              minHeight: "220px",
              justifyContent: "space-between",
              padding: "20px",
              background: kit.colors.bg,
              borderColor: compareAfter ? accentColor : "#2b2b2e",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="badge badge-namuna">Namuna</span>
              <span className="field-hint tabular">
                {compareAfter ? `Keyin · ${captionSize}px` : `Oldin · ${kit.captionStyle.fontSize}px`}
              </span>
            </div>

            <div
              style={{
                fontSize: "20px",
                fontWeight: 800,
                color: compareAfter ? textColor : kit.colors.text,
              }}
            >
              {apostropheStyle === "typographic"
                ? "Oʻzgarish: gʻoya va maʼlumot aniq boʻlsin"
                : "O'zgarish: g'oya va ma'lumot aniq bo'lsin"}
            </div>

            <div
              style={{
                padding: "8px 12px",
                borderRadius: "8px",
                background: "#151517",
                border: `1px solid ${compareAfter ? accentColor : "#2b2b2e"}`,
                color: compareAfter ? accentColor : kit.colors.accent,
                fontWeight: 700,
              }}
            >
              Subtitr namunasi · Schibsted Grotesk
            </div>
          </div>

          <p className="field-hint">
            Logo: {kit.logo?.assetPath ?? "Logo qoʻshing (ixtiyoriy)"} · Ochiq loyihalar:{" "}
            <span className="tabular">{snapshot.projects.length}</span>
          </p>
        </section>
      </div>
    </main>
  );
}
