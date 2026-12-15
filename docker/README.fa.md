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

## مسیر درخواست و تغییر کد

- web درخواست مرورگر را می‌گیرد. Nginx فایل‌های ثابت را مستقیم می‌خواند و درخواست‌های برنامه را به PHP-FPM در app می‌دهد.
- app کد Laravel را از پوشهٔ همین پروژه می‌خواند. اولین مسیرها را در routes/web.php ببینید.
- mysql داده‌های دائمی را نگه می‌دارد. redis برای کش، نشست و صف استفاده می‌شود. فقط وب روی ویندوز پورت منتشر می‌کند.
- horizon کارهای صف را پردازش می‌کند. scheduler هر دقیقه برنامهٔ زمانی app/Console/Kernel.php را بررسی می‌کند.
- برای دیدن فرمان‌های Laravel از `docker compose exec app php artisan list` استفاده کنید. مثل اجرای manage.py در یک محیط آماده است.
- پس از تغییر کد پردازش‌های طولانی، `docker compose restart horizon scheduler` را اجرا کنید. پس از تغییر تنظیمات کش‌شده، `docker compose exec app php artisan config:clear` را هم اجرا کنید.
- پس از تغییر Dockerfile، `docker compose build app` و سپس `docker compose up -d` را اجرا کنید. سه سرویس PHP از یک Image مشترک استفاده می‌کنند.
- ایمیل‌ها با تنظیم اولیه در لاگ ثبت می‌شوند. از انتشار لاگ‌ها و فایل‌های رمز خودداری کنید.
