# Status — Nodircuts Studio

> Shared session memory. Newest entry first. Strictly under 80 lines.

## 2026-12-30 — M3B (Stage 3B Electron 45 + React 19 Desktop UI) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-3b-desktop`).
- **M3B (`agy/stage-3b-desktop`)**:
  - `apps/desktop`: hardened Electron `45.8.2` + React `19.3.1` + `electron-vite 6.0.0` desktop shell (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, async `safeStorage`, strict CSP + `webRequest` non-loopback host blocker, `setWindowOpenHandler` deny, `will-navigate` guard).
  - Implemented all 7 Uzbek screens × 9 states (`Bosh sahifa`, `Muharrir` w/ `<hyperframes-player>` loopback server + safe zones, `Agent paneli` w/ owner-wins & `Stop`, `Subtitrlar` w/ inline edit, split/merge, ±50 ms nudge & Tap Sync, `Brend` w/ Scenario D before/after, `Tekshiruv va eksport`, `Sozlamalar`), 11 shortcut families w/ editable-focus guard, canonical `U+02BB`/`U+02BC` Uzbek strings, `@fontsource/schibsted-grotesk` (`latin`), and `0600` MCP Unix socket host.
  - **Verification**: `pnpm run check:fonts`, `pnpm -r run build`, `pnpm run typecheck` PASS; `pnpm test` -> **9 files, 59/59 passed** (`desktop-security.test.ts` 4/4); `pnpm --filter @nodircuts/desktop run test:e2e` -> **Playwright Electron Scenario B PASS (`2.7s`, 0 console/page errors, 0 blocked requests, 0px overflow at `1180x740`, non-overwrite `scenario-b-2.mp4`)**.
- **Remaining `STUB`s / Unverified**:
  - `apps/desktop/src/main/studio-service.ts`: `check_quality` media scans (`black_frames`, `frozen_frames`, `loudness_lufs`, `audio_clipping`) and `startExport` receipt (`STUB(M5-core)` pending UI wiring to `@nodircuts/render`).
  - `packages/mcp/src/studio-handler.ts`: `set_captions` w/ `scriptText` (`STUB(M4a)` handler wiring); `packages/core/src/templates-registry.ts` (metadata-only).
  - `arm64 .dmg` (`M5-pkg`) and physical M2 MacBook Air checks (`8 GB RAM`, `macOS 15.6.1`, VoiceOver, Keychain, Gatekeeper, `shell.showItemInFolder`) unverified on Linux VM.
- **Next**: M5-pkg (`macos-15` `.dmg`), E2E Tiers 1–4.

## 2026-12-30 — M5-core (Stage 5a Render, Quality & Export) Verified & Merged
- **State**: `DONE` (verified, merged to `main`, tagged `stage-5a-render`).
- **M5-core (`claude/stage-5a-render`)**: `packages/render` (HyperFrames `0.10.81` offline server, `captureFrameToBuffer`, `ExportQueue` `concurrency=1`, `-14 LUFS` `loudnorm`, 12 `check_quality` checks) wired to `packages/mcp`; 8 files, 55/55 tests passed.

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
