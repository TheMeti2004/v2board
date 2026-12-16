#!/bin/sh
set -eu
test "$APP_ENV" = testing
test "$DB_DATABASE" = v2board_e2e
test "$PWD" = /site
mkdir -p releases shared/config/theme shared/public/theme/sample shared/public/theme/default/assets shared/public/assets/admin empty
printf 'APP_NAME=Trial\n' > shared/.env
printf '%s\n' "<?php return ['secure_path' => 'test-admin', 'app_url' => 'http://127.0.0.1:18080'];" > shared/config/v2board.php
printf 'custom theme survived' > shared/public/theme/sample/dashboard.blade.php
printf '{"name":"sample","configs":[{"field_name":"accent","field_type":"input","default_value":"blue"}]}' > shared/public/theme/sample/config.json
printf '/* keep */' > shared/public/assets/admin/custom.css
printf '/* keep */' > shared/public/theme/default/assets/custom.css
printf '/* keep */' > shared/public/theme/default/assets/custom.js

if [ "${1:-}" = shared ]; then
    # Both FPM pools run as www-data. Keep Blade views in the individual releases.
    cp -R "releases/$CANDIDATE/storage" shared/storage
    echo persistent > shared/storage/sentinel
    chown -R www-data:www-data shared/storage shared/config/theme
    exit 0
fi

for id in "$CANDIDATE" "$PREVIOUS"; do
    dir="/site/releases/$id"
    mkdir "$dir"
    if [ "$METHOD" = git ] && [ "$id" = "$CANDIDATE" ]; then
        tar -xf /input/source.tar -C "$dir"
        tar -xzf /input/assets.tar.gz -C "$dir"
    else
        tar -xzf "/input/$id.tar.gz" -C "$dir"
    fi
    php /tool/scripts/release.php verify "$dir" "$id" "$(cat "/input/$id.pin")"
    # The earlier P6 archive predates the lockfile. Both revisions share composer.json.
    if [ ! -f "$dir/composer.lock" ]; then
        cmp "$dir/composer.json" "releases/$CANDIDATE/composer.json"
        cp "releases/$CANDIDATE/composer.lock" "$dir/composer.lock"
    fi
    composer install --working-dir="$dir" --no-dev --no-progress --no-interaction --no-scripts --no-plugins -q
done
cp -R "releases/$CANDIDATE/storage" shared/storage
echo persistent > shared/storage/sentinel
if [ "$METHOD" = git ]; then first="$CANDIDATE"; else first="$PREVIOUS"; fi
sh /checks/step.sh activate "$first"
cd /site/current
php /checks/seed.php
cd /site
# Mirror the required PHP worker reload after switching a release or config.
while :; do
    php -S 0.0.0.0:8000 -t /site/empty /checks/router.php &
    pid=$!
    echo "$pid" > /site/server.pid
    wait "$pid" || test -f /site/reload
    test -f /site/reload || exit 1
    unlink /site/reload
done
