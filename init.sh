#!/bin/sh
# A new PHP-FPM installation only. Existing installations use the release procedure.
set -eu
cd "$(dirname "$0")"
for path in .env .env.backup .local-admin.txt .local-demo.txt bootstrap/cache/config.php config/v2board.php; do
    if [ -e "$path" ] || [ -L "$path" ]; then
        echo "Existing configuration detected. See docs/release.md for upgrades." >&2
        exit 1
    fi
done
if [ ! -s composer.lock ] || [ ! -s composer.json ]; then
    echo "A complete checkout with composer.lock is required." >&2
    exit 1
fi
unset COMPOSER COMPOSER_VENDOR_DIR
case "$(composer --no-plugins --no-scripts --version --no-ansi)" in
    "Composer version 2."*) ;;
    *) echo "Install a trusted Composer 2 binary on PATH first." >&2; exit 1 ;;
esac
composer validate --no-plugins --no-scripts --no-interaction
# The project post-autoload-dump hook rebuilds Laravel's provider list without dev packages.
composer install --no-dev --prefer-dist --no-plugins --no-interaction
composer check-platform-reqs --no-dev --no-plugins --no-scripts
exec php artisan v2board:install
