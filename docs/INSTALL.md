# O'rnatish va joylash qo'llanmasi

## 1. Lokal muhit

Talablar:

- Node.js 20 yoki yuqori
- npm 10+
- (ixtiyoriy) Android APK uchun JDK 17 va Android SDK

```bash
npm install
npm run typecheck
npm run build
npm start
```

`npm start` `wrangler dev --port 3000 --ip 0.0.0.0 --local` ni ishga tushiradi:
frontend `dist/` dan, API va D1 esa lokal `.wrangler/` ichida ishlaydi.

Brauzer: `http://localhost:3000`.

### Lokal ma'lumotni tozalash

```bash
rm -rf .wrangler/state
```

## 2. Cloudflare D1 va Worker

1. Wrangler'ga kiring (brauzer orqali bir marta):
   ```bash
   npx wrangler login
   ```
2. D1 bazasini yarating:
   ```bash
   npx wrangler d1 create universal-dokon-db
   ```
3. Buyruq chiqargan `database_id` ni `wrangler.jsonc` dagi
   `d1_databases[0].database_id` ga yozing.
4. `npm run build` qilib, deploy qiling:
   ```bash
   npx wrangler deploy
   ```

Worker birinchi so'rovda jadvallarni avtomatik yaratadi va mavjud 1.x bazasini
2.0 sxemasiga (filiallar, audit, integratsiyalar, `branchId`) migratsiya qiladi.
Mavjud ma'lumotlar o'chmaydi; barcha eski yozuvlar asosiy filialga biriktiriladi.

### Cron

`wrangler.jsonc` da `triggers.crons = ["0 * * * *"]` sozlangan. Worker har soatda
`runDueTelegramReports` ni bajaradi va yuborish vaqti kelgan do'konlarga kunlik
hisobotni Telegram orqali yuboradi. Lokal tekshirish uchun:

```bash
curl "http://127.0.0.1:3000/cdn-cgi/local/scheduled"
```

## 3. Frontendni alohida joylash (ixtiyoriy)

`npm run build:client` natijasi `dist/` ichida. Uni istalgan statik hostingga
(S3, Nginx, Cloudflare Pages) qo'yish mumkin, ammo API `/api/*` Cloudflare
Worker'ga yo'naltirilishi kerak (bir xil domenda).

## 4. Telegram bot

1. `@BotFather` -> `/newbot` -> tokenni saqlang.
2. Botga `/start` yuboring. Chat ID ni bilish uchun:
   `https://api.telegram.org/bot<TOKEN>/getUpdates` manzilini ochib, `chat.id` ni oling.
3. Ilovada **Sozlamalar -> Telegram hisoboti**:
   - Bot token
   - Chat ID
   - Yuborish vaqti (Toshkent, UTC+5)
   - Hisobot tili (uz / ru / en)
4. "Saqlash" -> "Test xabari" -> "Hozir yuborish".

Eslatma: bot guruhda bo'lsa, uni guruhga qo'shib, xabar yuborish huquqini bering.

## 5. Android APK

```bash
cd android
ANDROID_SDK_ROOT=$HOME/Android/Sdk JAVA_HOME=/usr/lib/jvm/java-17-openjdk ./build-apk.sh
```

Skript:

1. `npm run build` natijasini `android/assets/www` ga nusxalaydi,
2. `aapt2`, `javac`, `d8`, `zipalign`, `apksigner` orqali APK yig'adi,
3. imzolash uchun `android/keystore/keystore.properties` va `.jks` faylini ishlatadi,
4. tayyor APK ni `public/downloads/universal-dokon-menejeri.apk` va `public/downloads/universal-dokon-menejeri-2.0.0.apk` ga nusxalaydi.

Keystore repoga kiritilmaydi. Uni yo'qotsangiz, mavjud ilovani yangilab
bo'lmaydi — yangi kalit bilan o'rnatish kerak bo'ladi.

## 6. Muammolarni bartaraf etish

| Belgi | Yechim |
| --- | --- |
| `tsc` xatolari | `npm install` ni qayta bajaring, Node 20+ ekanini tekshiring |
| `/api/health` 500 | `wrangler.jsonc` dagi `database_id` ni tekshiring |
| Kirish ishlamaydi | Cookie'lar o'chirilmaganini, soat to'g'riligini tekshiring |
| Telegram yuborilmaydi | Token, chat ID va botning guruhda adminligini tekshiring |
| Kamera ishlamaydi | Sayt HTTPS orqali ochilishi shart |
| APK eski ko'rinadi | Service Worker keshini tozalang yoki ilovani qayta o'rnating |
