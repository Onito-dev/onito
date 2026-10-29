# انتقال داده‌ها از ووکامرس به اونیتو

این سند نحوهٔ انتقال داده‌های فروشگاه قبلی (وردپرس + ووکامرس) به دیتابیس جدید
اونیتو (PostgreSQL + Prisma) را مستند می‌کند. ابزار انتقال، اسکریپت
[`scripts/import-woocommerce.mjs`](../scripts/import-woocommerce.mjs) است.

## منبع داده (فروشگاه قبلی)

- خروجی phpMyAdmin از دیتابیس `bqvdfaiw_onito` (MySQL 8، همهٔ مبالغ به تومان/IRT)
- ووکامرس با **HPOS** فعال (سفارش‌ها در `wp_wc_orders`، نه `wp_posts`)
- ورود مشتریان با افزونهٔ **Digits/Pinova** → شماره موبایل در `wp_usermeta`
  (`pinova_mobile` یا `billing_phone`)
- **دو سیستم اقساط موازی** روی سایت قبلی:
  1. افزونهٔ اختصاصی اقساط → جدول `wp_wc_installment_orders`
     (هر قسط: مبلغ، تاریخ سررسید، وضعیت `completed/pending`)
  2. افزونهٔ **YITH Deposits** (`wcdp_payment`) → برنامهٔ پرداخت سریالایز‌شدهٔ PHP
     در متای سفارش `_wc_deposits_payment_schedule` + سفارش‌های فرزند
- کیف پول: افزونهٔ **TIV Wallet** → `wp_woo_wallet_transactions`

## نگاشت به دیتابیس جدید

| منبع (ووکامرس) | مقصد (اونیتو) | نکته |
|---|---|---|
| `wp_users` + `wp_usermeta` | `users` + `customers` + `user_roles` | شماره‌ها نرمال می‌شوند به `09xxxxxxxxx`؛ `wp_user_id` برای idempotency ذخیره می‌شود. ادمین/فروشنده‌ها وارد CRM نمی‌شوند. |
| تلفن مهمان‌ها در `wp_wc_order_addresses` | `users`/`customers` بدون `wp_user_id` | مشتری مهمان با شمارهٔ فاکتور ساخته می‌شود. |
| `wp_wc_orders` (`type=shop_order`) | `orders` | شماره سفارش: `WP-<id>`؛ ستون `wp_order_id` مرجع اصلی. سفارش‌های `trash` رد می‌شوند. |
| `wp_woocommerce_order_items` (+itemmeta) | `order_items` | محصولی که در کاتالوگ نباشد به‌صورت محصول placeholder با `status='draft'` و `sku='wp-<id>'` ساخته می‌شود؛ در گزارش‌ها دیده می‌شود و در فروشگاه منتشر نمی‌شود (انتشارات: iran-games). |
| `wp_wc_order_addresses` (shipping→billing) | `customer_addresses` | آدرس تکراری برای یک مشتری دوباره ذخیره نمی‌شود. |
| `_wc_deposits_payment_schedule` (YITH) | `payment_installments` + `payment_plans` | پلن با slug `wp-yith-<order>`؛ پیش‌پرداخت + اقساط، status بر اساس متاهای paid. |
| `wp_wc_installment_orders` (افزونهٔ اختصاصی) | `payment_installments` + `payment_plans` | پلن با slug `wp-inst-<order>`؛ `completed→paid`، سررسید گذشته→`overdue`. |
| پرداخت‌های انجام‌شده | `payments` (`status='succeeded'`) | با `reference_id` یکتا (`wp-inst-<id>`، `wp-yith-<order>-<n>`، `wp-order-<id>`). |
| `wp_woo_wallet_transactions` | `wallets` + `wallet_transactions` | موجودی کیف پول از روی تراکنش‌ها بازمحاسبه می‌شود. |
| — | `order_events` | برای هر سفارش یک رخداد «ایمپورت از ووکامرس» ثبت می‌شود. |
| — | `customers` (aggregates) | `total_orders`، `total_spent_toman`، `first/last_order_at`، `outstanding_toman` بازمحاسبه می‌شود. |

قاعدهٔ مهم: اگر برای یک سفارش **هر دو** سیستم اقساط برنامه ثبت کرده باشند، فقط
برنامهٔ افزونهٔ اختصاصی وارد می‌شود (مرجع اصلی) تا مبلغ‌ها دوبار شمرده نشوند.

## پیش‌نیازها

```bash
# 1) دامپ MySQL را در MariaDB محلی (XAMPP) بریزید:
#    utf8mb4_0900_ai_ci → utf8mb4_general_ci (سازگاری با MariaDB)
sed "s/utf8mb4_0900_ai_ci/utf8mb4_general_ci/g" onito.sql > onito-mariadb.sql
"C:\xampp\mysql\bin\mysql.exe" -u root -e "CREATE DATABASE IF NOT EXISTS wp_onito CHARACTER SET utf8mb4"
"C:\xampp\mysql\bin\mysql.exe" -u root --default-character-set=utf8mb4 wp_onito < onito-mariadb.sql

# 2) Postgres مقصد باید schema کامل داشته باشد:
cd apps/backend && npx prisma migrate deploy && npm run db:seed

# 3) وابستگی اسکریپت:
npm i -D mysql2
```

## اجرا

```bash
node scripts/import-woocommerce.mjs --dry-run   # فقط تست — در انتها ROLLBACK می‌شود
node scripts/import-woocommerce.mjs             # اجرای واقعی
node scripts/import-woocommerce.mjs --reset     # پاک‌سازی خروجی اجرای قبلی + اجرای مجدد
node scripts/import-woocommerce.mjs --reset-only # فقط پاک‌سازی
```

اسکریپت **idempotent** است؛ اجرای تکراری چیزی را دوباره نمی‌سازد (سفارش‌ها با
`order_number`، اقساط با `(plan, number)`، آیتم‌ها با `(title, line_total)` و
تراکنش کیف پول با `(customer, title, amount, date)` چک می‌شوند). کل اجرا داخل
یک تراکنش است؛ خطای میانی = بدون تغییر.

## نتیجهٔ اجرا روی دامپ ۲۰۲۶-۰۹-۱۰

| داده | تعداد |
|---|---|
| مشتریان (ثبت‌نامی + مهمان) | 167 (+۵ adopt از داده دمو) |
| سفارش‌ها (`WP-*`) | 313 (۱۸ رد شده: بدون هیچ آدرس/تماس) |
| اقلام سفارش | 317 |
| محصولات placeholder | 14 |
| اقساط | 736 → 386 paid / 154 overdue / 196 pending |
| پرداخت‌های موفق | 484 |
| تراکنش کیف پول | 4 |

وضعیت سفارش‌ها پس از نگاشت: `pending_payment/partially_paid=110`،
`cancelled/rejected=81`، `processing=64`، `completed/paid=43`، …
(سفارش‌های `wc-partially-paid` ووکامرس به `pending_payment` + `partially_paid` می‌روند.)

## نکات و محدودیت‌ها

- مبلغ‌ها **تومان**‌اند؛ ارز منبع IRT بوده و مستقیم نگاشت شده است.
- تخفیف/هزینه ارسال ریز سفارش‌های قدیمی در `wp_wc_order_operational_data`
  هست ولی جمع کل در `total_amount` کامل‌تر است؛ فعلاً
  `discount_toman=0` و `shipping_fee_toman=0` ثبت می‌شود و فقط جمع نهایی
  نگه داشته می‌شود. در صورت نیاز بعداً از `_wc_deposits_deposit_breakdown`
  قابل استخراج است.
- مشتریانی که شمارهٔ موبایل معتبر نداشتند با شمارهٔ ساختگی `wp-<id>` ساخته
  می‌شوند تا اکانتشان گم نشود. این حساب‌ها با هیچ شماره‌ای پیدا نمی‌شوند و
  باید دستی تعمیر شوند — به بخش «تعمیر حساب‌های واردشده» پایین‌تر مراجعه کنید.
- شماره‌های داخل `orders.recipient_phone` و `customer_addresses.phone` عیناً
  به همان شکل ووکامرس (`98930…`، `+98930…`) ذخیره می‌شوند چون شمارهٔ تحویل‌گیرنده
 ‌اند و لزوماً شمارهٔ ورود حساب نیستند.
- رمز عبور ووکامرس منتقل نمی‌شود؛ ورود مشتریان با OTP پیامکی است.
- `panel.login` به نقش `customer` اضافه می‌شود تا مشتریان وارد شده بتوانند
  پنل را ببینند.
- محصولات placeholder با عنوان «… (واردات ووکامرس)» و `status='draft'`
  ذخیره شده‌اند؛ هر کدام را که در کاتالوگ جدید دارید، از پنل ادمین ویرایش و
  `draft→active` کنید یا اقلام سفارش‌های قدیمی را به محصول اصلی متصل کنید.
- کیف پول فقط «اعتبار» (credit) وارد شده است؛ کیف پول‌های دموی قبلی دست‌نخورده‌اند.

## اصلاح سفارش‌های قسطی واردشده

مهاجرت `20261029180000_legacy_installment_orders` رکوردهای دارای عنوان دقیق
`Installment #N for Order #ID` را با سفارش اصلی تطبیق می‌دهد. فقط مشتری یکسان،
یک قلم خرید، شماره‌های قسط پیوسته و جمع مبلغ مطابق فاکتور برای اصلاح کافی است؛
تاریخچه ویرایش‌شده یا مبهم دست‌نخورده می‌ماند.

رکورد مبدأ با `parent_order_id` حفظ می‌شود و در فهرست سفارش‌ها، حساب مشتری و
گزارش‌ها خرید مستقلی محسوب نمی‌شود. مبلغ و پرداخت هر مرحله به برنامه اقساط سفارش
اصلی وصل می‌شود؛ مبلغ دریافتی و وضعیت لغو سفارش اصلی تغییر نمی‌کند. تاریخ سررسید
نامشخص حدس زده نمی‌شود. اجرای مجدد مهاجرت قسط یا پرداخت تکراری نمی‌سازد.

محصولات واقعیِ واردشده که خودکار بایگانی شده بودند به پیش‌نویس برمی‌گردند؛
بایگانی ثبت‌شده توسط مدیر و محصولات مصنوعی اقساط/شارژ کیف پول حفظ می‌شوند.
در ایمپورت‌های جدید نیز قسط‌های مصنوعی خرید مستقلی نمی‌سازند و وضعیت ناشناخته
افزونه به «در حال بررسی» نگاشت می‌شود، نه لغو خودکار.

آزمون اصلاح روی یک اسکیمای جدا در PostgreSQL محلی اجرا می‌شود:

```bash
npm run test:orders:legacy-installments
```

## تعمیر حساب‌های واردشده

ورود فروشگاه، حساب را با شمارهٔ موبایلی که کاربر می‌نویسد پیدا می‌کند. اگر
`users.phone` با فرمت دیگری ایمپورت شده باشد (`+98912…`، `98912…`،
`0912 345 6789`، ارقام فارسی) یا اصلاً شماره واقعی ذخیره نشده باشد (`wp-<id>`)،
آن حساب برای ورود نامرئی می‌شود: مشتری «کاربر جدید» دیده می‌شود و برایش حساب
دوم ساخته می‌شود و سفارش‌ها/کیف پول/آدرس‌هایش روی حساب قدیمی پنهان می‌مانند
(حساب قدیمی حذف نمی‌شود).

مسیر ورود دیگر همهٔ این فرمت‌ها را می‌شناسد، پس ایمپورت بعدی چنین مشکلی نمی‌سازد.
برای ردیف‌های قبلی، ابزار گزارش/تعمیر را اجرا کنید:

```bash
# گزارش (هیچ چیزی نوشته نمی‌شود)
node scripts/repair-legacy-accounts.mjs

# نرمال‌سازی فرمت شماره‌ها (اول بکاپ بگیرید)
node scripts/repair-legacy-accounts.mjs --apply
```

این ابزار **هیچ‌وقت حذف یا ادغام نمی‌کند**؛ بخش‌های گزارش:

1. شماره‌های غیراستاندارد (قابل اصلاح خودکار با `--apply`)
2. شماره‌های غیراستاندارد که فرم استانداردشان توسط حساب دیگری گرفته شده
   (نیاز به ادغام دستی)
3. حساب‌های تکراری که یک شمارهٔ اشتراک دارند، همراه با مقدار دادهٔ هرکدام
   (کدام «نگه‌دار» باشد بر اساس تاریخچه پیشنهاد می‌شود)
4. حساب‌های `wp-<id>` همراه با شماره‌های واقعی که در آدرس/سفارش خودشان دیده
   می‌شود و دستور `UPDATE` پیشنهادی برای انجام دستی
5. حساب‌هایی که ردیف CRM (`customers`) ندارند و بنابراین سفارشی نمی‌بینند

## انتقال به سرور اصلی (production)

اسکریپت `DATABASE_URL` را از `apps/backend/.env` می‌خواند؛ برای اجرا روی سرور:

```bash
DATABASE_URL="postgres://user:pass@host:5432/onito" node scripts/import-woocommerce.mjs
```

یا: همین خروجی را روی دیتابیس محلی اجرا کنید و سپس با
[`scripts/migrate-db.mjs`](migrate-db.md) کل دیتابیس را به سرور منتقل کنید.
