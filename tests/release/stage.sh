#!/bin/sh
set -eu
test "$APP_ENV" = testing
test "$DB_DATABASE" = v2board_e2e
test "$DB_HOST" = test-mysql
test "$PWD" = /site
test "$COMPOSER_DISABLE_NETWORK" = 1

case "$1" in
    "$PREVIOUS") export COMPOSER=composer.json; test "$COMPOSER_CACHE_DIR" = /cache82 ;;
    "$CANDIDATE") export COMPOSER=docker/php85/composer.json; test "$COMPOSER_CACHE_DIR" = /cache85 ;;
    *) exit 1 ;;
esac
id="$1"
dir="/site/releases/$id"
mkdir -p releases
mkdir "$dir"
cd "$dir"
if [ "$METHOD" = git ] && [ "$id" = "$CANDIDATE" ]; then
    tar -xf /input/source.tar
    tar -xzf /input/assets.tar.gz
else
    tar -xzf "/input/$id.tar.gz"
fi
php /tool/scripts/release.php verify "$dir" "$id" "$(cat "/input/$id.pin")" >&2
test -f "${COMPOSER%.json}.lock"
test ! -e vendor
composer validate --no-plugins --no-scripts --quiet
composer install --no-dev --no-progress --no-interaction --no-scripts --no-plugins --prefer-dist -q
composer check-platform-reqs --no-dev --no-plugins --no-scripts -q
composer licenses --no-dev --no-plugins --no-scripts --format=json > /tmp/licenses.json
mkdir "$VIEW_COMPILED_PATH"
chown www-data:www-data "$VIEW_COMPILED_PATH"
php /checks/installed.php
