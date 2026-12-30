import { describe, expect, it } from "vitest";
import {
  ApplyCommandsInputSchema,
  AppSettingsSchema,
  AuditLogEntrySchema,
  BrandKitSchema,
  CaptionSchema,
  CommandSchema,
  createDefaultBrandKit,
  createDefaultProject,
  DraftCommandSchema,
  FORMAT_DIMENSIONS,
  FormatSpecSchema,
  JobSchema,
  LayerSchema,
  MCP_TOOL_NAMES,
  ProjectSchema,
  QualityReportSchema,
  RenderFramesInputSchema,
  ReviewSchema,
  SlideSchema,
  TrackSchema,
} from "../index.js";

const NOW = "2026-12-30T03:00:00.000Z";

describe("@nodircuts/schema", () => {
  it("supports all 5 v1 FormatSpec values including single_1080x1350", () => {
    const formats = [
      "reel_1080x1920",
      "cover_1080x1920",
      "carousel_1080x1350",
      "single_1080x1080",
      "single_1080x1350",
    ] as const;

    for (const fmt of formats) {
      expect(FormatSpecSchema.parse(fmt)).toBe(fmt);
      expect(FORMAT_DIMENSIONS[fmt].width).toBeGreaterThan(0);
      expect(FORMAT_DIMENSIONS[fmt].height).toBeGreaterThan(0);
    }
    expect(FORMAT_DIMENSIONS.single_1080x1350).toEqual({ width: 1080, height: 1350 });
  });

  it("defaults BrandKit apostropheStyle to typographic (U+02BB/U+02BC)", () => {
    const kit = createDefaultBrandKit();
    expect(kit.apostropheStyle).toBe("typographic");
    expect(kit.fonts.primary).toBe("Schibsted Grotesk");
    expect(kit.safeAreas.coverGridCrop).toBe("3:4");
    expect(kit.safeAreas.reel).toEqual({ top: 270, bottom: 672, left: 65, right: 120 });

    const asciiKit = BrandKitSchema.parse({ ...kit, apostropheStyle: "ascii" });
    expect(asciiKit.apostropheStyle).toBe("ascii");
  });

  it("enforces end > start on LayerSchema and CaptionSchema", () => {
    const badLayer = LayerSchema.safeParse({
      id: "l-1",
      type: "text",
      frame: { x: 0, y: 0, width: 100, height: 50, rotation: 0 },
      start: 2,
      end: 2,
      style: {},
      createdBy: "owner",
    });
    expect(badLayer.success).toBe(false);

    const badCaption = CaptionSchema.safeParse({
      id: "c-1",
      text: "Namuna: oʻzgarish",
      start: 3,
      end: 1.5,
      emphasis: [],
      source: "script",
    });
    expect(badCaption.success).toBe(false);

    const goodCaption = CaptionSchema.parse({
      id: "c-2",
      text: "Namuna: maʼlumot",
      start: 0.5,
      end: 2.0,
      emphasis: ["maʼlumot"],
      source: "script",
    });
    expect(goodCaption.text).toBe("Namuna: maʼlumot");
  });

  it("rejects invalid ISO timestamps via Zod v4 z.iso.datetime()", () => {
    expect(() =>
      createDefaultProject({
        id: "p-bad",
        title: "Bad Timestamp",
        format: "reel_1080x1920",
        createdAt: "not-a-timestamp",
      }),
    ).toThrow();
  });

  it("round-trips Project, Track, Slide, AuditLogEntry, Review, DraftCommand, QualityReport, Job, AppSettings", () => {
    const project = createDefaultProject({
      id: "proj-1",
      title: "Namuna Reel",
      format: "reel_1080x1920",
      createdAt: NOW,
    });
    expect(ProjectSchema.parse(project).schemaVersion).toBe(1);

    expect(TrackSchema.parse({ id: "t-1", kind: "video" }).muted).toBe(false);
    expect(
      SlideSchema.parse({ id: "s-1", index: 0, kind: "cover", title: "Yangi gʻoya" }).layerIds,
    ).toEqual([]);

    const cmd = CommandSchema.parse({
      id: "cmd-1",
      author: "claude",
      time: NOW,
      expectedRev: 0,
      type: "project.update",
      patch: { title: "Updated" },
    });
    expect(DraftCommandSchema.parse({ id: "d-1", command: cmd, createdAt: NOW }).status).toBe(
      "pending",
    );
    expect(
      AuditLogEntrySchema.parse({
        id: "log-1",
        commandId: cmd.id,
        commandType: cmd.type,
        author: "claude",
        time: NOW,
        revBefore: 0,
        revAfter: 1,
        summary: "Updated title",
      }).isDraft,
    ).toBe(false);

    expect(
      ReviewSchema.parse({
        id: "rev-1",
        projectId: project.id,
        rev: 1,
        requestedBy: "claude",
        requestedAt: NOW,
        summary: "Ready for review",
      }).status,
    ).toBe("pending");

    expect(
      QualityReportSchema.parse({
        projectId: project.id,
        rev: 1,
        checkedAt: NOW,
        overallStatus: "pass",
        checks: [
          {
            id: "dimensions",
            label: "Dimensions",
            status: "pass",
            measured: true,
            value: "1080x1920",
            message: "Matches reel_1080x1920",
          },
        ],
      }).checks,
    ).toHaveLength(1);

    expect(
      JobSchema.parse({
        id: "job-1",
        kind: "export",
        projectId: project.id,
        status: "queued",
        createdAt: NOW,
      }).progress,
    ).toBe(0);

    expect(AppSettingsSchema.parse({}).paidAsrEnabled).toBe(false);
    expect(AppSettingsSchema.parse({}).maxHistoryVersions).toBe(50);
  });

  it("validates all 19 CommandSchema variants", () => {
    const base = { id: "c", author: "owner" as const, time: NOW, expectedRev: 0 };
    const layer = {
      id: "l-1",
      type: "text" as const,
      frame: { x: 10, y: 20, width: 300, height: 100, rotation: 0 },
      start: 0,
      end: 3,
      style: {},
      createdBy: "owner" as const,
    };
    const variants = [
      { ...base, type: "layer.add", layer },
      { ...base, type: "layer.update", layerId: "l-1", patch: { text: "Hi" } },
      { ...base, type: "layer.remove", layerId: "l-1" },
      {
        ...base,
        type: "caption.set",
        captions: [
          { id: "cap-1", text: "Salom", start: 0, end: 1, emphasis: [], source: "script" },
        ],
      },
      { ...base, type: "caption.update", captionId: "cap-1", patch: { text: "Oʻzgarish" } },
      { ...base, type: "caption.split", captionId: "cap-1", atSeconds: 0.5, newCaptionId: "cap-2" },
      { ...base, type: "caption.merge", firstCaptionId: "cap-1", secondCaptionId: "cap-2" },
      { ...base, type: "caption.nudge", captionId: "cap-1", deltaMs: 50 },
      { ...base, type: "track.add", track: { id: "t-2", kind: "text" } },
      { ...base, type: "track.update", trackId: "t-2", patch: { muted: true } },
      { ...base, type: "track.remove", trackId: "t-2" },
      { ...base, type: "slide.add", slide: { id: "s-1", index: 0, kind: "cover", title: "Cover" } },
      { ...base, type: "slide.update", slideId: "s-1", patch: { title: "New Cover" } },
      { ...base, type: "slide.remove", slideId: "s-1" },
      { ...base, type: "slide.reorder", slideIds: ["s-1"] },
      { ...base, type: "brand.apply", brandKitId: "brand-default" },
      {
        ...base,
        type: "brand.update",
        brandKitId: "brand-default",
        patch: { apostropheStyle: "ascii" },
      },
      { ...base, type: "template.apply", templateId: "talking-head-reel" },
      { ...base, type: "project.update", patch: { title: "Renamed" } },
    ];
    expect(variants).toHaveLength(19);
    for (const v of variants) {
      expect(CommandSchema.parse(v).type).toBe(v.type);
    }
  });

  it("enforces MCP tool names (exact 15) and render_frames <= 6 cap", () => {
    expect(MCP_TOOL_NAMES).toHaveLength(15);
    expect(
      ApplyCommandsInputSchema.parse({
        projectId: "p-1",
        expected_rev: 0,
        dry_run: true,
        batch: [{ type: "project.update", patch: { title: "Draft Title" } }],
      }).expected_rev,
    ).toBe(0);

    expect(
      RenderFramesInputSchema.safeParse({
        projectId: "p-1",
        timestamps: [0, 1, 2, 3, 4],
        slideIndices: [0, 1],
      }).success,
    ).toBe(false);

    expect(
      RenderFramesInputSchema.safeParse({
        projectId: "p-1",
        timestamps: [0, 1, 2],
        slideIndices: [0, 1, 2],
      }).success,
    ).toBe(true);
  });
});
