# Status — Nodircuts Studio

> Shared session memory. Newest entry first. Strictly under 80 lines.

## 2026-12-30 — M2 (Stage 2 Core & MCP) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-2-core-mcp`).
- **M2 (`claude/stage-2-core-mcp`)**:
  - `packages/schema` (Zod v4 `z.iso.datetime()`, 5 formats, 19 `CommandSchema` variants, 15 MCP tool schemas), `packages/core` (pure Command Engine, draft/owner-wins preemption, atomic `tmp->fsync->rename` persistence + `.history/` 50-version cap, `content/<date-slug>/` + loose files, immutable media SHA-256, `assertAllowedPath` symlink-safe allowlist), `packages/mcp` (`@modelcontextprotocol/server@2.6.0`, `serveStdio`, 32 MB buffer, Unix socket `0600`, 60s timeout, closed-app response), `.mcp.json`, `.agents/mcp_config.json`, `.claude/skills/make-reel/SKILL.md`, `.agents/skills/make-reel/SKILL.md`.
  - **Verification**: `PUPPETEER_SKIP_DOWNLOAD=true pnpm install --frozen-lockfile`, `pnpm -r run build`, `pnpm run typecheck`, `pnpm test` -> **4 test files, 25/25 tests passed** (`schema.test.ts` 7, `engine.test.ts` 7, `persistence.test.ts` 5, `mcp-contract.test.ts` 6).
  - **Key gates passed**: 5 seeds x 100 random commands across all 19 variants -> 100 undos -> byte-identical JSON to initial -> 100 redos parity; `STALE_REV` refusal across `applyCommand`, `applyAgentBatch`, `applyOwnerEdit`, MCP `apply_commands` & `set_captions`; all 15 MCP tools verified via real `McpServer` JSON-RPC (`InMemoryTransport`) + `packages/mcp/dist/cli.js` stdio smoke test over `0600` Unix socket.
- **Marked `STUB` (documented in `docs/ARCHITECTURE.md` §7.1)**:
  - `packages/core/src/uzbek-captions.ts` (`STUB(M4a)`): pause/script alignment, orphan-suffix chunking, Tap Sync arrive in M4a.
  - `packages/mcp/src/studio-handler.ts`: `render_frames` returns 1x1 stub PNG (`STUB(M5-core)`); `check_quality` marks `black_frames`, `frozen_frames`, `spelling_vs_script`, `missing_fonts`, `contrast`, `loudness_lufs`, `audio_clipping` as `not_evaluated`; `export_project` queues job (`metadata.stub: true`) until M5-core; `set_captions` w/ `scriptText` warns `STUB(M4a)`.
  - `packages/core/src/templates-registry.ts`: metadata catalog only; HTML/CSS template builders + golden frames arrive in M4b (`packages/templates`).
- **Unverified / VM vs Mac gaps**:
  - Live Claude Code & Antigravity desktop MCP client launches + Electron main socket host (`apps/desktop`) pending M3B/M5-pkg; physical M2 MacBook Air (`8 GB RAM`, `macOS 15.6.1`) pending.
- **Failed**: None.
- **Next**:
  - **M4a (`claude/stage-4a-captions`)**: Uzbek captions engine, pause alignment, orphan-suffix protection, Tap Sync (`<=150ms` on 20 captions).
  - **M4b (`agy/stage-4b-templates`)**: 6 v1 templates + `"Namuna"` fixtures + golden frames.
  - **M5-core (`claude/stage-5a-render`)**: `packages/render` (HyperFrames loopback server, `captureFrameToBuffer`, `concurrency=1` export queue, `-14 LUFS`, 12 quality checks).

## 2026-12-30 — M1 (Stage 1 Spike) & M3A (Stage 3A Previews) Merged
- **State**: `DONE` (merged to `main`; tags `stage-1-spike` -> `43ab915`, `stage-3a-previews` -> `e3c17b1`).
- **M1 (`claude/stage-1-spike` @ `43ab915`, GO)**:
  - Monorepo scaffold, `"Namuna"` fixtures (`tests/fixtures/`), `scripts/check-fonts.mjs` PASS (`@fontsource/schibsted-grotesk@6.0.1` `OFL-1.1`).
  - HyperFrames `10 s` `1080x1920` `30 fps` Uzbek MP4 spike (`docs/spikes/STAGE1_REPORT.md`): **`35.06 s`** render, peak RSS `1554.9 MiB`, 5-point parity **`SSIM 0.974-0.979`**, `0` outbound requests.
- **M3A (`agy/stage-3a-previews` @ `e3c17b1`, PASS)**:
  - `docs/design-previews/`: 3 clickable offline HTML previews (`home.html`, `editor.html`, `captions.html`) + 8 PNGs, **`13/13`** smoke checks passed, `0` violations.
- **Policy (`2026-12-30T03:30:11Z`)**: Use `gemini-4-carbon-medium` instead of `gemini-4-carbon-high` (never `pro` tiers).

## 2026-12-29 — Stage 0 (M0) Complete
- **State**: `DONE` (`2cfa8b2`, tag `stage-0-docs` on `nodirbek9/nodircuts-studio` `main`).
- **Done**: VM `ffmpeg 6.1.1` (8 filters verified); `nodirbek9/nodircuts-studio` initialized (`nodirbek9/nodircuts` untouched); 9 Stage 0 docs authored; binding owner decisions recorded.
