# API qo'llanmasi

Barcha so'rovlar `/api` prefiksi bilan boshlanadi. Autentifikatsiya HttpOnly
sessiya cookie'si orqali amalga oshiriladi. O'zgartiruvchi so'rovlar uchun
`X-CSRF-Token` sarlavhasi talab qilinadi (login/register javobida beriladi).

## Umumiy

| Metod | Yo'l | Tavsif |
| --- | --- | --- |
| GET | `/api/health` | Server holati |
| POST | `/api/register` | Yangi do'kon va administrator yaratish |
| POST | `/api/login` | Kirish |
| POST | `/api/logout` | Chiqish |
| GET | `/api/me` | Joriy xodim va ruxsatlar |
| POST | `/api/account/password` | Parolni o'zgartirish |
| GET | `/api/sync?since=<epoch>` | Ma'lumotlarni olish (epoch bo'yicha) |
| POST | `/api/ops` | Navbatdagi amallarni yuborish (idempotent) |

## Filiallar

| Metod | Yo'l | Ruxsat | Tavsif |
| --- | --- | --- | --- |
| POST | `/api/ops` (`type: "branch"`) | admin | Filial qo'shish/tahrirlash |
| POST | `/api/ops` (`type: "branchDelete"`) | admin | Filialni o'chirish (asosiy filialni emas) |

Asosiy filial `br-main-<storeId>` ko'rinishida bo'ladi va o'chirilmaydi.

## Audit

| Metod | Yo'l | Ruxsat | Tavsif |
| --- | --- | --- | --- |
| GET | `/api/audit?limit=200&action=&userId=` | admin | Eng yangi harakatlar tarixi |

Har bir muvaffaqiyatli sync amali `auditLog` jadvaliga yoziladi: xodim,
amal turi, nishon, tafsilot va vaqt.

## Telegram

| Metod | Yo'l | Ruxsat | Tavsif |
| --- | --- | --- | --- |
| GET | `/api/integrations/telegram` | admin | Holat (token qaytarilmaydi, faqat `hasToken`) |
| PUT | `/api/integrations/telegram` | admin | Token, chat ID, vaqt, tilni saqlash |
| DELETE | `/api/integrations/telegram` | admin | Integratsiyani o'chirish |
| POST | `/api/integrations/telegram/test` | admin | Test xabari yuborish |
| POST | `/api/integrations/telegram/send-now` | admin | Kunlik hisobotni hozir yuborish |
| POST | `/api/integrations/telegram/run-due` | admin | Vaqti kelgan hisobotlarni tekshirish |

## Zaxira va demo

| Metod | Yo'l | Ruxsat | Tavsif |
| --- | --- | --- | --- |
| GET | `/api/backup` | admin | To'liq zaxira JSON |
| POST | `/api/backup/restore` | admin | Zaxiradan tiklash |
| POST | `/api/clear` | admin | Biznes ma'lumotlarini tozalash |
| POST | `/api/demo` | admin | Demo ma'lumotlarni yuklash |

## Sync amal turlari (`POST /api/ops`)

`product`, `productDelete`, `category`, `categoryDelete`, `stockIn`, `stockOut`,
`stocktake`, `barcode`, `sale`, `customer`, `customerDelete`, `employee`,
`employeeDelete`, `expense`, `expenseDelete`, `payment`, `paymentDelete`,
`settings`, `branch`, `branchDelete`, `changePassword`.

Har bir amal `opId` (idempotentlik kaliti) bilan keladi; takroriy yuborishda
amal qayta bajarilmaydi. Savdo, ombor, xarajat va to'lov amallari
`branchId` ni oladi (bo'sh bo'lsa — asosiy filial yoki xodim filiali).
