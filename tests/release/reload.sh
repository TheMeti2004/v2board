#!/bin/sh
set -eu
test "$APP_ENV" = testing
test "$1" = offline
test "$PWD" = /site
test "$(cat /proc/1/comm)" = php-fpm
# The caller has selected an offline master of this same PHP version.
# Theme initialization writes these shared settings and rebuilds config.php.
# The verifier and CLI run as root, FPM serves requests as www-data.
test "$VIEW_COMPILED_PATH" = "$(readlink current)/bootstrap/cache/views"
chown www-data:www-data shared/config/theme/*.php current/bootstrap/cache current/bootstrap/cache/config.php
workers=/proc/1/task/1/children
old=$(cat "$workers")
kill -USR2 1
for i in $(seq 1 100); do
    current=$(cat "$workers")
    # A shorter list may contain only old workers draining during SIGUSR2.
    # Wait for a replacement generation before handing requests to FPM.
    ready=no
    for pid in $current; do
        case " $old " in
            *" $pid "*) ready=no; break ;;
            *) ready=yes ;;
        esac
    done
    if [ "$ready" = yes ] && php -r '$s = @fsockopen("127.0.0.1", 9000); exit($s ? 0 : 1);'; then
        exit 0
    fi
    sleep .1
done
exit 1
