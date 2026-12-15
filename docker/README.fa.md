# اجرای محلی V2Board با Docker Desktop

دستورها را در PowerShell و از ریشهٔ مخزن اجرا کنید. Docker Desktop باید روشن باشد.
این محیط برای توسعه روی همین سیستم است. Laravel 8 و چند وابستگی قدیمی هشدار امنیتی دارند. از داده و رمز واقعی استفاده نکنید و پورت وب را عمومی نکنید.

## کار روزمره

```powershell
docker compose up -d
docker compose ps
docker compose logs -f --tail 30 app web
```

با Ctrl+C فقط نمایش لاگ متوقف می‌شود. برای توقف تمام سرویس‌ها از دستور زیر استفاده کنید.

```powershell
docker compose down
```

داده‌های MySQL و Redis و پوشهٔ vendor در Volume نگهداری می‌شوند. گزینهٔ `-v` همراه down این داده‌ها را حذف می‌کند. فایل‌های محلی `.env` و `.local-admin.txt` را خصوصی نگه دارید. رمز دیتابیس هنگام ساخت اولیه تنظیم می‌شود و ویرایش .env به‌تنهایی آن را تغییر نمی‌دهد.

## مدیریت اختیاری دیتابیس با phpMyAdmin

برای اجرای پروژه همراه با ابزار مدیریت دیتابیس از پروفایل `tools` استفاده کنید.

```powershell
docker compose --profile tools up -d
```

در [phpMyAdmin محلی](http://127.0.0.1:8081/) با مقادیر `DB_USERNAME` و `DB_PASSWORD` از فایل `.env` وارد شوید. این حساب با مدیر پنل V2Board فرق دارد. سرویس از طریق شبکهٔ داخلی Docker به `mysql` وصل می‌شود و پورت وب آن فقط روی همین کامپیوتر در دسترس است.

اجرای عادی Compose این ابزار را راه‌اندازی نمی‌کند. اگر قبلاً روشن شده، برای توقف فقط همین سرویس از دستور اول و برای توقف کل پروژه همراه ابزارها از دستور دوم استفاده کنید.

```powershell
docker compose --profile tools stop phpmyadmin
docker compose --profile tools down
```

## ساخت روی یک سیستم تازه

این بخش فقط برای کلون جدید و دیتابیس خالی است. اسکریپت اول از روی .env.example تنظیمات می‌سازد و فایل موجود را بازنویسی نمی‌کند.

```powershell
./docker/setup.ps1
docker compose config -q
docker compose build app
docker compose up -d --wait mysql redis
```

MySQL هنگام ساخت Volume خالی فایل database/install.sql را وارد می‌کند. این فایل دستور حذف جدول دارد. آن را روی دیتابیس موجود اجرا نکنید.

اگر composer.lock موجود است، وابستگی‌های قفل‌شده را نصب کنید.

```powershell
docker compose run --rm --no-deps app composer install --prefer-dist --no-interaction
```

این فورک composer.lock را به Git اضافه نمی‌کند. اگر فایل وجود ندارد، ابتدا نصب عادی را امتحان کنید. در صورت مسدود شدن نسخه‌های قدیمی، اولویت با ارتقای وابستگی‌هاست. فقط برای بازسازی محلی این نسخه با پذیرش ریسک هشدارها، دستور زیر محدودیت امنیتی را برای همان یک اجرا کنار می‌گذارد و فایل قفل محلی می‌سازد.

```powershell
docker compose run --rm --no-deps app composer update --no-security-blocking --prefer-dist --no-interaction
docker compose run --rm --no-deps app composer audit
```

پس از نصب وابستگی‌ها، برنامه و حساب مدیریت محلی را راه‌اندازی کنید.

```powershell
docker compose up -d
docker compose exec app php docker/local-admin.php
docker compose exec app php artisan horizon:status
docker compose logs --tail 20 scheduler
```

پنل کاربری روی http://127.0.0.1:8080 باز می‌شود. نشانی پنل مدیر و رمز اولیه در .local-admin.txt هستند. اجرای مجدد اسکریپت مدیر، حساب موجود را تغییر نمی‌دهد. پس از تغییر رمز، فایل همچنان رمز اولیه را دارد.

## ساخت داده‌های آموزشی

در محیط local با میزبان mysql و دیتابیس v2board، بعد از راه‌اندازی پروژه دستورهای زیر را اجرا کنید. دستور اول فهرست کلاس‌های Composer را برای پوشهٔ database/seeds به‌روز می‌کند.

```powershell
docker compose exec app composer dump-autoload --no-scripts
docker compose exec app php artisan db:seed --class=LocalDemoSeeder
```

این داده‌ها شامل یک گروه Local Demo، سه پلن، ده کاربر، هشت سفارش تکمیل‌شده و دو سفارش لغوشده، سه تیکت با پیام و دو اطلاعیه هستند. سفارش‌های نمونه در آمار محلی دیده می‌شوند. هیچ پرداختی انجام نمی‌شود. اطلاعات ورود اولین کاربر در `.local-demo.txt` است. این فایل را خصوصی نگه دارید.

تا وقتی گروه Local Demo وجود دارد، اجرای دوباره هیچ رکوردی را تغییر نمی‌دهد و ردیف‌های حذف‌شده را هم بازسازی نمی‌کند.

در phpMyAdmin دیتابیس v2board و سپس تب SQL را انتخاب کنید. این پرس‌وجو با استفاده از شناسه‌های کاربر و پلن، اطلاعات هر سفارش را از سه جدول کنار هم نشان می‌دهد.

```sql
SELECT o.trade_no, u.email, p.name, o.status
FROM v2_order AS o
JOIN v2_user AS u ON u.id = o.user_id
JOIN v2_plan AS p ON p.id = o.plan_id
WHERE o.trade_no LIKE 'LOCAL-DEMO-%'
ORDER BY o.trade_no;
```

## مسیر درخواست و تغییر کد

- web درخواست مرورگر را می‌گیرد. Nginx فایل‌های ثابت را مستقیم می‌خواند و درخواست‌های برنامه را به PHP-FPM در app می‌دهد.
- app کد Laravel را از پوشهٔ همین پروژه می‌خواند. اولین مسیرها را در routes/web.php ببینید.
- mysql داده‌های دائمی را نگه می‌دارد. redis برای کش، نشست و صف استفاده می‌شود. فقط وب روی ویندوز پورت منتشر می‌کند.
- horizon کارهای صف را پردازش می‌کند. scheduler هر دقیقه برنامهٔ زمانی app/Console/Kernel.php را بررسی می‌کند.
- برای دیدن فرمان‌های Laravel از `docker compose exec app php artisan list` استفاده کنید. مثل اجرای manage.py در یک محیط آماده است.
- پس از تغییر کد پردازش‌های طولانی، `docker compose restart horizon scheduler` را اجرا کنید. پس از تغییر تنظیمات کش‌شده، `docker compose exec app php artisan config:clear` را هم اجرا کنید.
- پس از تغییر Dockerfile، `docker compose build app` و سپس `docker compose up -d` را اجرا کنید. سه سرویس PHP از یک Image مشترک استفاده می‌کنند.
- ایمیل‌ها با تنظیم اولیه در لاگ ثبت می‌شوند. از انتشار لاگ‌ها و فایل‌های رمز خودداری کنید.
