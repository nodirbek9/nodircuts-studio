import type {
  AuditLogEntry,
  BrandKitPatch,
  Caption,
  Command,
  EngineError,
  Layer,
  Project,
  Slide,
  Track,
} from "@nodircuts/schema";
import { CommandSchema } from "@nodircuts/schema";

export interface InverseOperation {
  commandId: string;
  previousRev: number;
  previousUpdatedAt: string;
  previousAuditLogLength: number;
  previousSnapshot: Project;
}

export type EngineResult =
  | {
      ok: true;
      state: Project;
      logEntry: AuditLogEntry;
      inverse: InverseOperation;
    }
  | {
      ok: false;
      error: EngineError;
    };

export type UndoRedoResult =
  | { ok: true; state: Project }
  | { ok: false; error: EngineError };

function cloneProject(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out as Partial<T>;
}

function fail(
  code: EngineError["code"],
  message: string,
  fixHint: string,
  extra?: Partial<Pick<EngineError, "currentRev" | "details">>,
): EngineResult {
  return {
    ok: false,
    error: { code, message, fixHint, ...extra },
  };
}

function mergeBrandKitPatch(
  prev: BrandKitPatch | undefined,
  patch: BrandKitPatch,
): BrandKitPatch {
  const next: BrandKitPatch = { ...(prev ?? {}) };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.colors !== undefined) {
    next.colors = { ...(prev?.colors ?? {}), ...stripUndefined(patch.colors) };
  }
  if (patch.fonts !== undefined) {
    next.fonts = { ...(prev?.fonts ?? {}), ...stripUndefined(patch.fonts) };
  }
  if (patch.captionStyle !== undefined) {
    next.captionStyle = { ...(prev?.captionStyle ?? {}), ...stripUndefined(patch.captionStyle) };
  }
  if (patch.safeAreas !== undefined) {
    next.safeAreas = { ...(prev?.safeAreas ?? {}), ...stripUndefined(patch.safeAreas) };
  }
  if (patch.apostropheStyle !== undefined) next.apostropheStyle = patch.apostropheStyle;
  if (patch.voice !== undefined) next.voice = patch.voice;
  if (patch.forbidden !== undefined) next.forbidden = [...patch.forbidden];
  return next;
}

export function getTargetKeys(cmd: Pick<Command, "type"> & Record<string, unknown>): string[] {
  switch (cmd.type) {
    case "layer.add":
      return [`layer:${(cmd.layer as Layer).id}`];
    case "layer.update":
    case "layer.remove":
      return [`layer:${String(cmd.layerId)}`];
    case "caption.set":
      return ["captions"];
    case "caption.update":
    case "caption.nudge":
      return ["captions", `caption:${String(cmd.captionId)}`];
    case "caption.split":
      return ["captions", `caption:${String(cmd.captionId)}`, `caption:${String(cmd.newCaptionId)}`];
    case "caption.merge":
      return [
        "captions",
        `caption:${String(cmd.firstCaptionId)}`,
        `caption:${String(cmd.secondCaptionId)}`,
      ];
    case "track.add":
      return [`track:${(cmd.track as Track).id}`];
    case "track.update":
    case "track.remove":
      return [`track:${String(cmd.trackId)}`];
    case "slide.add":
      return [`slide:${(cmd.slide as Slide).id}`];
    case "slide.update":
    case "slide.remove":
      return [`slide:${String(cmd.slideId)}`];
    case "slide.reorder":
      return ["slides"];
    case "brand.apply":
    case "brand.update":
      return ["brand"];
    case "template.apply":
      return ["template"];
    case "project.update": {
      const patch = (cmd.patch as Record<string, unknown> | undefined) ?? {};
      return Object.keys(patch).map((k) => `project:${k}`);
    }
    default:
      return [];
  }
}

function summarizeCommand(cmd: Command): string {
  switch (cmd.type) {
    case "layer.add":
      return `Added ${cmd.layer.type} layer '${cmd.layer.id}'`;
    case "layer.update":
      return `Updated layer '${cmd.layerId}'`;
    case "layer.remove":
      return `Removed layer '${cmd.layerId}'`;
    case "caption.set":
      return `Set ${cmd.captions.length} captions`;
    case "caption.update":
      return `Updated caption '${cmd.captionId}'`;
    case "caption.split":
      return `Split caption '${cmd.captionId}' at ${cmd.atSeconds}s`;
    case "caption.merge":
      return `Merged captions '${cmd.firstCaptionId}' + '${cmd.secondCaptionId}'`;
    case "caption.nudge":
      return `Nudged caption '${cmd.captionId}' by ${cmd.deltaMs}ms`;
    case "track.add":
      return `Added ${cmd.track.kind} track '${cmd.track.id}'`;
    case "track.update":
      return `Updated track '${cmd.trackId}'`;
    case "track.remove":
      return `Removed track '${cmd.trackId}'`;
    case "slide.add":
      return `Added slide '${cmd.slide.id}'`;
    case "slide.update":
      return `Updated slide '${cmd.slideId}'`;
    case "slide.remove":
      return `Removed slide '${cmd.slideId}'`;
    case "slide.reorder":
      return `Reordered ${cmd.slideIds.length} slides`;
    case "brand.apply":
      return `Applied brand kit '${cmd.brandKitId}'`;
    case "brand.update":
      return `Updated brand kit '${cmd.brandKitId}'`;
    case "template.apply":
      return `Applied template '${cmd.templateId}'`;
    case "project.update":
      return `Updated project fields: ${Object.keys(cmd.patch).join(", ")}`;
  }
}

function isTrackLocked(state: Project, trackId: string | undefined): boolean {
  if (!trackId) return false;
  return state.tracks.some((t) => t.id === trackId && t.locked);
}

/**
 * Pure deterministic command engine.
 * Never uses Date.now(), Math.random(), or filesystem I/O.
 * Returns structured errors instead of throwing on domain/validation failures.
 */
export function applyCommand(
  currentState: Project,
  rawCmd: Command,
  options?: { isDraft?: boolean },
): EngineResult {
  const parsed = CommandSchema.safeParse(rawCmd);
  if (!parsed.success) {
    return fail(
      "VALIDATION_ERROR",
      parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      "Fix the command payload to match CommandSchema in @nodircuts/schema.",
    );
  }
  const cmd = parsed.data;

  if (cmd.expectedRev !== currentState.rev) {
    return fail(
      "STALE_REV",
      `Expected rev ${cmd.expectedRev}, but project '${currentState.id}' is at rev ${currentState.rev}.`,
      `Call get_project for '${currentState.id}', inspect the latest rev (${currentState.rev}), and retry with expected_rev: ${currentState.rev}.`,
      { currentRev: currentState.rev },
    );
  }

  const previousSnapshot = cloneProject(currentState);
  const next = cloneProject(currentState);

  switch (cmd.type) {
    case "layer.add": {
      if (next.layers.some((l) => l.id === cmd.layer.id)) {
        return fail(
          "INVALID_COMMAND",
          `Layer '${cmd.layer.id}' already exists.`,
          "Use a unique layer id or call layer.update instead.",
        );
      }
      if (cmd.author !== "owner" && isTrackLocked(next, cmd.layer.trackId)) {
        return fail(
          "LOCKED_LAYER",
          `Track '${cmd.layer.trackId}' is locked.`,
          "Ask the owner to unlock the track before adding layers to it.",
        );
      }
      next.layers.push(JSON.parse(JSON.stringify(cmd.layer)) as Layer);
      break;
    }

    case "layer.update": {
      const idx = next.layers.findIndex((l) => l.id === cmd.layerId);
      if (idx === -1) {
        return fail(
          "NOT_FOUND",
          `Layer '${cmd.layerId}' was not found.`,
          "Check layer IDs via get_project before updating.",
        );
      }
      const existing = next.layers[idx]!;
      const trackLocked = isTrackLocked(next, existing.trackId);
      const ownerExplicitUnlock =
        cmd.author === "owner" && cmd.patch.locked === false && !trackLocked;

      if ((existing.locked || trackLocked) && !ownerExplicitUnlock) {
        return fail(
          "LOCKED_LAYER",
          `Layer '${cmd.layerId}' is locked and cannot be modified.`,
          "Ask the owner to unlock the layer or track before editing.",
        );
      }

      const merged: Layer = {
        ...existing,
        ...(stripUndefined(cmd.patch) as Partial<Layer>),
      };
      if (merged.end <= merged.start) {
        return fail(
          "VALIDATION_ERROR",
          `Layer '${cmd.layerId}' would have end (${merged.end}) <= start (${merged.start}).`,
          "Ensure layer end is strictly greater than start.",
        );
      }
      next.layers[idx] = merged;
      break;
    }

    case "layer.remove": {
      const idx = next.layers.findIndex((l) => l.id === cmd.layerId);
      if (idx === -1) {
        return fail(
          "NOT_FOUND",
          `Layer '${cmd.layerId}' was not found.`,
          "Check layer IDs via get_project before removing.",
        );
      }
      const existing = next.layers[idx]!;
      if (existing.locked || isTrackLocked(next, existing.trackId)) {
        return fail(
          "LOCKED_LAYER",
          `Layer '${cmd.layerId}' is locked and cannot be removed.`,
          "Ask the owner to unlock the layer or track before removing it.",
        );
      }
      next.layers.splice(idx, 1);
      break;
    }

    case "caption.set": {
      const captionTrack = next.tracks.find((t) => t.kind === "captions");
      if (cmd.author !== "owner" && captionTrack?.locked) {
        return fail(
          "LOCKED_LAYER",
          "Captions track is locked.",
          "Ask the owner to unlock the captions track before replacing captions.",
        );
      }
      next.captions = JSON.parse(JSON.stringify(cmd.captions)) as Caption[];
      break;
    }

    case "caption.update": {
      const idx = next.captions.findIndex((c) => c.id === cmd.captionId);
      if (idx === -1) {
        return fail(
          "NOT_FOUND",
          `Caption '${cmd.captionId}' was not found.`,
          "Check caption IDs via get_project before updating.",
        );
      }
      const existing = next.captions[idx]!;
      const merged: Caption = {
        ...existing,
        ...(stripUndefined(cmd.patch) as Partial<Caption>),
      };
      if (merged.end <= merged.start) {
        return fail(
          "VALIDATION_ERROR",
          `Caption '${cmd.captionId}' would have end (${merged.end}) <= start (${merged.start}).`,
          "Ensure caption end is strictly greater than start.",
        );
      }
      next.captions[idx] = merged;
      break;
    }

    case "caption.split": {
      const idx = next.captions.findIndex((c) => c.id === cmd.captionId);
      if (idx === -1) {
        return fail(
          "NOT_FOUND",
          `Caption '${cmd.captionId}' was not found.`,
          "Check caption IDs via get_project before splitting.",
        );
      }
      const existing = next.captions[idx]!;
      if (cmd.atSeconds <= existing.start || cmd.atSeconds >= existing.end) {
        return fail(
          "INVALID_COMMAND",
          `Split time ${cmd.atSeconds}s must be strictly between ${existing.start}s and ${existing.end}s.`,
          "Choose a split timestamp inside the caption interval.",
        );
      }
      if (next.captions.some((c) => c.id === cmd.newCaptionId)) {
        return fail(
          "INVALID_COMMAND",
          `Caption id '${cmd.newCaptionId}' already exists.`,
          "Provide a unique newCaptionId for the split caption.",
        );
      }
      const words = existing.text.trim().split(/\s+/);
      const mid = Math.max(1, Math.floor(words.length / 2));
      const firstText = words.length > 1 ? words.slice(0, mid).join(" ") : existing.text;
      const secondText = words.length > 1 ? words.slice(mid).join(" ") : existing.text;

      const first: Caption = { ...existing, end: cmd.atSeconds, text: firstText };
      const second: Caption = {
        ...existing,
        id: cmd.newCaptionId,
        start: cmd.atSeconds,
        text: secondText,
      };
      next.captions.splice(idx, 1, first, second);
      break;
    }

    case "caption.merge": {
      const idx1 = next.captions.findIndex((c) => c.id === cmd.firstCaptionId);
      const idx2 = next.captions.findIndex((c) => c.id === cmd.secondCaptionId);
      if (idx1 === -1 || idx2 === -1) {
        return fail(
          "NOT_FOUND",
          "One or both captions to merge were not found.",
          "Check caption IDs via get_project before merging.",
        );
      }
      if (idx1 === idx2) {
        return fail(
          "INVALID_COMMAND",
          "Cannot merge a caption with itself.",
          "Provide two distinct caption IDs.",
        );
      }
      const first = next.captions[idx1]!;
      const second = next.captions[idx2]!;
      const merged: Caption = {
        id: first.id,
        text: `${first.text} ${second.text}`.replace(/\s+/g, " ").trim(),
        start: Math.min(first.start, second.start),
        end: Math.max(first.end, second.end),
        emphasis: Array.from(new Set([...first.emphasis, ...second.emphasis])),
        source: first.source,
        ...(first.styleOverride ? { styleOverride: first.styleOverride } : {}),
      };
      const lowIdx = Math.min(idx1, idx2);
      const highIdx = Math.max(idx1, idx2);
      next.captions.splice(highIdx, 1);
      next.captions.splice(lowIdx, 1, merged);
      break;
    }

    case "caption.nudge": {
      const idx = next.captions.findIndex((c) => c.id === cmd.captionId);
      if (idx === -1) {
        return fail(
          "NOT_FOUND",
          `Caption '${cmd.captionId}' was not found.`,
          "Check caption IDs via get_project before nudging.",
        );
      }
      const existing = next.captions[idx]!;
      const deltaSec = cmd.deltaMs / 1000;
      const newStart = Math.max(0, Number((existing.start + deltaSec).toFixed(4)));
      const newEnd = Math.max(newStart + 0.05, Number((existing.end + deltaSec).toFixed(4)));
      next.captions[idx] = { ...existing, start: newStart, end: newEnd };
      break;
    }

    case "track.add": {
      if (next.tracks.some((t) => t.id === cmd.track.id)) {
        return fail(
          "INVALID_COMMAND",
          `Track '${cmd.track.id}' already exists.`,
          "Use a unique track id or call track.update instead.",
        );
      }
      next.tracks.push(JSON.parse(JSON.stringify(cmd.track)) as Track);
      break;
    }

    case "track.update": {
      const idx = next.tracks.findIndex((t) => t.id === cmd.trackId);
      if (idx === -1) {
        return fail(
          "NOT_FOUND",
          `Track '${cmd.trackId}' was not found.`,
          "Check track IDs via get_project before updating.",
        );
      }
      const existing = next.tracks[idx]!;
      if (existing.locked && cmd.author !== "owner") {
        return fail(
          "LOCKED_LAYER",
          `Track '${cmd.trackId}' is locked.`,
          "Ask the owner to unlock the track before editing.",
        );
      }
      next.tracks[idx] = {
        ...existing,
        ...(stripUndefined(cmd.patch) as Partial<Track>),
      };
      break;
    }

    case "track.remove": {
      const idx = next.tracks.findIndex((t) => t.id === cmd.trackId);
      if (idx === -1) {
        return fail(
          "NOT_FOUND",
          `Track '${cmd.trackId}' was not found.`,
          "Check track IDs via get_project before removing.",
        );
      }
      if (next.tracks[idx]!.locked && cmd.author !== "owner") {
        return fail(
          "LOCKED_LAYER",
          `Track '${cmd.trackId}' is locked.`,
          "Ask the owner to unlock the track before removing it.",
        );
      }
      next.tracks.splice(idx, 1);
      break;
    }

    case "slide.add": {
      if (next.slides.some((s) => s.id === cmd.slide.id)) {
        return fail(
          "INVALID_COMMAND",
          `Slide '${cmd.slide.id}' already exists.`,
          "Use a unique slide id or call slide.update instead.",
        );
      }
      next.slides.push(JSON.parse(JSON.stringify(cmd.slide)) as Slide);
      break;
    }

    case "slide.update": {
      const idx = next.slides.findIndex((s) => s.id === cmd.slideId);
      if (idx === -1) {
        return fail(
          "NOT_FOUND",
          `Slide '${cmd.slideId}' was not found.`,
          "Check slide IDs via get_project before updating.",
        );
      }
      next.slides[idx] = {
        ...next.slides[idx]!,
        ...(stripUndefined(cmd.patch) as Partial<Slide>),
      };
      break;
    }

    case "slide.remove": {
      const idx = next.slides.findIndex((s) => s.id === cmd.slideId);
      if (idx === -1) {
        return fail(
          "NOT_FOUND",
          `Slide '${cmd.slideId}' was not found.`,
          "Check slide IDs via get_project before removing.",
        );
      }
      next.slides.splice(idx, 1);
      break;
    }

    case "slide.reorder": {
      const map = new Map(next.slides.map((s) => [s.id, s]));
      if (
        cmd.slideIds.length !== next.slides.length ||
        cmd.slideIds.some((id) => !map.has(id))
      ) {
        return fail(
          "INVALID_COMMAND",
          "slide.reorder must contain every existing slide id exactly once.",
          "Fetch current slide IDs via get_project and pass the complete permutation.",
        );
      }
      next.slides = cmd.slideIds.map((id, index) => ({
        ...map.get(id)!,
        index,
      }));
      break;
    }

    case "brand.apply": {
      next.brandKitId = cmd.brandKitId;
      break;
    }

    case "brand.update": {
      next.brandKitId = cmd.brandKitId;
      next.brandKitOverrides = mergeBrandKitPatch(next.brandKitOverrides, cmd.patch);
      break;
    }

    case "template.apply": {
      next.templateId = cmd.templateId;
      if (cmd.format !== undefined) {
        next.format = cmd.format;
      }
      break;
    }

    case "project.update": {
      const patch = stripUndefined(cmd.patch);
      if (patch.title !== undefined) next.title = patch.title;
      if (patch.format !== undefined) next.format = patch.format;
      if (patch.fps !== undefined) next.fps = patch.fps;
      if (patch.duration !== undefined) next.duration = patch.duration;
      if (patch.isAvatarVideo !== undefined) next.isAvatarVideo = patch.isAvatarVideo;
      if (patch.sourceFolder !== undefined) next.sourceFolder = patch.sourceFolder;
      break;
    }
  }

  const revBefore = currentState.rev;
  const revAfter = revBefore + 1;
  next.rev = revAfter;
  next.updatedAt = cmd.time;

  const logEntry: AuditLogEntry = {
    id: `log-${cmd.id}`,
    commandId: cmd.id,
    commandType: cmd.type,
    author: cmd.author,
    time: cmd.time,
    revBefore,
    revAfter,
    summary: summarizeCommand(cmd),
    targetKeys: getTargetKeys(cmd as Command & Record<string, unknown>),
    isDraft: options?.isDraft ?? false,
  };
  next.auditLog.push(logEntry);

  const inverse: InverseOperation = {
    commandId: cmd.id,
    previousRev: revBefore,
    previousUpdatedAt: currentState.updatedAt,
    previousAuditLogLength: currentState.auditLog.length,
    previousSnapshot,
  };

  return { ok: true, state: next, logEntry, inverse };
}

/**
 * Restore the exact prior project snapshot byte-for-byte.
 */
export function undoCommand(
  _currentState: Project,
  inverse: InverseOperation,
): UndoRedoResult {
  return {
    ok: true,
    state: cloneProject(inverse.previousSnapshot),
  };
}

/**
 * Re-apply a previously undone command deterministically.
 */
export function redoCommand(currentState: Project, command: Command): EngineResult {
  return applyCommand(currentState, command);
}

/**
 * Apply a batch of commands atomically (stops and returns error on first failure).
 */
export function applyBatch(
  initialState: Project,
  commands: readonly Command[],
):
  | { ok: true; state: Project; logEntries: AuditLogEntry[]; inverses: InverseOperation[] }
  | { ok: false; error: EngineError; failedIndex: number } {
  let state = cloneProject(initialState);
  const logEntries: AuditLogEntry[] = [];
  const inverses: InverseOperation[] = [];

  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i]!;
    const res = applyCommand(state, { ...cmd, expectedRev: state.rev });
    if (!res.ok) {
      return { ok: false, error: res.error, failedIndex: i };
    }
    state = res.state;
    logEntries.push(res.logEntry);
    inverses.push(res.inverse);
  }

  return { ok: true, state, logEntries, inverses };
}
