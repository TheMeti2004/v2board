#!/bin/sh
set -eu
test "$APP_ENV" = testing
test "$DB_DATABASE" = v2board_e2e
test "$DB_HOST" = test-mysql
test "$PWD" = /site
test "$COMPOSER_DISABLE_NETWORK" = 1

id=$1
profile=$(cat "/input/$id.profile")
case "$id" in
    "$PREVIOUS") test "$COMPOSER_CACHE_DIR" = /previous-cache; method=package
        if [ "$TRIAL_P12" = 1 ]; then method=$METHOD; fi
        if [ "$profile" = p8-php85 ]; then method=git; fi ;;
    "$CANDIDATE") test "$COMPOSER_CACHE_DIR" = /candidate-cache; method=$METHOD ;;
    *) exit 1 ;;
esac
case "$profile" in
    root) export COMPOSER=composer.json ;;
    p8-php85) export COMPOSER=docker/php85/composer.json ;;
    *) exit 1 ;;
esac
dir="/site/releases/$id"
mkdir -p releases
mkdir "$dir"
cd "$dir"
if [ "$method" = git ]; then
    tar -xf "/input/$id.tar"
    tar -xzf "/input/$id-assets.tar.gz"
else
    tar -xzf "/input/$id.tar.gz"
fi
# Git and Windows tar can preserve group or world write bits on export.
chmod -R go-w .
pin=$(cat "/input/$id.pin")
verify() {
    php /tool/scripts/release.php verify "$dir" "$id" "$pin"
}
verify >&2
test ! -e vendor
if [ "$id" = "$CANDIDATE" ]; then
    # A valid release.json must not make an extra private file acceptable.
    test ! -e .env
    (set -C; printf 'TRIAL=1\n' > .env)
    if verify 2>/tmp/refusal; then exit 1; fi
    grep -q 'Unlisted file: .env' /tmp/refusal
    unlink .env
    verify >&2
fi
composer validate --no-plugins --no-scripts --quiet
composer install --no-dev --no-progress --no-interaction --no-scripts --no-plugins --prefer-dist -q
composer check-platform-reqs --no-dev --no-plugins --no-scripts -q
composer licenses --no-dev --no-plugins --no-scripts --format=json > /tmp/licenses.json
php /tool/scripts/release.php ready "$dir" "$id" "$pin" "$profile" >&2
mkdir "$VIEW_COMPILED_PATH"
chown www-data:www-data bootstrap/cache "$VIEW_COMPILED_PATH"
php /checks/installed.php
