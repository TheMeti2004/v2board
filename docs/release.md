# Build, stage and roll back a release

This runbook targets Linux with a local filesystem supporting atomic rename and symlinks. The root lock targets Laravel 13. The tested setup uses PHP 8.5.x, Composer 2, MySQL 8.4 and Redis 7. The Composer constraint `^8.5` also permits later minor versions of PHP 8. Use 8.5 for CLI, FPM and workers until each newer version has passed the same checks. See [the image recipe](../docker/Dockerfile) and [the extension checks](../tests/php85/runtime.php). PDO SQLite is required for development tests. Serve the resolved `public` directory of the selected release. Use a separate deployment account and a trusted copy of the verifier. Keep packages and the shared directory outside the web root.

The two panels still default to `legacy`. Preparing a candidate, changing a panel setting, publishing a release and deleting the fallback are separate decisions. Review [the outstanding asset and dependency items](assets.md) first. Do not run `init.sh` or the upstream updater on an existing installation. Release activation makes no schema changes. Keep account sync disabled on existing installations until the separate [schema 001 rehearsal and upgrade](p11-preferences.md#schema-001-and-rollback) is complete.

Run `node scripts/test-php85.mjs` before packaging. This verifies both dependency sets in fresh containers, including health checks through PHP-FPM. Keep the P8 checkout and its images, dependencies and caches separate.

### Choose the installation path

- For a new Linux site, follow steps 1 to 4, including the first installation in step 3.
- For an existing P8 site, record the exact revision, PHP runtime, lock, image and package hashes. Back up the shared paths, database, Redis state and pending work. Test recovery independently. Stage the new version and reuse the existing application key, configuration, uploads, database and Redis prefix. Skip the first installation.
- For a local Windows installation, follow [the Compose transition](../docker/README.fa.md#transition). A Linux symlink switch and a Windows Compose transition use different recovery procedures.

For the P8 PHP 8.5 override use the Composer files in the [pinned P8 checkout](p9-baseline.md). P9 ships one Composer pair, PHPUnit configuration and Dockerfile. The [clean installation tests](../tests/php85/compose.yaml) and normal Compose setup build that Dockerfile.

## 1. Build on a trusted machine

Check out the reviewed commit of [TheMeti2004/v2board](https://github.com/TheMeti2004/v2board) and use the exact Node version in `frontend/.nvmrc`. Git, npm and tar are required on the builder. The command exports only committed files into a separate directory and runs `npm ci`, TypeScript and Vite. Choose a new output directory each time.

```sh
set -eu
REV=$(git rev-parse HEAD)
OUT="$HOME/builds/$REV"
RECORD="$HOME/builds/$REV.trusted.json"
node scripts/package.mjs "$REV" "$OUT" "$RECORD"
(cd "$OUT" && sha256sum --check SHA256SUMS)
```

The Frontend workflow verifies both formats. Only a manual run with repository variable `RETAIN_REVIEWED_PACKAGES=true` retains the candidate as a workflow artifact. Keep this disabled until the contents are approved for redistribution. No workflow deploys a version.

Keep the separate build record outside the package directory. The record pins both archives, the inventory and the root lock from the same commit. Keep the contents of `SHA256SUMS`, `release.sha256` and the full Git SHA in a trusted release record. Validate them through an independent trusted channel before extraction. A digest from an untrusted download alone cannot establish provenance. Use the same build for both formats. The release inventory includes the Node version, commit, file hashes, Vite manifest and assets. Composer uses the committed lockfile. Neither delivery path needs Node on the server.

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
composer check-platform-reqs --working-dir="$STAGE" --no-dev --no-plugins --no-scripts
php "$TOOL" ready "$STAGE" "$REV" "$PIN"
```

A missing asset, changed tracked file, bad manifest, wrong commit or wrong inventory digest stops activation. Use `verify` on a clean export before installation. It rejects unlisted files and links. After installation, `ready` compares the production dependency set and its source references with the pinned lock, loads the autoloader and checks the Laravel and PHP versions. Keep an independent trusted copy of the verifier. Always start with an empty stage and trusted archives. Avoid adding files or editing code after verification.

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

Preserve the [operational calendar](p11-preferences.md#operational-calendar) on upgrade and rollback. Keep the reviewed `scripts/release-calendar.php` beside `scripts/release.php` in the trusted checkout. Activation checks the candidate against the shared environment and the active cache before switching. An unmodified Shanghai-only build cannot serve as a UTC fallback. The P8 cross-runtime rehearsal uses Shanghai explicitly.

### First installation

New empty sites default to `UTC`. Prepare a tested UTC fallback before installation. For a new site that requires Shanghai, add `--operational-timezone=Asia/Shanghai` to the Artisan install command below. Keep installation fields out of external overrides. Changing a site's display zone is independent of this decision.

Use a private interactive shell, a dedicated empty MySQL database and an isolated Redis namespace. The database account must have a direct schema-wide grant for SELECT, INSERT, UPDATE, DELETE, CREATE and REFERENCES. Supply the host, database, username, password and administrator email when prompted. Use `--db-port=3307` with Artisan if the port differs from 3306. Remove inherited connection and application-key overrides first.

The command verifies the selected database, account and grants, checks for existing tables or views, and imports the 29 tables in `database/install.sql`. It creates one administrator and an exclusive private `.env` file. Store the printed administrator credentials securely. Run this only in a new stage after installing its dependencies. A failed command must stop the procedure before moving any files.

```sh
set -eu
test ! -e "$SITE/shared"
test ! -L "$SITE/shared"
(cd "$STAGE" && php artisan v2board:install)
test -s "$STAGE/.env"
mkdir -p "$SITE/shared/config/theme"
cp -a "$STAGE/storage" "$SITE/shared/storage"
mv "$STAGE/.env" "$SITE/shared/.env"
printf '%s\n' '<?php return [];' > "$SITE/shared/config/v2board.php"
```

Alternatively, `sh init.sh` is the fresh-install entry point in a clean source checkout. It uses a trusted Composer 2 already on PATH (tested with 2.11.3), installs the locked packages without development dependencies and calls the same Artisan command. Choose one installation path. The supported web runtime is PHP-FPM. The optional historical `webman.php` entry point needs AdapterMan and Workerman, which the installer does not add. Their dependencies and operation remain outside this procedure.

MySQL can commit individual schema changes even when a later statement fails. On failure, keep the directory and partial database isolated, inspect the cause and check for a private file left during finalization. Start again with a separate confirmed empty database and clean directory. Never erase a database or remove an existing installation's key to bypass a refusal.

Finish the shared environment before activation. Set production mode, disable debugging, set the correct URL, database, queue, Redis and mail settings and verify the generated key. Keep the two UI settings on legacy initially. Limit access to the deployment and application accounts. The web worker needs writable storage, bootstrap/cache and the linked settings files. Preserve the existing key on every upgrade. Review unrelated schema upgrades separately on a restored database. The reviewed P8 to P9 path preserves the schema. P9 removes destructive preambles from the fresh installer.

## 4. Activate, verify and roll back

For an existing installation, reuse the verified shared state. Skip all first-install commands, key generation, seeders and SQL imports. `sh update.sh "$STAGE" "$REV" "$PIN"` delegates to the release activator below. Use a trusted copy of the wrapper and its verifier. The historical Artisan command `v2board:update` now exits unsuccessfully before doing any work. The cumulative `database/update.sql` remains historical reference material. An older incompatible schema needs a separately reviewed migration and restore rehearsal.

Use the absolute, physical staging directory. Set `V2BOARD_WEB_USER` to the unprivileged PHP-FPM user if it differs from `www-data`. Grant the deployment and worker accounts traversal of all parent directories and read access to code. Make shared storage, site and theme settings, `bootstrap/cache` and the private views directory writable by the worker. Initialize installed theme settings as PHP files returning an empty array. Keep the shared environment private, for example mode `0640` with the worker group. Remove world write bits and check the modes of generated PHP files after a restrictive installer umask. The verifier checks ordinary Unix mode bits. Also verify access as the actual service account if using ACLs or additional host restrictions.

```sh
export VIEW_COMPILED_PATH="$STAGE/bootstrap/cache/views"
mkdir -p "$VIEW_COMPILED_PATH"
```

Grant the worker access as above before continuing. Set the same absolute `VIEW_COMPILED_PATH` in the matching PHP-FPM pool and background processes. Each release needs a separate real directory. Check it again in the generated Laravel configuration before admitting traffic.

### Switch PHP without interrupting requests

1. Keep the current gateway generation pinned to the **physical** old public directory and its healthy PHP-FPM socket. Pause writes, drain jobs and stop old writers. Keep the old web pool running. On a first installation keep the site private.
2. Run the activation command below. It checks the staged configuration and access before renaming the `current` symlink under a site lock. An existing gateway pinned to the old directory continues serving it.
3. Start or refresh a separate, inactive PHP-FPM master with its own socket and matching PHP version. Check the actual FastCGI process against the selected physical path, cached configuration, MySQL and Redis. If these checks fail, keep the previous gateway and restore the previous release selection before restarting writers.
4. Validate the gateway configuration and gracefully switch the public directory and socket together. Keep the previous PHP master available until every old gateway worker has drained. Allow time for active requests and idle browser connections waiting for initial headers. If drain times out, stop and investigate before reusing either socket. Avoid sending a reload signal to a live PHP master or automatically replaying writes.
5. Check health and the served UI through the gateway. Start the selected Horizon and scheduler once, then reopen writes. Retain the previous code, settings, hashes and packages. If only one master is available, put the gateway in maintenance mode and drain all connections before restarting PHP.

```sh
php "$TOOL" activate "$STAGE" "$REV" "$PIN"
```

Repeat the standby and drain procedure for configuration changes and rollback. The [test gateway](../tests/release/switch.sh) illustrates the order in an isolated Docker project. Adapt process supervision and socket names to the host.

Test health at `/api/v1/health`, authentication for each role, an admin plan deep link, customer orders and the active theme. First set `ADMIN_UI=new` alone in the shared environment and rebuild configuration for the physical active release.

```sh
ACTIVE=$(readlink -f "$SITE/current")
export VIEW_COMPILED_PATH="$ACTIVE/bootstrap/cache/views"
CACHE="$ACTIVE/bootstrap/cache"
APP_CONFIG_CACHE="$CACHE/config.next.php" php "$ACTIVE/artisan" config:cache
mv "$CACHE/config.next.php" "$CACHE/config.php"
```

Run the cache commands as the worker account with a single writer and stop on error. The same-directory rename keeps a complete cache available while older requests finish. Verify the filtered user count in a bulk confirmation and cancel it before enabling `USER_UI=new` the same way. Apply the same gateway handoff after each switch. The new mode requires an activated package. Local and testing environments may also use `preview` with `?ui=preview` before the hash. An explicit `?ui=legacy` forces the old entry. Custom themes use their own template.

Monitor the application log for `Payment received for cancelled order`. Use the recorded order and receipt references to reconcile the payment with the provider. The callback acknowledges the receipt while keeping the cancellation and any wallet refund intact. No automatic gateway refund is issued.

For an isolated UI failure, set just the affected panel to `legacy`, rebuild the configuration cache and repeat the standby handoff and restart long-running application workers. Check the actual served HTML in a fresh request. The rehearsal reproduced stale UI selection when CLI cache generation succeeded but an existing web worker still served an older OPcache entry. A CLI-only OPcache reset cannot confirm the state of the web workers.

For a wrong build or code mismatch, supply the old revision and its own trusted digest to the same verifier.

```sh
export VIEW_COMPILED_PATH="$SITE/releases/$OLD_REV/bootstrap/cache/views"
php "$TOOL" activate "$SITE/releases/$OLD_REV" "$OLD_REV" "$OLD_PIN"
```

For the pinned P8 commit, the last command defaults to the PHP 8.2 root installation. To restore its **PHP 8.5 override** instead, run the verifier with PHP 8.5 and append `p8-php85` to the activation command. Use the original P8 vendor built in the release root with `COMPOSER=docker/php85/composer.json` and that release's own view cache. The selector is accepted only for the P8 baseline revision.

Measure recovery through a successful health check, then check login, deep links, customizations, order status and balance again. A UI rollback never reverses recorded writes or payments. Reconcile uncertain payments by reading server state before any new action. Stop rollout on login failures, incorrect amounts, duplicate writes or missing critical controls. Keep the old implementation during monitoring.

### Queue and scheduler

For each release set `VIEW_COMPILED_PATH` to its own absolute path before running Artisan. Use the same non-root application account, PHP binary and environment for the web and background processes. For a production environment set `APP_ENV=production`, `APP_DEBUG=false`, `QUEUE_CONNECTION=redis` and `CACHE_DRIVER=redis`. Verify the Redis connection and keep existing key prefixes.

Run one supervised `php artisan horizon` and one `php artisan schedule:work` from the active release. If using cron, run `php artisan schedule:run` every minute instead of starting `schedule:work`. During a switch, pause incoming writes, let jobs finish and stop the old workers and scheduler. Prevent the process manager from restarting them on the old code. After the gateway handoff start Horizon and scheduling against the selected release and check them before reopening writes.

```sh
cd "$SITE/current"
php artisan horizon:status
php artisan schedule:list
```

Check the health endpoint, the scheduler heartbeat, failed jobs, pending orders and wallet totals. On rollback repeat the same process with the old PHP version and its dependencies. Never reimport historical SQL or flush shared Redis to change versions.

## P11 release rehearsal

Reserve loopback ports 18081 for UTC and 18082 for upgrades. Finish browser tests that bind these ports for CORS before starting a rehearsal.

Use the [calendar-only backport](p11-preferences.md#operational-calendar) on the last pre-P11 release for both trials. Build each revision in its own checkout with the trusted record option from step 1. Keep both commits available to Git and run the trial from the candidate checkout. Use separate new output paths. The old and new caches below are parent directories containing Composer's `files` subdirectory. Keep the 8.2 image available for the wrong-runtime refusal check.

```sh
node tests/release/trial.mjs "$FALLBACK" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" "$EVIDENCE/utc" p11-utc matrix both "$FALLBACK_RECORD"
node tests/release/trial.mjs "$FALLBACK" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" "$EVIDENCE/existing" p11-upgrade matrix both "$FALLBACK_RECORD"
```

The UTC trial installs a new site with the default command. The upgrade trial uses an existing Shanghai ledger. Each checks both distribution formats, the FPM calendar after each change, preferences through a rollback and return, authenticated access, background jobs and financial totals. The original P8 trials below use their own pinned images and archives.

## P9 Linux release rehearsal

Use a private checkout at the exact candidate commit with complete Git history, including the P8 merge and historical SQL parent. Install the pinned Node version, Chrome, Docker Compose with support for `!override` and `npm --prefix frontend ci`. Reserve loopback port 18080. Load the reviewed P8 images and both P8 archives from [the recovery baseline](p9-baseline.md). Build the candidate image using `docker compose --env-file .env.example -f compose.yaml build app`. The two PHP 8.5 configurations can share the same archive cache when their locks match. Each pool installs into a separate directory and checks its own lock.

Keep the P8 package directory in `P8`, the candidate package directory in `OUT` and the trusted record from step 1 in `RECORD`. Populate `CACHE82` and `CACHE85` with Composer's `files` subdirectory for each production lock. The tests use no external payment or mail delivery. Both PHP versions have a serving and standby master. All four share a disposable site, database and Redis instance. Keep evidence directories private, new and outside the checkout.

Choose a new absolute path for `EVIDENCE` and create it with private permissions.

```sh
mkdir -m 700 "$EVIDENCE"
node --test tests/release/canary.test.mjs tests/release/targets.test.mjs
node tests/release/trial.mjs "$P8" "$OUT" "$CACHE82" "$CACHE85" "$RECORD" "$EVIDENCE/matrix"
node tests/release/trial.mjs "$P8" "$OUT" "$CACHE82" "$CACHE85" "$RECORD" "$EVIDENCE/stop" all --rehearse-stop
node tests/release/trial.mjs "$P8" "$OUT" "$CACHE82" "$CACHE85" "$RECORD" "$EVIDENCE/traffic" all --canary
```

The matrix covers the full package and Git export with matching assets for each of three starting points. Use `fresh`, `p8-root` or `p8-php85` in place of the default `all` to repeat one case. Append `matrix package` or `matrix git` to that selection to check just one format. Each fresh case installs the schema and authenticates the generated administrator. Each upgrade starts with existing synthetic records. Before switching, the tests exercise missing files, bad digests, incorrect PHP, insufficient permissions and inconsistent installed metadata. Before each handoff the standby answers real FastCGI probes. Chrome also reads tickets continuously across three switches and fails on interrupted reads. Each run verifies sessions, orders, a custom theme, a browser tab opened before rollback and the recovery of the candidate.

The separate traffic runs route 20 synthetic cohorts through 0%, 5%, 25%, 50% and 100%. The stop drill injects a one-unit discrepancy in a copy of the measured wallet total at 5%. All sessions must return to the original pool and its actual wallet, receipts, pending order and mail count must be preserved. Only the private gateway accepts the cohort header. Never use a client-supplied header for real promotion decisions. This exercise is distinct from changing a Windows Docker installation. Keep the live checkout untouched until its separate transition is approved.
