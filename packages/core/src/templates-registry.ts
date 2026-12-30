import type { FormatSpec, TemplateSpec } from "@nodircuts/schema";

export const V1_TEMPLATES: readonly TemplateSpec[] = [
  {
    id: "talking-head-reel",
    name: "Talking-Head Reel",
    description: "Vertical talking-head Reel with branded Uzbek captions inside safe areas.",
    supportedFormats: ["reel_1080x1920"],
    defaultDuration: 30,
    isSample: false,
    supportsCropGuides: true,
    slots: [
      { id: "video", label: "Asosiy video", type: "video", required: true },
      { id: "captions", label: "Subtitrlar", type: "captions", required: false },
      { id: "hook", label: "Sarlavha", type: "text", required: false, maxLength: 60 },
      { id: "logo", label: "Logo", type: "logo", required: false },
    ],
  },
  {
    id: "code-tech-reel",
    name: "Code / Tech Reel",
    description: "Vertical tech explainer Reel combining code snippet card with talking head.",
    supportedFormats: ["reel_1080x1920"],
    defaultDuration: 30,
    isSample: false,
    supportsCropGuides: true,
    slots: [
      { id: "video", label: "Video", type: "video", required: true },
      { id: "code", label: "Kod kartasi", type: "text", required: true, maxLength: 400 },
      { id: "captions", label: "Subtitrlar", type: "captions", required: false },
    ],
  },
  {
    id: "split-broll-reel",
    name: "Split B-Roll Reel",
    description: "Top/bottom split Reel with B-roll visual and speaker caption anchor.",
    supportedFormats: ["reel_1080x1920"],
    defaultDuration: 30,
    isSample: false,
    supportsCropGuides: true,
    slots: [
      { id: "video", label: "Asosiy video", type: "video", required: true },
      { id: "broll", label: "B-roll", type: "image", required: false },
      { id: "captions", label: "Subtitrlar", type: "captions", required: false },
    ],
  },
  {
    id: "reel-cover",
    name: "Reel Cover (3:4 Guide)",
    description: "High-contrast 1080x1920 cover with 3:4 profile grid crop guide (4:5 and 1:1 toggleable).",
    supportedFormats: ["cover_1080x1920"],
    defaultDuration: 1,
    isSample: false,
    supportsCropGuides: true,
    slots: [
      { id: "title", label: "Muqova sarlavhasi", type: "text", required: true, maxLength: 56 },
      { id: "subtitle", label: "Qisqa izoh", type: "text", required: false, maxLength: 90 },
      { id: "background", label: "Fon rasmi", type: "image", required: false },
    ],
  },
  {
    id: "tech-carousel",
    name: "Tech Carousel",
    description: "1080x1350 carousel with cover, 3-7 body slides, and summary slide.",
    supportedFormats: ["carousel_1080x1350"],
    defaultDuration: 1,
    isSample: false,
    supportsCropGuides: false,
    slots: [
      { id: "cover", label: "Muqova", type: "slide", required: true },
      { id: "points", label: "3-7 asosiy fikr", type: "slide", required: true },
      { id: "summary", label: "Xulosa", type: "slide", required: true },
    ],
  },
  {
    id: "single-quote",
    name: "Single Quote / Post",
    description: "Clean single static post or quote card in 1080x1080 or 1080x1350.",
    supportedFormats: ["single_1080x1080", "single_1080x1350"],
    defaultDuration: 1,
    isSample: false,
    supportsCropGuides: false,
    slots: [
      { id: "quote", label: "Asosiy matn", type: "text", required: true, maxLength: 180 },
      { id: "attribution", label: "Manba", type: "text", required: false, maxLength: 80 },
    ],
  },
] as const;

export function listTemplates(format?: FormatSpec): TemplateSpec[] {
  if (!format) return V1_TEMPLATES.map((t) => ({ ...t }));
  return V1_TEMPLATES.filter((t) => t.supportedFormats.includes(format)).map((t) => ({ ...t }));
}

export function getTemplateById(id: string): TemplateSpec | undefined {
  return V1_TEMPLATES.find((t) => t.id === id);
}
