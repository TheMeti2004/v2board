#!/bin/sh
set -eu

if [ "$#" -ne 3 ]; then
    echo "Usage: sh update.sh STAGED_DIRECTORY FULL_COMMIT RELEASE_SHA256" >&2
    echo "For the package or Git procedure, see docs/release.md." >&2
    exit 2
fi
exec php "$(dirname "$0")/scripts/release.php" activate "$@"
