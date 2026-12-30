import React from "react";

export function BrandGlyphIcon(): React.ReactElement {
  return (
    <svg className="icon icon-sm" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" rx="2.5" />
      <path d="M6 11V5l4 6V5" />
    </svg>
  );
}

export function PlusIcon(): React.ReactElement {
  return (
    <svg className="icon icon-sm" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 3v10M3 8h10" />
    </svg>
  );
}

export function UploadIcon(): React.ReactElement {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 10V3m0 0L5 6m3-3 3 3" />
      <path d="M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" />
    </svg>
  );
}

export function GuidesIcon(): React.ReactElement {
  return (
    <svg className="icon icon-sm" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" rx="1.5" />
      <path d="M5 2v12M11 2v12M2 5h12M2 11h12" />
    </svg>
  );
}

/** Flat vector preview thumbnail for templates & project cards (zero gradients, zero emojis). */
export function TemplateThumbnail({ templateId }: { templateId?: string }): React.ReactElement {
  switch (templateId) {
    case "code-tech-reel":
      return (
        <svg viewBox="0 0 160 120" width="100%" height="100%" aria-hidden="true">
          <rect width="160" height="120" fill="#030304" />
          <rect x="14" y="14" width="132" height="92" rx="8" fill="#151517" stroke="#2b2b2e" />
          <rect x="24" y="24" width="52" height="6" rx="2" fill="#d1fe17" />
          <rect x="24" y="38" width="96" height="5" rx="2" fill="#a6a6a2" />
          <rect x="24" y="48" width="84" height="5" rx="2" fill="#2b2b2e" />
          <rect x="24" y="58" width="108" height="5" rx="2" fill="#a6a6a2" />
          <rect x="24" y="82" width="112" height="14" rx="4" fill="#030304" stroke="#2b2b2e" />
        </svg>
      );
    case "split-broll-reel":
      return (
        <svg viewBox="0 0 160 120" width="100%" height="100%" aria-hidden="true">
          <rect width="160" height="120" fill="#030304" />
          <rect x="20" y="10" width="120" height="46" rx="6" fill="#151517" stroke="#2b2b2e" />
          <rect x="20" y="64" width="120" height="46" rx="6" fill="#151517" stroke="#2b2b2e" />
          <rect x="34" y="52" width="92" height="16" rx="4" fill="#030304" stroke="#d1fe17" />
        </svg>
      );
    case "reel-cover":
      return (
        <svg viewBox="0 0 160 120" width="100%" height="100%" aria-hidden="true">
          <rect width="160" height="120" fill="#030304" />
          <rect x="44" y="8" width="72" height="104" rx="6" fill="#151517" stroke="#2b2b2e" />
          <rect x="44" y="20" width="72" height="80" fill="none" stroke="#d1fe17" strokeDasharray="3 3" />
          <rect x="52" y="48" width="56" height="8" rx="2" fill="#f7f7f5" />
          <rect x="58" y="62" width="44" height="5" rx="2" fill="#a6a6a2" />
        </svg>
      );
    case "tech-carousel":
      return (
        <svg viewBox="0 0 160 120" width="100%" height="100%" aria-hidden="true">
          <rect width="160" height="120" fill="#030304" />
          <rect x="14" y="18" width="68" height="84" rx="6" fill="#151517" stroke="#d1fe17" />
          <rect x="88" y="24" width="58" height="72" rx="6" fill="#151517" stroke="#2b2b2e" />
          <rect x="24" y="34" width="46" height="7" rx="2" fill="#f7f7f5" />
          <rect x="24" y="48" width="40" height="4" rx="2" fill="#a6a6a2" />
        </svg>
      );
    case "single-quote":
      return (
        <svg viewBox="0 0 160 120" width="100%" height="100%" aria-hidden="true">
          <rect width="160" height="120" fill="#030304" />
          <rect x="28" y="14" width="104" height="92" rx="8" fill="#151517" stroke="#2b2b2e" />
          <rect x="40" y="36" width="14" height="4" rx="2" fill="#d1fe17" />
          <rect x="40" y="48" width="80" height="6" rx="2" fill="#f7f7f5" />
          <rect x="40" y="60" width="64" height="6" rx="2" fill="#f7f7f5" />
          <rect x="40" y="82" width="42" height="4" rx="2" fill="#a6a6a2" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 160 120" width="100%" height="100%" aria-hidden="true">
          <rect width="160" height="120" fill="#030304" />
          <rect x="44" y="8" width="72" height="104" rx="6" fill="#151517" stroke="#2b2b2e" />
          <circle cx="80" cy="42" r="14" fill="#2b2b2e" />
          <path d="M58 76c0-11 10-18 22-18s22 7 22 18" fill="#2b2b2e" />
          <rect x="50" y="82" width="60" height="14" rx="4" fill="#030304" stroke="#d1fe17" />
        </svg>
      );
  }
}
