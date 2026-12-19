#!/bin/sh
set -eu
test "$APP_ENV" = testing
test "$DB_DATABASE" = v2board_e2e
test "$PWD" = /site
mkdir -p releases shared/config/theme shared/public/theme/sample shared/public/theme/default/assets shared/public/assets/admin
if [ "$TRIAL_FRESH" = 1 ]; then
    # P8 supports Shanghai only. P11 exercises the real default and a compatible fallback.
    (
        cd "releases/$CANDIDATE"
        umask 077
        set --
        if [ "$TRIAL_P11" = 0 ]; then set -- --operational-timezone=Asia/Shanghai; fi
        printf '%s\n' "$DB_HOST" "$DB_DATABASE" "$DB_USERNAME" "$DB_PASSWORD" 'sample0@example.test' |
            env -u DB_HOST -u DB_DATABASE -u DB_USERNAME -u DB_PASSWORD -u DB_PORT -u DB_CONNECTION -u APP_KEY \
            php artisan v2board:install "$@" --no-ansi > /tmp/installed
        sed -n 's/^Administrator password: \([0-9a-f]\{32\}\)$/\1/p' /tmp/installed > /site/.admin
        test -s /site/.admin
        mv .env /site/shared/.env
        # The installer's restrictive umask also covers the generated service manifests.
        for file in bootstrap/cache/*.php; do
            [ -f "$file" ] || continue
            chgrp www-data "$file"
            chmod 640 "$file"
        done
    )
else
    printf 'APP_NAME=Trial\nAPP_KEY=%s\n' "$TRIAL_KEY" > shared/.env
fi
case "$TRIAL_PORT" in 18080|18081|18082) ;; *) exit 1 ;; esac
printf '%s\n' "<?php return ['secure_path' => 'test-admin', 'app_url' => 'http://127.0.0.1:$TRIAL_PORT'];" > shared/config/v2board.php
printf 'custom theme survived' > shared/public/theme/sample/dashboard.blade.php
printf '{"name":"sample","configs":[{"field_name":"accent","field_type":"input","default_value":"blue"}]}' > shared/public/theme/sample/config.json
printf '/* keep */' > shared/public/assets/admin/custom.css
printf '/* keep */' > shared/public/theme/default/assets/custom.css
printf '/* keep */' > shared/public/theme/default/assets/custom.js

# Both FPM pools run as www-data. Keep Blade views in the individual releases.
cp -R "releases/$CANDIDATE/storage" shared/storage
echo persistent > shared/storage/sentinel
for theme in default sample; do
    printf '%s\n' '<?php return [];' > "shared/config/theme/$theme.php"
done
chmod -R go-w shared
chown -R www-data:www-data shared/storage shared/config
chown root:www-data shared/.env
chmod 640 shared/.env
