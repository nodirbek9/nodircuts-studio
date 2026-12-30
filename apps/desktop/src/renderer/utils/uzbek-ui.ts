import type { FormatSpec } from "@nodircuts/schema";
import type { MatrixStateMode, ScreenId } from "../../shared/ipc.js";

export const UZBEK_ORPHAN_SUFFIXES = new Set([
  "da",
  "de",
  "ga",
  "ka",
  "qa",
  "dan",
  "den",
  "ning",
  "ni",
  "lar",
  "ler",
  "va",
  "ham",
  "bilan",
  "uchun",
  "ki",
  "mi",
]);

export const SHORTCUT_LIST = [
  { key: "Space", label: "Ijro / Pauza (yoki Tap Sync belgisi)" },
  { key: "J / K / L", label: "Orqaga / Toʻxtatish / Oldinga" },
  { key: "← / →", label: "1 kadr orqaga / oldinga" },
  { key: "Shift + ← / →", label: "10 kadr orqaga / oldinga" },
  { key: "S", label: "Tanlangan qatlam yoki subtitrni boʻlish" },
  { key: "⌘Z / Ctrl+Z", label: "Oxirgi amalni bekor qilish" },
  { key: "⇧⌘Z / Ctrl+Shift+Z", label: "Bekor qilingan amalni qaytarish" },
  { key: "⌘K / Ctrl+K", label: "Buyruqlar paneli" },
  { key: "⌘E / Ctrl+E", label: "Eksport oynasini ochish" },
  { key: "⌘Enter / Ctrl+Enter", label: "Agent qoralamasini qabul qilish" },
  { key: "?", label: "Klaviatura qisqartmalari roʻyxati" },
] as const;

export const SCREEN_LABELS: Record<ScreenId, string> = {
  home: "Bosh sahifa",
  editor: "Muharrir",
  captions: "Subtitrlar",
  brand: "Brend",
  export: "Tekshiruv va eksport",
  settings: "Sozlamalar",
};

export const MATRIX_STATE_OPTIONS: Array<{ id: MatrixStateMode; label: string }> = [
  { id: "live", label: "Jonli" },
  { id: "empty", label: "Boʻsh" },
  { id: "loading", label: "Yuklanmoqda" },
  { id: "working_agent", label: "Agent faol" },
  { id: "success", label: "Tayyor" },
  { id: "warning", label: "Ogohlantirish" },
  { id: "error", label: "Xato" },
  { id: "missing_file", label: "Fayl yoʻq" },
  { id: "low_disk", label: "Disk kam" },
  { id: "agent_disconnected", label: "Agent uzilgan" },
];

export function formatTimecode(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = Math.floor(clamped % 60);
  const cs = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

export function formatFormatLabel(format: FormatSpec): string {
  switch (format) {
    case "reel_1080x1920":
      return "Reel · 1080×1920";
    case "cover_1080x1920":
      return "Muqova · 1080×1920";
    case "carousel_1080x1350":
      return "Karusel · 1080×1350";
    case "single_1080x1080":
      return "Bitta rasm · 1080×1080";
    case "single_1080x1350":
      return "Bitta rasm · 1080×1350";
  }
}

export function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return true;
  return (el as HTMLElement).isContentEditable;
}

export interface CueDiagnostic {
  type: "error" | "warn";
  msg: string;
}

export function diagnoseUzbekCue(cue: { text: string; start: number; end: number }): CueDiagnostic[] {
  const notes: CueDiagnostic[] = [];
  const words = cue.text.trim().split(/\s+/).filter(Boolean);
  const lastRaw = words.length ? words[words.length - 1]! : "";
  const last = lastRaw.toLowerCase().replace(/[^a-z\u02bb\u02bc']/g, "");
  if (cue.end <= cue.start) {
    notes.push({ type: "error", msg: "Notoʻgʻri vaqt: tugash boshlanishdan katta boʻlsin" });
  }
  if (words.length > 4) {
    notes.push({ type: "warn", msg: `${words.length} ta soʻz (tavsiya: 2–4)` });
  }
  if (cue.text.split("\n").length > 2) {
    notes.push({ type: "warn", msg: "2 qatordan koʻp" });
  }
  if (last && UZBEK_ORPHAN_SUFFIXES.has(last)) {
    notes.push({ type: "warn", msg: `Yolgʻiz qoʻshimcha/bogʻlovchi: "${last}"` });
  }
  return notes;
}

export function getScreenStateBanner(
  screen: ScreenId,
  mode: MatrixStateMode,
): { kind: "info" | "warn" | "error" | "agent" | "low-disk"; text: string } | null {
  if (mode === "live") return null;

  const matrix: Record<MatrixStateMode, Record<ScreenId, { kind: "info" | "warn" | "error" | "agent" | "low-disk"; text: string }>> = {
    live: {
      home: { kind: "info", text: "" },
      editor: { kind: "info", text: "" },
      captions: { kind: "info", text: "" },
      brand: { kind: "info", text: "" },
      export: { kind: "info", text: "" },
      settings: { kind: "info", text: "" },
    },
    empty: {
      home: { kind: "info", text: "Hali loyiha yoʻq — birinchi Reelʼni boshlang" },
      editor: { kind: "info", text: "Qatlam qoʻshish uchun media tashlang" },
      captions: { kind: "info", text: "Subtitr yoʻq — ssenariy joylang yoki Tap Syncʼni boshlang" },
      brand: { kind: "info", text: "Standart brend uslubi faol — Logo qoʻshing" },
      export: { kind: "info", text: "Tekshiruv hali ishga tushirilmagan" },
      settings: { kind: "info", text: "Ruxsat etilgan papka yoʻq — Papka qoʻshish tugmasini bosing" },
    },
    loading: {
      home: { kind: "info", text: "Loyihalar roʻyxati yuklanmoqda…" },
      editor: { kind: "info", text: "Loyiha ochilmoqda…" },
      captions: { kind: "info", text: "Subtitrlar va pauzalar tahlil qilinmoqda…" },
      brand: { kind: "info", text: "Brend sozlamalari yuklanmoqda…" },
      export: { kind: "info", text: "Sifat tekshiruvi ishlamoqda…" },
      settings: { kind: "info", text: "Ulanish va xotira hajmi tekshirilmoqda…" },
    },
    working_agent: {
      home: { kind: "agent", text: "Agent ishlamoqda — faol loyiha qoralamasi yangilanmoqda" },
      editor: { kind: "agent", text: "Agent qatlamga oʻzgarish kiritmoqda — sizning tahriringiz doim ustun" },
      captions: { kind: "agent", text: "Agent subtitr taklifini tayyorladi — qoʻlda tahriringiz ustun" },
      brand: { kind: "agent", text: "Agent uslubni qoʻllamoqda — oʻzingiz tahrirlashingiz mumkin" },
      export: { kind: "agent", text: "Qoralama tekshirilmoqda — eksport tasdiqni kutmoqda" },
      settings: { kind: "agent", text: "Claude Code / Antigravity faol · Studio socket ulangan" },
    },
    success: {
      home: { kind: "info", text: "Loyiha tayyor — barcha eskizlar yangilandi" },
      editor: { kind: "info", text: "Saqlandi — barcha oʻzgarishlar avtomatik yozildi" },
      captions: { kind: "info", text: "20 ta subtitr moslandi — xato <= 150 ms" },
      brand: { kind: "info", text: "Brend uslubi barcha ochiq loyihalarga tatbiq etildi" },
      export: { kind: "info", text: "Eksport tayyor — Finderʼda koʻrsatish mumkin" },
      settings: { kind: "info", text: "Ulanish faol — Studio socket tekshiruvdan oʻtdi" },
    },
    warning: {
      home: { kind: "warn", text: "Manba koʻrsatilmagan yoki Namuna yorligʻi mavjud" },
      editor: { kind: "warn", text: "Xavfsiz zona / qirqim chegarasini tekshiring" },
      captions: { kind: "warn", text: "Yolgʻiz qoʻshimcha, > 2 qator yoki imlo farqi aniqlandi" },
      brand: { kind: "warn", text: "Kontrast < 4.5:1 yoki zaxira shrift ogohlantirishi" },
      export: { kind: "warn", text: "Manba ruxsati kiritilmagan / AI yorligʻi taklif qilinadi" },
      settings: { kind: "warn", text: "Pulli ASR oʻchiq — yoqishdan oldin narx koʻrsatiladi" },
    },
    error: {
      home: { kind: "error", text: "Fayl ochilmadi — formatni tekshiring va qayta tanlang" },
      editor: { kind: "error", text: "Qatlamni saqlab boʻlmadi — loyihani qayta yuklang" },
      captions: { kind: "error", text: "Notoʻgʻri vaqt: tugash boshlanishdan katta boʻlsin" },
      brand: { kind: "error", text: "Notoʻgʻri rang kodi — #RRGGBB formatida kiriting" },
      export: { kind: "error", text: "Eksport bloklandi: avval qoralamani qabul qiling" },
      settings: { kind: "error", text: "Papka ruxsat etilmagan — Sozlamalarʼdan qoʻshing" },
    },
    missing_file: {
      home: { kind: "error", text: "Fayl topilmadi — manba faylni qayta bogʻlang" },
      editor: { kind: "error", text: "Media fayl topilmadi — Faylni qayta bogʻlash tugmasini bosing" },
      captions: { kind: "error", text: "Video/SRT topilmadi — qayta bogʻlang yoki matn kiriting" },
      brand: { kind: "error", text: "Logo fayli topilmadi — yangi logo tanlang" },
      export: { kind: "error", text: "Tekshiruv toʻxtadi: manba video yoʻq — qayta bogʻlang" },
      settings: { kind: "error", text: "Eski papka oʻchirilgan — roʻyxatdan olib tashlang" },
    },
    low_disk: {
      home: { kind: "low-disk", text: "Diskda joy kam — eksportdan oldin keshni tozalang" },
      editor: { kind: "low-disk", text: "Eksport uchun joy yetarli emas — joy boʻshating" },
      captions: { kind: "low-disk", text: "Vaqtinchalik kesh uchun joy kam" },
      brand: { kind: "low-disk", text: "Oldin/keyin keshi cheklandi — diskni tozalang" },
      export: { kind: "low-disk", text: "LOW_DISK — Sozlamalarʼda joy boʻshating" },
      settings: { kind: "low-disk", text: "Disk toʻlayapti — Keshni savatga koʻchirish tavsiya etiladi" },
    },
    agent_disconnected: {
      home: { kind: "info", text: "Agent uzilgan — ilova qoʻlda toʻliq ishlaydi" },
      editor: { kind: "info", text: "Agent ulanmagan — qoʻlda tahrirlash uzluksiz davom etadi" },
      captions: { kind: "info", text: "Qoʻlda tahrirlash va Tap Sync toʻliq ishlaydi" },
      brand: { kind: "info", text: "Brend tahrirlash mahalliy rejimda toʻliq ishlaydi" },
      export: { kind: "info", text: "Qoʻlda tekshiruv va eksport tayyor" },
      settings: { kind: "info", text: "Studio socket uzilgan — Tekshirish bilan qayta tekshiring" },
    },
  };

  return matrix[mode][screen];
}
