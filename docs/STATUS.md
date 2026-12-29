# Status — Nodircuts Studio

> Shared session memory. Newest entry first. Strictly under 80 lines.

## 2026-12-29 — Stage 0 (M0) Complete
- **State**: `DONE` (pushed to `nodirbek9/nodircuts-studio` `main`, tag `stage-0-docs`).
- **Done**:
  - Installed system `ffmpeg 6.1.1-3ubuntu5` (`ffprobe 6.1.1-3ubuntu5`) on Ubuntu 24.04 VM (7 new packages, 0 upgrades; `playwright install --with-deps` skipped because Chromium `159.0.8154.6` & `t64` libs already pass `ldd`).
  - Verified all 8 filters present on VM `ffmpeg`: `subtitles`, `drawtext`, `silencedetect`, `ebur128`, `loudnorm`, `blackdetect`, `freezedetect`, `astats`. (Captions remain 100% HTML/CSS for owner Mac parity.)
  - Initialized `/home/antigravity/nodircuts-studio` (`main`, `origin = https://github.com/nodirbek9/nodircuts-studio.git`). `nodirbek9/nodircuts` untouched.
  - Authored all 9 Stage 0 docs only (zero source code, zero `package.json`, zero emojis, canonical Uzbek `U+02BB`/`U+02BC` verified, Python-verified WCAG contrast ratios in `docs/DESIGN.md`): `AGENTS.md`, `CLAUDE.md` (`@AGENTS.md`), `docs/PRODUCT.md`, `docs/PLAN.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/OWNERS.md`, `docs/STATUS.md`, `docs/REQUESTS.md`.
- **Binding owner decisions recorded (`2026-12-29T21:18:51Z`)**:
  1. GitHub repo `nodirbek9/nodircuts-studio` active; commit/push every stage; Stage 5 builds & downloads `arm64 .dmg` from `macos-15` CI into `release/`. Never touch `nodirbek9/nodircuts`.
  2. Full 100% end-to-end build across both `agy/*` and `claude/*` tracks.
  3. Canonical Uzbek typographic apostrophes (`ʻ` `U+02BB`, `ʼ` `U+02BC`) default across captions/UI/UZ docs; ASCII `'` toggle kept in BrandKit.
  4. `sudo apt-get` authorized on Ubuntu 24.04 cloud VM (`ffmpeg` installed).
  5. Autonomous overnight run M0 -> M5 with stage evidence pushed continuously.
- **Unverified / VM vs Mac gaps**:
  - Physical MacBook Air M2 (`8 GB RAM`, `macOS 15.6.1`, Dec 23 `~8 GB` free disk, Homebrew `ffmpeg` filters, Keychain, VoiceOver, Gatekeeper) is unreachable from the cloud VM.
  - Actual Electron 45 launch under `Xvfb :99`, HyperFrames 10s render parity, and `macos-15` `.dmg` signing not yet executed.
  - Direct Meta Ads Guide page and full `gsap.com/standard-license` text were blocked by sandbox DNS during Step 0 survey; re-verify before commercial distribution.
- **Failed**: None.
- **Next (parallel)**:
  - **M1 (`claude/stage-1-spike`)**: Monorepo scaffold, `"Namuna"` fixtures, `scripts/check-fonts.mjs`, HyperFrames 10s Uzbek render parity spike (5 timestamps, time/RAM, go/no-go).
  - **M3A (`agy/stage-3a-previews`)**: 3 clickable pre-UI HTML prototypes + screenshots (`Bosh sahifa`, `Muharrir` w/ draft, `Subtitrlar`) at `1180x740` and `1440x900`.
