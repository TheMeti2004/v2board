FROM php:8.5-fpm-bookworm

# Install the pinned stable phpredis release from the upstream source archive.
RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends git unzip libfcgi-bin; \
    rm -rf /var/lib/apt/lists/*; \
    docker-php-ext-install -j4 pdo_mysql pcntl bcmath sockets; \
    curl -fsSL --retry 3 https://pecl.php.net/get/redis-6.3.0.tgz -o /tmp/redis.tgz; \
    echo '0d5141f634bd1db6c1ddcda053d25ecf2c4fc1c395430d534fd3f8d51dd7f0b5  /tmp/redis.tgz' | sha256sum -c -; \
    mkdir /tmp/phpredis; \
    tar -xzf /tmp/redis.tgz -C /tmp/phpredis --strip-components=1 redis-6.3.0; \
    cd /tmp/phpredis; \
    phpize; \
    ./configure --enable-redis; \
    make -j4; \
    make install; \
    docker-php-ext-enable redis; \
    cd /; \
    rm -rf /tmp/phpredis /tmp/redis.tgz; \
    php --ri redis; \
    php-fpm -t

COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
WORKDIR /var/www/html
