#!/bin/sh
set -e

DATA_DIR=/app/database/data

# Without an APP_KEY from the environment, generate one once and keep it in
# the data volume so it survives container restarts.
if [ -z "$APP_KEY" ]; then
    if [ ! -f "$DATA_DIR/app_key" ]; then
        php -r 'echo "base64:".base64_encode(random_bytes(32));' > "$DATA_DIR/app_key"
    fi
    export APP_KEY="$(cat "$DATA_DIR/app_key")"
fi

# Default to SQLite in the data dir, the only writable place for www-data,
# so the image runs even when the host doesn't set DB_* variables.
export DB_CONNECTION="${DB_CONNECTION:-sqlite}"
if [ "$DB_CONNECTION" = "sqlite" ]; then
    export DB_DATABASE="${DB_DATABASE:-$DATA_DIR/database.sqlite}"
fi

if [ "$DB_CONNECTION" = "sqlite" ] && [ ! -f "$DB_DATABASE" ]; then
    touch "$DB_DATABASE"
fi

php artisan migrate --force

exec "$@"
