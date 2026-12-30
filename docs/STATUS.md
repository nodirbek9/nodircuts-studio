# Status — Nodircuts Studio

> Shared session memory. Newest entry first. Strictly under 80 lines.

## 2026-12-30 — M5-core (Stage 5a Render, Quality & Export) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-5a-render`).
- **M5-core (`claude/stage-5a-render`)**:
  - `packages/render`: offline HyperFrames `0.10.81` composition builder (`buildCompositionHtml`, `stageCompositionDir`, HTML-escaped, local `Schibsted Grotesk` `@font-face`), `startLoopbackServer` (`127.0.0.1` w/ `runtime-src` & Range requests), `renderPreviewFrames` (`captureFrameToBuffer`, `<= 6` frames, 540px downscaled PNGs, `stub: false`), `ExportQueue` (`concurrency=1`, AbortController cancel, non-overwrite `name-2`), FFmpeg two-pass `-14 LUFS` `loudnorm`, and `checkQuality` implementing all 12 genuine checks (`dimensions`, `fps`, `duration`, `black_frames`, `frozen_frames`, `caption_overlap`, `safe_area`, `spelling_vs_script`, `missing_fonts` via Chromium, `contrast` WCAG `>=4.5:1`, `loudness_lufs`, `audio_clipping`) + F74 warnings.
  - Wired into `packages/mcp/src/studio-handler.ts` (`render_frames`, `check_quality`, `export_project`, `get_job`).
  - **Evidence**: `pnpm run check:fonts` PASS; `pnpm -r run build` & `pnpm run typecheck` PASS; `pnpm test` -> **8 test files, 55/55 tests passed** (`render.test.ts` 6/6, `mcp-contract.test.ts` 7/7, `golden-frames.test.ts` 10/10, `templates.test.ts` 7/7, `uzbek-captions.test.ts` 6/6, `engine.test.ts` 7/7, `persistence.test.ts` 5/5, `schema.test.ts` 7/7). Measured `loudnorm` output: `-47.8 LUFS` -> **`-14.0 LUFS`** (True Peak `-12.5 dBFS`); `namuna-10s.mp4` MCP export -> `-13.9 LUFS` (`1080x1920`, `30 fps`, SHA-256 verified).
- **Remaining `STUB`s / Unverified**:
  - `packages/mcp/src/studio-handler.ts`: `set_captions` w/ `scriptText` (`STUB(M4a)` handler wiring); `packages/core/src/templates-registry.ts` (metadata-only; builders in `@nodircuts/templates`).
  - `apps/desktop` Electron UI + socket host (`M3B`), `arm64 .dmg` (`M5-pkg`), and physical M2 MacBook Air checks (`8 GB RAM`, `macOS 15.6.1`, VoiceOver, Keychain, Gatekeeper) unverified on Linux VM.
- **Next**: M3B (`agy/stage-3b-desktop`), M5-pkg (`macos-15` `.dmg`).

## 2026-12-30 — M4b (Stage 4b 6 Templates & Golden Frames) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-4b-templates`).
- **M4b (`agy/stage-4b-templates`)**: `packages/templates` (6 templates + 10 golden PNGs, `SSIM >= 0.99`); 7 files, 48/48 tests passed.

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
