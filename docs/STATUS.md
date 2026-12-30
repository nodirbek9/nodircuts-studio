# Status — Nodircuts Studio

> Shared session memory. Newest entry first. Strictly under 80 lines.

## 2026-12-30 — M1 (Stage 1 Spike) & M3A (Stage 3A Previews) Merged
- **State**: `DONE` (merged to `main`; tags `stage-1-spike` -> `43ab915`, `stage-3a-previews` -> `e3c17b1`).
- **M1 (`claude/stage-1-spike` @ `43ab915`, GO)**:
  - Monorepo scaffold (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`), `"Namuna"` fixtures (`tests/fixtures/`), `scripts/check-fonts.mjs` PASS (`@fontsource/schibsted-grotesk@6.0.1` `OFL-1.1`, `U+02BB`/`U+02BC` verified in `latin` WOFF2 `cmap`).
  - HyperFrames `10 s` `1080x1920` `30 fps` Uzbek MP4 spike (`spikes/stage1-render`, `docs/spikes/STAGE1_REPORT.md`): **`35.06 s`** wall-clock render (`PRODUCER_LOW_MEMORY_MODE=true`, peak tree RSS `1554.9 MiB`), 5-point parity **`SSIM 0.974-0.979`** (`0.974055-0.978822`, `PSNR 34.74-35.11 dB`), **`0`** outbound requests.
- **M3A (`agy/stage-3a-previews` @ `e3c17b1`, PASS)**:
  - `docs/design-previews/`: 3 clickable offline HTML previews (`home.html`, `editor.html` w/ Agent Draft, `captions.html`) + `index.html`, 8 PNG screenshots (`1180x740` & `1440x900`), local `Schibsted Grotesk` WOFF2, **`13/13`** interactive smoke checks passed, `0` console/overflow/contrast/forbidden-CSS violations, `0` outbound requests.
- **Policy Update (`2026-12-30T03:30:11Z`)**:
  - Updated `AGENTS.md` and `docs/OWNERS.md` to use **`gemini-4-carbon-medium`** instead of `gemini-4-carbon-high` (never use `carbon-high` or `pro` tiers per owner quota directive).
- **Unverified / VM vs Mac gaps**:
  - Physical M2 MacBook Air (`8 GB RAM`, `macOS 15.6.1`, VoiceOver, Gatekeeper, real talking-head footage) not yet measured from Ubuntu 24.04 VM.
- **Failed**: None.
- **Next**:
  - **M2 (`claude/stage-2-core-mcp`)**: `packages/schema` (Zod v4), `packages/core` (Command Engine, undo/redo, atomic persistence, `content/<date-slug>/`, `uzbek-captions.ts` stub), `packages/mcp` (15 tools over `~/.nodircuts-studio/studio.sock`), `.mcp.json`, `.agents/mcp_config.json`, `make-reel` skills, unit & contract tests.

## 2026-12-29 — Stage 0 (M0) Complete
- **State**: `DONE` (`2cfa8b2`, tag `stage-0-docs` on `nodirbek9/nodircuts-studio` `main`).
- **Done**: Installed VM `ffmpeg 6.1.1` (all 8 filters verified); initialized `nodirbek9/nodircuts-studio` (`nodirbek9/nodircuts` untouched); authored all 9 Stage 0 docs (`AGENTS.md`, `CLAUDE.md`, `docs/{PRODUCT,PLAN,ARCHITECTURE,DESIGN,OWNERS,STATUS,REQUESTS}.md`); recorded binding owner decisions (`2026-12-29T21:18:51Z`: GitHub CI `.dmg`, 100% scope, canonical Uzbek `U+02BB`/`U+02BC`, `sudo apt-get` on VM, continuous M0->M5 run).
