# Universal do'kon menejeri 2.0

Ko'p filialli, uch tilli (O'zbek / Русский / English), offline-first do'kon boshqaruv tizimi.
React + Vite (PWA) frontend va Cloudflare Workers + D1 backend bitta loyihada.

## 2.0 imkoniyatlari

- **3 til**: o'zbekcha, ruscha, inglizcha. Interfeys, xabarlar, chek va hisobotlar tanlangan tilga o'tadi. Til yuqori panelda va Sozlamalarda almashtiriladi.
- **Ko'p filial**: har bir filial uchun alohida savdo, xarajat, to'lov va hisobot. Asosiy filial avtomatik yaratiladi, faol filial yuqori panelda tanlanadi.
- **Hisobotlar**: kunlik / haftalik / oylik davr, filial bo'yicha filtr, CSV eksport.
- **P&L tahlili**: tushum, tannarx, yalpi foyda, xarajatlar, sof foyda va foyda marjasi.
- **QR-kod**: mahsulot uchun QR yaratish, chop etish va skanerlash (`UDM:<productId>`), kassa va skanerda barcode/QR orqali qidiruv.
- **Telegram avto-hisobot**: kunlik hisobotni Telegram bot orqali yuborish (Worker cron har soatda tekshiradi va belgilangan vaqtda yuboradi), test xabari va "hozir yuborish".
- **Zaxira nusxa**: serverda qo'lda backup/restore va JSON yuklab olish; qurilmada har kuni avtomatik mahalliy nusxa (oxirgi 5 tasi).
- **Avto-sinxron**: internet qaytganda va har 25 soniyada navbatdagi amallarni yuborish, offline rejim.
- **RBAC**: Administrator, Menejer, Kassir, Omborchi; har bir lavozim huquqlari server tomonda tekshiriladi.
- **Audit jurnal**: kirish/chiqish, xodim, sozlama, filial, zaxira, Telegram va barcha sinxron amallari yoziladi.
- **Zamonaviy UI**: mobil va desktopga moslashuvchan, PWA o'rnatish, APK yuklab olish.
- **Mavjud 1.x funksiyalari saqlangan**: POS (naqd/karta/aralash), chegirma limiti, chek PDF, ombor kirim/chiqim va inventarizatsiya, mahsulot rasmlari, kategoriyalar, mijozlar, xodimlar, xarajatlar, to'lovlar, demo ma'lumotlar, parolni o'zgartirish va boshqalar.

## Texnologiyalar

| Qism | Texnologiya |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, React Router 7, IndexedDB (`idb`), `qrcode`, `jspdf`, `@zxing/browser` |
| Backend | Cloudflare Workers, Hono, Cloudflare D1 (SQLite), Cron Triggers |
| PWA | Service Worker, Web App Manifest |
| Android | Capacitor-ga o'xshash WebView wrapper (`android/`), Gradle bilan APK yig'iladi |

## Loyiha tuzilishi

```
src/                 # React frontend
  pages/             # POS, Mahsulotlar, Ombor, Hisobotlar, Filiallar, Audit, Sozlamalar ...
  components/        # Layout, QrModal, boshqa umumiy komponentlar
  context/AppContext.tsx  # holat, offline navbat, filial, sinxronizatsiya
  lib/               # i18n, IndexedDB, QR, PDF, utils, api
worker/              # Cloudflare Worker backend
  index.ts           # HTTP API + scheduled (cron)
  ops.ts             # biznes amallar (savdo, ombor, xarajat, to'lov, filial)
  db.ts, schema.ts   # D1 sxema va migratsiyalar
  telegram.ts        # Telegram integratsiyasi va hisobot
  backup.ts          # backup/restore
  demo.ts            # demo ma'lumotlar
scripts/api-test.mjs # API uchun 51 ta avtomatik tekshiruv
android/             # Android WebView loyihasi va build skripti
public/              # PWA fayllari, ikonka, APK
docs/                # O'rnatish va API qo'llanmalari
```

## Tez boshlash (lokal)

Talablar: Node.js 20+, npm.

```bash
npm install
npm run typecheck
npm run build          # dist/ (frontend) va worker-dist/ (worker)
npm start              # wrangler dev --port 3000 --local (D1 lokal)
```

Brauzerda `http://localhost:3000` ni oching. Birinchi kirishda "Ro'yxatdan o'tish" orqali do'kon va administrator yaratiladi.

### API testlari

Alohida terminalda serverni ishga tushirib:

```bash
BASE_URL=http://127.0.0.1:3000 node scripts/api-test.mjs
```

Testlar ro'yxatdan o'tish, filial, savdo, ombor, backup/restore, rollar (403), audit, Telegram validatsiyasi, idempotentlik va izolyatsiyani tekshiradi.

## Cloudflare'ga joylash

1. Cloudflare hisobida D1 bazasini yarating:
   ```bash
   npx wrangler d1 create universal-dokon-db
   ```
   Chiqqan `database_id` ni `wrangler.jsonc` dagi `database_id` o'rniga yozing.
2. Deploy qiling:
   ```bash
   npx wrangler deploy
   ```
   `wrangler.jsonc` ichida `assets.directory = ./dist`, `main = worker/index.ts` va cron `0 * * * *` sozlangan.

Batafsil: [docs/INSTALL.md](docs/INSTALL.md).

## Telegram hisobotini sozlash

1. Telegram'da [@BotFather](https://t.me/BotFather) orqali bot yaratib, tokenni oling.
2. Botga `/start` yuborib, chat ID ni oling (masalan, shaxsiy chat yoki guruh; guruhda botni admin qiling).
3. Ilovada **Sozlamalar -> Telegram hisoboti**: token, chat ID, yuborish vaqti va tilni kiriting.
4. "Test xabari" yoki "Hozir yuborish" tugmalari bilan tekshiring. Kunlik hisobot cron orqali belgilangan vaqtda yuboriladi.

Token serverda `integrations` jadvalida saqlanadi va API javobida qaytarilmaydi.

## Zaxira va tiklash

- **Server zaxirasi**: Sozlamalar -> "Zaxira nusxasini yuklab olish" (JSON). Tiklashda barcha mavjud ma'lumotlar almashtiriladi — avval joriy nusxani saqlab oling.
- **Lokal zaxira**: har kuni qurilmada avtomatik nusxa olinadi (oxirgi 5 tasi). Internet bo'lmasa ham ma'lumot yo'qolmaydi.
- Zaxira faylida filiallar, mahsulotlar, savdolar, xodimlar, mijozlar, xarajatlar, to'lovlar, ombor harakatlari va sozlamalar bo'ladi.

## Android APK

`android/` papkasida WebView loyihasi bor. APK yig'ish uchun Android SDK va JDK 17 kerak:

```bash
cd android
ANDROID_HOME=/path/to/android-sdk JAVA_HOME=/path/to/jdk-17 ./build-apk.sh
```

Skript `public/downloads/universal-dokon-menejeri.apk` ga nusxa ko'chiradi.
Imzolash kaliti (`android/keystore/`) repoga qo'shilmaydi — uni o'zingizning xavfsiz joyingizda saqlang.

## Xavfsizlik

- Parollar serverda PBKDF2-SHA256 bilan xeshlanadi.
- Sessiya cookie'lari HttpOnly/Secure/SameSite, CSRF himoyasi.
- Har bir API amali rol huquqlarini tekshiradi; `storeId` izolyatsiyasi ta'minlangan.
- `.dev.vars`, keystore va boshqa sirlar `.gitignore` ga kiritilgan.

## Litsenziya

MIT — [LICENSE](LICENSE).
