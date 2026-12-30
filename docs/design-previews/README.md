# Nodircuts Studio — Stage 3A Design Previews

Clickable, offline, zero-build HTML/CSS/JS prototypes verifying the design system (`docs/DESIGN.md`) before M3B builds the Electron + React desktop UI.

All sample projects, captions, and thumbnails are synthetic and explicitly labeled **`"Namuna"`**. No external CDNs, Google Fonts, telemetry, or remote assets are used.

## Files

- `index.html` — Overview hub linking to all 3 screens and state deep-links, plus color tokens and local `Schibsted Grotesk` weight/apostrophe specimen.
- `home.html` — **`Bosh sahifa`**: 4 recent `"Namuna"` project cards (SVG thumbnails), single lime `"Yangi loyiha"` CTA, local drop zone, 6 templates gallery (`3×2` at `1180×740`, `6-col` at `>= 1360px`), and bottom utility switcher covering all 9 states (`default`, `empty`, `loading`, `success`, `warning`, `error`, `missing`, `low-disk`, `disconnected`).
- `editor.html` — **`Muharrir`** with active **Agent Draft**: 44 px topbar (save state, format selector, `"Zona"` guide popover, `"Agent"` toggle, `"Tekshirish"`, `"Eksport"`), left pane (`Qatlamlar` + `Media`), center `9:16` canvas with safe-area & `3:4` crop guides (`Reels UI 120 px`, toggleable `Meta 65 px`, `3:4`, `4:5`, `1:1`), right selected-item inspector with live owner-wins editing, collapsible right `Agent paneli` (connected agent, 1-sentence status, `"Stop"`, per-item `"Qabul qilish"` / `"Rad etish"`, bulk actions), and 4-track timeline (`Video`, `Subtitr`, `Matn`, `Ovoz`).
- `captions.html` — **`Subtitrlar`**: left `9:16` video preview synced with cue selection and playback, right inline-editable cue list, live diagnostics (orphan suffixes, `> 4` words, `> 2` lines, `end <= start`), `−50 ms` / `+50 ms` nudge, `Boʻlish` (split), `Birlashtirish` (merge), apostrophe style toggle (`Tipografik ʻ / ʼ` vs `ASCII '`), and interactive `Tap Sync` (`Space` or button stamp).
- `styles.css` — Single stylesheet strictly implementing `docs/DESIGN.md` tokens, `4 px` grid, radii `8/12/16 px`, `tabular-nums`, `120–200 ms` motion, and `prefers-reduced-motion: reduce`.
- `app.js` — Zero-dependency client-side state & keyboard handler (`Cmd+K` / `Ctrl+K`, `?`, `Space`, arrows, `Cmd+Enter`, `Cmd+E`) with editable-field focus guard.
- `assets/fonts/` — Static `@fontsource/schibsted-grotesk@6.0.1` (`latin` WOFF2, weights `400`–`900`) + `LICENSE` (`SIL OFL-1.1`).
- `assets/thumbs/` — 7 pure flat-vector local SVG thumbnails (`zero` external URLs, `zero` gradients).
- `capture.py` — Reproducible offline Playwright/Chromium screenshot & audit script.

## How to Open & Inspect

1. Open via a local loopback HTTP server so `@font-face` WOFF2 loads cleanly under browser CORS rules:
   ```bash
   python3 -m http.server 8765 --bind 127.0.0.1 --directory docs/design-previews
   ```
   Then visit `http://127.0.0.1:8765/index.html`.
2. Quick state deep-links:
   - `home.html?state=empty` | `loading` | `warning` | `error` | `missing` | `low-disk` | `disconnected`
   - `editor.html?guides=cover` | `agent=hidden` | `state=disconnected`
   - `captions.html?tapsync=1` | `style=ascii`
3. Try keyboard shortcuts: `Cmd/Ctrl+K` (command palette), `?` (all 11 shortcut families), `Space` (play/pause or stamp Tap Sync), `ArrowLeft`/`ArrowRight` (step frame), `Cmd/Ctrl+Enter` (accept agent draft in editor).

## Screenshots

| File | Viewport | Screen / State |
|---|---|---|
| `screenshots/index-1180x740.png` | `1180×740` | Overview hub, tokens, and `Schibsted Grotesk` specimen |
| `screenshots/home-1180x740.png` | `1180×740` | `Bosh sahifa` (minimum window size) |
| `screenshots/home-1440x900.png` | `1440×900` | `Bosh sahifa` (6-column template strip) |
| `screenshots/editor-1180x740.png` | `1180×740` | `Muharrir` with active Agent Draft & safe zones |
| `screenshots/editor-1440x900.png` | `1440×900` | `Muharrir` with active Agent Draft (desktop) |
| `screenshots/captions-1180x740.png` | `1180×740` | `Subtitrlar` (inline edit, diagnostics, nudge/split/merge) |
| `screenshots/captions-1440x900.png` | `1440×900` | `Subtitrlar` (desktop) |
| `screenshots/captions-tapsync-1180x740.png` | `1180×740` | `Subtitrlar` with interactive `Tap Sync` active |

## Reproducible Audit (`python3 docs/design-previews/capture.py`)

Exit code: **`0`** (all checks passed on Chromium headless via Python Playwright with non-loopback requests aborted):

- Console errors: **`0`**
- Page errors: **`0`**
- Blocked external network requests: **`0`**
- Horizontal overflow (`scrollWidth - clientWidth`): **`0 px`** on all 8 captures
- Forbidden CSS (`gradient`, `backdrop-filter`, `box-shadow`, `text-shadow`): **`0`**
- Emojis in rendered text: **`0`**
- `Schibsted Grotesk` local WOFF2 loaded: **Yes** (`400–900` on `index.html`, `400–800` on `editor.html`, `400–700` on `home.html` & `captions.html`)
- Uzbek typographic apostrophes `ʻ` (`U+02BB`) and `ʼ` (`U+02BC`) present on all 8 captures: **Yes**
- Computed WCAG 2.1 contrast `< 4.5:1` violations: **`0`** (checked visible text nodes per capture: `69` on `index`, `73` on `home`, `95` on `editor`, `75` on `captions`, `80` on `captions-tapsync`)
- Interactive smoke tests passed: **`13 / 13`** (`home_empty_state`, `home_low_disk_banner`, `editor_agent_hide`, `editor_agent_show`, `editor_guides_popover`, `editor_owner_wins`, `editor_accept_all`, `captions_split`, `captions_merge`, `captions_ascii_toggle`, `captions_tapsync_stamp`, `palette_open`, `shortcuts_open`)

## Not Yet Verified Here

- Physical macOS VoiceOver screen-reader announcement pass (to be verified on the owner's M2 Mac).
- Live `<hyperframes-player>` loopback video composition playback (covered in Stage 3B / `apps/desktop`).
