import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Lang } from '../types';
import { setUtilLang } from './utils';
import { D2 } from './i18n.extra';

export const LANGS: Array<{ code: Lang; label: string; short: string }> = [
  { code: 'uz', label: "O'zbekcha", short: 'UZ' },
  { code: 'ru', label: 'Русский', short: 'RU' },
  { code: 'en', label: 'English', short: 'EN' },
];

const STORAGE_KEY = 'udm_lang';

type Pair = readonly [ru: string, en: string];
type Dict = Record<string, Pair>;

// Kalitlar — ilovadagi o'zbekcha matnning o'zi. Shu sababli eski sahifalar ham
// o'zgarishsiz tarjima qilinadi (DOM tarjimon orqali).
const D: Dict = {
  // ---------- Menyu va sarlavhalar ----------
  'Boshqaruv paneli': ['Панель управления', 'Dashboard'],
  'Mahsulotlar': ['Товары', 'Products'],
  'Kategoriyalar': ['Категории', 'Categories'],
  'Shtrix-kod skaneri': ['Сканер штрих-кодов', 'Barcode scanner'],
  'Savdo kassasi': ["Касса", 'POS'],
  'Ombor boshqaruvi': ['Управление складом', 'Inventory'],
  'Mijozlar': ['Клиенты', 'Customers'],
  'Xodimlar': ['Сотрудники', 'Employees'],
  'Xarajatlar': ['Расходы', 'Expenses'],
  "To'lovlar": ['Платежи', 'Payments'],
  'Hisobotlar': ['Отчёты', 'Reports'],
  'Sozlamalar': ['Настройки', 'Settings'],
  'Mening savdolarim': ['Мои продажи', 'My sales'],
  'Filiallar': ['Филиалы', 'Branches'],
  'Amallar tarixi': ['История действий', 'Audit log'],
  "Do'kon menejeri": ['Менеджер магазина', 'Store manager'],
  "Do'kon": ['Магазин', 'Store'],
  'Asosiy menyu': ['Главное меню', 'Main menu'],
  'Universal do\'kon menejeri': ["Универсальный менеджер магазина", 'Universal store manager'],
  'UNIVERSAL': ['UNIVERSAL', 'UNIVERSAL'],
  "DO'KON MENEJERI": ["МЕНЕДЖЕР МАГАЗИНА", 'STORE MANAGER'],
  'Tizimga kirish': ['Вход в систему', 'Sign in'],
  "Do'kon ochish": ['Открыть магазин', 'Open a store'],
  'Kirish': ['Вход', 'Sign in'],
  "Ro'yxatdan o'tish": ['Регистрация', 'Sign up'],
  'Do\'konni ochish': ['Открыть магазин', 'Open store'],
  'Kirilmoqda...': ['Вход...', 'Signing in...'],
  'Ochilmoqda...': ['Открытие...', 'Opening...'],
  'Yuklanmoqda...': ['Загрузка...', 'Loading...'],

  // ---------- Umumiy tugmalar ----------
  'Saqlash': ['Сохранить', 'Save'],
  'Bekor qilish': ['Отмена', 'Cancel'],
  "Qo'shish": ['Добавить', 'Add'],
  'Tahrirlash': ['Редактировать', 'Edit'],
  "O'chirish": ['Удалить', 'Delete'],
  'Yopish': ['Закрыть', 'Close'],
  'Qidirish': ['Поиск', 'Search'],
  'Davom etish': ['Продолжить', 'Continue'],
  'Chiqish': ['Выйти', 'Sign out'],
  'Baribir chiqish': ['Всё равно выйти', 'Sign out anyway'],
  'Qolish': ['Остаться', 'Stay'],
  'Qayta urinish': ['Повторить', 'Retry'],
  'Yuklab olish': ['Скачать', 'Download'],
  'Kiramiz': ['Войти', 'Continue'],
  'Barchasi': ['Все', 'All'],
  'Sana': ['Дата', 'Date'],
  'Holati': ['Статус', 'Status'],
  'Amallar': ['Действия', 'Actions'],
  'Miqdor': ['Количество', 'Quantity'],
  'Narx': ['Цена', 'Price'],
  'Summa': ['Сумма', 'Amount'],
  'Chegirma': ['Скидка', 'Discount'],
  'Jami': ['Итого', 'Total'],
  'Izoh': ['Комментарий', 'Note'],
  'Xodim': ['Сотрудник', 'Employee'],
  'Mahsulot': ['Товар', 'Product'],
  'Xaridor': ['Покупатель', 'Customer'],
  'Kassir': ['Кассир', 'Cashier'],
  'Administrator': ['Администратор', 'Administrator'],
  'Omborchi': ['Кладовщик', 'Storekeeper'],
  'Administratorlar': ['Администраторы', 'Administrators'],

  // ---------- Holat / sinxron ----------
  'Onlayn': ['Онлайн', 'Online'],
  'Oflayn': ['Офлайн', 'Offline'],
  'Sinxronlanmoqda...': ['Синхронизация...', 'Syncing...'],
  'Sinxronlash xatosi': ['Ошибка синхронизации', 'Sync error'],
  'Sinxronlash': ['Синхронизировать', 'Sync'],
  'Yuborilmagan amallar': ['Неотправленные действия', 'Unsent actions'],
  'Faol': ['Активен', 'Active'],
  "O'chirilgan": ['Отключён', 'Disabled'],
  'Nofaol': ['Неактивен', 'Inactive'],
  'Tugagan': ['Закончился', 'Out of stock'],
  'Yetarli': ['Достаточно', 'In stock'],
  'Topilmadi': ['Не найдено', 'Not found'],
  'Kategoriyasiz': ['Без категории', 'Uncategorized'],
  'Naqd': ['Наличные', 'Cash'],
  'Karta': ['Карта', 'Card'],
  'Aralash': ['Смешанный', 'Mixed'],
  'Kirim': ['Приход', 'Stock in'],
  'Chiqim': ['Расход', 'Stock out'],
  'Savdo': ['Продажа', 'Sale'],
  'Tuzatish': ['Корректировка', 'Adjustment'],

  // ---------- Davrlar ----------
  'Bugun': ['Сегодня', 'Today'],
  'Bu hafta': ['Эта неделя', 'This week'],
  'Bu oy': ['Этот месяц', 'This month'],
  'Oxirgi 30 kun': ['Последние 30 дней', 'Last 30 days'],
  'Boshqa davr': ['Другой период', 'Custom period'],
  'Tanlangan davr': ['Выбранный период', 'Selected period'],

  // ---------- Login sahifasi ----------
  'Do\'kon boshqaruv tizimi': ['Система управления магазином', 'Store management system'],
  'Do\'koningizni': ['Ваш магазин', 'Your store'],
  'bir joydan': ['в одном месте', 'in one place'],
  'oson boshqaring.': ['легко управляйте.', 'easy to manage.'],
  'Savdo, ombor, mijozlar, xodimlar va moliyaviy hisobotlar — hammasi bitta sodda va ishonchli tizimda.':
    ['Продажи, склад, клиенты, сотрудники и финансовые отчёты — всё в одной простой и надёжной системе.', 'Sales, inventory, customers, employees and financial reports — all in one simple and reliable system.'],
  'Tez savdo kassasi': ['Быстрая касса', 'Fast POS'],
  "Shtrix-kod orqali sotish, naqd, karta va aralash to'lov.": ['Продажа по штрих-коду, оплата наличными, картой и смешанная.', 'Sell by barcode with cash, card and mixed payments.'],
  'Internetsiz ham ishlaydi': ['Работает без интернета', 'Works offline'],
  'Savdolar qurilmada saqlanadi, internet qaytganda avtomatik yuboriladi.': ['Продажи сохраняются на устройстве и автоматически отправляются при появлении интернета.', 'Sales are saved on the device and sent automatically when the internet returns.'],
  'Aniq hisobotlar': ['Точные отчёты', 'Accurate reports'],
  'Kunlik, haftalik va oylik tushum, xarajat va sof foyda.': ['Дневная, недельная и месячная выручка, расходы и чистая прибыль.', 'Daily, weekly and monthly revenue, expenses and net profit.'],
  'Xavfsiz kirish': ['Безопасный вход', 'Secure access'],
  'Har bir xodim uchun alohida login, parol va huquqlar.': ['Отдельный логин, пароль и права для каждого сотрудника.', 'Separate login, password and permissions for each employee.'],
  'Telefon, planshet va kompyuter uchun': ['Для телефона, планшета и компьютера', 'For phone, tablet and computer'],
  "O'zbekiston so'mi (UZS)": ['Узбекский сум (UZS)', 'Uzbek som (UZS)'],
  "Do'kon nomi va administrator ma'lumotlarini kiriting.": ['Введите название магазина и данные администратора.', 'Enter the store name and administrator details.'],
  'Xodim logini va parolingizni kiriting.': ['Введите логин сотрудника и пароль.', 'Enter the employee login and password.'],
  'Do\'kon nomi': ['Название магазина', 'Store name'],
  'To\'liq ism': ['Полное имя', 'Full name'],
  'Login': ['Логин', 'Login'],
  'Parol': ['Пароль', 'Password'],
  'Parolni tasdiqlash': ['Подтверждение пароля', 'Confirm password'],
  'Faqat lotin harflari, raqamlar, nuqta, chiziqcha. 3-32 belgi.': ['Только латинские буквы, цифры, точка, дефис. 3-32 символа.', 'Latin letters, digits, dot, hyphen only. 3-32 characters.'],
  'Kamida 6 belgi': ['Минимум 6 символов', 'At least 6 characters'],
  'Parolingiz': ['Ваш пароль', 'Your password'],
  'Parolni qayta kiriting': ['Повторите пароль', 'Repeat password'],
  'Barcha maydonlarni to\'ldiring.': ['Заполните все поля.', 'Fill in all fields.'],
  "Parol kamida 6 belgidan iborat bo'lishi kerak.": ['Пароль должен быть не короче 6 символов.', 'Password must be at least 6 characters.'],
  'Parollar mos kelmadi. Qayta tekshirib kiriting.': ['Пароли не совпали. Проверьте и введите снова.', 'Passwords do not match. Check and enter again.'],
  'Login va parolni kiriting.': ['Введите логин и пароль.', 'Enter login and password.'],
  'Login yoki parol noto\'g\'ri.': ['Неверный логин или пароль.', 'Wrong login or password.'],
  'Internet aloqasi yo\'q yoki serverga ulanib bo\'lmadi.': ['Нет подключения к интернету или серверу.', 'No internet connection or the server is unreachable.'],
  'Serverga ulanib bo\'lmadi. Internetni tekshirib, qayta urinib ko\'ring.': ['Не удалось подключиться к серверу. Проверьте интернет и повторите.', 'Could not connect to the server. Check the internet and try again.'],
  'Internet yo\'q. Avval shu qurilmada onlayn kirgan xodim login-paroli bilan kiring.': ['Нет интернета. Войдите с логином и паролем сотрудника, который уже входил на этом устройстве.', 'No internet. Sign in with the login and password of an employee who has signed in on this device before.'],
  'Internet yo\'q. Avval shu qurilmada onlayn kirgan xodim login-paroli bilan kirishi mumkin.': ['Нет интернета. Можно войти с логином и паролем сотрудника, который уже входил на этом устройстве.', 'No internet. You can sign in with the login and password of an employee who has signed in on this device before.'],
  'Ro\'yxatdan o\'tib bo\'lmadi.': ['Не удалось зарегистрироваться.', 'Could not sign up.'],
  'Tizimga kirib bo\'lmadi.': ['Не удалось войти.', 'Could not sign in.'],
  'Ro\'yxatdan o\'tish uchun internet aloqasi kerak.': ['Для регистрации нужен интернет.', 'Internet is required to sign up.'],
  "Ro'yxatdan o'tgach, siz o'z do'koningizning administratori bo'lasiz. Xodimlarni keyin «Xodimlar» bo'limida qo'shasiz.": ['После регистрации вы станете администратором своего магазина. Сотрудников добавите позже в разделе «Сотрудники».', 'After signing up, you will be the administrator of your store. Add employees later in the Employees section.'],
  'Login yoki parolni eslay olmayapsizmi? Administrator bilan bog\'laning.': ['Забыли логин или пароль? Обратитесь к администратору.', 'Forgot your login or password? Contact the administrator.'],
  'Telefonga o\'rnatish uchun yuklab oling.': ['Скачайте для установки на телефон.', 'Download to install on your phone.'],
  'Android ilovasi (APK) — yuklab olish': ['Android-приложение (APK) — скачать', 'Android app (APK) — download'],
  'Kirish yoki ro\'yxatdan o\'tish': ['Вход или регистрация', 'Sign in or sign up'],
  'Parolni yashirish': ['Скрыть пароль', 'Hide password'],
  'Parolni ko\'rsatish': ['Показать пароль', 'Show password'],

  // ---------- Skaner ----------
  'Kamera orqali skanerlang yoki kodni qo\'lda kiriting': ['Сканируйте камерой или введите код вручную', 'Scan with the camera or enter the code manually'],
  'Kamera ishga tushirilmoqda...': ['Запуск камеры...', 'Starting camera...'],
  'Kamera yuklanmoqda...': ['Загрузка камеры...', 'Loading camera...'],
  'Shtrix-kodni kamera orqali skanerlang': ['Сканируйте штрих-код камерой', 'Scan the barcode with the camera'],
  'Kamerani yoqing va mahsulot shtrix-kodini ramka ichiga joylashtiring.': ['Включите камеру и поместите штрих-код товара в рамку.', 'Turn on the camera and place the product barcode inside the frame.'],
  'Skanerlanmoqda': ['Сканирование', 'Scanning'],
  'Kamerani yoqish': ['Включить камеру', 'Turn on camera'],
  'Kamerani to\'xtatish': ['Остановить камеру', 'Turn off camera'],
  'yoki kodni qo\'lda kiriting': ['или введите код вручную', 'or enter the code manually'],
  'Shtrix-kod raqamini kiriting': ['Введите номер штрих-кода', 'Enter the barcode number'],
  'Shtrix-kodni skanerlash': ['Сканирование штрих-кода', 'Scan barcode'],
  'Tanlash': ['Выбрать', 'Select'],
  'Kodni kiriting yoki kamera orqali skanerlang.': ['Введите код или отсканируйте камерой.', 'Enter the code or scan with the camera.'],
  'Shtrix-kod': ['Штрих-код', 'Barcode'],
  'Qanday skanerlash kerak?': ['Как сканировать?', 'How to scan?'],
  'Kamerani yoqing va telefoningizni shtrix-kodga to\'g\'rilab tuting.': ['Включите камеру и направьте телефон на штрих-код.', 'Turn on the camera and point your phone at the barcode.'],
  'Kod ramka ichiga to\'liq tushganda qurilma qisqa ovoz chiqaradi.': ['Когда код полностью попадёт в рамку, устройство издаст короткий звук.', 'When the code fits the frame, the device makes a short sound.'],
  'Agar kamera ishlamasa, kodni qo\'lda kiritib «Qidirish» tugmasini bosing.': ['Если камера не работает, введите код вручную и нажмите «Поиск».', 'If the camera does not work, enter the code manually and tap Search.'],
  'Kamera telefonda ham ishlashi uchun sayt HTTPS orqali ochilgan bo\'lishi kerak.': ['Чтобы камера работала на телефоне, сайт должен открываться через HTTPS.', 'For the camera to work on a phone, the site must be opened over HTTPS.'],
  'Mahsulot topildi': ['Товар найден', 'Product found'],
  'Sotish narxi': ['Цена продажи', 'Sale price'],
  'Ombordagi qoldiq': ['Остаток на складе', 'Stock quantity'],
  'Savatchaga qo\'shish': ['Добавить в корзину', 'Add to cart'],
  'Omborda tugagan': ['Закончился на складе', 'Out of stock'],
  'Omborga kirim': ['Приход на склад', 'Stock in'],
  'Ombordan chiqim': ['Расход со склада', 'Stock out'],
  'Mahsulot topilmadi': ['Товар не найден', 'Product not found'],
  'Skanerlash natijasi shu yerda chiqadi': ['Результат сканирования появится здесь', 'The scan result appears here'],
  'Mahsulot shtrix-kodini skanerlang yoki yuqoridagi maydonga kodni kiritib «Qidirish» tugmasini bosing.': ['Отсканируйте штрих-код товара или введите код в поле выше и нажмите «Поиск».', 'Scan the product barcode or enter the code above and tap Search.'],
  'Oxirgi skanerlashlar': ['Последние сканирования', 'Recent scans'],
  'Shu sessiyada topilgan kodlar': ['Коды, найденные в этой сессии', 'Codes found in this session'],
  'Hali hech narsa skanerlanmagan.': ['Пока ничего не отсканировано.', 'Nothing scanned yet.'],
  'Kodni qayta tekshirib ko\'ring yoki administratorga xabar bering.': ['Проверьте код ещё раз или сообщите администратору.', 'Check the code again or notify the administrator.'],
  'QR-kod': ['QR-код', 'QR code'],
  'QR-kodni skanerlang yoki kodni kiriting': ['Отсканируйте QR-код или введите код', 'Scan a QR code or enter the code'],
  'QR-kod skanerda ham qidiriladi': ['QR-код тоже ищется сканером', 'QR codes are also recognized by the scanner'],

  // ---------- POS ----------
  'Mahsulot nomi yoki shtrix-kodini kiriting...': ['Введите название товара или штрих-код...', 'Enter product name or barcode...'],
  'Mahsulot qidirish': ['Поиск товара', 'Search products'],
  'Skanerlash': ['Сканировать', 'Scan'],
  'Shtrix-kodni kiritib Enter tugmasini bossangiz ham mahsulot savatchaga qo\'shiladi.': ['Введите штрих-код и нажмите Enter — товар тоже добавится в корзину.', 'Enter a barcode and press Enter to add the product to the cart too.'],
  'Sotuvdagi mahsulotlar yo\'q': ['Нет товаров в продаже', 'No products on sale'],
  'Administrator mahsulot qo\'shgach, ular shu yerda ko\'rinadi.': ['После добавления товаров администратором они появятся здесь.', 'Products added by the administrator will appear here.'],
  'Qidiruvni o\'zgartiring yoki boshqa kategoriyani tanlang.': ['Измените запрос или выберите другую категорию.', 'Change the search or choose another category.'],
  'Qoldiq:': ['Остаток:', 'Stock:'],
  'Savatcha': ['Корзина', 'Cart'],
  'Savatcha bo\'sh': ['Корзина пуста', 'Cart is empty'],
  'Chapdagi mahsulotlardan birini bosing, shtrix-kodni skanerlang yoki kodni kiriting.': ['Нажмите товар слева, отсканируйте штрих-код или введите код.', 'Tap a product on the left, scan a barcode or enter the code.'],
  'Mijoz (ixtiyoriy)': ['Клиент (необязательно)', 'Customer (optional)'],
  'Xaridor (tanlanmagan)': ['Покупатель (не выбран)', 'Customer (not selected)'],
  'Chegirma (%)': ['Скидка (%)', 'Discount (%)'],
  'Oraliq summa': ['Промежуточная сумма', 'Subtotal'],
  'Jami to\'lov': ['Итого к оплате', 'Total due'],
  'To\'lov usuli': ['Способ оплаты', 'Payment method'],
  'Naqd olingan pul (so\'m)': ['Получено наличных (сум)', 'Cash received (so\'m)'],
  'Qaytim': ['Сдача', 'Change'],
  'Karta orqali to\'liq to\'lov': ['Полная оплата картой', 'Full card payment'],
  'Naqd qismi (so\'m)': ['Наличная часть (сум)', 'Cash part (so\'m)'],
  'Karta qismi (so\'m)': ['Карточная часть (сум)', 'Card part (so\'m)'],
  'Izoh (ixtiyoriy)': ['Комментарий (необязательно)', 'Note (optional)'],
  'Chek uchun qo\'shimcha izoh': ['Дополнительный комментарий к чеку', 'Extra note for the receipt'],
  'Savdoni yakunlash': ['Завершить продажу', 'Complete sale'],
  'Savdo avval qurilmada saqlanadi. Internet bo\'lmasa ham yakunlash mumkin.': ['Продажа сначала сохраняется на устройстве. Завершить можно и без интернета.', 'The sale is saved on the device first. You can complete it offline.'],
  'To\'lovga o\'tish': ['Перейти к оплате', 'Go to payment'],
  'Mahsulotni skanerlash': ['Сканировать товар', 'Scan product'],
  'Shtrix-kod topilsa, mahsulot darhol savatchaga qo\'shiladi': ['Если штрих-код найден, товар сразу добавится в корзину', 'When the barcode matches, the product is added to the cart instantly'],
  'Saqlanmoqda...': ['Сохранение...', 'Saving...'],

  // ---------- Hisobotlar ----------
  'Savdo, tannarx, xarajat va sof foyda avtomatik hisoblanadi': ['Продажи, себестоимость, расходы и чистая прибыль считаются автоматически', 'Sales, cost, expenses and net profit are calculated automatically'],
  'Dan': ['С', 'From'],
  'Gacha': ['По', 'To'],
  'Tanlangan davr:': ['Выбранный период:', 'Selected period:'],
  'Jami tushum': ['Общая выручка', 'Total revenue'],
  'Mahsulot tannarxi': ['Себестоимость товаров', 'Cost of goods'],
  'Sof foyda': ['Чистая прибыль', 'Net profit'],
  'Yalpi foyda': ['Валовая прибыль', 'Gross profit'],
  'O\'rtacha chek': ['Средний чек', 'Average check'],
  'Jami chegirma': ['Общая скидка', 'Total discount'],
  'Savdolar soni': ['Количество продаж', 'Number of sales'],
  'Savdo dinamikasi': ['Динамика продаж', 'Sales trend'],
  'Kunlik tushum': ['Дневная выручка', 'Daily revenue'],
  'Oylik tushum (so\'nggi 24 oy)': ['Месячная выручка (последние 24 месяца)', 'Monthly revenue (last 24 months)'],
  'Eng ko\'p sotilgan mahsulotlar': ['Самые продаваемые товары', 'Best-selling products'],
  'Sotilgan miqdor bo\'yicha saralangan': ['Отсортировано по проданному количеству', 'Sorted by quantity sold'],
  'Sotilgan': ['Продано', 'Sold'],
  'Tushum': ['Выручка', 'Revenue'],
  'Foyda': ['Прибыль', 'Profit'],
  'To\'lov usullari': ['Способы оплаты', 'Payment methods'],
  'Savdo summasi bo\'yicha taqsimot': ['Распределение по сумме продаж', 'Breakdown by sales amount'],
  'Xarajatlar tarkibi': ['Структура расходов', 'Expense breakdown'],
  'Toifalar bo\'yicha': ['По категориям', 'By category'],
  'Davr savdolari': ['Продажи за период', 'Sales for the period'],
  'Bu davrda savdo bo\'lmagan': ['За этот период продаж не было', 'No sales in this period'],
  'Boshqa davrni tanlang yoki savdo kassasida yangi savdo yakunlang.': ['Выберите другой период или завершите новую продажу в кассе.', 'Choose another period or complete a new sale at the POS.'],
  'Ma\'lumot yo\'q.': ['Нет данных.', 'No data.'],
  'Tanlangan davrda xarajat yo\'q.': ['В выбранный период расходов нет.', 'No expenses in the selected period.'],
  'Tanlangan davrda sotilgan mahsulot yo\'q.': ['В выбранный период проданных товаров нет.', 'No products sold in the selected period.'],
  'Foyda va zarar tahlili': ['Анализ прибыли и убытков', 'Profit and loss analysis'],
  'Foyda marjasi': ['Маржа прибыли', 'Profit margin'],
  'Yalpi foyda minus xarajatlar': ['Валовая прибыль минус расходы', 'Gross profit minus expenses'],
  'Tushum minus tannarx': ['Выручка минус себестоимость', 'Revenue minus cost'],
  'Jami tushum / savdolar soni': ['Общая выручка / число продаж', 'Total revenue / number of sales'],
  'Sotilgan mahsulotlarning kelish narxi': ['Закупочная цена проданных товаров', 'Purchase cost of sold products'],
  'CSV yuklab olish': ['Скачать CSV', 'Download CSV'],
  'Hisobotni Telegramga yuborish': ['Отправить отчёт в Telegram', 'Send report to Telegram'],
  'Barcha filiallar': ['Все филиалы', 'All branches'],
  'Filial': ['Филиал', 'Branch'],
  'Tanlangan davrda savdo bo\'lmagan.': ['В выбранном периоде продаж не было.', 'No sales in the selected period.'],
  'Bu davrda savdo ma\'lumotlari yo\'q. Savdo yakunlangach, grafik shu yerda paydo bo\'ladi.': ['За этот период нет данных о продажах. После завершения продаж график появится здесь.', 'No sales data in this period. The chart will appear here after a sale is completed.'],

  // ---------- Sozlamalar ----------
  'Do\'kon ma\'lumotlari, xavfsizlik, zaxira nusxa va tizim boshqaruvi': ['Данные магазина, безопасность, резервная копия и управление системой', 'Store details, security, backup and system management'],
  'Do\'kon ma\'lumotlari': ['Данные магазина', 'Store details'],
  'Bu ma\'lumotlar savdo cheklarida ko\'rinadi.': ['Эти данные отображаются в чеках.', 'This information appears on receipts.'],
  'Do\'kon nomi *': ['Название магазина *', 'Store name *'],
  'Telefon raqami': ['Номер телефона', 'Phone number'],
  'Manzil': ['Адрес', 'Address'],
  'Chek oxiridagi matn': ['Текст в конце чека', 'Receipt footer text'],
  'PDF chekning eng pastida chop etiladi.': ['Печатается внизу PDF-чека.', 'Printed at the bottom of the PDF receipt.'],
  'Sozlamalarni saqlash': ['Сохранить настройки', 'Save settings'],
  'Chek namunasi': ['Образец чека', 'Receipt preview'],
  'Xavfsizlik': ['Безопасность', 'Security'],
  'Hisobingiz va parolingiz': ['Ваша учётная запись и пароль', 'Your account and password'],
  'Vaqtinchalik parol': ['Временный пароль', 'Temporary password'],
  'Parol o\'rnatilgan': ['Пароль установлен', 'Password set'],
  'Boshlang\'ich paroldan foydalanyapsiz. Uni almashtiring.': ['Вы используете начальный пароль. Смените его.', 'You are using the initial password. Change it.'],
  'Parolni o\'zgartirish': ['Изменить пароль', 'Change password'],
  'Zaxira nusxa': ['Резервная копия', 'Backup'],
  'Ma\'lumotlarni saqlab qo\'ying yoki tiklang': ['Сохраните или восстановите данные', 'Save or restore your data'],
  'Zaxira nusxasini yuklab olish': ['Скачать резервную копию', 'Download backup'],
  'Zaxiradan tiklash': ['Восстановить из копии', 'Restore from backup'],
  'Oxirgi zaxira:': ['Последняя копия:', 'Last backup:'],
  'hali olinmagan': ['ещё не сделана', 'not yet'],
  'Avtomatik zaxira': ['Автоматическая копия', 'Automatic backup'],
  'Qurilmada avtomatik zaxira nusxasi': ['Автоматическая копия на устройстве', 'Automatic on-device backup'],
  'Oxirgi mahalliy zaxira:': ['Последняя локальная копия:', 'Last local backup:'],
  'Mahalliy zaxiradan tiklash': ['Восстановить локальную копию', 'Restore local backup'],
  'Boshlang\'ich ma\'lumotlar': ['Начальные данные', 'Initial data'],
  'Namuna yuklash yoki bo\'sh bazadan boshlash': ['Загрузить пример или начать с пустой базы', 'Load a sample or start from an empty database'],
  'Namuna ma\'lumotlarni yuklash': ['Загрузить демо-данные', 'Load sample data'],
  'Namuna yuklash': ['Загрузить пример', 'Load sample'],
  'Biznes ma\'lumotlarini tozalash': ['Очистить бизнес-данные', 'Clear business data'],
  'Tozalash': ['Очистить', 'Clear'],
  'Tizim haqida': ['О системе', 'About'],
  'Ilova versiyasi va texnik ma\'lumotlar': ['Версия приложения и техническая информация', 'App version and technical details'],
  'Ilova': ['Приложение', 'App'],
  'Versiya': ['Версия', 'Version'],
  'Asosiy valyuta': ['Основная валюта', 'Base currency'],
  'Ma\'lumotlar bazasi': ['База данных', 'Database'],
  'Mahalliy baza': ['Локальная база', 'Local database'],
  'Interfeys tili': ['Язык интерфейса', 'Interface language'],
  'Til': ['Язык', 'Language'],
  'Tilni tanlang': ['Выберите язык', 'Choose a language'],
  'Tizim tili': ['Язык системы', 'System language'],
  'O\'zbekcha': ['Узбекский', 'Uzbek'],
  'Русский': ['Русский', 'Russian'],
  'English': ['English', 'English'],
  'Telegram hisoboti': ['Отчёт в Telegram', 'Telegram report'],
  'Kunlik hisobotni Telegram orqali avtomatik yuboring': ['Автоматически отправляйте ежедневный отчёт через Telegram', 'Send the daily report automatically via Telegram'],
  'Bot token': ['Токен бота', 'Bot token'],
  'Chat ID': ['Chat ID', 'Chat ID'],
  'Yuborish vaqti (Toshkent)': ['Время отправки (Ташкент)', 'Send time (Tashkent)'],
  'Har kuni soat': ['Ежедневно в', 'Every day at'],
  'Telegram hisobotini yoqish': ['Включить отчёт в Telegram', 'Enable Telegram report'],
  'Sinov xabari yuborish': ['Отправить тестовое сообщение', 'Send test message'],
  'Hozir yuborish': ['Отправить сейчас', 'Send now'],
  'Ulanishni o\'chirish': ['Отключить', 'Disconnect'],
  'Bot token saqlangan. O\'zgartirish uchun yangi token kiriting.': ['Токен бота сохранён. Введите новый токен, чтобы изменить.', 'Bot token is saved. Enter a new token to change it.'],
  'Bot token faqat serverda saqlanadi va boshqa qurilmalarga yuborilmaydi.': ['Токен бота хранится только на сервере и не отправляется на другие устройства.', 'The bot token is stored on the server only and is not sent to other devices.'],
  'Qanday ulanish kerak?': ['Как подключить?', 'How to connect?'],
  'BotFather orqali bot yarating, tokenni oling, botga /start yozing va chat ID ni kiriting.': ['Создайте бота в BotFather, получите токен, отправьте боту /start и введите chat ID.', 'Create a bot in BotFather, get the token, send /start to the bot and enter the chat ID.'],
  'Telegram': ['Telegram', 'Telegram'],
  'Filialni tanlang': ['Выберите филиал', 'Select branch'],
  'Asosiy filial': ['Основной филиал', 'Main branch'],
  'Yangi filial': ['Новый филиал', 'New branch'],
  'Filial nomi': ['Название филиала', 'Branch name'],
  'Filial manzili': ['Адрес филиала', 'Branch address'],
  'Filial telefoni': ['Телефон филиала', 'Branch phone'],
  'Faol filial': ['Активный филиал', 'Active branch'],
  'Filialni o\'chirish': ['Удалить филиал', 'Delete branch'],
  'Filial qo\'shish': ['Добавить филиал', 'Add branch'],
  'Har bir filial uchun alohida savdo, xarajat va hisobot yuritiladi.': ['Для каждого филиала ведутся отдельные продажи, расходы и отчёты.', 'Each branch keeps separate sales, expenses and reports.'],
  'Sotuvlar shu filialga yoziladi': ['Продажи записываются на этот филиал', 'Sales are recorded to this branch'],
  'Muhim amallar tarixi: savdolar, o\'zgartirishlar, xavfsizlik hodisalari.': ['История важных действий: продажи, изменения, события безопасности.', 'History of important actions: sales, changes, security events.'],
  'Tarixni yangilash': ['Обновить историю', 'Refresh history'],
  'Tarix faqat onlayn rejimda ko\'rinadi.': ['История доступна только онлайн.', 'History is available online only.'],
  'Hozircha yozuvlar yo\'q.': ['Записей пока нет.', 'No records yet.'],
  'Vaqt': ['Время', 'Time'],
  'Kim': ['Кто', 'Who'],
  'Amal': ['Действие', 'Action'],
  'Tafsilot': ['Детали', 'Details'],
  'Tarix yuklanmoqda...': ['Загрузка истории...', 'Loading history...'],
};

const NORMALIZE = (s: string) => s.replace(/[ʻʼ‘’`]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

const DICT: Dict = Object.fromEntries([...Object.entries(D), ...Object.entries(D2)].map(([k, v]) => [NORMALIZE(k), v]));

interface PatternRule {
  re: RegExp;
  ru: string;
  en: string;
}

// Dinamik matnlar uchun andozalar. $1, $2 — regex guruhlari.
const PATTERNS: PatternRule[] = [
  { re: /^(\d+) ta savdo$/, ru: '$1 продаж', en: '$1 sales' },
  { re: /^(\d+) ta savdo · (.+)$/, ru: '$1 продаж · $2', en: '$1 sales · $2' },
  { re: /^(\d+) ta mahsulot$/, ru: '$1 товаров', en: '$1 products' },
  { re: /^(\d+) ta mahsulot sotilgan$/, ru: 'Продано товаров: $1', en: 'Units sold: $1' },
  { re: /^(\d+) ta xil mahsulot · (.+)$/, ru: '$1 видов · $2', en: '$1 items · $2' },
  { re: /^(\d+) ta xodim$/, ru: '$1 сотрудников', en: '$1 employees' },
  { re: /^(\d+) ta mijoz$/, ru: '$1 клиентов', en: '$1 customers' },
  { re: /^(\d+) ta harakat topildi$/, ru: 'Найдено движений: $1', en: '$1 movements found' },
  { re: /^(\d+) ta mahsulot topildi$/, ru: 'Найдено товаров: $1', en: '$1 products found' },
  { re: /^(\d+) ta savdo topildi$/, ru: 'Найдено продаж: $1', en: '$1 sales found' },
  { re: /^Salom, (.+)!$/, ru: 'Здравствуйте, $1!', en: 'Hello, $1!' },
  { re: /^Sizga ruxsat etilgan eng katta chegirma: (.+)$/, ru: 'Максимальная разрешённая скидка: $1', en: 'Maximum allowed discount: $1' },
  { re: /^(\d+) ta tugagan$/, ru: 'Закончилось: $1', en: '$1 out of stock' },
  { re: /^(\d+) ta harakat$/, ru: '$1 движений', en: '$1 movements' },
  { re: /^(\d+) ta$/, ru: '$1 шт.', en: '$1' },
  { re: /^Qoldiq: (.+)$/, ru: 'Остаток: $1', en: 'Stock: $1' },
  { re: /^Savdoni yakunlash · (.+)$/, ru: 'Завершить продажу · $1', en: 'Complete sale · $1' },
  { re: /^Savatcha · (.+)$/, ru: 'Корзина · $1', en: 'Cart · $1' },
  { re: /^Chegirma \((.+)\)$/, ru: 'Скидка ($1)', en: 'Discount ($1)' },
  { re: /^Bugungi chegirma: (.+)$/, ru: 'Скидка сегодня: $1', en: "Today's discount: $1" },
  { re: /^Yalpi foyda: (.+) · Xarajat: (.+)$/, ru: 'Валовая прибыль: $1 · Расход: $2', en: 'Gross profit: $1 · Expenses: $2' },
  { re: /^(\d+) ta yuborilmagan amal$/, ru: 'Неотправленных действий: $1', en: '$1 unsent actions' },
  { re: /^Omborda faqat (.+) "(.+)" qoldi\.$/, ru: 'На складе осталось только $1 «$2».', en: 'Only $1 of "$2" left in stock.' },
  { re: /^"(.+)" omborda tugagan\.$/, ru: '«$1» закончился на складе.', en: '"$1" is out of stock.' },
  { re: /^"(.+)" savatchaga qo'shildi\.$/, ru: '«$1» добавлен в корзину.', en: '"$1" added to cart.' },
  { re: /^".+" shtrix-kodi bo'yicha faol mahsulot topilmadi\.$/, ru: 'Активный товар со штрих-кодом $& не найден.', en: 'No active product found for barcode $&.' },
  { re: /^Sizga ruxsat etilgan chegirma (.+)% dan oshib ketdi\.$/, ru: 'Превышена разрешённая скидка $1%.', en: 'You exceeded the allowed discount of $1%.' },
  { re: /^Omborda yetarli mahsulot yo'q\. Qoldiq: (.+)\.$/, ru: 'Недостаточно товара на складе. Остаток: $1.', en: 'Not enough stock. Available: $1.' },
  { re: /^Omborda yetarli mahsulot yo'q\. Mavjud qoldiq: (.+)\.$/, ru: 'Недостаточно товара на складе. Доступный остаток: $1.', en: 'Not enough stock. Available: $1.' },
  { re: /^(\d+) ta savdo · (\d+) ta mahsulot$/, ru: '$1 продаж · $2 товаров', en: '$1 sales · $2 products' },
  { re: /^(\d+) ta xil mahsulot · (\d+) ta$/, ru: '$1 видов · $2 шт.', en: '$1 items · $2' },
  { re: /^(\d+) ta xarajat yozuvi$/, ru: '$1 расходов', en: '$1 expense records' },
  { re: /^(\d+) ta xarajat$/, ru: '$1 расходов', en: '$1 expenses' },
  { re: /^(\d+) xil mahsulot · (\d+) ta$/, ru: '$1 видов товаров · $2 шт.', en: '$1 products · $2' },
  { re: /^(\d+) ta chek$/, ru: '$1 чеков', en: '$1 receipts' },
  { re: /^(\d+) ta yozuv$/, ru: '$1 записей', en: '$1 records' },
  { re: /^(\d+) ta filial$/, ru: '$1 филиалов', en: '$1 branches' },
  { re: /^(\d+) ta sotilgan$/, ru: 'Продано: $1', en: '$1 sold' },
  { re: /^(\d+) ta mahsulot tugagan$/, ru: 'Закончилось товаров: $1', en: '$1 products out of stock' },
  { re: /^Yetarli · (.+)$/, ru: 'Достаточно · $1', en: 'In stock · $1' },
  { re: /^Min: (.+)$/, ru: 'Мин.: $1', en: 'Min: $1' },
  { re: /^Minimal: (.+)$/, ru: 'Минимальный: $1', en: 'Minimum: $1' },
  { re: /^(\d+[\d\s.,]*) dona$/, ru: '$1 шт.', en: '$1 pcs' },
  { re: /^(\d+(?:[.,]\d+)?)% gacha$/, ru: 'до $1%', en: 'up to $1%' },
  { re: /^(\d+) xil$/, ru: 'Позиций: $1', en: 'Items: $1' },
  { re: /^Xarajat \((.+)\)$/, ru: 'Расход ($1)', en: 'Expense ($1)' },
  { re: /^Kirim \((.+)\)$/, ru: 'Приход ($1)', en: 'Inflow ($1)' },
  { re: /^Chiqim \((.+)\)$/, ru: 'Расход ($1)', en: 'Outflow ($1)' },
  { re: /^Jami \((\d+) ta\):$/, ru: 'Итого ($1 шт.):', en: 'Total ($1):' },
  { re: /^Natijalar \((\d+) ta\):$/, ru: 'Результаты ($1 шт.):', en: 'Results ($1):' },
  { re: /^Sof: (.+)$/, ru: 'Итого: $1', en: 'Net: $1' },
  { re: /^Jami tushum: (.+)$/, ru: 'Общая выручка: $1', en: 'Total revenue: $1' },
  { re: /^Savdo (.+)$/, ru: 'Продажа $1', en: 'Sale $1' },
  { re: /^(.+) · Asosiy filial$/, ru: '$1 · Основной филиал', en: '$1 · Main branch' },
  { re: /^Eng yangi 15 ta savdo ko'rsatildi\. Jami (\d+) ta savdo\.$/, ru: 'Показаны последние 15 продаж. Всего продаж: $1.', en: 'Showing the latest 15 sales. Total sales: $1.' },
  { re: /^Chek (.+), summa (.+)$/, ru: 'Чек $1, сумма $2', en: 'Receipt $1, amount $2' },
  { re: /^(.+) \(narx (\d+)\)$/, ru: '$1 (цена $2)', en: '$1 (price $2)' },
  { re: /^(.+), rol: (.+)$/, ru: '$1, роль: $2', en: '$1, role: $2' },
  { re: /^Do'kon nomi: (.+)$/, ru: 'Название магазина: $1', en: 'Store name: $1' },
  { re: /^(.+): in (\d+)$/, ru: '$1: приход $2', en: '$1: in $2' },
];

export function translateText(lang: Lang, raw: string): string {
  if (lang === 'uz') return raw;
  const text = NORMALIZE(raw);
  if (!text) return raw;
  const hit = DICT[text];
  if (hit) return lang === 'ru' ? hit[0] : hit[1];
  for (const rule of PATTERNS) {
    const m = rule.re.exec(text);
    if (m) {
      const template = lang === 'ru' ? rule.ru : rule.en;
      return template.replace(/\$(\d)|\$&/g, (all, idx) => {
        if (all === '$&') return m[0];
        const group = m[Number(idx)] ?? '';
        // Guruh ichida ham tarjima bo'lishi mumkin (masalan: "1 ta savdo · 1 ta mahsulot").
        return translateText(lang, group);
      });
    }
  }
  // Tinish belgilari va qavslarni ajratib, o'rtasini tarjima qilamiz: "Xarajat (" kabi bo'laklar uchun.
  const pm = /^([^\p{L}\p{N}]+)?([\s\S]*?)([^\p{L}\p{N}]+)?$/u.exec(text);
  if (pm && pm[2] && pm[2] !== text) {
    const inner = translateText(lang, pm[2]);
    if (inner !== pm[2]) return `${pm[1] ?? ''}${inner}${pm[3] ?? ''}`;
  }
  return raw;
}

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (text: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

// DOM tarjimon uchun asl (o'zbekcha) matnlar. Til almashganda shu yerdan tiklanadi.
const textOriginals = new WeakMap<Text, string>();
const attrOriginals = new WeakMap<Element, Record<string, string>>();
const I18N_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'] as const;

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'ru' || saved === 'en' || saved === 'uz') return saved;
    } catch {
      // ignore
    }
    return 'uz';
  });

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    setUtilLang(lang);
    document.documentElement.lang = lang === 'uz' ? 'uz' : lang === 'ru' ? 'ru' : 'en';
  }, [lang]);

  // DOM tarjimon: butun interfeysni (eski sahifalar ham) tanlangan tilga o'giradi.
  useEffect(() => {
    const ATTRS = I18N_ATTRS;
    const SKIP = 'script,style,noscript,textarea,[data-i18n-skip],.mono';

    // Til almashganda avval asl o'zbekcha matnlarni tiklaymiz.
    const restoreOriginals = () => {
      const root = document.body;
      if (!root) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const orig = textOriginals.get(node as Text);
        if (orig !== undefined && node.nodeValue !== orig) node.nodeValue = orig;
        node = walker.nextNode();
      }
      root.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach((el) => {
        const saved = attrOriginals.get(el);
        if (!saved) return;
        for (const attr of ATTRS) {
          const orig = saved[attr];
          if (orig !== undefined && el.getAttribute(attr) !== orig) el.setAttribute(attr, orig);
        }
      });
    };
    restoreOriginals();

    const translateNode = (node: Text) => {
      const parent = node.parentElement;
      if (!parent || parent.closest(SKIP)) return;
      const cur = node.nodeValue ?? '';
      if (!cur.trim()) return;
      let orig = textOriginals.get(node);
      if (orig === undefined) {
        orig = cur;
        textOriginals.set(node, orig);
      } else if (
        cur !== orig &&
        cur !== translateText(lang, orig) &&
        // Boshqa tilga qilingan eski tarjimani yangi asl matn deb qabul qilmaymiz.
        cur !== translateText('ru', orig) &&
        cur !== translateText('en', orig)
      ) {
        // React asl matnni yangiladi — uni yangi asl matn sifatida qabul qilamiz.
        orig = cur;
        textOriginals.set(node, orig);
      }
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(orig);
      if (!m) return;
      const core = m[2];
      const translated = translateText(lang, core);
      const next = `${m[1]}${translated}${m[3]}`;
      if (cur !== next) node.nodeValue = next;
    };

    const translateAttrs = (el: Element) => {
      if (el.closest('[data-i18n-skip]')) return;
      let saved = attrOriginals.get(el);
      if (!saved) {
        saved = {};
        attrOriginals.set(el, saved);
      }
      for (const attr of ATTRS) {
        const rawVal = el.getAttribute(attr);
        if (rawVal === null || !rawVal.trim()) continue;
        let orig = saved[attr];
        if (orig === undefined) {
          orig = rawVal;
          saved[attr] = orig;
        } else if (
          rawVal !== orig &&
          rawVal !== translateText(lang, orig) &&
          rawVal !== translateText('ru', orig) &&
          rawVal !== translateText('en', orig)
        ) {
          orig = rawVal;
          saved[attr] = orig;
        }
        const next = translateText(lang, orig);
        if (rawVal !== next) el.setAttribute(attr, next);
      }
    };

    let scheduled = false;
    let rafId = 0;
    const run = () => {
      scheduled = false;
      rafId = 0;
      const root = document.body;
      if (!root) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        translateNode(node as Text);
        node = walker.nextNode();
      }
      const elements = root.querySelectorAll('[placeholder],[title],[aria-label],[alt]');
      elements.forEach(translateAttrs);
      document.title = "Universal do'kon menejeri";
    };
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      rafId = window.requestAnimationFrame(run);
    };

    run();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });
    return () => {
      observer.disconnect();
      // Til almashganda eski rejaga rejalashtirilgan tarjima ishlamasin.
      if (rafId) window.cancelAnimationFrame(rafId);
      scheduled = false;
      rafId = 0;
    };
  }, [lang]);

  const value = useMemo<I18nValue>(
    () => ({ lang, setLang, t: (text: string) => translateText(lang, text) }),
    [lang, setLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n faqat I18nProvider ichida ishlatiladi.');
  return ctx;
}
