#!/bin/sh
# Runs only on the second, disposable database. Never import into the source.
set -eu
test "$MYSQL_DATABASE" = v2board_e2e
test "$MYSQL_USER" = e2e_only
umask 077
export MYSQL_PWD="$MYSQL_PASSWORD"
backup=$(mktemp)
copy=$(mktemp)
dump() {
    mysqldump --single-transaction --skip-comments --order-by-primary --no-tablespaces \
        --set-gtid-purged=OFF -h "$1" -u "$MYSQL_USER" "$MYSQL_DATABASE"
}
dump test-mysql > "$backup"
test -s "$backup"
mysql -h127.0.0.1 -u "$MYSQL_USER" "$MYSQL_DATABASE" < "$backup"
dump 127.0.0.1 > "$copy"
first=$(sha256sum "$backup")
second=$(sha256sum "$copy")
test "${first%% *}" = "${second%% *}"
echo "${first%% *}"
