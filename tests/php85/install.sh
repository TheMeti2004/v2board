#!/bin/sh
set -eu
cd /var/www/html
test ! -e vendor
test ! -e .env
test ! -e bootstrap/cache/config.php

case "$1" in
    development) set -- ;;
    production) set -- --no-dev ;;
    *) exit 2 ;;
esac

sha256sum composer.lock > /tmp/lock.sha256
mkdir -p bootstrap/cache storage/logs storage/app/public storage/framework/cache storage/framework/views storage/framework/sessions
composer --version
composer validate --strict --no-plugins
composer install --no-progress --no-interaction --no-plugins --prefer-dist "$@"
composer dump-autoload --optimize --strict-psr --no-plugins --no-scripts "$@"
composer check-platform-reqs "$@"
if [ "$#" = 0 ]; then
    find app library routes database tests -type f -name '*.php' \
        -exec php -d error_reporting=-1 -d display_errors=1 -l {} + > /tmp/lint
    if grep -v -E '^No syntax errors detected|^$' /tmp/lint; then exit 1; fi
    vendor/bin/phpunit --version
    export VERIFY_MODE=development
else
    test ! -e vendor/bin/phpunit
    export VERIFY_MODE=production
fi

php tests/php85/runtime.php
php-fpm -t
php-fpm -D
# A request to an actual FPM worker exercises its own PHP configuration.
SCRIPT_FILENAME="$PWD/tests/php85/runtime.php" REQUEST_METHOD=GET SCRIPT_NAME=/runtime.php \
    cgi-fcgi -bind -connect 127.0.0.1:9000 > /tmp/fpm-response
php tests/php85/runtime.php --compare-fpm

chown -R www-data:www-data bootstrap/cache storage
php artisan --version
php artisan tinker --execute='echo "panel-".app()->version();' | grep -q '^panel-13\.'
echo "Tinker 3 booted Laravel 13."
php tests/php85/application.php
SCRIPT_FILENAME="$PWD/tests/php85/application.php" REQUEST_METHOD=GET SCRIPT_NAME=/application.php \
    cgi-fcgi -bind -connect 127.0.0.1:9000 > /tmp/health-response
if grep -qi '^Status:' /tmp/health-response || ! grep -qx 'v2board-health-ok fpm-fcgi' /tmp/health-response; then
    cat /tmp/health-response
    exit 1
fi
echo "PHP-FPM health OK (HTTP 200, MySQL and Redis) $VERIFY_MODE"
if [ "$VERIFY_MODE" = development ]; then
    export APP_URL=http://127.0.0.1:18080 REDIS_QUEUE=ui_e2e REDIS_PREFIX=v2board_upgrade_
    export CACHE_DRIVER=redis
    export E2E_RUN="$(php -r 'echo bin2hex(random_bytes(10));')"
    export E2E_PASSWORD="$(php -r 'echo bin2hex(random_bytes(24));')"
    php tests/e2e/start.php backend
else
    php tests/backend/check.php compatibility
fi
sha256sum -c /tmp/lock.sha256
