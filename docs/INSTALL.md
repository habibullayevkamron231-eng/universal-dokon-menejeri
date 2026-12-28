# O'rnatish va joylash qo'llanmasi

## 1. Lokal muhit

Talablar: Node.js 20+, npm 10+, (ixtiyoriy) JDK 17 va Android SDK.

```bash
npm install
npm run typecheck
npm run build
npm start
```

`npm start` `wrangler dev --port 3000 --ip 0.0.0.0 --local` ni ishga tushiradi: frontend `dist/` dan, API va D1 esa lokal `.wrangler/` ichida ishlaydi. Brauzer: `http://localhost:3000`.

Lokal ma'lumotni tozalash: `rm -rf .wrangler/state`.

## 2. Cloudflare D1 va Worker

1. `npx wrangler login`
2. `npx wrangler d1 create universal-dokon-db`
3. Chiqqan `database_id` ni `wrangler.jsonc` dagi `d1_databases[0].database_id` ga yozing.
4. `npm run build` va `npx wrangler deploy`.

Worker birinchi so'rovda jadvallarni avtomatik yaratadi va mavjud 1.x bazasini 2.0 sxemasiga (filiallar, audit, integratsiyalar, `branchId`) migratsiya qiladi. Mavjud ma'lumotlar o'chmaydi; eski yozuvlar asosiy filialga biriktiriladi.

Cron: `wrangler.jsonc` da `triggers.crons = ["0 * * * *"]`. Har soatda `runDueTelegramReports` ishlaydi. Lokal tekshirish: `curl "http://127.0.0.1:3000/cdn-cgi/local/scheduled"`.

## 3. Frontendni alohida joylash (ixtiyoriy)

`npm run build:client` natijasi `dist/` ichida. Uni statik hostingga qo'yish mumkin, ammo `/api/*` Cloudflare Worker'ga yo'naltirilishi kerak (bir xil domenda).

## 4. Telegram bot

1. `@BotFather` -> `/newbot` -> tokenni saqlang.
2. Botga `/start` yuboring; chat ID ni `https://api.telegram.org/bot<TOKEN>/getUpdates` orqali oling (`chat.id`).
3. Ilovada **Sozlamalar -> Telegram hisoboti**: token, chat ID, yuborish vaqti (Toshkent, UTC+5), hisobot tili.
4. "Saqlash" -> "Test xabari" -> "Hozir yuborish".

Bot guruhda bo'lsa, uni guruhga qo'shib, xabar yuborish huquqini bering.

## 5. Android APK

```bash
cd android
ANDROID_HOME=$HOME/Android/Sdk JAVA_HOME=/usr/lib/jvm/java-17-openjdk ./build-apk.sh
```

Skript `npm run build` natijasini `android/assets/www` ga nusxalaydi, APK yig'adi, imzolaydi va `public/downloads/universal-dokon-menejeri.apk` ga nusxalaydi. Keystore repoga kiritilmaydi.

## 6. Muammolarni bartaraf etish

| Belgi | Yechim |
| --- | --- |
| `tsc` xatolari | `npm install` ni qayta bajaring, Node 20+ ekanini tekshiring |
| `/api/health` 500 | `wrangler.jsonc` dagi `database_id` ni tekshiring |
| Kirish ishlamaydi | Cookie'lar o'chirilmaganini, soat to'g'riligini tekshiring |
| Telegram yuborilmaydi | Token, chat ID va botning guruhda adminligini tekshiring |
| Kamera ishlamaydi | Sayt HTTPS orqali ochilishi shart |
| APK eski ko'rinadi | Service Worker keshini tozalang yoki ilovani qayta o'rnating |
