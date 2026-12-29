# Design System & UI Specification — Nodircuts Studio (v1)

> Written in English; **all quoted UI copy is Uzbek (Latin)** using canonical typographic apostrophes `ʻ` (`U+02BB`) and `ʼ` (`U+02BC`). Zero emojis. Feel: calm, exact, modern professional tool where a new user completes their first Reel without reading help.

---

## 1. Color Tokens & Verified WCAG 2.1 Contrast Ratios

All foreground/background pairings below were independently computed via Python (sRGB relative luminance per WCAG 2.1). Minimum required ratio: **`>= 4.5:1`** for normal text and controls.

| Token | Hex | Relative Luminance | Role |
|---|---|---|---|
| `--bg` | `#030304` | `0.000932` | App window & canvas surround |
| `--card` | `#151517` | `0.007576` | Panels, inspector, rows, modals |
| `--line` | `#2b2b2e` | `0.024386` | `1 px` hairlines, dividers, subtle control wells |
| `--text` | `#f7f7f5` | `0.928883` | Primary UI text & headings |
| `--quiet` | `#a6a6a2` | `0.379881` | Secondary labels, hints, timecodes |
| `--accent` | `#d1fe17` | `0.845008` | **Lime — strictly for primary action, selection, and agent outline** |
| `--error` | `#ff8f82` | `0.425166` | Errors, destructive confirmations, failing quality checks |

### Verified Contrast Matrix (Python-Computed)

| Foreground | Background | Ratio | WCAG AA (`4.5:1`) | WCAG AAA (`7.0:1`) | Notes |
|---|---|---|---|---|---|
| `#f7f7f5` (`--text`) | `#030304` (`--bg`) | **`19.22:1`** | Pass | Pass | Primary text on canvas shell |
| `#f7f7f5` (`--text`) | `#151517` (`--card`) | **`17.00:1`** | Pass | Pass | Primary text on cards/panels |
| `#f7f7f5` (`--text`) | `#2b2b2e` (`--line`) | **`13.16:1`** | Pass | Pass | Primary text on raised pills/wells |
| `#a6a6a2` (`--quiet`) | `#030304` (`--bg`) | **`8.44:1`** | Pass | Pass | Quiet labels on shell |
| `#a6a6a2` (`--quiet`) | `#151517` (`--card`) | **`7.47:1`** | Pass | Pass | Quiet labels on panels |
| `#a6a6a2` (`--quiet`) | `#2b2b2e` (`--line`) | **`5.78:1`** | Pass | Fail | Still well above AA `4.5:1` |
| `#030304` (`--bg`) | `#d1fe17` (`--accent`) | **`17.57:1`** | Pass | Pass | **Required dark text on lime CTA** |
| `#151517` (`--card`) | `#d1fe17` (`--accent`) | **`15.54:1`** | Pass | Pass | Allowed dark text on lime |
| `#d1fe17` (`--accent`) | `#030304` (`--bg`) | **`17.57:1`** | Pass | Pass | Focus ring / active lime border on shell |
| `#d1fe17` (`--accent`) | `#151517` (`--card`) | **`15.54:1`** | Pass | Pass | Agent outline / active selection |
| `#d1fe17` (`--accent`) | `#2b2b2e` (`--line`) | **`12.03:1`** | Pass | Pass | Lime icon/text on active well |
| `#ff8f82` (`--error`) | `#030304` (`--bg`) | **`9.33:1`** | Pass | Pass | Error text on shell |
| `#ff8f82` (`--error`) | `#151517` (`--card`) | **`8.25:1`** | Pass | Pass | Error text on cards |
| `#ff8f82` (`--error`) | `#2b2b2e` (`--line`) | **`6.39:1`** | Pass | Fail | Error badge text on raised well |
| `#030304` (`--bg`) | `#ff8f82` (`--error`) | **`9.33:1`** | Pass | Pass | Dark text on error button |
| `#f7f7f5` (`--text`) | `#d1fe17` (`--accent`) | **`1.09:1`** | **FAIL (FORBIDDEN)** | Fail | Never place light text on lime |

Structural note: `--line` (`#2b2b2e`) is used solely for non-text decorative borders (`1.46:1` on `#030304`, `1.29:1` on `#151517`). Interactive focus indicators always use `--accent` (`#d1fe17`, `15.54:1`–`17.57:1`) or high-contrast `--text` rings.

---

## 2. Typography, Grid, Motion & Visual Discipline

- **Font**: Static **`@fontsource/schibsted-grotesk@6.0.1`** (`OFL-1.1`), CSS `font-family: 'Schibsted Grotesk', system-ui, sans-serif`. Import the **`latin`** subset (`400`–`900` normal + italic) because all 5 Uzbek apostrophe codepoints (`U+0027`, `U+02BB`, `U+02BC`, `U+2018`, `U+2019`) live in `latin` (`latin-ext` carries `U+02BC` only). Do NOT mix `@fontsource-variable/schibsted-grotesk` (`'Schibsted Grotesk Variable'`). Await `document.fonts.ready` before screenshots or frame capture.
- **Weights & numerals**: `400` body, `500` controls/labels, `600` section headings, `700` titles/CTAs, `800–900` template headlines. Enforce **`font-variant-numeric: tabular-nums`** on all timecodes, durations, percentages, frame indices, disk metrics, and `-14 LUFS` readouts.
- **Grid & radii**: **`4 px` spacing grid** (`4, 8, 12, 16, 20, 24, 32 px`). Border radii strictly **`8 px`** (inputs, buttons, chips), **`12 px`** (cards, inspector boxes, popovers), **`16 px`** (modals, canvas shell/drop zone).
- **Motion**: **`120–200 ms`** crisp ease-out transitions. Under **`prefers-reduced-motion: reduce`**, all motion drops to **`0 ms`**.
- **Strict lime discipline**: `#d1fe17` is reserved exclusively for: (1) the single primary CTA per view (e.g., `"Yangi loyiha"`), (2) active selection state, and (3) agent presence / thin outline on agent-touched layers. Always pair filled lime surfaces with dark `#030304` or `#151517` text.
- **Forbidden effects**: **NO gradients**, **NO glow/box-shadow neon**, **NO glassmorphism (`backdrop-filter`)**, **NO emojis**, **NO decorative/marketing cards**. Use flat surfaces separated cleanly by `1 px solid #2b2b2e`.

---

## 3. Accessibility & Window Floor

- Contrast `>= 4.5:1` audited on every rendered state including disabled hints, placeholders, and badges (M3A/M3B).
- Visible keyboard focus ring (`2 px solid #d1fe17`, `2 px` offset) on every focusable control (`:focus-visible`).
- VoiceOver / ARIA labels (`aria-label`, `role`, `aria-live="polite"` for agent status/autosave, `aria-modal="true"` with focus trap on `Cmd+K` and `?` dialogs). Real macOS VoiceOver check is noted as pending until verified on physical M2 Mac.
- **Minimum window size**: **`1180x740`** (zero clipping or overlapping toolbars/panels). Test screenshots at both `1180x740` and `1440x900`.

---

## 4. Instagram Safe Zones & Crop Guides (D14)

All guide overlays render **exclusively inside the Studio preview canvas** and are forced **`showGuides = false` on every export**.

| Format / Guide | Dimensions / Rect (`1080x1920` basis) | Default | Purpose |
|---|---|---|---|
| **Cover `3:4` profile grid** | `1080x1440`, `y = 240..1680` | ON for Cover | Center crop matching Instagram profile grid (Jan 2025+) |
| **Feed `4:5` crop guide** | `1080x1350`, `y = 285..1635` | Toggleable | Verify cover/Reel framing in Instagram feed |
| **Legacy `1:1` crop guide** | `1080x1080`, `y = 420..1500` | Toggleable | Optional legacy square thumbnail check |
| **Reels UI safe zone** | Top `270 px` (14%), bottom `672 px` (35%), left `65 px` (6%), right **`120 px`** | ON for Reel | Clears IG top bar, caption/audio bottom bar, and right icon column + counters |
| **Reels Meta baseline toggle** | Right margin configurable to **`65 px`** (6%) | Setting | Matches Meta Ads Guide `950x979 px` core safe zone |

---

## 5. Caption Rules & Special UI Conventions

- **Uzbek caption rules**: 2–4 words per caption, max 2 lines, inside active safe zone, zero mid-word breaks, zero orphan suffixes (`-da`, `-ga`, `-ning`, `-lar`, `-dan`, `-ni`, etc.). Default output uses canonical `ʻ` (`U+02BB`) and `ʼ` (`U+02BC`); BrandKit toggle allows ASCII `'`.
- **Owner-wins live editing**: While an agent works on a project, every layer it touches gets a **thin `#d1fe17` outline** (`1.5 px`) and a concise attribution tag (e.g., `"Claude Code"` / `"Antigravity"`). The owner can select and edit any layer at any time; the owner's edit commits immediately and marks conflicting agent draft entries as overridden.
- **`"Namuna"` honesty label**: All synthetic/demo projects, sample scripts, and template previews display a crisp `"Namuna"` badge. Never invent clients, metrics, or reviews.
- **AI disclosure offer**: Projects flagged `isAvatarVideo: true` show a calm non-blocking offer in `Tekshiruv va eksport` to insert an AI disclosure caption/label.
- **OS folder reveal**: Exact button copy **`"Finderʼda koʻrsatish"`** (uses `shell.showItemInFolder`, gracefully handles headless Linux).
- **Before/After comparison**: Interactive split-slider or side-by-side toggle available in **both** `Brend` (Scenario D global restyle across open projects) and `Tekshiruv va eksport` (approved version vs agent draft).
- **Export Queue**: Inside `Tekshiruv va eksport`, lists `queued / running / done / failed / cancelled` jobs (`concurrency = 1`), `tabular-nums` percentage/ETA, cancel action, non-overwrite output filename (`name-2`), and `"Finderʼda koʻrsatish"`.
- **Command Palette (`Cmd+K`)**: Instant keyboard search for actions, projects, templates, screens, caption commands, and agent controls in Uzbek Latin.
- **Shortcut Help (`?`)**: Focus-trapped modal listing all 11 shortcut families in Uzbek Latin, closed with `Esc`.

---

## 6. Complete 7 Screens × 9 States Matrix (63 Explicit Cells)

Screens:
1. **`Bosh sahifa`** — recent projects (real thumbnails), single lime `"Yangi loyiha"` CTA, drop zone, 6 templates gallery.
2. **`Muharrir`** — center `<hyperframes-player>` canvas w/ safe zones; left layers & media; right selected-item inspector only; bottom timeline (`video`, `captions`, `text`, `sound`); thin top bar (save state, format, `"Tekshirish"`, `"Eksport"`).
3. **`Agent paneli`** — collapsible right panel: connected agent, one plain-sentence current action, change list w/ `"Qabul qilish"` / `"Rad etish"` (per-item & bulk), `"Stop"`.
4. **`Subtitrlar`** — text list beside video preview, inline edit, split, merge, `-50 ms` / `+50 ms` nudge, Tap Sync (`Space`).
5. **`Brend`** — colors, `'Schibsted Grotesk'`, logo, caption style (`apostropheStyle`), voice & forbidden list, live example, Scenario D before/after.
6. **`Tekshiruv va eksport`** — before/after, 12-item quality checklist, export queue w/ progress, `"Finderʼda koʻrsatish"`.
7. **`Sozlamalar`** — allowed folders, agent connections w/ `"Tekshirish"` button, storage used & Trash clean-up, network-off default & paid ASR toggle (OFF, shows price first), Keychain keys (`safeStorage`).

| State | `Bosh sahifa` | `Muharrir` | `Agent paneli` | `Subtitrlar` | `Brend` | `Tekshiruv va eksport` | `Sozlamalar` |
|---|---|---|---|---|---|---|---|
| **`empty`** | Drop zone, 6 templates, `"Hali loyiha yoʻq — birinchi Reelʼni boshlang"` + `"Yangi loyiha"` | Blank canvas hint `"Qatlam qoʻshish uchun media tashlang"` + clean inspector | `"Hozircha agent taklifi yoʻq"` | `"Subtitr yoʻq — ssenariy joylang yoki Tap Syncʼni boshlang"` | Default brand preset w/ `"Logo qoʻshing"` slot | `"Tekshiruv hali ishga tushirilmagan"` + `"Tekshirish"` | `"Ruxsat etilgan papka yoʻq"` + `"Papka qoʻshish"` |
| **`loading`** | Skeleton thumbnail rectangles (`#151517`, no shimmer gradient) | Flat canvas placeholder `"Loyiha ochilmoqda…"` + disabled transport | `"Agent holati yuklanmoqda…"` | `"Subtitrlar va pauzalar tahlil qilinmoqda…"` | `"Brend sozlamalari yuklanmoqda…"` | `"Sifat tekshiruvi ishlamoqda…"` + `tabular-nums` counter | `"Ulanish va xotira hajmi tekshirilmoqda…"` |
| **`working agent`** | Active project card shows thin `#d1fe17` outline + `"Agent ishlamoqda"` | Agent-touched layers get thin `#d1fe17` outline; owner can still edit & wins | Connected agent name + 1 plain sentence + `"Stop"` button | Subtle lime badge on draft cues; inline owner edits override | `"Agent uslubni qoʻllamoqda — oʻzingiz tahrirlashingiz mumkin"` | Live `"Qoralama tekshirilmoqda"` row; export waits for approval | `"Claude Code / Antigravity faol"` + live socket badge |
| **`success`** | `"Loyiha tayyor"` quiet badge on card + thumbnail updated | Top bar `"Saqlandi"` (tabular timestamp) | `"Barcha oʻzgarishlar qabul qilindi"` | `"20 ta subtitr moslandi — xato <= 150 ms"` (or measured value) | `"Brend uslubi barcha ochiq loyihalarga tatbiq etildi"` | `"Eksport tayyor"` + output path + `"Finderʼda koʻrsatish"` | `"Ulanish faol"` after `"Tekshirish"` |
| **`warning`** | Badge `"Manba koʻrsatilmagan"` or `"Namuna"` on flagged card | Safe-area/crop overflow dashed outline + caption warning pill | `"1 ta oʻzgarish sizning tahriringiz bilan bekor boʻldi"` | Orphan suffix / `> 2` qator / imlo farqi inline pill | Contrast `< 4.5:1` or missing fallback font notice | `"Manba ruxsati kiritilmagan"` / AI disclosure offer | `"Pulli ASR oʻchiq — yoqishdan oldin narx koʻrsatiladi"` |
| **`error` (+ next step)** | `"Fayl ochilmadi — formatni tekshiring va qayta tanlang"` | `"Qatlamni saqlab boʻlmadi — loyihani qayta yuklang"` | `"Eskirgan rev rad etildi — agent qayta oʻqishi kerak"` | `"Notoʻgʻri vaqt: tugash boshlanishdan katta boʻlsin"` | `"Notoʻgʻri rang kodi — #RRGGBB formatida kiriting"` | `"Eksport bloklandi: avval qoralamani qabul qiling"` + `"Qabul qilish"` | `"Papka ruxsat etilmagan — Sozlamalarʼdan qoʻshing"` |
| **`missing file`** | Grayed thumbnail `"Fayl topilmadi"` + `"Qayta bogʻlash"` | Missing media placeholder frame + `"Faylni qayta bogʻlash"` | `"Agent manba faylini topa olmadi — papkani tekshiring"` | `"Video/SRT topilmadi — qayta bogʻlang yoki matn kiriting"` | `"Logo fayli topilmadi — yangi logo tanlang"` | `"Tekshiruv toʻxtadi: manba video yoʻq"` + `"Qayta bogʻlash"` | `"Eski papka oʻchirilgan — roʻyxatdan olib tashlang"` |
| **`low disk`** | Top flat banner `"Diskda joy kam"` + `"Tozalash"` link | `"Eksport uchun joy yetarli emas"` warning strip before render | `"Agent eksport boshlay olmaydi — joy boʻshating"` | Pause-cache warning `"Vaqtinchalik kesh uchun joy kam"` | `"Oldin/keyin keshi cheklandi — diskni tozalang"` | Export disabled: `"LOW_DISK — Sozlamalarʼda joy boʻshating"` | Red `#ff8f82` usage bar + `"Keshni savatga koʻchirish"` (confirm) |
| **`agent disconnected`** | Quiet chip `"Agent uzilgan"` (app fully usable manually) | Editing continues uninterrupted; agent badge dimmed | `"Agent ulanmagan"` + socket path + `"Tekshirish"` guide | Manual editing & Tap Sync fully available | Brand editing fully available locally | Manual review/export available; agent review note quiet | `"Studio socket uzilgan — Tekshirish bilan qayta tekshiring"` |

---

## 7. Keyboard Shortcuts (11 Families)

Input-focus guard: **single-key shortcuts (`Space`, `J`, `K`, `L`, `ArrowLeft`, `ArrowRight`, `S`, `?`) MUST NOT fire when focus is inside `<input>`, `<textarea>`, or `contenteditable`.** On Linux CI/dev, `Ctrl` aliases macOS `Cmd`.

| # | Key (macOS / Linux alias) | Action | Scope / Notes |
|---|---|---|---|
| 1 | `Space` | Play / Pause (or stamp Tap Sync cue) | Inside Tap Sync mode, stamps current phrase timestamp |
| 2 | `J` / `K` / `L` | Shuttle reverse / stop / forward | Standard NLE transport |
| 3 | `ArrowLeft` / `ArrowRight` | Step 1 frame back / forward | Snaps via `quantizeTimeToFrame` |
| 4 | `Shift+ArrowLeft` / `Shift+ArrowRight` | Step 10 frames back / forward | Fine scrubbing |
| 5 | `S` | Split selected layer or caption at playhead | Dispatches `caption.split` / layer split command |
| 6 | `Cmd+Z` (`Ctrl+Z`) | Undo last Command | Calls pure Command Engine undo |
| 7 | `Shift+Cmd+Z` (`Shift+Ctrl+Z`) | Redo Command | Restores undone Command |
| 8 | `Cmd+K` (`Ctrl+K`) | Open Command Palette | Modal search in Uzbek Latin |
| 9 | `Cmd+E` (`Ctrl+E`) | Open Export / trigger approved export | Blocked w/ `"Qabul qilish"` prompt if unapproved draft |
| 10 | `Cmd+Enter` (`Ctrl+Enter`) | Accept current agent draft | Commits pending draft commands -> updates `approvedRev` |
| 11 | `?` | Toggle Shortcut Help list | Focus-trapped dialog, `Esc` closes |

---

## 8. Pre-UI 3 Clickable Screenshot Gate (M3A)

Before M3B builds the full Electron + React UI, M3A (`agy/stage-3a-previews`) creates 3 clickable static HTML prototypes under `docs/design-previews/` using the exact tokens above and real bundled `@fontsource/schibsted-grotesk@6.0.1` (`latin`):

1. **`Bosh sahifa`** — real `"Namuna"` project thumbnails, single lime `"Yangi loyiha"` CTA, drop zone, 6 template previews.
2. **`Muharrir` (with active agent draft)** — canvas w/ safe-area guides, thin `#d1fe17` outline on agent-touched layers, timeline (`video`, `captions`, `text`, `sound`), right `Agent paneli` showing pending changes + `"Qabul qilish"` / `"Rad etish"` / `"Stop"`.
3. **`Subtitrlar`** — text list beside video preview, inline edit, split/merge, `-50 ms` / `+50 ms` nudge, Tap Sync controls, canonical `U+02BB`/`U+02BC` Uzbek text.

Captured via Playwright Chromium at both **`1180x740`** and **`1440x900`**, audited for `>= 4.5:1` contrast, zero emojis, zero gradients/glow/glass, and verified `document.fonts.ready`.
