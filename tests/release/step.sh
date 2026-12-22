#!/bin/sh
set -eu
test "$APP_ENV" = testing
cd /site
deploy() {
    php /tool/scripts/release.php activate "/site/releases/$1" "$2" "$(cat "/input/$1.pin")" "$(cat "/input/$1.profile")"
}
require_ready() {
    # In P12 both sides must already understand 001. Never apply DDL during a switch.
    state=$(cd "/site/releases/$1" && php artisan v2board:preferences-upgrade --no-ansi) || return 1
    printf '%s\n' "$state" | grep -q '^001 ready\.'
}
wrong_calendar() {
    case "$TRIAL_ZONE" in
        UTC) export PANEL_OPERATIONAL_TIMEZONE=Asia/Shanghai ;;
        Asia/Shanghai) export PANEL_OPERATIONAL_TIMEZONE=UTC ;;
        *) exit 1 ;;
    esac
    export PANEL_INSTALL_VERSION=1
}
cache_ui() {
    # Keep a complete config available to requests draining on the old master.
    cache="$(readlink current)/bootstrap/cache"
    next="$cache/config.next.php"
    if [ "$TRIAL_PANELS" = 1 ] && [ "$TRIAL_FRESH" = 1 ]; then
        require_ready "$CANDIDATE"
        export PANEL_LANGUAGE_ENABLED=true PANEL_DISPLAY_TIME_ENABLED=true PANEL_ACCOUNT_PREFERENCES_ENABLED=true
    elif [ "$TRIAL_P11" = 1 ] && [ "$TRIAL_P12" = 0 ] && [ "$(readlink current)" = "/site/releases/$CANDIDATE" ]; then
        export PANEL_LANGUAGE_ENABLED=true PANEL_DISPLAY_TIME_ENABLED=true PANEL_ACCOUNT_PREFERENCES_ENABLED=true
    fi
    ADMIN_UI="$1" USER_UI="$2" APP_CONFIG_CACHE="$next" php current/artisan config:cache --quiet
    chown www-data:www-data "$next"
    mv "$next" "$cache/config.php"
}
case "$1" in
    activate)
        if [ "$TRIAL_P12" = 1 ]; then require_ready "$2"; fi
        deploy "$2" "$2"
        ;;
    reject-rollback)
        test "$TRIAL_P12" = 1
        test "$(readlink current)" = "/site/releases/$CANDIDATE"
        dir="/site/releases/$PREVIOUS"
        require_ready "$PREVIOUS"
        if php /tool/scripts/release.php activate "$dir" "$PREVIOUS" "$(cat "/input/$CANDIDATE.pin")" 2>/tmp/refusal; then exit 1; fi
        grep -q 'Release digest mismatch' /tmp/refusal
        if (wrong_calendar; deploy "$PREVIOUS" "$PREVIOUS") 2>/tmp/refusal; then exit 1; fi
        grep -q 'Operational timezone mismatch' /tmp/refusal
        file="$dir/routes/web.php"
        mv "$file" "$file.original"
        if deploy "$PREVIOUS" "$PREVIOUS" 2>/tmp/refusal; then exit 1; fi
        grep -q 'Missing or changed file: routes/web.php' /tmp/refusal
        mv "$file.original" "$file"
        test "$(readlink current)" = "/site/releases/$CANDIDATE"
        ;;
    reject)
        test "$(readlink current)" = "/site/releases/$PREVIOUS"
        dir="/site/releases/$CANDIDATE"
        if deploy "$CANDIDATE" "$PREVIOUS"; then exit 1; fi
        if php /tool/scripts/release.php activate "$dir" "$CANDIDATE" "$(printf '%064d' 0)"; then exit 1; fi
        test "$(readlink current)" = "/site/releases/$PREVIOUS"
        test -s "$dir/vendor/autoload.php"
        for file in "$dir"/vendor/composer/installed.json "$dir"/vendor/composer/installed.php; do
            mv "$file" "$file.original"
            case "$file" in
                *.json) php -r '$p=json_decode(file_get_contents($argv[1]),true); $p["packages"][0]["version"]="0.0.0"; echo json_encode($p);' "$file.original" > "$file" ;;
                *.php) php -r '$p=require $argv[1]; $p["versions"]["laravel/framework"]["reference"]="wrong"; echo "<?php return ".var_export($p,true).";";' "$file.original" > "$file" ;;
            esac
            if deploy "$CANDIDATE" "$CANDIDATE"; then exit 1; fi
            test "$(readlink current)" = "/site/releases/$PREVIOUS"
            mv "$file.original" "$file"
        done
        chmod 0555 "$dir/bootstrap/cache"
        if deploy "$CANDIDATE" "$CANDIDATE"; then exit 1; fi
        test "$(readlink current)" = "/site/releases/$PREVIOUS"
        chmod 0755 "$dir/bootstrap/cache"
        # A deployer can traverse these directories even when FPM cannot.
        refuse() {
            if deploy "$CANDIDATE" "$CANDIDATE" 2>/tmp/refusal; then exit 1; fi
            grep -F "$1" /tmp/refusal || {
                echo "Missing expected refusal for ${path:-stage}: $1" >&2
                grep -E '^(Missing |Expected |Cannot |Unsafe |Operational timezone|Release |Invalid |Unlisted |Failed artisan)' /tmp/refusal >&2 || true
                exit 1
            }
            test "$(readlink current)" = "/site/releases/$PREVIOUS"
        }
        if [ "$TRIAL_P12" = 1 ]; then (wrong_calendar; refuse 'Operational timezone mismatch'); fi
        for path in "$dir/public" "$dir/vendor" "$dir/config" shared/config; do
            mode=$(stat -c %a "$path")
            owner=$(stat -c %u:%g "$path")
            chown root:root "$path"
            chmod 0700 "$path"
            refuse 'Missing PHP-FPM access:'
            chown "$owner" "$path"
            chmod "$mode" "$path"
        done
        (unset VIEW_COMPILED_PATH; refuse 'Expected this release')
        (export VIEW_COMPILED_PATH="/site/releases/$PREVIOUS/bootstrap/cache/views"; refuse 'Expected this release')
        views="$dir/bootstrap/cache/views"
        mv "$views" "$views.original"
        ln -s /site/shared/storage/framework/views "$views"
        refuse 'Expected this release'
        unlink "$views"
        mv "$views.original" "$views"
        # Test both the new entries and scripts carried over for existing tabs.
        for file in "$dir"/public/build/v2board/admin/*.js "$dir"/public/build/v2board/user/*.js \
                    "$dir"/public/build/v2board/manifest.json "$dir"/routes/web.php "$dir"/release.json; do
            mv "$file" "$file.original"
            case "$file" in
                *.js)
                    # The activator recopies missing old files. Test a conflict
                    # for retained files and a missing asset for new entries.
                    if ! grep -Fq "\"${file#"$dir/"}\"" "$dir/release.json"; then
                        echo 'conflicting retained script' > "$file"
                    fi ;;
                *) echo '{}' > "$file" ;;
            esac
            if deploy "$CANDIDATE" "$CANDIDATE"; then
                echo "Accepted a damaged file: $(basename "$file")" >&2
                exit 1
            fi
            test "$(readlink current)" = "/site/releases/$PREVIOUS"
            mv "$file.original" "$file"
        done
        ;;
    preferences)
        test "$TRIAL_P11" = 1
        test "$TRIAL_P12" = 0
        test "$(readlink current)" = "/site/releases/$CANDIDATE"
        cd current
        if [ "$TRIAL_FRESH" = 1 ]; then expected=ready; else expected=pending; fi
        state=$(php artisan v2board:preferences-upgrade --no-ansi)
        printf '%s\n' "$state" | grep -q "^001 $expected\."
        if [ "$expected" = pending ]; then
            for attempt in 1 2; do
                state=$(php artisan v2board:preferences-upgrade --apply --no-ansi)
                printf '%s\n' "$state" | grep -q '^001 ready\.'
            done
        fi
        ;;
    mode)
        cache_ui "$2" "$3"
        php -r '$c=require "current/bootstrap/cache/config.php"; if($c["frontend"]["admin"] !== $argv[1] ||
            $c["frontend"]["user"] !== $argv[2] || $c["app"]["timezone"] !== getenv("TRIAL_ZONE")) exit(1);' "$2" "$3"
        ;;
    theme)
        if [ "$2" = sample ]; then
            cp -p shared/config/v2board.php settings.orig
            printf '%s\n' "<?php return ['secure_path'=>'test-admin','frontend_theme'=>'sample'];" > shared/config/v2board.php
        else
            mv settings.orig shared/config/v2board.php
        fi
        cache_ui new new
        ;;
    snapshot)
        sha256sum shared/.env shared/config/v2board.php shared/config/theme/default.php shared/storage/sentinel \
          shared/public/theme/sample/dashboard.blade.php shared/public/assets/admin/custom.css shared/public/theme/default/assets/custom.*
        exit 0
        ;;
    *) exit 1 ;;
esac
