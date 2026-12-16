#!/bin/sh
# Runs only inside the isolated test gateway. Never reload PHP behind a live socket.
set -eu
rev=$(readlink /site/current)
case "$rev" in
    "/site/releases/$PREVIOUS"|"/site/releases/$CANDIDATE") ;;
    *) exit 1 ;;
esac
if [ "$1" = start ]; then
    set -- start test-web test-next
fi
case "$2" in test-web|test-web-spare) ;; *) exit 1 ;; esac
case "$3" in test-next|test-next-spare) ;; *) exit 1 ;; esac

conf=/tmp/v2board-live.conf
{
    echo "upstream previous_php { server $2:9000; }"
    echo "upstream candidate_php { server $3:9000; }"
    echo "map \$host \$live_root { default ${rev#/site/}; }"
} > "$conf.next"
if [ "$1" = start ]; then
    mv "$conf.next" "$conf"
    exec /docker-entrypoint.sh nginx -g 'daemon off;'
fi

test "$1" = switch
workers=/proc/1/task/1/children
old=$(cat "$workers")
test -n "$old"
cp "$conf" "$conf.old"
mv "$conf.next" "$conf"
if ! nginx -t || ! nginx -s reload; then
    mv "$conf.old" "$conf"
    exit 1
fi

# Old Nginx workers can still have requests using the other PHP master.
# Do not let the next rotation reuse that master until every old worker exits.
for i in $(seq 1 150); do
    active=$(cat "$workers")
    drained=yes
    for pid in $old; do
        case " $active " in *" $pid "*) drained=no ;; esac
    done
    if [ "$drained" = yes ] && [ -n "$active" ]; then exit 0; fi
    sleep .1
done
echo 'Timed out draining Nginx workers' >&2
exit 1
