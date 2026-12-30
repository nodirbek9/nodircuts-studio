import { describe, expect, it } from "vitest";
import type { Command, Project } from "@nodircuts/schema";
import { createDefaultProject } from "@nodircuts/schema";
import {
  acceptAllDrafts,
  acceptDraft,
  applyAgentBatch,
  applyCommand,
  applyOwnerEdit,
  canExportProject,
  createReviewRequest,
  enforceAsrDisabledGate,
  materializeDraftProject,
  normalizeUzbekApostrophes,
  redoCommand,
  rejectAllDrafts,
  rejectDraft,
  undoCommand,
  uzbekMatchKey,
} from "../index.js";
import type { InverseOperation } from "../index.js";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isoAt(step: number): string {
  return new Date(Date.UTC(2026, 11, 30, 3, 0, step)).toISOString();
}

describe("@nodircuts/core command engine", () => {
  it("executes 100 seeded random commands then 100 undos producing a byte-identical JSON project", () => {
    const rng = mulberry32(20261230);
    const initial = createDefaultProject({
      id: "proj-100",
      title: "Namuna: 100 buyruq sinovi",
      format: "reel_1080x1920",
      createdAt: isoAt(0),
      duration: 30,
    });
    const initialJson = JSON.stringify(initial);

    let state: Project = initial;
    const inverses: InverseOperation[] = [];
    const commands: Command[] = [];
    const snapshots: string[] = [initialJson];

    let layerSeq = 1;
    let capSeq = 1;
    let slideSeq = 1;
    let trackSeq = 1;

    for (let i = 1; i <= 100; i++) {
      const choice = Math.floor(rng() * 10);
      const author = i % 3 === 0 ? "claude" : i % 3 === 1 ? "owner" : "antigravity";
      const base = {
        id: `cmd-${i}`,
        author: author as "owner" | "claude" | "antigravity",
        time: isoAt(i),
        expectedRev: state.rev,
      };

      let cmd: Command;
      if (choice === 0 || (choice === 1 && state.layers.length === 0)) {
        const lid = `layer-${layerSeq++}`;
        cmd = {
          ...base,
          type: "layer.add",
          layer: {
            id: lid,
            type: "text",
            frame: { x: 65, y: 300 + (i % 5) * 40, width: 800, height: 120, rotation: 0 },
            start: 0,
            end: 5 + (i % 10),
            style: { color: "#f7f7f5" },
            text: `Namuna matn ${i}`,
            locked: false,
            createdBy: base.author,
          },
        };
      } else if (choice === 1 && state.layers.length > 0) {
        const target = state.layers[Math.floor(rng() * state.layers.length)]!;
        cmd = {
          ...base,
          type: "layer.update",
          layerId: target.id,
          patch: { text: `Yangilangan ${i}` },
        };
      } else if (choice === 2 && state.layers.length > 2) {
        const target = state.layers[Math.floor(rng() * state.layers.length)]!;
        cmd = { ...base, type: "layer.remove", layerId: target.id };
      } else if (choice === 3 || (choice === 4 && state.captions.length === 0)) {
        cmd = {
          ...base,
          type: "caption.set",
          captions: [
            {
              id: `cap-${capSeq++}`,
              text: "Yangi oʻzgarish",
              start: 0.2,
              end: 2.0,
              emphasis: ["oʻzgarish"],
              source: "script",
            },
            {
              id: `cap-${capSeq++}`,
              text: "Muhim maʼlumot",
              start: 2.2,
              end: 4.5,
              emphasis: ["maʼlumot"],
              source: "script",
            },
          ],
        };
      } else if (choice === 4 && state.captions.length > 0) {
        const target = state.captions[Math.floor(rng() * state.captions.length)]!;
        cmd = { ...base, type: "caption.nudge", captionId: target.id, deltaMs: i % 2 === 0 ? 50 : -50 };
      } else if (choice === 5 && state.slides.length < 7) {
        cmd = {
          ...base,
          type: "slide.add",
          slide: {
            id: `slide-${slideSeq++}`,
            index: state.slides.length,
            kind: state.slides.length === 0 ? "cover" : "body",
            title: `Slayd ${i}`,
            layerIds: [],
          },
        };
      } else if (choice === 6 && state.tracks.length < 8) {
        cmd = {
          ...base,
          type: "track.add",
          track: { id: `track-${trackSeq++}`, kind: "text", muted: false, locked: false, label: `T${i}` },
        };
      } else if (choice === 7) {
        cmd = {
          ...base,
          type: "brand.update",
          brandKitId: "brand-default",
          patch: { apostropheStyle: i % 2 === 0 ? "typographic" : "ascii" },
        };
      } else if (choice === 8) {
        cmd = {
          ...base,
          type: "template.apply",
          templateId: i % 2 === 0 ? "talking-head-reel" : "code-tech-reel",
        };
      } else {
        cmd = {
          ...base,
          type: "project.update",
          patch: { title: `Namuna Reel #${i}`, duration: 10 + (i % 20) },
        };
      }

      const res = applyCommand(state, cmd);
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error(res.error.message);

      state = res.state;
      inverses.push(res.inverse);
      commands.push(cmd);
      snapshots.push(JSON.stringify(state));
    }

    expect(state.rev).toBe(100);
    expect(state.auditLog).toHaveLength(100);

    // Undo all 100 commands in reverse order and confirm byte-identity at every step
    for (let i = 99; i >= 0; i--) {
      const undoRes = undoCommand(state, inverses[i]!);
      expect(undoRes.ok).toBe(true);
      if (!undoRes.ok) throw new Error(undoRes.error.message);
      state = undoRes.state;
      expect(JSON.stringify(state)).toBe(snapshots[i]);
    }

    expect(JSON.stringify(state)).toBe(initialJson);

    // Verify redo parity on first 5 commands
    for (let i = 0; i < 5; i++) {
      const redoRes = redoCommand(state, commands[i]!);
      expect(redoRes.ok).toBe(true);
      if (!redoRes.ok) throw new Error(redoRes.error.message);
      state = redoRes.state;
      expect(JSON.stringify(state)).toBe(snapshots[i + 1]);
    }
  });

  it("refuses STALE_REV without mutating state and returns currentRev", () => {
    const project = createDefaultProject({
      id: "p-stale",
      title: "Initial",
      format: "reel_1080x1920",
      createdAt: isoAt(0),
    });
    const res1 = applyCommand(project, {
      id: "c1",
      author: "owner",
      time: isoAt(1),
      expectedRev: 0,
      type: "project.update",
      patch: { title: "Rev 1" },
    });
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;

    const stale = applyCommand(res1.state, {
      id: "c2",
      author: "claude",
      time: isoAt(2),
      expectedRev: 0,
      type: "project.update",
      patch: { title: "Should Fail" },
    });
    expect(stale.ok).toBe(false);
    if (stale.ok) return;
    expect(stale.error.code).toBe("STALE_REV");
    expect(stale.error.currentRev).toBe(1);
    expect(res1.state.title).toBe("Rev 1");
  });

  it("refuses modifying or removing a LOCKED_LAYER", () => {
    const base = createDefaultProject({
      id: "p-lock",
      title: "Lock Test",
      format: "reel_1080x1920",
      createdAt: isoAt(0),
    });
    const added = applyCommand(base, {
      id: "c1",
      author: "owner",
      time: isoAt(1),
      expectedRev: 0,
      type: "layer.add",
      layer: {
        id: "locked-1",
        type: "logo",
        frame: { x: 40, y: 40, width: 100, height: 100, rotation: 0 },
        start: 0,
        end: 10,
        style: {},
        locked: true,
        createdBy: "owner",
      },
    });
    expect(added.ok).toBe(true);
    if (!added.ok) return;

    const blocked = applyCommand(added.state, {
      id: "c2",
      author: "claude",
      time: isoAt(2),
      expectedRev: 1,
      type: "layer.update",
      layerId: "locked-1",
      patch: { text: "Nope" },
    });
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.error.code).toBe("LOCKED_LAYER");

    const blockedRemove = applyCommand(added.state, {
      id: "c3",
      author: "antigravity",
      time: isoAt(3),
      expectedRev: 1,
      type: "layer.remove",
      layerId: "locked-1",
    });
    expect(blockedRemove.ok).toBe(false);
    if (blockedRemove.ok) return;
    expect(blockedRemove.error.code).toBe("LOCKED_LAYER");

    // Owner can explicitly unlock the layer
    const unlocked = applyCommand(added.state, {
      id: "c4",
      author: "owner",
      time: isoAt(4),
      expectedRev: 1,
      type: "layer.update",
      layerId: "locked-1",
      patch: { locked: false },
    });
    expect(unlocked.ok).toBe(true);
  });

  it("handles draft layer, dry_run, owner-wins override, partial/all accept & reject, and export gate", () => {
    const initial = createDefaultProject({
      id: "p-draft",
      title: "Original Title",
      format: "reel_1080x1920",
      createdAt: isoAt(0),
    });
    let seq = 1;
    const makeId = (prefix: string) => `${prefix}-${seq++}`;

    // dry_run leaves state unchanged
    const dry = applyAgentBatch(initial, {
      author: "claude",
      expected_rev: 0,
      dry_run: true,
      batch: [
        { type: "project.update", patch: { title: "Draft Title" } },
        {
          type: "layer.add",
          layer: {
            id: "hook-1",
            type: "text",
            frame: { x: 65, y: 300, width: 800, height: 120, rotation: 0 },
            start: 0,
            end: 3,
            style: {},
            text: "Agent Hook",
            locked: false,
            createdBy: "claude",
          },
        },
      ],
      now: isoAt(1),
      makeId,
    });
    expect(dry.ok).toBe(true);
    if (!dry.ok) return;
    expect(dry.dryRun).toBe(true);
    expect(dry.rev).toBe(0);
    expect(dry.project.draftCommands).toHaveLength(0);
    expect(dry.appliedCount).toBe(2);

    // Real agent batch creates pending drafts & advances rev while keeping approvedRev at 0
    const queued = applyAgentBatch(initial, {
      author: "claude",
      expected_rev: 0,
      dry_run: false,
      batch: [
        { type: "project.update", patch: { title: "Agent Title" } },
        {
          type: "layer.add",
          layer: {
            id: "hook-1",
            type: "text",
            frame: { x: 65, y: 300, width: 800, height: 120, rotation: 0 },
            start: 0,
            end: 3,
            style: {},
            text: "Agent Hook",
            locked: false,
            createdBy: "claude",
          },
        },
      ],
      now: isoAt(2),
      makeId,
    });
    expect(queued.ok).toBe(true);
    if (!queued.ok) return;
    expect(queued.project.rev).toBe(1);
    expect(queued.project.approvedRev).toBe(0);
    expect(queued.pendingDraftCount).toBe(2);

    // Export refused while draft pending
    const exportDenied = canExportProject(queued.project);
    expect(exportDenied.ok).toBe(false);
    if (exportDenied.ok) return;
    expect(exportDenied.error.code).toBe("NOT_APPROVED");

    // Materialized view shows agent draft on top
    const preview = materializeDraftProject(queued.project);
    expect(preview.title).toBe("Agent Title");
    expect(preview.layers).toHaveLength(1);

    // Owner edits project title directly -> overrides ONLY the conflicting draft command
    const ownerRes = applyOwnerEdit(queued.project, {
      id: "owner-1",
      author: "owner",
      time: isoAt(3),
      expectedRev: queued.project.rev,
      type: "project.update",
      patch: { title: "Owner Wins Title" },
    });
    expect(ownerRes.ok).toBe(true);
    if (!ownerRes.ok) return;
    expect(ownerRes.overriddenDraftIds).toHaveLength(1);
    expect(ownerRes.state.title).toBe("Owner Wins Title");
    const overridden = ownerRes.state.draftCommands.find(
      (d) => d.id === ownerRes.overriddenDraftIds[0],
    );
    expect(overridden?.status).toBe("overridden_by_owner");

    // Non-conflicting layer.add draft remains pending
    const remaining = ownerRes.state.draftCommands.filter((d) => d.status === "pending");
    expect(remaining).toHaveLength(1);

    // Request review succeeds on pending draft
    const revReq = createReviewRequest(ownerRes.state, {
      reviewId: "review-1",
      requestedBy: "claude",
      now: isoAt(4),
      summary: "Hook ready",
    });
    expect(revReq.ok).toBe(true);
    if (!revReq.ok) return;

    // Accept remaining draft -> approvedRev === rev, export allowed
    const accepted = acceptDraft(revReq.state, {
      draftIds: [remaining[0]!.id],
      now: isoAt(5),
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.state.approvedRev).toBe(accepted.state.rev);
    expect(canExportProject(accepted.state).ok).toBe(true);

    // Also test acceptAllDrafts & rejectAllDrafts & rejectDraft helpers
    const b2 = applyAgentBatch(accepted.state, {
      author: "antigravity",
      expected_rev: accepted.state.rev,
      batch: [
        { type: "project.update", patch: { duration: 15 } },
        { type: "template.apply", templateId: "reel-cover" },
      ],
      now: isoAt(6),
      makeId,
    });
    expect(b2.ok).toBe(true);
    if (!b2.ok) return;
    const rejOne = rejectDraft(b2.project, {
      draftIds: [b2.appliedIds[0]!],
      now: isoAt(7),
      note: "Not needed",
    });
    expect(rejOne.ok).toBe(true);
    if (!rejOne.ok) return;
    const accAll = acceptAllDrafts(rejOne.state, isoAt(8));
    expect(accAll.ok).toBe(true);
    if (!accAll.ok) return;
    expect(canExportProject(accAll.state).ok).toBe(true);

    const b3 = applyAgentBatch(accAll.state, {
      author: "claude",
      expected_rev: accAll.state.rev,
      batch: [{ type: "project.update", patch: { duration: 22 } }],
      now: isoAt(9),
      makeId,
    });
    expect(b3.ok).toBe(true);
    if (!b3.ok) return;
    const rejAll = rejectAllDrafts(b3.project, isoAt(10));
    expect(rejAll.ok).toBe(true);
    if (!rejAll.ok) return;
    expect(canExportProject(rejAll.state).ok).toBe(true);
  });

  it("exposes uzbek-captions stub helpers cleanly (apostrophe normalization + ASR gate)", () => {
    expect(normalizeUzbekApostrophes("o'zgarish g'oya ma'lumot e'lon", "typographic")).toBe(
      "o\u02BBzgarish g\u02BBoya ma\u02BClumot e\u02BClon",
    );
    expect(normalizeUzbekApostrophes("o\u02BBzgarish ma\u02BClumot", "ascii")).toBe(
      "o'zgarish ma'lumot",
    );
    expect(uzbekMatchKey("o'zgarish")).toBe(uzbekMatchKey("o\u02BBzgarish"));
    expect(uzbekMatchKey("o\u2018zgarish")).toBe(uzbekMatchKey("o\u2019zgarish"));

    const asr = enforceAsrDisabledGate(
      { paidAsrEnabled: false, paidAsrPricePerMinuteUsd: 0.006 },
      60,
    );
    expect(asr.ok).toBe(false);
    if (asr.ok) return;
    expect(asr.error.code).toBe("ASR_DISABLED_SHOW_PRICE");
    expect(asr.error.message).toContain("$0.0060");
  });

  it("property-tests 5 seeds x 100 random commands across all 19 variants then 100 undos & 100 redos", () => {
    const seeds = [101, 2026, 424242, 777777, 987654321];
    const observedTypes = new Set<string>();

    for (const seed of seeds) {
      const rng = mulberry32(seed);
      const initial = createDefaultProject({
        id: `proj-prop-${seed}`,
        title: "Namuna: property sinovi",
        format: "carousel_1080x1350",
        createdAt: isoAt(0),
        duration: 45,
      });
      const initialJson = JSON.stringify(initial);

      let state: Project = initial;
      const inverses: InverseOperation[] = [];
      const commands: Command[] = [];
      const snapshots: string[] = [initialJson];

      let seq = 1;

      for (let i = 1; i <= 100; i++) {
        const authors = ["owner", "claude", "antigravity"] as const;
        const author = authors[Math.floor(rng() * authors.length)]!;
        const base = {
          id: `p-${seed}-cmd-${i}`,
          author,
          time: isoAt(i),
          expectedRev: state.rev,
        };

        // Pick from all 19 variants with precondition fallbacks
        const op = (i <= 19 ? i - 1 : Math.floor(rng() * 19)) % 19;
        let cmd: Command;

        if (op === 0 || (op === 1 && state.layers.length === 0) || (op === 2 && state.layers.length === 0)) {
          cmd = {
            ...base,
            type: "layer.add",
            layer: {
              id: `l-${seed}-${seq++}`,
              type: "text",
              frame: { x: 65, y: 300 + (i % 6) * 20, width: 700, height: 100, rotation: 0 },
              start: 0,
              end: 4 + (i % 8),
              style: { color: "#f7f7f5" },
              text: `Namuna qatlam ${i}`,
              locked: false,
              createdBy: author,
            },
          };
        } else if (op === 1 && state.layers.length > 0) {
          const target = state.layers[Math.floor(rng() * state.layers.length)]!;
          cmd = { ...base, type: "layer.update", layerId: target.id, patch: { text: `Matn ${i}` } };
        } else if (op === 2 && state.layers.length > 0) {
          const target = state.layers[Math.floor(rng() * state.layers.length)]!;
          cmd = { ...base, type: "layer.remove", layerId: target.id };
        } else if (
          op === 3 ||
          ((op === 4 || op === 5 || op === 6 || op === 7) && state.captions.length === 0)
        ) {
          cmd = {
            ...base,
            type: "caption.set",
            captions: [
              {
                id: `cap-${seed}-${seq++}`,
                text: "Birinchi qisqa ibora",
                start: 0.5,
                end: 3.0,
                emphasis: ["ibora"],
                source: "script",
              },
              {
                id: `cap-${seed}-${seq++}`,
                text: "Ikkinchi muhim maʼlumot",
                start: 3.2,
                end: 6.0,
                emphasis: ["maʼlumot"],
                source: "script",
              },
            ],
          };
        } else if (op === 4 && state.captions.length > 0) {
          const target = state.captions[Math.floor(rng() * state.captions.length)]!;
          cmd = { ...base, type: "caption.update", captionId: target.id, patch: { text: `Subtitr ${i}` } };
        } else if (op === 5 && state.captions.some((c) => c.end - c.start >= 0.4)) {
          const splittable = state.captions.find((c) => c.end - c.start >= 0.4)!;
          const mid = Number(((splittable.start + splittable.end) / 2).toFixed(3));
          cmd = {
            ...base,
            type: "caption.split",
            captionId: splittable.id,
            atSeconds: mid,
            newCaptionId: `cap-${seed}-${seq++}`,
          };
        } else if (op === 6 && state.captions.length >= 2) {
          cmd = {
            ...base,
            type: "caption.merge",
            firstCaptionId: state.captions[0]!.id,
            secondCaptionId: state.captions[1]!.id,
          };
        } else if (op === 7 && state.captions.length > 0) {
          const target = state.captions[Math.floor(rng() * state.captions.length)]!;
          cmd = { ...base, type: "caption.nudge", captionId: target.id, deltaMs: i % 2 === 0 ? 50 : -50 };
        } else if (op === 8 || ((op === 9 || op === 10) && state.tracks.length <= 4)) {
          cmd = {
            ...base,
            type: "track.add",
            track: { id: `trk-${seed}-${seq++}`, kind: "text", muted: false, locked: false, label: `T${i}` },
          };
        } else if (op === 9 && state.tracks.length > 0) {
          const target = state.tracks[Math.floor(rng() * state.tracks.length)]!;
          cmd = { ...base, type: "track.update", trackId: target.id, patch: { muted: i % 2 === 0 } };
        } else if (op === 10 && state.tracks.length > 4) {
          const removable = state.tracks[state.tracks.length - 1]!;
          cmd = { ...base, type: "track.remove", trackId: removable.id };
        } else if (op === 11 || ((op === 12 || op === 13 || op === 14) && state.slides.length < 2)) {
          cmd = {
            ...base,
            type: "slide.add",
            slide: {
              id: `sld-${seed}-${seq++}`,
              index: state.slides.length,
              kind: state.slides.length === 0 ? "cover" : "body",
              title: `Slayd ${i}`,
              layerIds: [],
            },
          };
        } else if (op === 12 && state.slides.length > 0) {
          const target = state.slides[Math.floor(rng() * state.slides.length)]!;
          cmd = { ...base, type: "slide.update", slideId: target.id, patch: { title: `Slayd yangi ${i}` } };
        } else if (op === 13 && state.slides.length > 1) {
          const target = state.slides[state.slides.length - 1]!;
          cmd = { ...base, type: "slide.remove", slideId: target.id };
        } else if (op === 14 && state.slides.length >= 2) {
          const rotated = [...state.slides.slice(1).map((s) => s.id), state.slides[0]!.id];
          cmd = { ...base, type: "slide.reorder", slideIds: rotated };
        } else if (op === 15) {
          cmd = { ...base, type: "brand.apply", brandKitId: i % 2 === 0 ? "brand-default" : "brand-alt" };
        } else if (op === 16) {
          cmd = {
            ...base,
            type: "brand.update",
            brandKitId: state.brandKitId,
            patch: { apostropheStyle: i % 2 === 0 ? "typographic" : "ascii" },
          };
        } else if (op === 17) {
          cmd = {
            ...base,
            type: "template.apply",
            templateId: i % 2 === 0 ? "tech-carousel" : "talking-head-reel",
          };
        } else {
          cmd = { ...base, type: "project.update", patch: { title: `Namuna #${i}`, duration: 15 + (i % 30) } };
        }

        const res = applyCommand(state, cmd);
        expect(res.ok).toBe(true);
        if (!res.ok) throw new Error(`Seed ${seed} step ${i} (${cmd.type}) failed: ${res.error.message}`);
        observedTypes.add(cmd.type);
        state = res.state;
        inverses.push(res.inverse);
        commands.push(cmd);
        snapshots.push(JSON.stringify(state));
      }

      const finalJson = JSON.stringify(state);
      expect(state.rev).toBe(100);
      expect(state.auditLog).toHaveLength(100);

      for (let i = 99; i >= 0; i--) {
        const u = undoCommand(state, inverses[i]!);
        expect(u.ok).toBe(true);
        if (!u.ok) throw new Error(u.error.message);
        state = u.state;
        expect(JSON.stringify(state)).toBe(snapshots[i]);
      }
      expect(state).toEqual(initial);
      expect(JSON.stringify(state)).toBe(initialJson);

      for (let i = 0; i < 100; i++) {
        const r = redoCommand(state, commands[i]!);
        expect(r.ok).toBe(true);
        if (!r.ok) throw new Error(r.error.message);
        state = r.state;
        expect(JSON.stringify(state)).toBe(snapshots[i + 1]);
      }
      expect(JSON.stringify(state)).toBe(finalJson);
    }

    expect(observedTypes.size).toBe(19);
  });

  it("refuses stale and future revisions across applyCommand, applyAgentBatch, and applyOwnerEdit", () => {
    const base = createDefaultProject({
      id: "p-rev-refusal",
      title: "Rev 0",
      format: "reel_1080x1920",
      createdAt: isoAt(0),
    });

    const step1 = applyCommand(base, {
      id: "c1",
      author: "owner",
      time: isoAt(1),
      expectedRev: 0,
      type: "project.update",
      patch: { title: "Rev 1" },
    });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;

    // Lower rev refused
    const lowRev = applyCommand(step1.state, {
      id: "c-low",
      author: "antigravity",
      time: isoAt(2),
      expectedRev: 0,
      type: "project.update",
      patch: { title: "Mutate?" },
    });
    expect(lowRev.ok).toBe(false);
    if (!lowRev.ok) {
      expect(lowRev.error.code).toBe("STALE_REV");
      expect(lowRev.error.currentRev).toBe(1);
      expect(lowRev.error.fixHint).toContain("1");
    }

    // Higher (future) rev refused
    const highRev = applyCommand(step1.state, {
      id: "c-high",
      author: "claude",
      time: isoAt(3),
      expectedRev: 99,
      type: "project.update",
      patch: { title: "Future?" },
    });
    expect(highRev.ok).toBe(false);
    if (!highRev.ok) {
      expect(highRev.error.code).toBe("STALE_REV");
      expect(highRev.error.currentRev).toBe(1);
    }

    // applyAgentBatch stale rev refused (including dry_run)
    const batchStale = applyAgentBatch(step1.state, {
      author: "claude",
      expected_rev: 0,
      dry_run: true,
      batch: [{ type: "project.update", patch: { title: "Batch Stale" } }],
      now: isoAt(4),
      makeId: (p) => `${p}-stale`,
    });
    expect(batchStale.ok).toBe(false);
    if (!batchStale.ok) {
      expect(batchStale.error.code).toBe("STALE_REV");
      expect(batchStale.error.currentRev).toBe(1);
    }

    // applyOwnerEdit stale rev refused
    const ownerStale = applyOwnerEdit(step1.state, {
      id: "c-owner-stale",
      author: "owner",
      time: isoAt(5),
      expectedRev: 0,
      type: "project.update",
      patch: { title: "Owner Stale" },
    });
    expect(ownerStale.ok).toBe(false);
    if (!ownerStale.ok) {
      expect(ownerStale.error.code).toBe("STALE_REV");
      expect(ownerStale.error.currentRev).toBe(1);
    }

    expect(step1.state.title).toBe("Rev 1");
    expect(step1.state.rev).toBe(1);
  });
});

