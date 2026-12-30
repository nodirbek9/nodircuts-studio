import type {
  Author,
  BatchCommandInput,
  Command,
  DraftCommand,
  EngineError,
  Project,
  Review,
} from "@nodircuts/schema";
import { applyCommand, getTargetKeys } from "./engine.js";

function cloneProject(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

export function countPendingDrafts(project: Project): number {
  return project.draftCommands.filter((d) => d.status === "pending").length;
}

/**
 * Materialize approved state + all pending draft commands layered on top.
 * Never mutates the input project.
 */
export function materializeDraftProject(project: Project): Project {
  let materialized = cloneProject(project);
  const pending = project.draftCommands.filter((d) => d.status === "pending");

  for (const draft of pending) {
    const res = applyCommand(
      materialized,
      { ...draft.command, expectedRev: materialized.rev },
      { isDraft: true },
    );
    if (res.ok) {
      materialized = res.state;
    }
  }
  return materialized;
}

export interface AgentBatchOptions {
  author: Author;
  expected_rev: number;
  dry_run?: boolean;
  batch: readonly BatchCommandInput[];
  now: string;
  makeId: (prefix: string) => string;
}

export type AgentBatchResult =
  | {
      ok: true;
      project: Project;
      rev: number;
      approvedRev: number;
      dryRun: boolean;
      appliedCount: number;
      rejectedCount: number;
      appliedIds: string[];
      rejected: Array<{
        index: number;
        type: string;
        code: string;
        message: string;
        fixHint: string;
      }>;
      pendingDraftCount: number;
      previewDiff: string[];
    }
  | {
      ok: false;
      error: EngineError;
    };

/**
 * Apply an agent batch as draft commands on top of the approved base state.
 * Supports dry_run validation and strict optimistic concurrency (expected_rev).
 */
export function applyAgentBatch(
  project: Project,
  options: AgentBatchOptions,
): AgentBatchResult {
  if (options.expected_rev !== project.rev) {
    return {
      ok: false,
      error: {
        code: "STALE_REV",
        message: `Expected rev ${options.expected_rev}, but project '${project.id}' is at rev ${project.rev}.`,
        fixHint: `Call get_project for '${project.id}' and retry with expected_rev: ${project.rev}.`,
        currentRev: project.rev,
      },
    };
  }

  let simState = materializeDraftProject(project);
  const appliedDrafts: DraftCommand[] = [];
  const appliedIds: string[] = [];
  const rejected: Array<{
    index: number;
    type: string;
    code: string;
    message: string;
    fixHint: string;
  }> = [];
  const previewDiff: string[] = [];

  for (let i = 0; i < options.batch.length; i++) {
    const item = options.batch[i]!;
    const cmdId = options.makeId("cmd");
    const fullCmd = {
      ...item,
      id: cmdId,
      author: options.author,
      time: options.now,
      expectedRev: simState.rev,
    } as Command;

    const simRes = applyCommand(simState, fullCmd, { isDraft: true });
    if (!simRes.ok) {
      rejected.push({
        index: i,
        type: item.type,
        code: simRes.error.code,
        message: simRes.error.message,
        fixHint: simRes.error.fixHint,
      });
      continue;
    }

    simState = simRes.state;
    const draftId = options.makeId("draft");
    const targetKeys = getTargetKeys(fullCmd as Command & Record<string, unknown>);
    appliedDrafts.push({
      id: draftId,
      command: fullCmd,
      status: "pending",
      targetKeys,
      createdAt: options.now,
    });
    appliedIds.push(draftId);
    previewDiff.push(simRes.logEntry.summary);
  }

  if (options.dry_run) {
    return {
      ok: true,
      project: cloneProject(project),
      rev: project.rev,
      approvedRev: project.approvedRev,
      dryRun: true,
      appliedCount: appliedDrafts.length,
      rejectedCount: rejected.length,
      appliedIds,
      rejected,
      pendingDraftCount: countPendingDrafts(project),
      previewDiff,
    };
  }

  const next = cloneProject(project);
  if (appliedDrafts.length > 0) {
    const revBefore = next.rev;
    next.draftCommands.push(...appliedDrafts);
    next.rev = revBefore + 1;
    next.updatedAt = options.now;
    next.auditLog.push({
      id: options.makeId("log"),
      commandId: appliedDrafts[0]!.command.id,
      commandType: "draft.batch",
      author: options.author,
      time: options.now,
      revBefore,
      revAfter: next.rev,
      summary: `Queued ${appliedDrafts.length} draft command(s): ${previewDiff.join("; ")}`,
      targetKeys: Array.from(new Set(appliedDrafts.flatMap((d) => d.targetKeys))),
      isDraft: true,
    });
  }

  return {
    ok: true,
    project: next,
    rev: next.rev,
    approvedRev: next.approvedRev,
    dryRun: false,
    appliedCount: appliedDrafts.length,
    rejectedCount: rejected.length,
    appliedIds,
    rejected,
    pendingDraftCount: countPendingDrafts(next),
    previewDiff,
  };
}

/**
 * Owner-wins edit: applies directly to base state and marks any conflicting
 * pending draft commands (overlapping targetKeys) as `overridden_by_owner`.
 */
export function applyOwnerEdit(
  project: Project,
  cmd: Command,
):
  | {
      ok: true;
      state: Project;
      overriddenDraftIds: string[];
    }
  | {
      ok: false;
      error: EngineError;
    } {
  if (cmd.author !== "owner") {
    return {
      ok: false,
      error: {
        code: "INVALID_COMMAND",
        message: "applyOwnerEdit requires author to be 'owner'.",
        fixHint: "Use applyAgentBatch for agent changes.",
      },
    };
  }

  const res = applyCommand(project, cmd, { isDraft: false });
  if (!res.ok) return res;

  const ownerTargets = new Set(getTargetKeys(cmd as Command & Record<string, unknown>));
  const overriddenDraftIds: string[] = [];

  for (const draft of res.state.draftCommands) {
    if (draft.status !== "pending") continue;
    const overlaps = draft.targetKeys.some((k) => ownerTargets.has(k));
    if (overlaps) {
      draft.status = "overridden_by_owner";
      draft.resolvedAt = cmd.time;
      draft.resolvedBy = "owner";
      overriddenDraftIds.push(draft.id);
    }
  }

  if (countPendingDrafts(res.state) === 0) {
    res.state.approvedRev = res.state.rev;
  }

  return {
    ok: true,
    state: res.state,
    overriddenDraftIds,
  };
}

export function acceptDraft(
  project: Project,
  options: { draftIds?: readonly string[]; now: string },
): { ok: true; state: Project; acceptedIds: string[] } | { ok: false; error: EngineError } {
  const next = cloneProject(project);
  const filterSet = options.draftIds ? new Set(options.draftIds) : null;
  const targets = next.draftCommands.filter(
    (d) => d.status === "pending" && (!filterSet || filterSet.has(d.id)),
  );

  if (targets.length === 0) {
    return {
      ok: false,
      error: {
        code: "EMPTY_DRAFT",
        message: "No pending draft commands matched for acceptance.",
        fixHint: "Inspect draftCommands via get_project before accepting.",
      },
    };
  }

  const acceptedIds: string[] = [];
  let working = next;

  for (const draft of targets) {
    const res = applyCommand(
      working,
      { ...draft.command, expectedRev: working.rev },
      { isDraft: false },
    );
    if (!res.ok) {
      return res;
    }
    working = res.state;
    const stored = working.draftCommands.find((d) => d.id === draft.id);
    if (stored) {
      stored.status = "accepted";
      stored.resolvedAt = options.now;
      stored.resolvedBy = "owner";
    }
    acceptedIds.push(draft.id);
  }

  if (countPendingDrafts(working) === 0) {
    working.approvedRev = working.rev;
  }

  return { ok: true, state: working, acceptedIds };
}

export function rejectDraft(
  project: Project,
  options: { draftIds?: readonly string[]; now: string; note?: string },
): { ok: true; state: Project; rejectedIds: string[] } | { ok: false; error: EngineError } {
  const next = cloneProject(project);
  const filterSet = options.draftIds ? new Set(options.draftIds) : null;
  const rejectedIds: string[] = [];

  for (const draft of next.draftCommands) {
    if (draft.status !== "pending") continue;
    if (filterSet && !filterSet.has(draft.id)) continue;
    draft.status = "rejected";
    draft.resolvedAt = options.now;
    draft.resolvedBy = "owner";
    if (options.note) draft.note = options.note;
    rejectedIds.push(draft.id);
  }

  if (rejectedIds.length === 0) {
    return {
      ok: false,
      error: {
        code: "EMPTY_DRAFT",
        message: "No pending draft commands matched for rejection.",
        fixHint: "Inspect draftCommands via get_project before rejecting.",
      },
    };
  }

  next.rev += 1;
  next.updatedAt = options.now;
  if (countPendingDrafts(next) === 0) {
    next.approvedRev = next.rev;
  }

  return { ok: true, state: next, rejectedIds };
}

export function acceptAllDrafts(project: Project, now: string) {
  return acceptDraft(project, { now });
}

export function rejectAllDrafts(project: Project, now: string, note?: string) {
  return rejectDraft(project, { now, note });
}

/**
 * Hard export gate: export is refused unless approvedRev === rev AND pendingDraftCount === 0.
 */
export function canExportProject(
  project: Project,
): { ok: true } | { ok: false; error: EngineError } {
  const pendingDraftCount = countPendingDrafts(project);
  if (project.approvedRev !== project.rev || pendingDraftCount > 0) {
    return {
      ok: false,
      error: {
        code: "NOT_APPROVED",
        message: `Project '${project.id}' is not approved for export (rev=${project.rev}, approvedRev=${project.approvedRev}, pendingDrafts=${pendingDraftCount}).`,
        fixHint:
          "Ask the owner to accept or reject all pending agent drafts and approve the current revision in Nodircuts Studio before calling export_project.",
        currentRev: project.rev,
        details: {
          approvedRev: project.approvedRev,
          pendingDraftCount,
        },
      },
    };
  }
  return { ok: true };
}

export function createReviewRequest(
  project: Project,
  options: {
    reviewId: string;
    requestedBy: Author;
    now: string;
    summary: string;
    highlights?: readonly string[];
    touchedLayerIds?: readonly string[];
  },
): { ok: true; state: Project; review: Review } | { ok: false; error: EngineError } {
  const pendingDraftCount = countPendingDrafts(project);
  if (pendingDraftCount === 0) {
    return {
      ok: false,
      error: {
        code: "EMPTY_DRAFT",
        message: "Cannot request review because there are no pending agent draft changes.",
        fixHint: "Apply changes with apply_commands or set_captions before calling request_review.",
      },
    };
  }

  const next = cloneProject(project);
  const review: Review = {
    id: options.reviewId,
    projectId: project.id,
    rev: project.rev,
    requestedBy: options.requestedBy,
    requestedAt: options.now,
    summary: options.summary,
    highlights: [...(options.highlights ?? [])],
    touchedLayerIds: [...(options.touchedLayerIds ?? [])],
    status: "pending",
  };
  next.reviews.push(review);
  next.updatedAt = options.now;
  return { ok: true, state: next, review };
}
