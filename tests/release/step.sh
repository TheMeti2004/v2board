#!/bin/sh
set -eu
test "$APP_ENV" = testing
cd /site
deploy() {
    php /tool/scripts/release.php activate "/site/releases/$1" "$2" "$(cat "/input/$1.pin")"
}
case "$1" in
    activate)
        deploy "$2" "$2"
        ;;
    reject)
        test "$(readlink current)" = "/site/releases/$PREVIOUS"
        dir="/site/releases/$CANDIDATE"
        if deploy "$CANDIDATE" "$PREVIOUS"; then exit 1; fi
        for file in "$dir"/public/build/v2board/admin/*.js "$dir"/public/build/v2board/user/*.js \
                    "$dir"/public/build/v2board/manifest.json "$dir"/routes/web.php "$dir"/release.json; do
            mv "$file" "$file.original"
            case "$file" in *.js) ;; *) echo '{}' > "$file" ;; esac
            if deploy "$CANDIDATE" "$CANDIDATE"; then exit 1; fi
            test "$(readlink current)" = "/site/releases/$PREVIOUS"
            mv "$file.original" "$file"
        done
        ;;
    mode)
        ADMIN_UI="$2" USER_UI="$3" php current/artisan config:cache --quiet
        php -r '$c=require "current/bootstrap/cache/config.php"; if($c["frontend"] !== ["admin"=>$argv[1],"user"=>$argv[2]]) exit(1);' "$2" "$3"
        ;;
    theme)
        if [ "$2" = sample ]; then
            cp shared/config/v2board.php settings.orig
            printf '%s\n' "<?php return ['secure_path'=>'test-admin','frontend_theme'=>'sample'];" > shared/config/v2board.php
        else
            mv settings.orig shared/config/v2board.php
        fi
        ADMIN_UI=new USER_UI=new php current/artisan config:cache --quiet
        ;;
    snapshot)
        sha256sum shared/.env shared/config/v2board.php shared/config/theme/default.php shared/storage/sentinel \
          shared/public/theme/sample/dashboard.blade.php shared/public/assets/admin/custom.css shared/public/theme/default/assets/custom.*
        exit 0
        ;;
    *) exit 1 ;;
esac

if [ -f /site/server.pid ] && [ "$1" != reject ]; then
    touch /site/reload
    kill -TERM "$(cat /site/server.pid)"
    for i in $(seq 1 50); do
        if [ ! -f /site/reload ] && php -r '$s = @fsockopen("127.0.0.1", 8000); exit($s ? 0 : 1);'; then
            exit 0
        fi
        sleep .1
    done
    exit 1
fi
