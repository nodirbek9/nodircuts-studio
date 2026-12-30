# Status — Nodircuts Studio

> Shared session memory. Newest entry first. Strictly under 80 lines.

## 2026-12-30 — M4a (Stage 4a Uzbek Captions Engine) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-4a-captions`).
- **M4a (`claude/stage-4a-captions`)**:
  - Replaced `packages/core/src/uzbek-captions.ts` `STUB(M4a)` and added `packages/core/src/asr-gate.ts` + `packages/core/src/__tests__/uzbek-captions.test.ts`.
  - Implemented canonical apostrophe normalization (`U+02BB` for `oʻ`/`gʻ`, `U+02BC` for *tutuq belgisi*, all 6 input variants `'` `’` `‘` `` ` `` `ʻ` `ʼ` matched equally, ASCII toggle via `BrandKit.apostropheStyle`), DP Uzbek word grouping (2–4 words, `<=2` lines, safe-area width + font step-down for agglutinative words, orphan-suffix protection), script-authoritative SRT alignment + spelling diff, PCM RMS + FFmpeg `silencedetect` pause alignment, paid ASR cost gate (`ASR_DISABLED_SHOW_PRICE`), and offline Tap Sync.
  - **Verification**: `pnpm -r run build`, `pnpm run typecheck`, `pnpm test` -> **5 test files, 31/31 tests passed** (`uzbek-captions.test.ts` 6/6, `engine.test.ts` 7/7, `persistence.test.ts` 5/5, `schema.test.ts` 7/7, `mcp-contract.test.ts` 6/6).
  - **Tap Sync benchmark (`22` sampled captions, seeded jitter)**: raw taps `maxErrorMs = 113 ms` (`mean = 65.36 ms`, `p95 = 111 ms`, `<= 150 ms` PASS); calibrated + onset-snapped `maxErrorMs = 0 ms` (`PASS`). Real FFmpeg `silencedetect` aligned `tests/fixtures/namuna-10s.mp4` (`4` pauses, `5` speech intervals).
- **Remaining `STUB`s**:
  - `packages/mcp/src/studio-handler.ts`: `render_frames` (`STUB(M5-core)`), `check_quality` (`black_frames`, `frozen_frames`, `spelling_vs_script`, `missing_fonts`, `contrast`, `loudness_lufs`, `audio_clipping` `not_evaluated`), `export_project` (`metadata.stub: true`), `set_captions` w/ `scriptText` (`STUB(M4a)` handler wiring).
  - `packages/core/src/templates-registry.ts`: metadata catalog only (`packages/templates` in M4b).
- **Next**: M4b (`agy/stage-4b-templates`), M5-core (`claude/stage-5a-render`), M3B (`agy/stage-3b-desktop`), M5-pkg (`macos-15` `.dmg`).

## 2026-12-30 — M2 (Stage 2 Core & MCP) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-2-core-mcp`).
- **M2 (`claude/stage-2-core-mcp`)**: `packages/schema`, `packages/core` (Command Engine, persistence `.history/` 50 cap, `content/<date-slug>/`), `packages/mcp` (15 tools, `0600` Unix socket), `.mcp.json`, `.agents/mcp_config.json`, `make-reel` skills; 4 files, 25/25 tests passed.

## 2026-12-30 — M1 (Stage 1 Spike) & M3A (Stage 3A Previews) Merged
- **State**: `DONE` (tags `stage-1-spike` -> `43ab915`, `stage-3a-previews` -> `e3c17b1`).
- **M1**: `10 s` HyperFrames Uzbek spike (`35.06 s`, `SSIM 0.974-0.979`, GO). **M3A**: 3 clickable HTML previews + 8 PNGs (`13/13` checks).

## 2026-12-29 — Stage 0 (M0) Complete
- **State**: `DONE` (`2cfa8b2`, tag `stage-0-docs`). VM `ffmpeg 6.1.1` (8 filters), `nodirbek9/nodircuts-studio` initialized (`nodirbek9/nodircuts` untouched), 9 docs.
