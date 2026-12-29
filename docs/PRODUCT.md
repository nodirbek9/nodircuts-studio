# Nodircuts Studio — Mahsulot hujjati

## Maqsad
**Nodircuts Studio** — AI agentlar uchun yaratilgan mahalliy (local-first) macOS ishchi muhiti ("AI agentlar uchun Photoshop").
Claude Code yoki Antigravity buyruqlar yuboradi, ilova esa sizning brend uslubingizda vizual materiallar va oʻzbekcha subtitrlarni yigʻadi.
Siz hamma natijani haqiqiy Chromium kanvasida koʻrasiz, tahrirlaysiz, tasdiqlaysiz va eksport qilasiz.

## Foydalanuvchi va asosiy ssenariylar
Asosiy foydalanuvchi — siz (Nodirbek, Java backend dasturchi) va siz bilan ishlaydigan AI agentlar (Claude Code hamda Antigravity).
Ilova birinchi Reelʼni yordam oʻqimasdan tayyorlashga imkon beradigan sokin va aniq ish muhitini taqdim etadi.

- **A — Agent Reel tayyorlaydi:**
  agent video va `script.yaml` faylini oladi, MCP orqali loyiha ochadi, shablon va subtitrlarni sozlaydi, kadr koʻrinishlarini tekshirib xatolarni tuzatadi va koʻrib chiqish soʻraydi.
  Siz ikkita soʻzni toʻgʻrilaysiz, tasdiqlaysiz va eksport qilasiz.
- **B — Siz qoʻlda tayyorlaysiz:**
  videoni ilovaga tashlaysiz, brend uslubidagi oʻzbekcha subtitrlarni olasiz, vaqtlarni biroz siljitasiz va yordamsiz eksport qilasiz.
- **C — Muqova va karusel:**
  bitta sarlavha va 3–7 banddan agent muqova hamda slaydlarni yaratadi; siz bitta slaydni kanvasda oʻzgartirasiz.
- **D — Brend uslubini yangilash:**
  `Brend` boʻlimidagi bitta oʻzgarish barcha ochiq loyihalarga tatbiq etiladi va oldin/keyin koʻrinishi taqdim etiladi.

## 1-versiya doirasi (In scope)
- **Reel:** `1080×1920` vertikal format, xavfsiz hudud yoʻriqnomalari bilan.
- **Muqova:** `1080×1920` format, Instagram profil setkasi uchun `3:4` markaziy qirqish yoʻriqnomasi hamda `4:5` va `1:1` almashtirgichlari bilan.
- **Karusel:** `1080×1350` format (muqova + 3–7 slayd + xulosa).
- **Bitta grafik post:** `1080×1080` va `1080×1350` formatlari.
- **6 ta shablon:**
  Talking-Head Reel, Code/Tech Reel, Split B-Roll Reel, Reel muqovasi, Tech karusel va bitta iqtibos/post.
- **Oʻzbekcha subtitrlar:**
  soʻzlar doimo ssenariydan olinadi; vaqt tartibi: SRT, ovoz pauzalari, soʻng har doim ishlaydigan Tap Sync; yagona tipografik apostrof (`ʻ` va `ʼ`), 2–4 soʻz, koʻpi bilan 2 qator.
- **Brend toʻplami, koʻrib chiqish va eksport:**
  ranglar, shrift (`Schibsted Grotesk`), logo, subtitr uslubi, sifat tekshiruvi (`check_quality`), oldin/keyin solishtirish, navbatli eksport va qayta yozmaydigan fayl nomlash (`name-2`).
- **MCP server:**
  Claude Code va Antigravity uchun 15 ta ixcham vosita, lokal Unix socket (`0600`) koʻprigi va tayyor `make-reel` koʻnikmalari.

## 1-versiyaga kirmaydi (Out of scope)
Quyidagi 10 yoʻnalish 1-versiyada qurilmaydi:
1. Trend qidirish.
2. Ssenariy yozish.
3. Avatar yaratish.
4. Instagramʼga avtomatik joylash.
5. Bulutli sinxronizatsiya va backend.
6. Jamoaviy ishlash (multiplayer).
7. Mobil ilova.
8. Windows versiyasi.
9. Intel Mac (`x64`) versiyasi.
10. Murakkab vizual effektlar (VFX).

## Nodircuts Content integratsiyasi va xavfsizlik
Alohida **Nodircuts Content** loyihasi dastlabki toʻrtta tashqi vazifani bajarishi mumkin.
Studio faqat `content/<date-slug>/` papkasidan `script.yaml` va videoni oʻqiydi hamda tayyor eksport fayllarini shu papkaga qaytaradi.
Agar bunday loyiha mavjud boʻlmasa, Studio oddiy alohida fayllar bilan ham toʻliq ishlaydi.

Sizning mavjud `nodirbek9/nodircuts` omboringizga hech qachon tegilmaydi.
Barcha ishlar `/home/antigravity/nodircuts-studio` ichida olib boriladi.
Manba media fayllar oʻzgartirilmaydi; oʻchirish esa faqat siz tasdiqlaganingizdan soʻng savatga (Trash) koʻchiriladi.
Sinov va namunaviy maʼlumotlar har doim `"Namuna"` yorligʻi bilan belgilanadi; haqiqiy boʻlmagan mijozlar, sharhlar yoki raqamlar oʻylab topilmaydi.
