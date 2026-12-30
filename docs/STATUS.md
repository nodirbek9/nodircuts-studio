# Status — Nodircuts Studio

> Shared session memory. Newest entry first. Strictly under 80 lines.

## 2026-12-30 — M4b (Stage 4b 6 Templates & Golden Frames) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-4b-templates`).
- **M4b (`agy/stage-4b-templates`)**:
  - `packages/templates`: implemented all 6 v1 templates (`talking-head-reel`, `code-tech-reel`, `split-broll-reel`, `reel-cover`, `tech-carousel`, `single-quote`) emitting canonical HyperFrames attributes (`data-composition-id`, `data-root`, `data-width`, `data-height`, `data-duration`, `data-start`, `data-track-index`), local `@fontsource/schibsted-grotesk@6.0.1` (`latin`) `@font-face` declarations, canonical `U+02BB`/`U+02BC` apostrophes (with BrandKit ASCII toggle), strict HTML escaping & CSP, `"NAMUNA"` labels, `showGuides` preview overlays (`3:4`, `4:5`, `1:1`, Reels safe zone) stripped on export, E24 carousel `3-7` body slide validation, and `stageTemplateComposition`.
  - **Golden frames (`packages/templates/goldens/`, 10 PNGs)**: offline HyperFrames `captureFrameToBuffer` (`0` outbound requests) verified against committed goldens via VM `/usr/bin/ffmpeg` `-lavfi ssim` (`SSIM >= 0.99` on video Reels, `>= 0.995` on static/carousel/cover).
  - **Verification**: `pnpm run check:fonts`, `pnpm -r run build`, `pnpm run typecheck`, `pnpm test` -> **7 test files, 48/48 tests passed** (`templates.test.ts` 7/7, `golden-frames.test.ts` 10/10, `uzbek-captions.test.ts` 6/6, `engine.test.ts` 7/7, `persistence.test.ts` 5/5, `schema.test.ts` 7/7, `mcp-contract.test.ts` 6/6).
- **Remaining `STUB`s**:
  - `packages/mcp/src/studio-handler.ts`: `render_frames` (`STUB(M5-core)`), `check_quality` (`black_frames`, `frozen_frames`, `spelling_vs_script`, `missing_fonts`, `contrast`, `loudness_lufs`, `audio_clipping` `not_evaluated`), `export_project` (`metadata.stub: true`), `set_captions` w/ `scriptText` (`STUB(M4a)` handler wiring).
  - `packages/core/src/templates-registry.ts`: metadata catalog only (`buildHtml` & golden frames live in `@nodircuts/templates`).
- **Next**: M5-core (`claude/stage-5a-render`), M3B (`agy/stage-3b-desktop`), M5-pkg (`macos-15` `.dmg`).

## 2026-12-30 — M4a (Stage 4a Uzbek Captions Engine) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-4a-captions`).
- **M4a (`claude/stage-4a-captions`)**: `packages/core/src/uzbek-captions.ts`, `asr-gate.ts`; canonical `U+02BB`/`U+02BC`, DP grouping, RMS + FFmpeg `silencedetect`, Tap Sync (`maxErrorMs <= 113 ms`, calibrated `0 ms`); 5 files, 31/31 tests passed.

## 2026-12-30 — M2 (Stage 2 Core & MCP) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-2-core-mcp`).
- **M2 (`claude/stage-2-core-mcp`)**: `packages/schema`, `packages/core`, `packages/mcp` (15 tools, `0600` Unix socket), `.mcp.json`, `.agents/mcp_config.json`, `make-reel` skills; 4 files, 25/25 tests passed.

## 2026-12-30 — M1 (Stage 1 Spike) & M3A (Stage 3A Previews) Merged
- **State**: `DONE` (tags `stage-1-spike` -> `43ab915`, `stage-3a-previews` -> `e3c17b1`).
- **M1**: `10 s` HyperFrames Uzbek spike (`35.06 s`, `SSIM 0.974-0.979`, GO). **M3A**: 3 clickable HTML previews + 8 PNGs (`13/13` checks).

## 2026-12-29 — Stage 0 (M0) Complete
- **State**: `DONE` (`2cfa8b2`, tag `stage-0-docs`). VM `ffmpeg 6.1.1` (8 filters), `nodirbek9/nodircuts-studio` initialized (`nodirbek9/nodircuts` untouched), 9 docs.
