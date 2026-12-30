# Architecture — Nodircuts Studio (v1)

> Technical architecture and single engineering reference. Authoritative companion to `PROJECT.md`, `docs/DESIGN.md`, and `docs/OWNERS.md`. All library versions and discrepancies (`D1`–`D16`) were verified against live npm tarballs and official documentation on `2026-12-29`.

---

## 1. Monorepo Layout

`pnpm` workspace (ESM, `"type": "module"`, strict TypeScript) rooted at `/home/antigravity/nodircuts-studio` (parallel branches use git worktrees under `/home/antigravity/nodircuts-worktrees/<name>`):

```text
nodircuts-studio/
├── AGENTS.md                        # Shared rules for Antigravity & Claude Code
├── CLAUDE.md                        # Exact single line: @AGENTS.md
├── .mcp.json                        # Claude Code MCP stdio config (M2)
├── .agents/
│   ├── mcp_config.json              # Antigravity MCP stdio config (M2)
│   └── skills/make-reel/SKILL.md    # Scenario A skill for Antigravity (M2)
├── .claude/
│   └── skills/make-reel/SKILL.md    # Scenario A skill for Claude Code (M2)
├── .github/workflows/
│   └── build-macos-dmg.yml          # macos-15 arm64 .dmg CI workflow (M5-pkg)
├── docs/
│   ├── PRODUCT.md                   # Uzbek (Latin), ~1 page
│   ├── PLAN.md                      # Uzbek (Latin), ~1 page
│   ├── ARCHITECTURE.md              # This document (English)
│   ├── DESIGN.md                    # Design system, 7x9 matrix, shortcuts (English + UZ copy)
│   ├── OWNERS.md                    # Ownership, branches, licenses (English)
│   ├── STATUS.md                    # Newest-first shared memory (< 80 lines)
│   ├── REQUESTS.md                  # Cross-folder & schema change requests
│   ├── PACKAGING.md                 # Self-signed cert, Gatekeeper, Developer ID (M5-pkg)
│   ├── spikes/STAGE1_REPORT.md      # 10s render parity report & frames (M1)
│   ├── design-previews/             # 3 clickable HTML prototypes + PNGs (M3A)
│   └── benchmarks/STAGE5_REPORT.md  # Performance & Scenario A 10-run report (M5-pkg)
├── packages/
│   ├── schema/                      # Zod v4 single data & MCP contract
│   ├── core/                        # Pure Command Engine, persistence, Uzbek captions
│   ├── render/                      # HyperFrames offline server, export queue, FFmpeg QA
│   ├── templates/                   # 6 v1 templates + "Namuna" fixtures + golden frames
│   └── mcp/                         # @modelcontextprotocol/server v2 stdio bridge (15 tools)
├── apps/
│   └── desktop/                     # Hardened Electron 45 + React 19 + electron-vite 6
│       ├── electron-builder.yml
│       ├── electron.vite.config.ts
│       └── src/{main,preload,renderer}/
├── spikes/stage1-render/            # Isolated 10s parity spike (M1)
├── tests/
│   ├── fixtures/                    # "Namuna" Uzbek video/script/srt fixtures
│   └── e2e/                         # Opaque-box E2E Tiers 1-4
├── scripts/
│   ├── check-fonts.mjs              # WOFF2 cmap verifier
│   └── bench-stage5.mjs             # 30s Reel / RAM / startup / Scenario A harness
└── release/                         # Downloaded Nodircuts-Studio-*-arm64.dmg + CHECKSUMS.txt
```

Note: Stage 0 contains **only** the 9 docs (`AGENTS.md`, `CLAUDE.md`, `docs/{PRODUCT,PLAN,ARCHITECTURE,DESIGN,OWNERS,STATUS,REQUESTS}.md`). Code folders and manifests are created starting in M1/M2.

---

## 2. `packages/schema` — Single Contract (Zod v4)

All packages and MCP boundaries import types and runtime parsers exclusively from `packages/schema` using **`zod@4.6.7`** (`import * as z from "zod/v4"`).

- **D7 (Zod v4 timestamps)**: Every timestamp uses **`z.iso.datetime()`**. Do NOT use deprecated `z.string().datetime()`, `.email()`, `.url()`, `.uuid()`, `.date()`, or `.time()`.
- **E21 (Record typing)**: Always pass explicit key and value schemas: `z.record(z.string(), z.unknown())` (verified against `zod@4.6.7`).
- **E2 (`FormatSpecSchema`)**: Supports all 5 exact formats:
  - `"reel_1080x1920"` (`1080x1920`)
  - `"cover_1080x1920"` (`1080x1920`, with `3:4`/`4:5`/`1:1` guide overlays)
  - `"carousel_1080x1350"` (`1080x1350`, `cover + 3–7 body slides + summary`, total `5–9` slides; **E24** warns/errors outside 3–7 body points)
  - `"single_1080x1080"` (`1080x1080`)
  - `"single_1080x1350"` (`1080x1350`, closes ambiguity where Template 6 spans square and portrait)
- **E3 (Snake/camel MCP boundary)**: `apply_commands` MCP input schema accepts `{ projectId, author, expected_rev, dry_run?, batch }` matching the specification verbatim and maps `expected_rev` -> internal `expectedRev` (per-command `expectedRev` inherits/validates against batch `expected_rev`).
- **E22 (Full Extended Schema Entities)**:
  - `AuthorSchema`: `"owner" | "claude" | "antigravity"`.
  - `ProjectSchema`: `schemaVersion`, `id`, `title`, `format`, `fps` (`24 | 30 | 60`, default `30`), `duration`, `brandKitId`, `templateId`, `tracks[]`, `layers[]`, `slides[]`, `captions[]`, `draftCommands[]` (each carrying `status: "pending" | "accepted" | "rejected" | "overridden_by_owner"`), `auditLog[]` (`{ id, author, time, commandType, summary, rev }`), `reviews[]` (`{ id, status, summary, highlights, touchedLayerIds, acceptedIds, rejectedIds, ownerNotes, draftRev, createdAt, decidedAt }`), `rev`, `approvedRev`, `isAvatarVideo`, `sourceFolder?` (`content/<date-slug>/` or undefined for loose files).
  - `TrackSchema`: `id`, `kind: "video" | "captions" | "text" | "audio"`, `muted`, `locked`.
  - `LayerSchema`: `id`, `type: "video" | "image" | "text" | "shape" | "logo" | "captions"`, `slideIndex?`, `frame { x, y, width, height, rotation }`, `start`, `end` (Zod `.refine(l => l.end > l.start)`), `style`, `assetPath?`, `sourceAttribution?`, `permissionConfirmed?`, `locked`, `createdBy`.
  - `CaptionSchema`: `id`, `text`, `start`, `end` (`end > start`), `emphasis[]`, `source: "script" | "srt" | "manual"`.
  - `BrandKitSchema`: `id`, `name`, `colors`, `fonts { primary, fallback }`, `logo?`, `captionStyle`, `safeAreas`, `apostropheStyle: "typographic" | "ascii"` (default **`"typographic"`**), `voice`, `forbidden[]`.
  - `CommandSchema` discriminated union:
    - `layer.add`, `layer.update`, `layer.remove`
    - `caption.set`, `caption.update`, `caption.split`, `caption.merge`, `caption.nudge`
    - `track.add`, `track.update`, `track.remove`
    - `slide.add`, `slide.update`, `slide.remove`, `slide.reorder`
    - `brand.apply`, `brand.update`
    - `template.apply`
    - `project.update`
    Every command carries `id`, `author`, `time: z.iso.datetime()`, `expectedRev`, `type`, `payload`.
  - Additional schemas: `QualityReportSchema`, `JobSchema`, `AppSettingsSchema`, and all 15 MCP tool input/output schemas.

---

## 3. `packages/core` — Command Engine, Persistence & Uzbek Captions

### 3.1 Pure Deterministic Command Engine
- Pure functions with zero I/O or global mutable state:
  - `applyCommand(state, cmd)` -> `{ ok: true, state, logEntry, inverse } | { ok: false, error }`
  - `undo(state, inverse)` / `redo(state, entry)` — deterministic reversibility; acceptance gate: **100 random commands + 100 undos yield a deep-equal original project**.
  - Append-only `auditLog[]` recording `{ author: owner | claude | antigravity, time }`.
- **Optimistic concurrency**: Every write carries `expectedRev`. If `expectedRev !== project.rev`, reject cleanly without mutating state using `{ code: "STALE_REV", message, fixHint, currentRev }`.
- **Draft layer & owner-wins preemption (E8)**:
  - Agent commands (`claude` / `antigravity`) land in `draftCommands[]` on top of `approvedRev`, never silently mutating approved state.
  - Owner can accept or reject single draft entries or the entire draft (`rev`/`approvedRev` updated accordingly).
  - While an agent works, the owner remains free to edit any layer/caption; **owner edits commit immediately and always win**. Any conflicting pending agent draft targeting the same layer/caption/field is marked `status: "overridden_by_owner"` (non-conflicting draft items stay `"pending"`).
- **Typed error contract** (never throw on validation/concurrency/guardrail failures):
  - `STALE_REV`, `LOCKED_LAYER`, `FORBIDDEN_PATH`, `NOT_APPROVED`, `ASR_DISABLED_SHOW_PRICE`, `LOW_DISK` (plus `NOT_FOUND`, `ASSET_NOT_FOUND`, `CAPTION_OVERFLOW`, `CHECK_FAILED`). Every error carries `{ code, message, fixHint, currentRev? }`.

### 3.2 Persistence (No Database)
- Each project is a plain folder containing JSON (`project.json`, draft/review snapshots) + referenced/immutable media folder. **No SQLite or embedded DB.**
- **Atomic writes (E15)**: Serialize -> write to temp file in same directory -> `fsync` file descriptor -> atomic `rename` onto `project.json` -> `fsync` directory where supported. Mid-write crashes leave either the prior valid JSON or the new valid JSON.
- **Version history**: Autosave snapshots written under `.history/` capped strictly at the **latest 50 versions** (oldest pruned automatically).
- **Immutable source media (E14)**: Source video/audio/image files are NEVER modified in place; SHA-256 checksums captured on import remain byte-identical before and after editing/exporting.
- **Integration & fallback**: Reads `script.yaml` and source media from `Nodircuts Content` (`content/<date-slug>/`) and exports back there when present; works identically with arbitrary loose files when no `Nodircuts Content` folder exists.

### 3.3 Uzbek Captions Engine (`uzbek-captions.ts`, M4a)
- M2 reserves `export * from "./uzbek-captions.js"` with a clean stub module so M4a replaces it without merge conflict.
- **Script-authoritative words**: Caption text ALWAYS comes from the owner's script (`script.yaml` or pasted text). Speech recognition or SRT words may supply **timestamps only** and never silently overwrite script words; mismatches emit spelling-diff warnings in `check_quality`.
- **Timing source priority**:
  1. Accompanying `.srt` timestamps matched to script phrases.
  2. Audio pause alignment via FFmpeg `silencedetect` / PCM RMS energy aligned to script phrases.
  3. **Tap Sync** (owner listens and presses `Space` at each phrase boundary) — always works offline. Acceptance gate: `<= 150 ms` start error across 20 sampled captions.
- **Paid ASR gate (E6)**: Disabled (`false`) by default. Any call while disabled returns `ASR_DISABLED_SHOW_PRICE` with the estimated cost displayed before explicit owner opt-in in `Sozlamalar`.
- **Apostrophe equivalence & canonical normalization (E1, binding decision)**:
  - Input matching/diffing treats `'`, `ʻ` (`U+02BB`), `ʼ` (`U+02BC`), `‘` (`U+2018`), `’` (`U+2019`), and `` ` `` equivalently after `o`/`g` (`O`/`G`).
  - **Linguistic caution (E1)**: Do NOT blindly convert glottal stop *tutuq belgisi* `U+02BC` (`ʼ`) after non-`o`/`g` letters (e.g., `maʼlumot`, `eʼlon`, `sanʼat`, `taʼlim`, `maʼno`) into `U+02BB` (`ʻ`).
  - Output enforces a single consistent style driven by `BrandKit.apostropheStyle`: default **`"typographic"`** (`U+02BB` for `oʻ`/`gʻ`, `U+02BC` for *tutuq belgisi*); optional `"ascii"` (`'` `U+0027`) when explicitly toggled by owner.
- **Chunking & rendering rules (E4)**:
  - **2–4 words per caption**, **at most 2 lines**, kept strictly inside the active safe area.
  - **Never break a word** mid-word and **never leave a suffix/enclitic orphan** (e.g., `-da`, `-ga`, `-ning`, `-lar`, `-dan`, `-ni`, `-chi`, `-ku`, `-yu`, `-mi`, `ham`, `uchun`, `bilan`). Long agglutinative Uzbek words step font size down slightly inside a readable floor or emit `CAPTION_OVERFLOW`.
  - Rendered **exclusively as HTML/CSS** in HyperFrames/Chromium — never via FFmpeg `subtitles` or `drawtext` filters.

---

## 4. `packages/render` — HyperFrames Offline Engine, FFmpeg & Quality Gates

### 4.1 HyperFrames `0.10.81` Offline Architecture (D1, D2, D3, D4, D5, D12)
Uses `@hyperframes/producer@0.10.81`, `@hyperframes/player@0.10.81`, and `@hyperframes/sdk@0.10.81` directly — zero HeyGen account required, zero external network calls when wired as follows:

- **D1 (`<hyperframes-player>` CDN fallback trap)**: `dist/hyperframes-player.js` hardcodes `https://cdn.jsdelivr.net/npm/@hyperframes/core@0.10.81/dist/hyperframe.runtime.iife.js`. Its validator rejects non-HTTP(S) schemes (`app://`, `file://`) and non-loopback/cross-origin hosts, silently falling back to jsDelivr. **Mandatory fix**:
  1. Serve every composition, local media asset, font `.woff2`, and bundled `hyperframe.runtime.iife.js` (904 KB) from an ephemeral loopback server (`http://127.0.0.1:<port>/`).
  2. Set `runtime-src="http://127.0.0.1:<port>/hyperframe.runtime.iife.js"` on `<hyperframes-player>`.
  3. Enforce Electron `webRequest.onBeforeRequest` blocking all outbound non-loopback hosts by default + strict CSP (`default-src 'self' http://127.0.0.1:*; connect-src 'self' http://127.0.0.1:*`).
- **D2 (Google Fonts fetch trap)**: `@hyperframes/core` `injectDeterministicFontFaces` fetches `fonts.googleapis.com` whenever any CSS font family is missing local `@font-face`. **Mandatory fix**: declare every font family locally (`pendingFamilies.size === 0` short-circuits untouched HTML with zero network traffic).
- **D3 (CLI telemetry)**: `@hyperframes/cli` returns npm 404; the unscoped `hyperframes@0.10.81` CLI contains usage telemetry. **Never invoke the unscoped CLI**; use the library packages directly and set `HYPERFRAMES_NO_TELEMETRY=1` and `DO_NOT_TRACK=1` defensively in process environments.
- **D4 (License metadata omission)**: Scoped `@hyperframes/{producer,player,sdk,core,engine,parsers}@0.10.81` omit `"license"` in `package.json` while shipping an Apache-2.0 `LICENSE` file (`10763` bytes). Allowlist in license scanners with reference to the bundled `LICENSE`.
- **D5 (Still capture & FPS contract)**: `executeRenderJob` supports `"mp4" | "webm" | "mov" | "gif" | "png-sequence" | "hls"` — there is **no** single `"png"` format. Use `createCaptureSession` -> `initializeSession` -> `captureFrameToBuffer` (with `prepareCaptureSessionForReuse` / `closeCaptureSession`) for all covers, carousel slides, single graphics, and MCP `render_frames`. Pass FPS via `RenderConfigInput.fps` (`FpsInput`), NOT `data-fps`. Emit canonical contract attributes: `data-composition-id`, `data-width`, `data-height`, `data-start`, `data-duration`, `data-track-index` (never legacy `data-end`/`data-layer`).
- **D12 (Browser resolution, low-memory & cleanup)**:
  - Set `PUPPETEER_SKIP_DOWNLOAD=true` to avoid redundant browser downloads (`puppeteer@~25.13.0` postinstall).
  - Browser env lookup precedence: `HYPERFRAMES_BROWSER_PATH` > `PRODUCER_HEADLESS_SHELL_PATH` > `PUPPETEER_EXECUTABLE_PATH`.
  - `LOW_MEMORY_TOTAL_MB_THRESHOLD = 8192`: on the owner's 8 GB M2 Mac (`totalMb <= 8192`), HyperFrames auto-enables `lowMemoryMode` (1 worker, no calibration browser, software GPU, prefers screenshot over BeginFrame).
  - Wrap `createFileServer().close()` in `closeFileServerSafely()` (double-close throws `ERR_SERVER_NOT_RUNNING`).
  - Shadow DOM caveat: `<hyperframes-player>.contentWindow` returns `null`; access the inner frame via `playerEl.iframeElement`.
  - Frame snapping uses `quantizeTimeToFrame(t, fps)` (`+ 1e-9` epsilon before `Math.floor`).
- **Concurrency & exports**: Export queue runs strictly **`concurrency = 1`**. Exports never overwrite existing files: collisions auto-increment (`name.mp4` -> `name-2.mp4` -> `name-3.mp4`). Free disk checked prior to export (`LOW_DISK` guardrail). Temp frame buffers deleted immediately after FFmpeg muxing.

### 4.2 FFmpeg Installation & Audio / Quality Pipeline (VM Verified `2026-12-29`)
System FFmpeg installed on this Ubuntu 24.04 cloud VM (`sudo apt-get install -y --no-install-recommends ffmpeg`, 7 new packages, 0 upgrades; Playwright's stripped `/opt/ms-playwright/ffmpeg-1013/ffmpeg-linux` is NOT used because it lacks all 8 filters):

- **Installed binary versions (verbatim)**:
  - `ffmpeg version 6.1.1-3ubuntu5` (`built with gcc 13`, `libavutil 58. 29.100`, `libavcodec 60. 31.102`)
  - `ffprobe version 6.1.1-3ubuntu5`
- **All 8 required filters verified PRESENT on VM `ffmpeg`**:
  - `subtitles`: PRESENT (`V->V`, `libass` — NOT used for caption burn-in; captions remain 100% HTML/CSS for Mac parity)
  - `drawtext`: PRESENT (`V->V`, `libfreetype` — NOT used for caption burn-in)
  - `silencedetect`: PRESENT (`A->A`, pause detection for Uzbek captions)
  - `ebur128`: PRESENT (`A->N`, loudness metering near `-14 LUFS`)
  - `loudnorm`: PRESENT (`A->A`, EBU R128 loudness normalization to `-14 LUFS`)
  - `blackdetect`: PRESENT (`V->V`, black-frame interval detection)
  - `freezedetect`: PRESENT (`V->V`, frozen-frame interval detection)
  - `astats`: PRESENT (`A->A`, audio peak/clipping statistics)
- **Invocation safety**: Always invoke FFmpeg/ffprobe via `execFile(bin, args)` with argument arrays — never shell string interpolation. Probe `ffmpeg -filters` dynamically at runtime so graceful fallbacks work on the owner's Mac Homebrew `ffmpeg`.

### 4.3 `check_quality` (12 Checks + F74 Warnings, Kinocut Apache-2.0 Patterns)
Adopts quality-evidence patterns from `KyaniteLabs/kinocut` (`Apache-2.0`): explicit `"measured"` vs `"not_evaluated"` status (never fake unmeasured passes), SHA-256 receipts binding request/command/source hash, staged non-overwrite writes, black-frame presentation-interval coverage (including short runs and last frame), typed preflight rejecting booleans before numeric coercion, and an explicit human listening gate before final release.

12 checks returning `pass | warn | fail` with timestamps and fix hints:
1. Output dimensions (`width x height` matches `FormatSpec`).
2. Frame rate (`fps` matches project).
3. Duration matches expected duration.
4. Black frames (`blackdetect` presentation-interval coverage).
5. Frozen frames (`freezedetect`).
6. Caption temporal overlap.
7. Caption & title safe area (Reels UI margins + `3:4` cover grid crop).
8. Uzbek spelling differences vs authoritative script (apostrophe-normalized matching, E1).
9. Missing fonts / fallback detected (`document.fonts`).
10. Text contrast (`>= 4.5:1`).
11. Integrated loudness near **`-14 LUFS`** (`ebur128` / `loudnorm`).
12. Audio clipping / true peak (`astats` / `ebur128`).

Plus **F74** honesty/rights warnings: missing `sourceAttribution` / `permissionConfirmed` on images, music, or faces; `"Namuna"` label check on mock/sample data; AI disclosure label suggestion when `isAvatarVideo: true`.

---

## 5. Fonts & Animation (D8, D9)

- **D8 (`@fontsource/schibsted-grotesk@6.0.1`, `OFL-1.1`)**:
  - Use **static** `@fontsource/schibsted-grotesk@6.0.1` (`font-family: 'Schibsted Grotesk'`, weights `400`–`900` + italic) uniformly across UI, compositions, and templates. Do NOT mix in `@fontsource-variable/schibsted-grotesk@6.0.1`, which registers a different family name (`'Schibsted Grotesk Variable'`) and causes silent system-font fallback if mismatched.
  - Direct WOFF2 `cmap` verification confirmed ALL 5 apostrophes (`U+0027`, `U+02BB`, `U+02BC`, `U+2018`, `U+2019`) plus `o`, `g`, `O`, `G` exist in the **`latin`** subset (`229` codepoints). (`latin-ext` contains `U+02BC` only; `extra` contains none of the 5.) Always import the `latin` subset (or full `400.css`–`900.css`).
  - Always `await document.fonts.ready` before frame capture due to `font-display: swap`.
- **D9 (`gsap@3.15.1` license notice)**:
  - Bundled locally (zero CDN). Note: `gsap@3.15.1` uses the proprietary non-OSI `"Standard 'no charge' license"` (`https://gsap.com/standard-license`), free for personal/local Studio use including bonus plugins, **but** containing prohibited-use clauses restricting competing paid no-code visual animation builders. Re-read full verbatim license text before any commercial sale of Nodircuts Studio. (Full text was DNS-blocked inside the Step 0 survey sandbox.)

---

## 6. Electron `45.8.2`, Security & Packaging (D10, D11, D13, D15)

- **D10 (Electron `45.8.2` breaking changes)**:
  - Minimum macOS floor is **macOS 13 (Ventura)** (owner's macOS 15.6.1 is supported).
  - Synchronous `safeStorage.isEncryptionAvailable()`, `encryptString()`, `decryptString()` are deprecated in v45 and removed in v46 -> **use async `safeStorage` APIs exclusively**.
  - Sandboxed preloads (`sandbox: true`) remove Node globals `Buffer`, `events`, `timers`, and `url`. Keep preload scripts thin using `contextBridge` + narrow typed IPC only.
  - `clipboard` uses async W3C API. ANGLE is statically linked.
- **Hardened security posture**:
  - `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP, `webRequest` blocking outbound non-loopback hosts by default, `setWindowOpenHandler` denying popups/new windows, remote navigation blocked.
  - Zero remote code loading, zero telemetry, zero plaintext secret fallbacks (warn clearly if OS keyring unavailable).
  - Untrusted text (script, SRT, filenames, metadata) escaped in HTML/UI; no `eval`/`dangerouslySetInnerHTML`; FFmpeg via `execFile` array args.
  - Deletes move to OS Trash via `shell.trashItem` only after explicit `"Ha"` confirmation.
- **D11 (TypeScript pin)**: Pin **`typescript@6.0.3`** (retains classic JS programmatic compiler API `createProgram`/`getTypeChecker` for tooling compatibility) rather than `typescript@7.1.2` (`tsgo`).
- **D15 (`@types/node` pin)**: Pin `@types/node@^22` (`22.20.8`) for Node 22 packages (`core`, `render`, `mcp`, `schema`); only scope `^24` to Electron 45 main internals if specifically needed (Electron 45 embeds Node `24.22`).
- **Linux VM sandbox note**: `unshare -Ur true` exits `0` (user namespaces enabled, no AppArmor restriction), while Playwright's `chrome_sandbox` binary is non-SUID (`0755`). Test harnesses verify userns behavior and **never** disable production `sandbox: true`.
- **D13 (Packaging & signing)**:
  - `electron-builder@26.18.0` (`v26` dist-tag: `26.18.1`) configured for macOS `arm64` `.dmg` (`Nodircuts-Studio-*-arm64.dmg`) with **`mac.identity: "-"`** (proper deep ad-hoc signing binding `Info.plist` and `Sealed Resources` so `codesign --verify --deep --strict` passes; leaving `identity` unset produces broken v26 signatures, and `identity: null` requires `hardenedRuntime: false`).
  - Gatekeeper trusts only Apple-issued certificates: downloaded ad-hoc `.dmg` builds on another Mac require allowing in **Privacy & Security**. Self-signed certificate steps and Apple Developer ID / notarization requirements (needed for selling) are documented in `docs/PACKAGING.md`.
  - `.github/workflows/build-macos-dmg.yml` builds on **`macos-15` (Apple Silicon `arm64`)**, verifies `codesign --verify --deep --strict` + `hdiutil verify`, uploads the `.dmg` artifact, and Stage 5 downloads the tested `.dmg` into `/home/antigravity/nodircuts-studio/release/`.

---

## 7. `packages/mcp` — MCP Server v2 & 15 Tools (D6)

- **Package**: `@modelcontextprotocol/server@2.6.0` (`Apache-2.0`, `node >= 20`; supersedes maintenance-only v1 `@modelcontextprotocol/sdk@1.32.3`).
- **API rules**: `server.tool()` was **removed** in v2.6.0. Register every tool via **`server.registerTool(name, { description, inputSchema: z.object(...) }, cb)`** (raw shape overload is deprecated). Serve stdio via **`serveStdio(factory, { legacy: 'serve' })`** from `@modelcontextprotocol/server/stdio` (handles 2025-era and 2026-07-28-era clients).
- **Buffer & payload safety**: Configure `StdioServerTransport` **`maxBufferSize: 32 * 1024 * 1024`** (32 MB, up from 10 MB default) AND downscale preview PNGs returned by `render_frames` (e.g., `540x960` capped bytes) so 6 base64 images remain safely under `10 MB` even for external MCP clients.
- **IPC Bridge**: Newline-delimited JSON-RPC over Unix domain socket **`~/.nodircuts-studio/studio.sock` (`chmod 0600`)** to running Electron main. When the app is closed/unreachable, return an actionable message immediately explaining Nodircuts Studio is closed and offering to open it (never hang or crash stdio).
- **Folder confinement (E9)**: Resolve `fs.realpath()` on every file/folder argument and confirm prefix membership inside owner-allowed folders (blocks `../` traversal and symlink escapes with `FORBIDDEN_PATH`).
- **Cross-cutting invariants**: Typed Zod v4 inputs; actionable errors; hard **`<= 60 s`** timeout per call; long work returns `{ jobId }` immediately; **NO tool deletes a project, changes settings, or approves a draft**; `export_project` requires **`approvedRev === rev && pendingDraftCount === 0`**.
- **Configs & skills (M2)**: `.mcp.json` (Claude Code), `.agents/mcp_config.json` (Antigravity), `.claude/skills/make-reel/SKILL.md`, and `.agents/skills/make-reel/SKILL.md` encoding Scenario A.

| # | Tool | Key Inputs | Outputs | Key Errors / Rules |
|---|---|---|---|---|
| 1 | `studio_status` | `{}` | running state, version, active project, agents, allowed folders count, free disk, active jobs, ffmpeg/renderer readiness | Closed app -> clear message + offer to open |
| 2 | `list_projects` | `{ limit?, format? }` | project summaries inside allowed folders | Empty + hint if no allowed folders |
| 3 | `create_project` | `{ title, format, templateId?, brandKitId?, targetFolder?, scriptPath? }` | created `Project` summary (`rev=0`, `approvedRev=0`) | `FORBIDDEN_PATH` outside allowed roots |
| 4 | `get_project` | `{ projectId, includeDraft? }` | full `Project` + draft metadata (text flagged as data) | `NOT_FOUND` |
| 5 | `list_templates` | `{ format? }` | all 6 v1 template specs, slots, safe areas | Invalid format validation error |
| 6 | `get_brand_kit` | `{ brandKitId?, projectId? }` | active/requested `BrandKit` | `NOT_FOUND` |
| 7 | `import_asset` | `{ projectId, path, kind?, sourceAttribution?, permissionConfirmed? }` | asset record (`sha256`, probe metadata, warnings) | `FORBIDDEN_PATH`, `ASSET_NOT_FOUND`; source untouched |
| 8 | `apply_commands` | `{ projectId, author, expected_rev, dry_run?, batch }` | `{ ok, rev, draftRev, applied[], rejected[], previewDiff, dryRun }` | `STALE_REV` (`currentRev`), `LOCKED_LAYER`; lands as draft only |
| 9 | `set_captions` | `{ projectId, expected_rev, scriptText?, srtPath?, captions?, timingMode? }` | draft captions + warnings (imlo, >2 lines, orphan, apostrophe) | `STALE_REV`, `FORBIDDEN_PATH`, `ASR_DISABLED_SHOW_PRICE` |
| 10 | `render_frames` | `{ projectId, timestamps?, slideIndices?, includeDraft? }` | up to **6** downscaled PNG image blocks + metadata | `> 6` rejected; slow render returns `{ jobId }` |
| 11 | `check_quality` | `{ projectId, includeDraft?, mediaPath? }` | 12-check report + F74 warnings + AI label offer | Long FFmpeg scan returns `{ jobId }` |
| 12 | `request_review` | `{ projectId, summary, highlights?, touchedLayerIds? }` | `{ reviewId, status: "pending", draftRev }` | Empty draft refused; never auto-approves |
| 13 | `get_review` | `{ projectId, reviewId? }` | `{ reviewId, status, acceptedIds[], rejectedIds[], ownerNotes, currentRev, approvedRev }` | `NOT_FOUND` |
| 14 | `export_project` | `{ projectId, outputFolder?, formatOverride?, fileName? }` | `{ jobId, status: "queued" }` immediately | `NOT_APPROVED` unless `approvedRev === rev && pendingDraftCount === 0`; `LOW_DISK`; `FORBIDDEN_PATH` |
| 15 | `get_job` | `{ jobId }` | `{ jobId, kind, status, progress, message, result?, error? }` | `NOT_FOUND` |

### 7.1 M2 `STUB` Boundaries (Replaced in M4a / M4b / M5-core / M3B)
- `packages/core/src/uzbek-captions.ts` (`STUB(M4a)`): Provides canonical apostrophe normalization (`U+02BB`/`U+02BC` + ASCII toggle), `uzbekMatchKey`, minimal `parseSrtCaptions`, and `enforceAsrDisabledGate`. Full script-authoritative alignment, FFmpeg pause alignment (`silencedetect`/RMS), 2–4 word / `<=2` line / orphan-suffix chunking, and Tap Sync (`<=150 ms`) arrive in **M4a**.
- `packages/mcp/src/studio-handler.ts` (`render_frames`, `STUB(M5-core)`): Returns a valid 1x1 `#030304` PNG (`stub: true`) per requested frame until HyperFrames `captureFrameToBuffer` is wired in **M5-core** + **M3B**.
- `packages/mcp/src/studio-handler.ts` (`check_quality`, `STUB(M4a/M5-core)`): Evaluates `dimensions`, `fps`, `duration`, `caption_overlap`, `safe_area` (Reel layer bounds), `attribution_warning`, and `ai_disclosure_warning` genuinely; marks `black_frames`, `frozen_frames`, `spelling_vs_script`, `missing_fonts`, `contrast`, `loudness_lufs`, and `audio_clipping` as `status: "not_evaluated"` (`measured: false`) until **M4a**/**M5-core**.
- `packages/mcp/src/studio-handler.ts` (`set_captions` with `scriptText`, `STUB(M4a)`): Emits `STUB(M4a)` warning for pause-based alignment until **M4a**.
- `packages/mcp/src/studio-handler.ts` (`export_project`, `STUB(M5-core)`): Enforces approval gate, folder allowlist, disk check, and non-overwrite naming (`name-2`), queuing a `Job` (`metadata.stub: true`) without running HyperFrames/FFmpeg export until **M5-core**.
- `packages/core/src/templates-registry.ts`: Metadata-only `V1_TEMPLATES` catalog for `list_templates`; HTML/CSS template builders and golden frames arrive in `packages/templates` (**M4b**).

---

## 8. Clean-Room IP Policy (D16)

- **`KyaniteLabs/kinocut` (`Apache-2.0`)**: Quality-evidence ideas adopted (typed preflight, non-overwrite staged writes, SHA-256 receipts, `measured` vs `not_evaluated`, black-frame interval coverage, human listening gate).
- **`0xsline/OpenChatCut` (`AGPL-3.0-or-later`; adapted skills reported `GPL-3.0-only`)**: Conceptual inspiration only. **Zero code, prompts, or skills copied.**

---

## 9. Edge Cases Summary (`E1`–`E25`)

| ID | Summary & Resolution |
|---|---|
| E1 | Uzbek apostrophe equivalence (`'`, `ʻ`, `ʼ`, `‘`, `’`, `` ` ``); never blindly turn non-`o`/`g` `U+02BC` into `U+02BB`. |
| E2 | Extend `FormatSpecSchema` with `"single_1080x1350"`. |
| E3 | MCP `apply_commands` accepts `expected_rev`/`dry_run`/`batch`; maps to internal `expectedRev`. |
| E4 | Long Uzbek agglutinative words & orphan suffixes: no mid-word break, no standalone suffix; font step-down or `CAPTION_OVERFLOW`. |
| E5 | Missing `script.yaml`/SRT in loose Scenario B -> paste box or Tap Sync; paid ASR stays OFF. |
| E6 | Paid ASR default OFF -> `ASR_DISABLED_SHOW_PRICE` with cost shown first. |
| E7 | `export_project` blocked on `approvedRev < rev` OR `pendingDraftCount > 0`. |
| E8 | Concurrent owner edit wins; conflicting draft marked `overridden_by_owner`. |
| E9 | `fs.realpath()` prefix validation blocks path traversal & symlink escape. |
| E10 | Closed app during MCP call -> immediate actionable message offering to open Studio. |
| E11 | Hard `<= 60 s` MCP timeout; long tasks return `{ jobId }` immediately. |
| E12 | `render_frames` rejects `> 6` images per call. |
| E13 | Prompt/HTML/command injection defense: escape HTML, no `dangerouslySetInnerHTML`, `execFile` array args. |
| E14 | Non-overwrite `name-2` exports; source media SHA-256 unchanged. |
| E15 | Atomic `tmp -> fsync -> rename`; `.history/` pruned to last 50 versions. |
| E16 | `electron-builder` v26 `mac.identity: "-"` required for valid ad-hoc `arm64` codesign. |
| E17 | Single-key shortcuts suppressed inside `<input>`/`<textarea>`/`contenteditable`; `Ctrl` aliases `Cmd` on Linux. |
| E18 | All core WCAG 2.1 pairs Python-verified `>= 4.5:1` (`docs/DESIGN.md`); never use `#f7f7f5` on `#d1fe17` (`1.09:1`). |
| E19 | `"Finderʼda koʻrsatish"` calls `shell.showItemInFolder`, graceful on headless Linux. |
| E20 | Bundle static `@fontsource/schibsted-grotesk@6.0.1` `latin` subset (verified in `.woff2` `cmap`). |
| E21 | Zod v4 `z.iso.datetime()` + explicit `z.record(z.string(), z.unknown())`. |
| E22 | Extended `ProjectSchema`/`CommandSchema` with drafts, audit log, reviews, slides, `apostropheStyle`, `isAvatarVideo`, etc. |
| E23 | `LOW_DISK` check/warning for `~8 GB` free Mac disk; `concurrency = 1`; clean temp frames. |
| E24 | Tech Carousel body slides validated to `3–7` (`cover + 3–7 + summary`). |
| E25 | `"Stop"` button cancels active job/subprocess via `AbortController`, leaving last valid `project.json`. |

---

## 10. Cloud VM vs Target MacBook Air M2 Gap Matrix

| Dimension | Cloud VM (Verified `2026-12-29`) | Owner's MacBook Air M2 (Spec) | Status / Mitigation |
|---|---|---|---|
| OS / Arch | Ubuntu 24.04.5 LTS `x86_64`, `4` vCPU | macOS `15.6.1`, `arm64` M2 | Never ship VM binaries to Mac; build `.dmg` on `macos-15`. |
| RAM / Disk | `15 GiB` RAM, `85 GiB` free | `8 GB` unified RAM, `~8 GB` free (Dec 23) | VM numbers are proxies only; enforce `concurrency = 1`, `lowMemoryMode`, `LOW_DISK`. |
| Node / Package | `node v22.23.5`, `npm 12.2.2`, `pnpm 12.21.0` | Node 22, Homebrew, CLT (no Xcode) | Pin `engines.node >= 22.19`. |
| FFmpeg | `6.1.1-3ubuntu5` (all 8 filters verified) | Homebrew `ffmpeg` lacks `subtitles`/`drawtext` | Captions 100% HTML/CSS; dynamic `-filters` probe at runtime. |
| Fonts / Shaping | FreeType/HarfBuzz; no system `Schibsted Grotesk` | CoreText | Bundled local `@fontsource/schibsted-grotesk@6.0.1` (`latin`). |
| Video Encoding | CPU `libx264` only | Media Engine (`h264_videotoolbox`) / `libx264` | `libx264` baseline for parity; M2 speed pending Mac test. |
| Secrets / A11y | `libsecret-1-0` (no keyring daemon), AT-SPI | macOS Keychain, VoiceOver | Mock Keychain & test ARIA on VM; real Mac checks pending. |
| Packaging | No `hdiutil`/`codesign`/`iconutil` | Native `arm64 .dmg`, Gatekeeper | GitHub Actions `macos-15` builds/signs/verifies `.dmg` -> `release/`. |

---

## 11. Pinned Stack Versions

| Package | Version Pin | License | Role |
|---|---|---|---|
| `@hyperframes/producer` | `0.10.81` | Apache-2.0 (`LICENSE`, D4) | Offline render pipeline & capture sessions |
| `@hyperframes/player` | `0.10.81` | Apache-2.0 (`LICENSE`, D4) | Loopback `<hyperframes-player>` canvas preview |
| `@hyperframes/sdk` | `0.10.81` | Apache-2.0 (`LICENSE`, D4) | Headless composition editing helpers |
| `@modelcontextprotocol/server` | `2.6.0` | Apache-2.0 | MCP v2 stdio server (`registerTool`, `serveStdio`) |
| `zod` | `4.6.7` | MIT | Single schema contract (`zod/v4`, `z.iso.datetime()`) |
| `@fontsource/schibsted-grotesk` | `6.0.1` | OFL-1.1 | Static UI/caption font (`'Schibsted Grotesk'`) |
| `gsap` | `3.15.1` | Standard "no charge" (D9) | Local seekable composition timelines |
| `electron` | `45.8.2` | MIT | Hardened macOS 13+ desktop shell |
| `electron-builder` | `26.18.0` (`v26`: `26.18.1`) | MIT | `arm64 .dmg` packager (`mac.identity: "-"`) |
| `electron-vite` | `6.0.0` | MIT | Main/preload/renderer build |
| `vite` | `8.4.6` | MIT | Bundler & dev server |
| `@vitejs/plugin-react` | `6.4.0` | MIT | React Vite plugin |
| `react` / `react-dom` | `19.3.1` | MIT | UI renderer |
| `typescript` | `6.0.3` | Apache-2.0 | Strict TS + classic compiler API (D11) |
| `@types/node` | `^22` (`22.20.8`) | MIT | Node 22 types (D15; `^24` only for Electron 45 if needed) |
| `vitest` | `5.1.2` | MIT | Unit & contract tests |
| `@playwright/test` | `1.66.1` | Apache-2.0 | E2E UI, screenshot & a11y checks |
| `yaml` | `2.9.1` | ISC | `script.yaml` parsing |
