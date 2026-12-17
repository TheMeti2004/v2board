#!/bin/sh
# Local development only. No schema, secret, application cache or data resets.
set -eu
cd /var/www/html
role=$1
shift
fail() { echo "$*" >&2; exit 1; }

if [ "$role" = health ]; then
    # Exercise FPM and both stores before allowing HTTP traffic or background work.
    SCRIPT_FILENAME="$PWD/public/index.php" SCRIPT_NAME=/index.php REQUEST_METHOD=GET \
        REQUEST_URI=/api/v1/health HTTP_HOST=127.0.0.1:8080 SERVER_PROTOCOL=HTTP/1.1 \
        cgi-fcgi -bind -connect 127.0.0.1:9000 > /tmp/local-health
    php -r '
        $parts = explode("\r\n\r\n", file_get_contents("/tmp/local-health"), 2);
        $data = json_decode($parts[1] ?? "", true)["data"] ?? [];
        exit(!str_contains($parts[0], "Status:") && ($data["status"] ?? "") === "ok"
            && $data["checks"] === ["mysql" => true, "redis" => true] ? 0 : 1);
    '
    exit
fi

test -s .env || fail "Missing local configuration. Check the installation first."
for path in vendor bootstrap/cache storage/framework/views; do
    mountpoint -q "$path" || fail "Expected a dedicated volume for $path"
done
test "$(stat -c %u:%g vendor)" = 0:0 || fail "Unexpected vendor owner"
# Theme initialization and admin settings legitimately create this file during requests.
if [ -e bootstrap/cache/config.php ]; then
    test ! -L bootstrap/cache/config.php && test "$(stat -c %U:%G bootstrap/cache/config.php)" = www-data:www-data \
        || fail "Unexpected compiled settings owner"
fi

# Lock the actual volume, including across simultaneous Compose invocations.
exec 9<vendor
stamp=vendor/.v2board-ready
check_owner() {
    for path in bootstrap/cache storage/framework/views; do
        test "$(stat -c %U:%G "$path")" = www-data:www-data || fail "Unexpected cache owner: $path"
    done
}
verify() {
    check_owner
    test -s "$stamp" || fail "Run the prepare service first"
    sha256sum composer.json composer.lock vendor/composer/installed.json vendor/autoload.php \
        bootstrap/cache/packages.php bootstrap/cache/services.php | cmp -s - "$stamp" || fail "Dependency or cache fingerprint mismatch"
    php docker/check-runtime.php development
}

if [ "$role" = prepare ]; then
    # Repeating up on a running project must never rewrite a live vendor tree.
    if ! flock -xn 9; then
        flock -sn 9 || fail "Another preparation is running"
        verify
        exit
    fi
    if [ -e "$stamp" ]; then
        verify
    else
        for path in vendor bootstrap/cache storage/framework/views; do
            test -z "$(ls -A "$path")" || fail "Unrecognized or incomplete runtime volume: $path"
        done
        chown www-data:www-data bootstrap/cache storage/framework/views
        check_owner
        sha256sum composer.json composer.lock > /tmp/root.sha256
        composer validate --strict --no-scripts --no-plugins
        composer install --prefer-dist --no-interaction --no-progress --no-scripts --no-plugins
        sha256sum -c /tmp/root.sha256
    fi
    composer check-platform-reqs --no-plugins --no-scripts
    php docker/check-runtime.php development
    # Only the exclusive holder refreshes generated files. No Redis cache flush.
    for task in config:clear package:discover view:cache; do
        setpriv --reuid www-data --regid www-data --init-groups php artisan "$task"
    done
    sha256sum composer.json composer.lock vendor/composer/installed.json vendor/autoload.php \
        bootstrap/cache/packages.php bootstrap/cache/services.php > "$stamp.tmp"
    mv "$stamp.tmp" "$stamp"
    verify
    exit
fi

flock -sn 9 || fail "Dependency preparation has not finished"
verify
case "$role" in
    app)
        if [ "$1" = php-fpm ]; then
            # A fresh database must be installed explicitly before the stack can run.
            php docker/local-state.php >/dev/null
        fi
        ;;
    horizon|scheduler)
        # Keep the lease through exec. A replacement must wait for the previous writer to exit.
        exec 8>>"vendor/.v2board-$role.lock"
        flock -xn 8 || fail "Previous $role is still running"
        ;;
    *) fail "Unknown runtime role" ;;
esac
exec "$@"
