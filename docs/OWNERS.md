# Ownership, Branching & Compliance — Nodircuts Studio

> Enforces conflict-free collaboration between **Antigravity** (`agy/*`) and **Claude Code** (`claude/*`). Aligned verbatim with `PROJECT.md` and `AGENTS.md`.

---

## 1. Track Ownership

| Track / Tool | Branch Prefix | Primary Owned Scope |
|---|---|---|
| **Antigravity** | `agy/*` | `apps/desktop/` (Electron + React UI), `packages/templates/` (6 templates + golden frames), visual checks & screenshots (`docs/design-previews/`), `docs/DESIGN.md` |
| **Claude Code** | `claude/*` | `packages/schema/`, `packages/core/`, `packages/render/`, `packages/mcp/`, unit/contract tests, security review, `docs/ARCHITECTURE.md`, root agent configs/skills (`.mcp.json`, `.agents/mcp_config.json`, `make-reel` skills) |
| **Shared** | Coordinated on `main` / PR | `AGENTS.md`, `CLAUDE.md`, `docs/PRODUCT.md`, `docs/PLAN.md`, `docs/OWNERS.md`, `docs/STATUS.md`, `docs/REQUESTS.md`, `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.github/workflows/build-macos-dmg.yml`, `docs/PACKAGING.md`, `release/` |

**Rule**: Neither tool edits the other tool's owned folders directly. File a request in `docs/REQUESTS.md` first and record agreement before crossing boundaries.

---

## 2. Milestone-to-Path Ownership Matrix

| Milestone | Branch | Exclusive Owned Paths (No Overlap) | Dependencies |
|---|---|---|---|
| **M0** | `main` (Stage 0 bootstrap) | `AGENTS.md`, `CLAUDE.md`, `docs/{PRODUCT,PLAN,ARCHITECTURE,DESIGN,OWNERS,STATUS,REQUESTS}.md` | None |
| **M1** | `claude/stage-1-spike` | `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.npmrc`, `spikes/stage1-render/**`, `docs/spikes/**`, `tests/fixtures/**`, `scripts/check-fonts.mjs` | M0 |
| **M3A** | `agy/stage-3a-previews` | `docs/design-previews/**` | M0 |
| **M2** | `claude/stage-2-core-mcp` | `packages/schema/**`, `packages/core/src/{engine,persistence,draft,content-folder,index,uzbek-captions}.ts` (stub), `packages/mcp/**`, `.mcp.json`, `.agents/mcp_config.json`, `.claude/skills/**`, `.agents/skills/**` | M1 |
| **M4a** | `claude/stage-4a-captions` | `packages/core/src/uzbek-captions.ts`, `packages/core/src/asr-gate.ts`, `packages/core/src/__tests__/uzbek-captions.test.ts` | M2 |
| **M4b** | `agy/stage-4b-templates` | `packages/templates/**` | M2 (schema frozen) |
| **M5-core** | `claude/stage-5a-render` | `packages/render/**` | M2 |
| **M3B** | `agy/stage-3b-desktop` | `apps/desktop/package.json`, `apps/desktop/electron.vite.config.ts`, `apps/desktop/tsconfig.json`, `apps/desktop/index.html`, `apps/desktop/src/**` | M2, M3A, M4a, M4b, M5-core |
| **M5-pkg** | `agy/stage-5b-packaging` | `apps/desktop/electron-builder.yml`, `apps/desktop/build/**`, `.github/workflows/build-macos-dmg.yml`, `docs/PACKAGING.md`, `scripts/bench-stage5.mjs`, `docs/benchmarks/**`, `release/**` | M3B |
| **E2E** | `claude/e2e-suite` | `TEST_INFRA.md`, `TEST_READY.md`, `tests/e2e/**` | M2 (interfaces frozen) |
| **Final** | `main` | Whole-project integration, E2E T1–T4 pass, Tier 5 hardening, audit | M5-pkg, E2E |

Note: `packages/core/src/index.ts` pre-exports `export * from "./uzbek-captions.js"` in M2 (stub) so M4a replaces only `uzbek-captions.ts` without conflict. `apps/desktop/electron-builder.yml` belongs solely to M5-pkg, separate from `apps/desktop/src/**` in M3B.

---

## 3. Git Worktrees, Branches & Review Flow

- **Main repository**: `/home/antigravity/nodircuts-studio` (`origin = https://github.com/nodirbek9/nodircuts-studio.git`).
- **Parallel worktrees**: Create isolated worktrees under `/home/antigravity/nodircuts-worktrees/<branch-slug>` using `agy/<task>` or `claude/<task>`.
- **Hard repository rule**: **NEVER** clone, fetch, query, push to, or modify `nodirbek9/nodircuts`.
- **Stage review & merge**:
  1. Each stage ends with evidence (test logs, screenshots, exported frames/videos, measured metrics, unchecked list).
  2. In normal interactive work, the **other tool reviews the diff** and the **owner merges** onto `main`.
  3. Under the owner's binding overnight mandate (`2026-12-29T21:18:51Z`), autonomous reviewers audit each stage diff before clean merge + push onto `main` so Nodirbek can inspect mid-way and at completion.
- **No direct cross-folder edits**: Submit schema or cross-folder edits via `docs/REQUESTS.md`.

---

## 4. `docs/REQUESTS.md` & `docs/HANDOFF.md` Protocols

- **`docs/REQUESTS.md`**: Required before modifying another track's files or changing `packages/schema`. Record: ID, requester, target owner/files, reason, proposed contract change, status (`proposed | approved | rejected | implemented`).
- **`docs/HANDOFF.md`**: Written whenever a tool hits a usage/quota limit or stops mid-task. Must contain exactly 5 items:
  1. **Goal** (what the task is delivering)
  2. **Done** (completed items + exact commit/hash/evidence)
  3. **Next exact step** (one concrete runnable action)
  4. **Failing test** (exact command + failure message, or `none`)
  5. **Files touched** (list of modified paths and worktree/branch)
  The resuming tool reads `docs/STATUS.md` and `docs/HANDOFF.md` first and continues seamlessly.

---

## 5. User Model Preferences (Antigravity)

Exact model IDs explicitly specified by the owner:
- Planning, architecture, UI/UX design: **`gemini-4-carbon-medium`**
- Core implementation: **`gemini-4-neon-medium`**
- Fast / smaller tasks: **`gemini-helium-medium`**

---

## 6. Third-Party License Compliance Summary

| Component | Version | License | Status / Action Required |
|---|---|---|---|
| `@hyperframes/*` (`producer`, `player`, `sdk`, `core`, `engine`, `parsers`) | `0.10.81` | **Apache-2.0** (`LICENSE` file present; `package.json` omits `"license"` — D4) | Permitted. Allowlist in automated license scanners pointing to bundled `LICENSE`. |
| `@modelcontextprotocol/server` | `2.6.0` | **Apache-2.0** | Permitted. Supersedes MIT v1 `@modelcontextprotocol/sdk`. |
| `@fontsource/schibsted-grotesk` | `6.0.1` | **OFL-1.1** | Permitted. Bundle locally with attribution (`LICENSE` included). |
| `zod` | `4.6.7` | **MIT** | Permitted. |
| `electron` | `45.8.2` | **MIT** | Permitted. |
| `electron-builder` / `electron-vite` / `vite` / `react` / `vitest` | Pinned in `ARCHITECTURE.md` | **MIT** | Permitted. |
| `typescript` / `@playwright/test` | `6.0.3` / `1.66.1` | **Apache-2.0** | Permitted. |
| `yaml` | `2.9.1` | **ISC** | Permitted. |
| **`gsap`** | **`3.15.1`** | **Standard "no charge" license (NON-OSI — D9)** | Free for Nodirbek's personal/local Studio (incl. bonus plugins). **Restricted for competing paid no-code visual animation builders.** Review full `https://gsap.com/standard-license` verbatim before any commercial sale. |
| `KyaniteLabs/kinocut` (reference) | Idea-only | **Apache-2.0** | Permitted; quality-evidence design patterns adopted with attribution. |
| **`0xsline/OpenChatCut` (reference)** | Idea-only | **`AGPL-3.0-or-later` (adapted skills `GPL-3.0-only` — D16)** | **STRICT NO-CODE-COPY.** Zero source code, templates, or skills copied into Nodircuts Studio. |
