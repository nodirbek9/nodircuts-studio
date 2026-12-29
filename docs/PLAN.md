# Nodircuts Studio — Bosqichma-bosqich reja

## Bosqichlar va qabul mezonlari
Barcha raqamli koʻrsatkichlar maqsadli mezonlar boʻlib, har bosqichda oʻlchanadi va dalil bilan hujjatlashtiriladi.

- **0-bosqich — Hujjatlar (M0):**
  Ubuntu VMʼda tizim `ffmpeg` oʻrnatiladi, git ombori ishga tushiriladi va 9 ta asosiy hujjat yoziladi.
  Mezon: barcha qarorlar, cheklovlar va 8 ta filtr tekshiruvi dalili qayd etiladi.
- **1-bosqich — Xavf tekshiruvi / spike (M1):**
  monorepo tayyorlanadi, 10 soniyali vertikal (`1080×1920`) oʻzbekcha subtitrli video HyperFrames yordamida render qilinadi.
  Mezon: oldindan koʻrish va eksport kadri 5 ta vaqt nuqtasida mos keladi; render vaqti va xotira sarfi qayd etiladi; `go/no-go` qarori beriladi.
- **2-bosqich — Yadro va MCP (M2):**
  Zod v4 sxemasi, buyruqlar dvigateli, qoralama (draft) qatlami, atomik saqlash (50 ta lokal versiya), Unix socket (`0600`) va 15 ta MCP vositasi yaratiladi.
  Mezon: 100 ta tasodifiy buyruq va 100 ta bekor qilishdan (`undo`) soʻng loyiha aynan bir xil holatga qaytadi; eskirgan `rev` (`STALE_REV`) rad etiladi; ikkala agent MCP orqali qoralama yozadi.
- **3-bosqich — Dizayn skrinshotlari va UI (M3A / M3B):**
  avval 3 ta bosiladigan ekran skrinshoti (`Bosh sahifa`, qoralamali `Muharrir`, `Subtitrlar`) yaratiladi, soʻng toʻliq Electron 45 + React 19 interfeysi (7 ekran × 9 holat, 11 klaviatura yorliqlar oilasi) quriladi.
  Mezon: B ssenariysi yordamsiz `10 daqiqadan` kam vaqtda bajariladi.
- **4-bosqich — Subtitrlar va shablonlar (M4a / M4b):**
  oʻzbekcha subtitrlar dvigateli, Tap Sync va 6 ta shablon (golden frame sinovlari bilan) yakunlanadi.
  Mezon: Tap Syncʼdan soʻng 20 ta tanlab olingan subtitrdagi boshlanish xatosi koʻpi bilan `150 ms` boʻladi.
- **5-bosqich — Sifat, eksport va `.dmg` (M5):**
  12 ta sifat tekshiruvi (`-14 LUFS`, xavfsiz hudud, imlo, shrift, kontrast), navbatli eksport (`name-2`), `macos-15` GitHub Actions orqali `arm64 .dmg` yigʻish va yuklab olish.
  Mezon: 30 soniyali Reel eksporti `< 4 daqiqa`, boʻsh turish xotirasi `< 500 MB`, ishga tushish `< 3 s`, A ssenariysi haqiqiy ssenariylar bilan `8/10` marta muvaffaqiyatli ishlaydi.

## Qabul qilingan 5 ta asosiy qaror (`2026-12-29T21:18:51Z`)
1. **GitHub ombori:**
   `nodirbek9/nodircuts-studio` yaratilgan; har bosqich commit qilinib push qilinadi, 5-bosqichda `macos-15` `.dmg` fayli `release/` papkasiga yuklab olinadi. `nodirbek9/nodircuts` omboriga tegilmaydi.
2. **Toʻliq hajm:**
   loyiha 100% (`schema`, `core`, `render`, `templates`, `mcp`, `desktop`, konfiguratsiyalar, koʻnikmalar, testlar va `.dmg`) quriladi.
3. **Oʻzbekcha apostrof:**
   chiqishda tipografik `ʻ` (`U+02BB`) va `ʼ` (`U+02BC`) ishlatiladi; kirishda barcha variantlar teng qabul qilinadi (BrandKitʼda ASCII `'` almashtirgichi qoldiriladi).
4. **VM tizim paketlari:**
   Ubuntu 24.04 bulut VMʼda `sudo apt-get` orqali `ffmpeg` oʻrnatishga ruxsat berilgan.
5. **Uzluksiz ishlash:**
   0–5 bosqichlar limit tugaguncha toʻxtamasdan bajariladi; har bosqich dalillari push qilinadi va orada hamda oxirida tekshiruv va oʻzgartirishlar uchun tayyor turadi.

## Xavflar va yumshatish choralari
- **MacBook Air M2 (`8 GB RAM`):**
  bir vaqtda faqat bitta ogʻir vazifa (`concurrency = 1`) ishlaydi; HyperFrames `lowMemoryMode` (`<= 8192 MiB`, D12) faol boʻladi.
- **Disk boʻsh joyi (`23-dekabrda ~8 GB`):**
  vaqtinchalik kadr fayllari darhol tozalanadi, eksportdan oldin boʻsh joy tekshiriladi va `LOW_DISK` ogohlantirishi koʻrsatiladi.
- **Oʻzbekcha ASR sifati:**
  matn doimo ssenariydan olinadi; pulli ASR sukut boʻyicha oʻchiq va narxi avval koʻrsatiladi; oflayn Tap Sync har doim ishlaydi.
- **Bulut VM va Mac farqi:**
  VM (`Ubuntu x86_64`, `15 GiB RAM`) natijalari M2 Mac (`macOS 15.6.1 arm64`, `8 GB RAM`) kafolati emas.
  Tezlik, RAM, Keychain, VoiceOver va Gatekeeper haqiqiy Macʼda tekshirilmaguncha kutilayotgan (unverified) deb belgilanadi.
- **HyperFrames/Electron oflayn tuzoqlari (D1/D2/D10/D12):**
  kompozitsiya va runtime `http://127.0.0.1:<port>/` orqali beriladi, shriftlar lokal ulanadi, tashqi tarmoq bloklanadi, `PUPPETEER_SKIP_DOWNLOAD=true` qoʻyiladi va async `safeStorage` API ishlatiladi.
- **GSAP litsenziyasi (D9):**
  `gsap@3.15.1` ochiq manbali emas; shaxsiy Studio uchun mos, lekin tijoriy sotuvdan oldin toʻliq litsenziya matni qayta koʻrib chiqiladi.

## Ixtiyoriy read-only Mac tekshiruvi
Haqiqiy Mac holatini tasdiqlash uchun (oʻzgartirishsiz) ushbu buyruqni ishlatishingiz mumkin:
```bash
sw_vers && node -v && df -h / && ffmpeg -version | head -n 2 && ffmpeg -hide_banner -filters | grep -E "subtitles|drawtext|silencedetect|ebur128|loudnorm|blackdetect|freezedetect|astats"
```
