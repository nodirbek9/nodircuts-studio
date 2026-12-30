# Stage 1 Risk Spike Report — HyperFrames 10s Uzbek Render Parity

**Date:** `2026-12-30`  
**Branch:** `claude/stage-1-spike`  
**Verdict:** **GO** (proceed to Stage 2 / Stage 4 / Stage 5 with the HyperFrames local loopback architecture)

## 1. Executive Summary

We verified that `@hyperframes/producer@0.10.81` + `@hyperframes/player@0.10.81` + `@hyperframes/core@0.10.81` render a `1080x1920`, `30 fps`, `10.0 s` vertical H.264/AAC MP4 with HTML/CSS Uzbek (Latin) captions using bundled `@fontsource/schibsted-grotesk@6.0.1` **100% locally with zero outbound network requests** and no HeyGen account.

- **Wall-clock render time (`10 s`, `high`, `workers=1`, `PRODUCER_LOW_MEMORY_MODE=true`):** `35.06 s` (`3.51x` real-time; naive linear extrapolation for a `30 s` Reel is `~105 s`, well under the `240 s` / 4-minute Stage 5 target — must still be re-measured on the M2 MacBook Air).
- **Peak combined process-tree RSS (Node + Chromium + FFmpeg):** `1554.9 MiB` (`peakMainRssMb=298.4 MiB`, `peakChildrenRssMb=1292.6 MiB`, `maxSingleVmHwmMb=698.9 MiB`, `peakProcessCount=11`).
- **Output file:** `2,538,040` bytes (`2.42 MiB`), SHA-256 `b6fdc971b61cc31f580f362f6954b4d05873d8d731e52fa3130e63146a1f6acb`.
- **Preview vs. Export parity (5 timestamps):** `SSIM 0.974055–0.978822`, `PSNR 34.74–35.11 dB`, `MAE 1.70–1.75` across `1080x1920` frames; **exact frame/timecode sync** and **crisp `U+02BB` (`ʻ`) / `U+02BC` (`ʼ`) glyph rendering** at all 5 points.
- **Offline / zero-telemetry:** `0` blocked outbound requests during render and `0` blocked outbound requests during Playwright preview.

---

## 2. Environment & Pinned Versions

| Item | Value |
|---|---|
| Host OS / Arch | Ubuntu 24.04.5 LTS (`linux/x64`) |
| CPU / RAM | `4` vCPU, `15.63 GiB` RAM (simulating 8 GB Mac via `PRODUCER_LOW_MEMORY_MODE=true`) |
| Node / pnpm | `v22.23.5` / `12.21.0` |
| System FFmpeg / ffprobe | `/usr/bin/ffmpeg` & `/usr/bin/ffprobe` (`6.1.1-3ubuntu5`) |
| Producer browser | `/opt/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell` |
| Preview browser | `/opt/ms-playwright/chromium-1255/chrome-linux64/chrome` |
| `@hyperframes/core` | `0.10.81` |
| `@hyperframes/player` | `0.10.81` |
| `@hyperframes/producer` | `0.10.81` |
| `@fontsource/schibsted-grotesk` | `6.0.1` (`OFL-1.1`, `latin` subset) |
| `playwright-core` | `1.65.2` |
| `typescript` / `vitest` | `6.0.3` / `5.1.2` |

Env guards set on every run: `HYPERFRAMES_NO_TELEMETRY=1`, `DO_NOT_TRACK=1`, `PUPPETEER_SKIP_DOWNLOAD=true`, `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, `PRODUCER_LOW_MEMORY_MODE=true`.

---

## 3. Render & Media Verification (`stage1-uzbek.mp4`)

| Metric | Measured Value |
|---|---|
| Resolution / Frame rate | `1080x1920`, `30/1 fps` (`avg_frame_rate: 30/1`) |
| Duration / Frame count | `10.000 s` / `300` video frames |
| Video codec / profile / pix_fmt | `h264` (`High`), `yuv420p` |
| Audio codec / rate / channels | `aac`, `48000 Hz`, `2` channels (`stereo`), `10.000 s` |
| Bitrate / Size | `2,030,432 bps` / `2,538,040` bytes (`2.42 MiB`) |
| Loudness (`ebur128=peak=true`) | Integrated `-13.9 LUFS`, `LRA 1.0 LU`, True peak `-10.8 dBFS` |
| Render wall-clock time | `35,055.2 ms` (`35.06 s`) |
| Capture strategy | Streaming encode, `workers=1`, `captureMode=screenshot` |
| Audio processing time | `1,870 ms` (concurrent with frame capture) |
| Final assemble time | `190 ms` |
| Peak main RSS (Node) | `298.4 MiB` |
| Peak children RSS (Chromium + FFmpeg) | `1,292.6 MiB` |
| Peak combined process-tree RSS | `1,554.9 MiB` |
| Max single process `VmHWM` | `698.9 MiB` |
| Peak process count | `11` |
| Memory samples collected | `350` (at `100 ms` interval) |

Note on `closeFileServerSafely()` wrapper: calling our safe wrapper twice on a `createFileServer()` handle returned `first=true`, `second=true`, `threw=false` (no uncaught `ERR_SERVER_NOT_RUNNING`). We still keep the safe wrapper in `spikes/stage1-render/src/helpers.ts` (and `packages/render`) so cleanup paths can never mask a primary render error.

---

## 4. Preview vs. Export Parity (5 Timestamps)

All 5 frames compare a live `<hyperframes-player>` screenshot (served over `http://127.0.0.1:<port>/` with `runtime-src` pointing at local `/player/hyperframe.runtime.iife.js`) against the exact corresponding frame extracted from `stage1-uzbek.mp4` via `ffmpeg -vf select=eq(n\,$N)`.

| Timestamp | Frame | Uzbek Caption (HTML/CSS) | SSIM | PSNR (dB) | RGB24 MAE | Max Diff | Comparison PNG |
|---|---:|---|---:|---:|---:|---:|---|
| `0.5s` | `15` | `Namuna: yangi oʻzgarish` | `0.975879` | `35.052` | `1.6971` | `230` | [`parity-0p5s-f015.png`](parity/parity-0p5s-f015.png) |
| `2.5s` | `75` | `Yangi gʻoya va qoʻllanma` | `0.975754` | `35.022` | `1.7184` | `230` | [`parity-2p5s-f075.png`](parity/parity-2p5s-f075.png) |
| `5.0s` | `150` | `Muhim maʼlumot tekshirildi` | `0.974317` | `34.741` | `1.7445` | `230` | [`parity-5p0s-f150.png`](parity/parity-5p0s-f150.png) |
| `7.5s` | `225` | `Qisqa eʼlon tayyor` | `0.978822` | `35.111` | `1.7078` | `230` | [`parity-7p5s-f225.png`](parity/parity-7p5s-f225.png) |
| `9.5s` | `285` | `Fayl Finderʼda koʻrsatiladi` | `0.974055` | `34.819` | `1.7535` | `229` | [`parity-9p5s-f285.png`](parity/parity-9p5s-f285.png) |

Visual inspection of all 5 side-by-side PNGs confirmed:
- Exact frame/timecode alignment (`00:00:00.500`, `00:00:02.500`, `00:00:05.000`, `00:00:07.500`, `00:00:09.500`), matching bottom progress bar, moving lime indicator, and `testsrc2` pattern.
- All 3 used font weights (`Schibsted Grotesk` `600`, `700`, `800` normal) loaded locally inside the player iframe (`0` player errors).
- Both canonical Uzbek apostrophes render identically in preview and export: `ʻ` (`U+02BB`) in `oʻzgarish`, `gʻoya`, `qoʻllanma`, `koʻrsatiladi`, and `ʼ` (`U+02BC`) in `maʼlumot`, `eʼlon`, `Finderʼda`.
- **Why `maxDiff` is `229–230` while `MAE` is `~1.72`:** the synthetic `testsrc2` fixture has 1-pixel sharp saturated primary-color bar boundaries and a tiny checkerboard. Lossy H.264 + `yuv420p` 4:2:0 chroma subsampling introduces ringing/rounding right on those 1-pixel edges when compared against the lossless RGB PNG from Chromium preview. On normal talking-head footage and caption cards the difference is visually indistinguishable.

Raw machine-readable data is committed in [`docs/spikes/parity/metrics.json`](parity/metrics.json).

---

## 5. Offline Security & Font Verification

- **Loopback deny-proxy & resolver guard:** During render, `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY` pointed to a local HTTP `403` deny-proxy while `NO_PROXY=127.0.0.1,localhost,[::1]`, and Chromium launched with `--host-resolver-rules='MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost, EXCLUDE [::1]'`. Recorded outbound requests: **`0`**.
- **Playwright preview route guard:** All non-loopback requests were aborted and logged via `page.route("**/*", ...)`. Recorded outbound requests: **`0`** (`12` loopback requests served locally).
- **Font verification (`pnpm run check:fonts`):** **PASS** for `@fontsource/schibsted-grotesk@6.0.1` (`OFL-1.1`, `55` CSS files scanned, `0` external/CDN URLs, all `12` `latin` `.woff2` files `400..900` normal + italic verified via WOFF2 Brotli decompression + OpenType `cmap` format 4 to contain `U+0027`, `U+02BB`, `U+02BC`, `U+2018`, `U+2019`, `o`, `g`, `O`, `G`).
- **Captions method:** Strictly HTML/CSS rendered inside HyperFrames/Chromium. FFmpeg `subtitles`/`drawtext` are never used for captions.

---

## 6. License Audit Notes

- `@hyperframes/*@0.10.81`: Apache-2.0 (`LICENSE` files included). Note that scoped `@hyperframes/*` `package.json` manifests omit the `"license"` field, so automated license scanners should check the shipped `LICENSE` file.
- `@fontsource/schibsted-grotesk@6.0.1`: `OFL-1.1` (SIL Open Font License 1.1, `LICENSE` verified by `scripts/check-fonts.mjs`).
- `gsap` is not added as a direct dependency in Stage 1 (note `@hyperframes/producer` vendors `gsap` internally; its proprietary "Standard 'no charge' license" remains documented in `docs/OWNERS.md` and `docs/ARCHITECTURE.md`).
- Synthetic fixtures in `tests/fixtures/` are 100% project-owned `"Namuna"` test media.

---

## 7. VM vs. 8 GB M2 MacBook Air Caveats (Not Yet Verified)

1. **Hardware architecture & RAM:** Measured on `linux/x64` (`4` vCPU, `15.63 GiB` RAM) with `PRODUCER_LOW_MEMORY_MODE=true`. Actual render time, VideoToolbox/thermal throttling, and swap pressure on an `8 GB` Apple Silicon M2 MacBook Air running macOS `15.6.1` are **not yet measured**.
2. **Real talking-head footage & complex animations:** This spike used synthetic `namuna-10s.mp4` (`1080x1920`, H.264/AAC) and 5 static caption cards. Real `4K` / high-bitrate phone footage and animated GSAP transitions may increase decode/render time and RAM.
3. **macOS disk footprint:** On Dec 23 the owner's Mac had ~8 GB free disk. Headless Chromium + `node_modules` + temp frame buffers must be kept lean; Stage 5 must document disk requirements and keep `streamingEncode` enabled (`workers=1`).
4. **Electron `<webview>` / renderer integration:** Here preview ran in standalone Playwright Chromium. Stage 3B must verify the same loopback URL + CSP + `webRequest` blocker inside Electron `45.8.2` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
5. **macOS packaging / Gatekeeper:** Not tested in Stage 1 (covered in Stage 5 via GitHub Actions `macos-15`).

---

## 8. Reproduction Commands

```bash
pnpm run check:fonts
pnpm run typecheck
pnpm run spike:stage1
```
