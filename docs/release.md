# Build, stage and roll back a release

This runbook targets Linux with a local filesystem supporting atomic rename and symlinks. The reference setup uses PHP 8.2, Composer 2, MySQL 8.4 and Redis 7. Check PHP extensions in [docker/Dockerfile](../docker/Dockerfile). The web root is `$SITE/current/public`. Use a separate deployment account and a trusted copy of the verifier. Keep packages and the shared directory outside the web root.

The two panels still default to `legacy`. Preparing a candidate, changing a panel setting, publishing a release and deleting the fallback are separate decisions. Review [the outstanding asset and dependency items](assets.md) first. Do not run `init.sh` or the upstream updater on an existing installation. This release procedure makes no schema changes.

## 1. Build on a trusted machine

Check out the reviewed commit of [TheMeti2004/v2board](https://github.com/TheMeti2004/v2board) and use the exact Node version in `frontend/.nvmrc`. Git, npm and tar are required on the builder. The command exports only committed files into a separate directory and runs `npm ci`, TypeScript and Vite. Choose a new output directory each time.

```sh
set -eu
REV=$(git rev-parse HEAD)
OUT="$HOME/builds/$REV"
node scripts/package.mjs "$REV" "$OUT"
(cd "$OUT" && sha256sum --check SHA256SUMS)
```

The Frontend workflow verifies both formats. Only a manual run with repository variable `RETAIN_REVIEWED_PACKAGES=true` retains the candidate as a workflow artifact. Keep this disabled until the contents are approved for redistribution. No workflow deploys a version.

Keep the contents of `SHA256SUMS`, `release.sha256` and the full Git SHA in a trusted release record. Validate them through an independent trusted channel before extraction. A digest from an untrusted download alone cannot establish provenance. Use the same build for both formats. The release inventory includes the Node version, commit, file hashes, Vite manifest and assets. Composer uses the committed lockfile. Neither delivery path needs Node on the server.

## 2. Stage one format

In a fresh shell define the absolute site directory `SITE`, the absolute package directory `OUT`, the trusted full commit `REV`, the trusted release.json digest `PIN` and the absolute path `TOOL` to a reviewed copy of `scripts/release.php` in a separate checkout with its `app/Support` directory. Run as the deployment account. Refuse an existing stage. Verify the archive checksum against the release record before unpacking.

```sh
set -eu
: "${SITE:?}" "${OUT:?}" "${REV:?}" "${PIN:?}" "${TOOL:?}"
STAGE="$SITE/releases/$REV"
mkdir -p "$SITE/releases"
mkdir "$STAGE"
```

### From the complete package

```sh
tar -xzf "$OUT/v2board-$REV.tar.gz" -C "$STAGE"
```

### From Git and the matching assets

Use a separate clone. For later installations fetch from this fork in that clone. Never reset a working installation. The same commit must be available in the clone. The export avoids line-ending conversions in the working copy.

```sh
git clone --no-checkout https://github.com/TheMeti2004/v2board.git "$SITE/source"
git -C "$SITE/source" -c core.autocrlf=false -c core.eol=lf archive --format=tar --output="$SITE/$REV.tar" "$REV"
tar -xf "$SITE/$REV.tar" -C "$STAGE"
tar -xzf "$OUT/v2board-$REV-assets.tar.gz" -C "$STAGE"
```

### Verify and install PHP packages

```sh
php "$TOOL" verify "$STAGE" "$REV" "$PIN"
composer install --working-dir="$STAGE" --no-dev --no-interaction --no-plugins --no-scripts --prefer-dist
```

A missing asset, changed tracked file, bad manifest, wrong commit or wrong inventory digest stops activation. The verifier checks the declared files. Always start with an empty stage and trusted archives. Avoid adding files or editing code after verification.

## 3. Prepare the shared state

For an upgrade, stop writes while migrating persistent paths for the first time. Back up the database, shared files, application key, current code and its exact asset set. Rehearse a restore separately. Copy existing state with permissions intact. Leave the existing site and its document root in place until the new site has passed a private check. For later deployments reuse the same shared state.

| Persistent path under `$SITE/shared` | Purpose |
| --- | --- |
| `.env` and `config/v2board.php` | Keep key, database, Redis, URL, admin route and site settings. Protect both files. |
| `config/theme/` | Preserve each theme's PHP configuration. Missing files are initialized for installed themes. |
| `storage/` | Preserve uploads, framework directories, logs and sessions. |
| `public/theme/<name>/` | Keep custom user themes. The packaged default theme comes from the release. Preserve custom changes to its source separately and port them before switching. |
| `public/theme/default/assets/custom.css`, `custom.js`, `public/assets/admin/custom.css` | Optional site-specific overrides. |
| `public/clients`, `public/favicon.ico`, `public/storage` | Optional local files or persistent links. Check link targets from the shared location. |

For a **fresh** installation use a new empty database, separate Redis namespace and private shell. The interactive installer imports `database/install.sql`, which drops tables. Never run it against an existing database. It displays the generated admin credentials. Keep this terminal private. Check that the installer actually created the schema and administrator before proceeding. The temporary automated rehearsal uses MySQL initialization with that SQL and a synthetic seeder instead of the interactive account prompts.

```sh
test ! -e "$SITE/shared"
mkdir -p "$SITE/shared/config/theme"
cp -a "$STAGE/storage" "$SITE/shared/storage"
(cd "$STAGE" && php artisan v2board:install)
test -s "$STAGE/.env"
mv "$STAGE/.env" "$SITE/shared/.env"
printf '%s\n' '<?php return [];' > "$SITE/shared/config/v2board.php"
```

Finish the shared environment before activation. Set production mode, disable debugging, set the correct URL, database, queue, Redis and mail settings and verify the generated key. Keep the two UI settings on legacy initially. Limit access to the deployment and application accounts. The web worker needs writable storage, bootstrap/cache and the linked settings files. Preserve the existing key on every upgrade. Review unrelated schema upgrades separately on a restored database. The P6 to P7 path uses the same schema.

## 4. Activate, verify and roll back

```sh
php "$TOOL" activate "$STAGE" "$REV" "$PIN"
```

The command takes a site lock, verifies the files, links shared state, retains old hashed assets for open tabs, refreshes the staged Laravel configuration and verifies the files again. A single rename switches the `current` symlink. Serve only the public directory, resolve the real path for PHP-FPM, and reload PHP and long-running workers using the site's process manager. Check scheduler and Horizon too. Keep the previous directory, hashes and packages.

Test health at `/api/v1/health`, authentication for each role, an admin plan deep link, customer orders and the active theme. First set `ADMIN_UI=new` alone in the shared environment and run `php "$SITE/current/artisan" config:cache`. Verify the filtered user count in a bulk confirmation and cancel it before enabling `USER_UI=new` the same way. Reload workers after each switch. The new mode requires an activated package. Local and testing environments may also use `preview` with `?ui=preview` before the hash. An explicit `?ui=legacy` forces the old entry. Custom themes use their own template.

Monitor the application log for `Payment received for cancelled order`. Use the recorded order and receipt references to reconcile the payment with the provider. The callback acknowledges the receipt while keeping the cancellation and any wallet refund intact. No automatic gateway refund is issued.

For an isolated UI failure, set just the affected panel to `legacy`, rebuild the configuration cache and reload the PHP web workers and long-running application workers. Check the actual served HTML in a fresh request. The rehearsal reproduced stale UI selection when CLI cache generation succeeded but an existing web worker still served an older OPcache entry. A CLI-only OPcache reset cannot confirm the state of the web workers.

For a wrong build or code mismatch, supply the old revision and its own trusted digest to the same verifier.

```sh
php "$TOOL" activate "$SITE/releases/$OLD_REV" "$OLD_REV" "$OLD_PIN"
```

Measure recovery through a successful health check, then check login, deep links, customizations, order status and balance again. A UI rollback never reverses recorded writes or payments. Reconcile uncertain payments by reading server state before any new action. Stop rollout on login failures, incorrect amounts, duplicate writes or missing critical controls. Keep the old implementation during monitoring.

## Automated rehearsal

Use the [development setup](../CONTRIBUTING.md) and Docker Compose with support for `!override`. Build the earlier P6 commit with the trusted packaging script in a separate checkout at that commit, and the candidate in another clean checkout. Use separate package directories. The P6 fixture uses the candidate's PHP lock only after confirming the composer.json files match. Populate a dedicated Composer cache on the same platform as the trial.

```sh
COMPOSER_CACHE_DIR="$CACHE" composer install --download-only --no-dev --no-scripts --no-plugins --prefer-dist
node tests/release/trial.mjs "$PREVIOUS_PACKAGES" "$CANDIDATE_PACKAGES" "$CACHE" "$NEW_EVIDENCE_DIRECTORY" "$CANDIDATE_CHECKOUT"
```

The runner uses loopback port 18080 exclusively. It verifies checksums, starts private MySQL and Redis instances and installs PHP dependencies from a read-only cache without network access. Each installation exercises failed activation, per-panel switching, all 35 entries, order creation and cancellation, shared files, a sample theme, rollback and recovery. The web server is the PHP test server behind a local proxy. Repeat production-specific checks on a private staging host before publishing.
