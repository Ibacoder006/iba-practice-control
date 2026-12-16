# IBA PRACTICE CONTROL

**Shior:** Talabalar amaliyoti — Face ID, GPS va avtomatik nazorat.  
**Tashkilot:** Xalqaro Innovatsion Tibbiyot Texnikumi

---

## Loyiha tuzilishi

- `frontend/` — Responsive veb-ilova (`HTML5`, `CSS3`, `JavaScript`, `face-api.js` neyron modellari `frontend/models/`, SheetJS Excel, Leaflet/Google Maps).
- `api/proxy.js` — Vercel Serverless Proxy funksiyasi (`GAS_WEBAPP_URL` ni server tomonda yashirin saqlaydi).
- `vercel.json` — Vercel build, SPA routing va kamera/GPS HTTPS ruxsat sarlavhalari (`Permissions-Policy`).
- `apps-script/` — Google Apps Script backend modullari (`00_Config.gs` – `10_ApiRouter.gs`, `appsscript.json`, `Index.html`).
- `scripts/` — `build-gas-html.js`, `local-server.js` (localhost), `test-suite.js` (16 ta avtomatik test).
- `.env.example` — Vercel Environment Variables namunasi (**haqiqiy token/parollarni bu yerga yozmang!**).

---

## TO‘LIQ O‘RNATISH VA FOYDALANISH QO‘LLANMASI (22 BOSQICH)

### 1. Google Sheets bazasini tayyorlash
- **Sayt:** `https://sheets.google.com`
- **Tugma:** `+ Blank spreadsheet` (Bo‘sh jadval).
- **Qiymat:** Yuqori chap burchakdagi nomni **`IBA_PRACTICE_CONTROL_DB`** deb o‘zgartiring.
- **Natija:** Bo‘sh Google Sheets ma’lumotlar bazasi tayyor bo‘ladi.

### 2. Apps Script’ga kodlarni joylash
- **Sayt:** O‘sha Google Sheets oynasining o‘zida.
- **Tugma:** Yuqori menyudan **Extensions → Apps Script** ni bosing.
- **Kod:**
  1. Chapdagi **Project Settings (⚙️)** ga kirib **"Show 'appsscript.json' manifest file in editor"** bandini belgilang.
  2. `appsscript.json` faylini loyihadagi `apps-script/appsscript.json` kodi bilan almashtiring.
  3. **`+` → Script** tugmasi orqali quyidagi 11 ta faylni birma-bir yarating va ichidagi kodlarni ko‘chirib joylashtiring:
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
  4. **`+` → HTML** ni bosib, nomini **`Index`** (katta `I` bilan) qo‘ying va `apps-script/Index.html` kodini joylashtiring.
- **Natija:** **Save (Ctrl+S)** bosilgach barcha server modullari saqlanadi.

### 3. `SETUP_SYSTEM` funksiyasini ishga tushirish
- **Sayt:** Apps Script muharriri.
- **Tugma:** Yuqori panelda `01_Setup.gs` ni oching, funksiya ro‘yxatidan **`SETUP_SYSTEM`** ni tanlang va **Run** tugmasini bosing.
- **Ruxsat:** Google ruxsat oynasi chiqsa: **Review permissions → Akkauntingiz → Advanced → Go to ... (unsafe) → Allow**.
- **Natija:** Google Sheets’da 5 ta varaq (`STUDENTS`, `GROUPS`, `ATTENDANCE`, `SETTINGS`, `AUDIT_LOGS`) va Google Drive’da `IBA_PRACTICE_PHOTOS` maxfiy papkasi yaratiladi. Qayta ishga tushirsangiz ham mavjud ma’lumotlar o‘chirilmaydi.

### 4. Apps Script’ni Web App sifatida deploy qilish
- **Sayt:** Apps Script muharriri.
- **Tugma:** O‘ng yuqorida **Deploy → New deployment**.
- **Qiymatlar:**
  - **Select type (⚙️):** `Web app`
  - **Description:** `IBA Practice Control v1`
  - **Execute as:** `Me` (Sizning Google hisobingiz)
  - **Who has access:** `Anyone` *(talabalar Google akkauntisiz login/parol bilan kira olishi uchun)*
- **Tugma:** **Deploy** → Chiqqan **Web app URL** (`https://script.google.com/macros/s/.../exec`) ni nusxalang.
- **Natija:** Backend API manzilingiz tayyor bo‘ladi.

### 5. Telegram botni BotFather orqali yaratish
- **Sayt/Ilova:** Telegram’da `@BotFather` (`https://t.me/BotFather`).
- **Buyruq:** `/newbot` yuboring.
- **Qiymatlar:** Bot nomini (masalan: `IBA Practice Control`) va username’ni (oxiri `bot` bilan, masalan: `iba_practice_control_bot`) yozing.
- **Natija:** `@BotFather` sizga `7123456789:AAH...` ko‘rinishidagi **Bot Token** beradi. Uni nusxalang (hech kimga bermang!).

### 6. Telegram Admin ID ni aniqlash
- **Ilova:** Telegram’da `@userinfobot` (`https://t.me/userinfobot`) ga `/start` yuboring.
- **Natija:** Bot sizga `Id: 123456789` ko‘rinishida raqamli ID beradi. Shu raqamni yozib oling.
- **Muhim:** Yangi yaratilgan o‘z botingizga ham kirib bir marta **`/start`** tugmasini bosib qo‘ying, aks holda bot sizga xabar yubora olmaydi!

### 7. Telegram tokenni qayerga kiritish
- **Sayt:** Saytingizdagi **Admin Panel → ⚙️ Sozlamalar** bo‘limi.
- **Qiymatlar:**
  - **Telegram Xabarlari:** `YOQISH`
  - **Telegram Bot Token:** BotFather bergan token *(u serverdagi `Script Properties` da maxfiy saqlanadi, Google Sheets’ga va frontendga tushmaydi)*
  - **Telegram Admin Chat ID:** `@userinfobot` bergan raqam
- **Tugma:** **💾 Telegramni saqlash** → **📨 Test xabar yuborish**.
- **Natija:** Telegramingizga `"✅ IBA PRACTICE CONTROL — Telegram bot ulanishi muvaffaqiyatli tekshirildi!"` xabari keladi.

### 8. Google Maps sozlamalari
- **Sayt:** Admin Panel → **⚙️ Sozlamalar** (`Google Maps JS API Key`).
- **Holat:**
  - Agar API Key **bo‘sh qoldirilsa** — tizim bepul interaktiv **Leaflet + OpenStreetMap** xaritasidan foydalanadi va har bir marker ichida **`https://www.google.com/maps?q=LAT,LNG`** havolasi ishlaydi.
  - Agar haqiqiy Google Maps JS xaritasini ko‘rmoqchi bo‘lsangiz: `https://console.cloud.google.com` da **Maps JavaScript API** ni yoqing, API Key yarating (HTTP referrer cheklovi bilan) va uni **Google Maps JS API Key** maydoniga yozib saqlang.

### 9. GPS’ni qanday yoqish va o‘chirish
- **Sayt:** Admin Panel → **⚙️ Sozlamalar**.
- **Tugma:** **📍 GPS Nazorati** switch tugmasi → **💾 Sozlamalarni saqlash**.
- **Natija:** Yoqilganda davomat vaqtida telefon koordinatasi va aniqligi olinadi; o‘chirilganda esa davomat GPSsiz, xatolarsiz ishlaydi (`GPS holati: DISABLED`).

### 10. GitHub akkauntiga loyihani yuklash
- **Sayt:** `https://github.com` → **New repository** (`iba-practice-control`, Private yoki Public) yarating.
- **Buyruqlar** (loyiha papkasida terminalda):
```bash
git init
git add .
git status
```
  *(Tekshiring: `.gitignore` sababli `.env` va `local-data/` ro‘yxatda bo‘lmasligi shart!)*
```bash
git commit -m "IBA Practice Control production release"
git branch -M main
git remote add origin https://github.com/SIZNING_USERNAME/iba-practice-control.git
git push -u origin main
```
- **Natija:** Kodlar xavfsiz tarzda GitHub’ga yuklanadi.

### 11. Vercel’ga GitHub orqali ulanish
- **Sayt:** `https://vercel.com` (GitHub akkauntingiz bilan **Continue with GitHub** orqali kiring).
- **Tugma:** **Add New... → Project** → GitHub ro‘yxatidan **`iba-practice-control`** reposini **Import** qiling.
- **Sozlama:** `vercel.json` avtomatik aniqlanadi (`Build Command: npm run build`, `Output Directory: frontend`, `api/proxy.js` Serverless Function).

### 12. Environment Variables qayerga kiritiladi
- **Sayt:** Vercel Project Import oynasida **Environment Variables** bo‘limi (yoki keyinroq **Project → Settings → Environment Variables**).
- **Qiymat:**
  - **Key:** `GAS_WEBAPP_URL`
  - **Value:** 4-bosqichda nusxalagan Google Apps Script `/exec` havolangiz (`https://script.google.com/macros/s/.../exec`)
  - **Environments:** `Production`, `Preview`, `Development` barchasini belgilang → **Add**.

### 13. Deploy tugmasini bosish
- **Tugma:** Vercel’da **Deploy** tugmasini bosing va 20–40 soniya kuting.
- **Natija:** Build (`npm run build`) muvaffaqiyatli tugab, `api/proxy.js` va `frontend/` joylashadi.

### 14. Sayt manzilini olish
- **Sayt:** Vercel Deployment yakunlangach chiqadigan **`https://iba-practice-control-xxxx.vercel.app`** havolasini oching.
- **Tekshiruv:** Login oynasida **`✅ Server (Vercel Proxy → Apps Script) ulangan`** yashil belgisi ko‘rinishi kerak.

### 15. Admin akkauntini sozlash
- **Kirish:** Login: `admin`, Boshlang‘ich parol: `IBA_Admin_2026!`
- **Majburiy qadam:** Darhol **⚙️ Sozlamalar → 🔐 Admin parolini o‘zgartirish** bo‘limiga kirib kuchli yangi parol o‘rnating!

### 16. Guruhlar va talabalarni kiritish
- **Guruhlar:** Admin Panel → **👥 Guruhlar** → Guruh nomi (`101-26`) → **✅ Guruhni saqlash**.
- **Talabalar (qo‘lda yoki Excel):** **🎓 Talabalar & Excel**:
  - Matn maydoniga guruh (`101-26`) va har qatorga bitta talaba F.I.O. yozing → **⚡ Avtomatik login/parol yaratish**.
  - Yoki Excel (`.xlsx`, `.xls`, `.csv`) faylini tanlab **📤 Exceldan import qilish** ni bosing (100+ talabani birdan yuklash mumkin).

### 17. Login-parollarni Excel orqali olish
- **Tugma:** Talabalar yaratilgandan so‘ng darhol tepada ochiladigan yashil jadvaldan **📥 Excelga yuklab olish** tugmasini bosing.
- **Natija:** `IBA_Login_Parollar_YYYY-MM-DD.xlsx` fayli (`F.I.O.`, `Guruh`, `Login`, `Parol`) yuklab olinadi. *(Parollar serverda faqat salted xesh ko‘rinishida saqlanadi!)*

### 18. Talabalarga login-parollarni tarqatish
- Yuklab olingan Excel jadvalidan har bir talabaga o‘z **Login** (masalan: `10126_001`) va **Parol**ini hamda Vercel sayt manzilingizni bering.

### 19. Face ID ro‘yxatdan o‘tkazish
- Talaba telefonidan Vercel havolasiga kiradi → login/parol kiritadi.
- **Rozilik:** **✅ Shartlarga roziman va davom etaman** tugmasini bosadi.
- **Kamera:** **📷 Yuzni ro‘yxatdan o‘tkazish (Face ID)** → brauzerda kamera ruxsatini beradi → 3 bosqichni bajaradi:
  1. Kameraga to‘g‘ri qarang
  2. Boshni biroz chapga buring
  3. Boshni biroz o‘ngga buring
- **Natija:** 3 burchakli biometrik shablon va asosiy rasm serverga maxfiy saqlanadi. *(Admin ham "Talabalar" jadvalidagi `📸 Yuz` tugmasi orqali ro‘yxatdan o‘tkazib bera oladi.)*

### 20. Kundalik davomatni yuritish
- **Amaliyotga kelganda:** Talaba shaxsiy kabinetida katta **🟢 FACE ID — KELDI** tugmasini bosadi → jonlilik tekshiruvi (`ko‘z pirpiratish` + `bosh burish`) → yuz solishtirish → GPS (yoqilgan bo‘lsa) → Ekranda **YASHIL BELGI — KELDI** va Telegramga rasm yuboriladi.
- **Amaliyotdan ketganda:** Talaba **🔴 FACE ID — KETDI** tugmasini bosadi → Ekranda **QIZIL BELGI — KETDI**, ishlagan vaqti (`masalan: 8 soat 39 daqiqa`) hisoblanadi va Telegramga yangi rasm bilan yuboriladi.

### 21. Hisobotlarni olish
- **Admin Panel → 📊 Dashboard & Davomat:** Sana, Guruh, F.I.O., Holat (`KELDI`/`KETDI`), GPS mavjudligi bo‘yicha filtrlang va **📥 Excel hisobot** tugmasi bilan yuklab oling.
- **Admin Panel → 🗺 Xarita (GPS):** Yashil (`KELDI`) va qizil (`KETDI`) nuqtalarni xaritada ko‘ring.

### 22. Xatolik yuz bersa qanday tuzatish
| Muammo | Sababi va Yechimi |
|---|---|
| `SERVER_CONFIG_ERROR: GAS_WEBAPP_URL sozlanmagan` | Vercel → Project → Settings → Environment Variables ga `GAS_WEBAPP_URL` ni qo‘shing va **Redeploy** qiling. |
| `Apps Script kutilmagan javob qaytardi` | Apps Script’da Deploy → Manage deployments → **Who has access: Anyone** va **Execute as: Me** ekanini tekshiring. |
| `Kamera ruxsati berilmadi` | Sayt `https://` orqali ochilganini tekshiring; Chrome/Safari manzil satrida qulf belgisidan Camera = Allow qiling. |
| `LIVENESS_FAILED` | Yorug‘roq joyda yuzni ramka markazida tutib, ko‘zni aniq bir marta pirpirating, so‘ng boshni biroz buring. |
| `FACE_MISMATCH` | Yuz juda qorong‘u yoki boshqa burchakda bo‘lishi mumkin; kerak bo‘lsa Admin `🧹` tugmasi bilan yuzni tozalab qayta ro‘yxatdan o‘tkazing. |
| `Telegram xabari bormadi` | Botga `/start` bosilganini, Bot Token va Admin Chat ID to‘g‘riligini tekshiring; Dashboard jadvalidagi **📨 Qayta yuborish** tugmasini bosing. |

---

## Tezkor lokal ishga tushirish (ixtiyoriy)

```bash
npm run build
npm test
npm start
```
So‘ng `http://localhost:8080` ni oching (`admin` / `IBA_Admin_2026!`).
