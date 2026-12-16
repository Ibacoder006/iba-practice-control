# IBA PRACTICE CONTROL — O'rnatish va Ishga Tushirish Yo'riqnomasi

**Tashkilot:** Xalqaro Innovatsion Tibbiyot Texnikumi  
**Tizim:** IBA PRACTICE CONTROL (`Talabalar amaliyoti — Face ID, GPS va avtomatik nazorat.`)

---

## 1-BOSQICH: Google Sheets va Google Apps Script loyihasini yaratish

1. Google Drive hisobingizga kiring va yangi **Google Sheets** fayli yarating (masalan: `IBA_PRACTICE_CONTROL_DB`).
2. Yuqori menyudan **Extensions (Расширения) → Apps Script** bo'limini oching.
3. Ochilgan Apps Script muharririda:
   - Chap tarafdagi **Project Settings (⚙️)** ga kiring va **"Show 'appsscript.json' manifest file in editor"** bandini yoqing.
   - `appsscript.json` faylini loyihadagi [`apps-script/appsscript.json`](../apps-script/appsscript.json) mazmuni bilan almashtiring.
4. Quyidagi `.gs` modullarni Apps Script muharririda tartib bilan (**`+` → Script**) yarating va kodlarini ko'chiring:
   - `00_Config.gs`
   - `01_Setup.gs`
   - `02_Security.gs`
   - `03_Database.gs`
   - `04_Auth.gs`
   - `05_StudentsGroups.gs`
   - `06_FaceBiometrics.gs`
   - `07_Attendance.gs`
   - `08_Telegram.gs`
   - `09_AdminReports.gs`
   - `10_ApiRouter.gs`
5. Chap tarafda **`+` → HTML** ni bosing, fayl nomini **`Index`** (katta `I` bilan, `.html` siz) deb nomlang va [`apps-script/Index.html`](../apps-script/Index.html) faylining to'liq kodini joylashtiring.

> **Eslatma:** Agar kelajakda `frontend/` fayllarini o'zgartirsangiz, `node scripts/build-gas-html.js` buyrug'ini ishga tushiring — u avtomatik ravishda `apps-script/Index.html` ni qayta yig'adi.

---

## 2-BOSQICH: Tizimni ishga tushirish (`SETUP_SYSTEM`)

1. Apps Script muharririning yuqori panelida funksiya ro'yxatidan **`SETUP_SYSTEM`** ni tanlang va **Run (Выполнить)** tugmasini bosing.
2. Google ruxsat so'raganda:
   - **Review permissions** → Google akkauntingizni tanlang → **Advanced** → **Go to ... (unsafe)** → **Allow** ni bosing.
3. Funksiya yakunlangach, Google Sheets faylingizda quyidagi 5 ta varaq avtomatik yaratiladi:
   - `STUDENTS`
   - `GROUPS`
   - `ATTENDANCE`
   - `SETTINGS`
   - `AUDIT_LOGS`
4. Google Drive da **`IBA_PRACTICE_PHOTOS`** nomli maxfiy (yopiq) papka yaratiladi.
5. Boshlang'ich admin kirish ma'lumotlari:
   - **Login:** `admin`
   - **Parol:** `IBA_Admin_2026!` *(Birinchi kirishdan so'ng darhol Admin Panel → Sozlamalar orqali parolni almashtiring!)*

---

## 3-BOSQICH: Web App sifatida Deploy qilish

1. Apps Script muharririda o'ng yuqori burchakdagi **Deploy → New deployment** tugmasini bosing.
2. **Select type (⚙️) → Web app** ni tanlang.
3. Quyidagicha sozlang:
   - **Description:** `IBA Practice Control v1.0`
   - **Execute as:** `Me (o'zingizning Google hisobingiz)`
   - **Who has access:** `Anyone` *(talabalar telefonlaridan Google akkauntisiz login/parol bilan kira olishi uchun)*
4. **Deploy** tugmasini bosing va berilgan **Web app URL (`https://script.google.com/macros/s/.../exec`)** ni nusxalang.

### Ikki xil foydalanish usuli:
- **1-usul (To'g'ridan-to'g'ri):** Nusxalangan `/exec` havolasini telefon va kompyuterlarda oching — tizim darhol ishlaydi.
- **2-usul (Alohida HTTPS Frontend — tavsiya etiladi, ayniqsa iOS Safari kamera/GPS uchun):**  
  `frontend/` papkasini GitHub Pages, Cloudflare Pages yoki Vercel ga joylashtiring va `frontend/js/config.js` dagi `GAS_WEBAPP_URL` qatoriga `/exec` havolangizni yozing (yoki login oynasidagi **⚙️ Server ulanishi** bo'limiga kiriting).

---

## 4-BOSQICH: Telegram Botni ulash

1. Telegramda `@BotFather` ga kiring va `/newbot` buyrug'i bilan yangi bot yarating.
2. Berilgan **Bot Token** ni nusxalang (masalan: `7123456789:AAH...`).
3. O'zingizning Telegram **Admin Chat ID** raqamingizni bilish uchun `@userinfobot` ga `/start` yuboring.
4. **IBA PRACTICE CONTROL** Admin Paneliga kiring → **Sozlamalar**:
   - **Telegram Xabarlari** tugmasini yoqing.
   - **Telegram Bot Token** maydoniga tokenni kiriting *(u Google Sheets da emas, faqat serverdagi `Script Properties` da maxfiy saqlanadi)*.
   - **Telegram Admin Chat ID** ga ID raqamingizni kiriting.
   - **💾 Telegramni saqlash** tugmasini bosing.
   - **📨 Test xabar yuborish** tugmasi orqali Telegramga test xabari kelishini tekshiring.

---

## 5-BOSQICH: Google Maps (ixtiyoriy API Key)

- Tizim **boshlang'ich holatda bepul interaktiv xarita** (Leaflet + har bir markerda to'g'ridan-to'g'ri `https://www.google.com/maps?q=LAT,LNG` havolasi) bilan to'liq ishlaydi.
- Agar bevosita Google Maps JavaScript xaritasini panel ichida ko'rishni istasangiz, **Sozlamalar → Google Maps JS API Key** maydoniga kalitingizni kiriting.

---

## 6-BOSQICH: Foydalanish tartibi

1. **Admin:**
   - **Guruhlar** bo'limida guruh yarating (masalan: `101-26`).
   - **Talabalar & Excel** bo'limida talabalarni matn orqali yoki `.xlsx` fayldan import qiling (100+ talabani bir vaqtda yuklash mumkin).
   - Yaratilgan **Login va Parollarni Excel (.xlsx) formatida yuklab oling** va talabalarga tarqating.
2. **Talaba:**
   - Telefon yoki kompyuterdan o'z login/paroli bilan kiradi.
   - Birinchi marta **Biometrik va GPS roziligini** tasdiqlaydi.
   - **Yuzni ro'yxatdan o'tkazish** tugmasini bosib 3 burchakdan (to'g'ri, chapga, o'ngga) Face ID shablonini yaratadi.
   - Amaliyotga kelganda katta **🟢 FACE ID — KELDI** tugmasini bosadi (jonlilik tekshiruvi + yuz solishtirish + GPS + Telegram rasm).
   - Amaliyotdan ketayotganda **🔴 FACE ID — KETDI** tugmasini bosadi (umumiy vaqt avtomatik hisoblanadi).
