FROM php:8.2-fpm-bookworm
RUN docker-php-ext-install -j4 pdo_mysql pcntl bcmath sockets \
    && pecl install redis-6.2.0 \
    && docker-php-ext-enable redis
RUN apt-get update && apt-get install -y --no-install-recommends unzip git \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
WORKDIR /var/www/html
