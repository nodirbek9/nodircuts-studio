# Cross-Folder & Schema Change Requests — Nodircuts Studio

> Protocol: Never edit another track's owned folder directly (`docs/OWNERS.md`). Add a request here first, record agreement between `agy/*` and `claude/*` (or owner decision), then implement inside the owning branch.

## Request Template

```markdown
### REQ-XXX — <Short title>
- **Date**: YYYY-MM-DD
- **From**: `agy/*` | `claude/*` | `owner`
- **Target Owner / Files**: `<package or path>`
- **Status**: `proposed` | `approved` | `rejected` | `implemented`
- **Reason**: Why this cross-folder or schema change is needed.
- **Proposed Change**: Exact field, enum, API signature, or behavior.
- **Impact / Migration**: Dependent packages or tests affected.
- **Agreement**: Who approved and reference commit/decision.
```

---

## Initial Stage 0 Approved Decisions (`2026-12-29`)

### REQ-001 — Extend `FormatSpecSchema` with `single_1080x1350` (E2)
- **Date**: `2026-12-29`
- **From**: `spec_miner_reqs` / Stage 0 synthesis
- **Target Owner / Files**: `claude/*` (`packages/schema`) -> consumed by `packages/templates` (`agy/*`)
- **Status**: `approved` (ready for M2 implementation)
- **Reason**: Template 6 (Single Picture / Quote) supports both `1080x1080` and `1080x1350`, whereas the initial draft schema only listed `"single_1080x1080"`.
- **Proposed Change**: Include `"single_1080x1350"` alongside `"reel_1080x1920"`, `"cover_1080x1920"`, `"carousel_1080x1350"`, and `"single_1080x1080"` in `FormatSpecSchema`.
- **Agreement**: Approved in Stage 0 `docs/ARCHITECTURE.md` §2 and `PROJECT.md`.

### REQ-002 — Preserve snake_case MCP boundary for `apply_commands` (E3)
- **Date**: `2026-12-29`
- **From**: `spec_miner_reqs` / Stage 0 synthesis
- **Target Owner / Files**: `claude/*` (`packages/schema`, `packages/mcp`, `packages/core`)
- **Status**: `approved` (ready for M2 implementation)
- **Reason**: Specification §8 defines `expected_rev`, `dry_run`, and `batch` (snake_case), while internal `Command` uses `expectedRev` (camelCase).
- **Proposed Change**: Validate `{ projectId, author, expected_rev, dry_run?, batch }` at the MCP boundary and map `expected_rev` -> internal `expectedRev` cleanly.
- **Agreement**: Approved in Stage 0 `docs/ARCHITECTURE.md` §2 & §7.

### REQ-003 — Zod v4 API alignment (`z.iso.datetime()` and explicit `z.record`) (D7, E21)
- **Date**: `2026-12-29`
- **From**: `spec_miner_libs` / `spec_miner_reqs`
- **Target Owner / Files**: `claude/*` (`packages/schema`)
- **Status**: `approved` (ready for M2 implementation)
- **Reason**: In `zod@4.6.7` (`zod/v4`), `z.string().datetime()` is `@deprecated` and `z.record()` requires explicit key + value schemas.
- **Proposed Change**: Use `z.iso.datetime()` for all timestamps and `z.record(z.string(), z.unknown())` for generic JSON maps.
- **Agreement**: Verified against live `zod@4.6.7` tarball; approved in Stage 0.

### REQ-004 — Expand `ProjectSchema`, `BrandKitSchema`, `LayerSchema`, and `CommandSchema` (E22)
- **Date**: `2026-12-29`
- **From**: `spec_miner_reqs` / binding owner decision #3 (`2026-12-29T21:18:51Z`)
- **Target Owner / Files**: `claude/*` (`packages/schema`, `packages/core`) -> consumed by `agy/*` (`apps/desktop`, `packages/templates`)
- **Status**: `approved` (ready for M2 implementation)
- **Reason**: Draft schema lacked fields required for Scenarios A–D, agent draft review, owner-wins preemption, carousels, typographic apostrophe toggle, attribution warnings, and AI avatar disclosures.
- **Proposed Change**: Add `schemaVersion`, `draftCommands[]` (`pending | accepted | rejected | overridden_by_owner`), `auditLog[]`, `reviews[]`, `slides[]`, `BrandKit.apostropheStyle: "typographic" | "ascii"` (default `"typographic"`), `Layer.permissionConfirmed` & `sourceAttribution`, `Project.isAvatarVideo` & `sourceFolder?`, `.refine(l => l.end > l.start)`, and full command union (`layer.*`, `caption.{set,update,split,merge,nudge}`, `track.*`, `slide.*`, `brand.{apply,update}`, `template.apply`, `project.update`).
- **Agreement**: Approved in Stage 0 `docs/ARCHITECTURE.md` §2 and `PROJECT.md`.

### REQ-005 — HyperFrames `0.10.81` offline loopback & capture architecture (D1, D2, D3, D5, D12)
- **Date**: `2026-12-29`
- **From**: `spec_miner_libs`
- **Target Owner / Files**: `claude/*` (`packages/render`) and `agy/*` (`apps/desktop`, `packages/templates`)
- **Status**: `approved` (apply in M1, M4b, M5-core, M3B)
- **Reason**: `<hyperframes-player>` falls back to `cdn.jsdelivr.net` for `app://`/`file://` URLs; `injectDeterministicFontFaces` fetches Google Fonts unless all families have local `@font-face`; unscoped `hyperframes` CLI has telemetry; `executeRenderJob` has no `"png"` format; `puppeteer` postinstall downloads Chrome unless skipped; `8192 MiB` auto-enables `lowMemoryMode`; double `close()` throws.
- **Proposed Change**: Serve compositions + `hyperframe.runtime.iife.js` (904 KB) over `http://127.0.0.1:<port>/` with `runtime-src` set; local `@font-face` only; block outbound hosts in Electron `webRequest`; never invoke unscoped CLI; use `captureFrameToBuffer` for stills/covers/slides/frames; pass FPS via `RenderConfigInput.fps`; set `PUPPETEER_SKIP_DOWNLOAD=true` and `HYPERFRAMES_BROWSER_PATH`; wrap `closeFileServerSafely()`.
- **Agreement**: Verified against live `@hyperframes/*@0.10.81` tarballs; approved in Stage 0.

### REQ-006 — MCP SDK v2 migration & stdio PNG buffer sizing (D6)
- **Date**: `2026-12-29`
- **From**: `spec_miner_libs`
- **Target Owner / Files**: `claude/*` (`packages/mcp`)
- **Status**: `approved` (ready for M2 implementation)
- **Reason**: `@modelcontextprotocol/server@2.6.0` (Apache-2.0) removes `server.tool()`, deprecates raw-shape schemas, and defaults `StdioServerTransport` `maxBufferSize` to 10 MB.
- **Proposed Change**: Use `server.registerTool(name, { description, inputSchema: z.object(...) }, cb)`, `serveStdio` (`legacy: 'serve'`), `maxBufferSize: 32 * 1024 * 1024`, and downscaled preview PNGs in `render_frames` so 6 images stay safely under 10 MB for external clients.
- **Agreement**: Verified against live `@modelcontextprotocol/server@2.6.0` tarball; approved in Stage 0.

### REQ-007 — Standardize on static `@fontsource/schibsted-grotesk@6.0.1` `latin` subset (D8)
- **Date**: `2026-12-29`
- **From**: `spec_miner_libs`
- **Target Owner / Files**: `agy/*` (`apps/desktop`, `packages/templates`) & `claude/*` (`packages/render`)
- **Status**: `approved` (apply in M1, M3A, M4b, M3B)
- **Reason**: Variable package registers `'Schibsted Grotesk Variable'` whereas static registers `'Schibsted Grotesk'`; `latin` subset holds all 5 apostrophes (`latin-ext` holds `U+02BC` only).
- **Proposed Change**: Pin static `@fontsource/schibsted-grotesk@6.0.1` (`OFL-1.1`), import `latin` subset (weights `400`–`900`), and `await document.fonts.ready` before screenshots/captures.
- **Agreement**: Verified via direct WOFF2 `cmap` decompression; approved in Stage 0.

### REQ-008 — Electron 45 breaking-change alignment & async `safeStorage` (D10)
- **Date**: `2026-12-29`
- **From**: `spec_miner_libs`
- **Target Owner / Files**: `agy/*` (`apps/desktop/src/{main,preload}/`)
- **Status**: `approved` (apply in M3B)
- **Reason**: `electron@45.8.2` requires macOS 13+, deprecates sync `safeStorage` methods (removed in v46), drops `Buffer`/`events`/`timers`/`url` from sandboxed preloads, and uses async W3C `clipboard`.
- **Proposed Change**: Use async `safeStorage` APIs exclusively; keep sandboxed preloads free of removed Node globals; use async W3C clipboard API; maintain `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- **Agreement**: Verified against Electron 45 official breaking changes; approved in Stage 0.
