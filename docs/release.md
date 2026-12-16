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

## Cross-version rehearsal for P8.8

The PHP 8.5 dependency set is staged explicitly. A normal install from the repository root still resolves the Laravel 8 lock. Use the reviewed P7 archives as the fallback. The trial uses a private network, synthetic credentials, throwaway MySQL and Redis and separate PHP 8.2 and 8.5 FPM pools. It needs both Docker images from the local setup and `node scripts/test-php85.mjs`, the pinned Node version, Chrome, frontend test dependencies and a full Git checkout containing both revisions and the historical SQL parent. Reserve loopback port 18080 during the run.

1. Run the existing PHP, browser, translation, dependency policy and frontend suites. Build both candidate formats once using step 1 above. Keep the two package directories, inventory pins and both composer caches private. Compare the full revisions and digests against your trusted build record.
2. Populate two separate Composer caches using their corresponding runtimes and checked-out manifests. P7 uses `composer.json` in the previous release root. The candidate uses `docker/php85/composer.json` in the candidate root. For example, run the following in a disposable copy of the candidate on the PHP 8.5 builder.

```sh
COMPOSER=docker/php85/composer.json COMPOSER_CACHE_DIR="$CACHE85" \
  composer install --download-only --no-dev --no-interaction --no-scripts --no-plugins --prefer-dist
```

3. Run these commands separately from the checkout containing the updated trial scripts. The first runs the full browser suite with a private PHP 8.5 dependency volume. The second runs the packaged acceptance checks. Both use port 18080. Choose an unused evidence directory and pass absolute paths. The sixth argument to the trial selects the cross-version rehearsal.

```sh
NEXT_CACHE="$CACHE85" npm --prefix frontend run test:e2e -- --php85 --reporter=list
node tests/release/trial.mjs "$P7_PACKAGES" "$CANDIDATE_PACKAGES" "$CACHE82" \
  "$NEW_EVIDENCE_DIRECTORY" "$CANDIDATE_CHECKOUT" "$CACHE85"
```

4. Review all four result directories. Each contains installed PHP versions, lock hashes, dependency licenses, 35 route screenshots, two interaction screenshots and a JSON report. Reconcile receipts, the open order and wallet totals after each switch. The Horizon duration includes startup and queue processing. The switch timer measures activation through a healthy response and verification of shared files. It excludes later financial and UI checks.

The fresh path imports the candidate install SQL. For the upgrade fixture, the harness takes the install SQL before the last schema change and applies only the corresponding suffix of `database/update.sql` before seeding P7. The runner requires P7 and the candidate to have identical install SQL. Never rerun the cumulative update file on a populated P7 installation. This test covers a Laravel upgrade on a compatible schema, not a general migration from arbitrary historical installations.

Both pools have their own vendor, configuration cache and compiled view path. The default local test server runs as the deployment account. With FPM, verify write access under the web account for storage, the theme settings and the cache directory before the first request. Verify the panel settings file separately before enabling settings edits. Keep the application key, Redis data and shared settings stable across releases. Use the same explicit manifest for installation and verification. Restart the affected FPM pool after changes. Drain queues and stop the previous scheduler and workers before switching a real installation. Never run two generations of Horizon together.

This is a local acceptance exercise. Record the owner's separate decision against the tested revision and trusted inventory digest. Track inherited asset provenance, security review, target-host checks and enabled payment-provider tests separately. The runner does not publish packages or authorize deployment.

## P8.9 local traffic rehearsal

Use the P8.8 images, two verified package directories and two offline caches. Run the following in sequence with separate, unused evidence directories. Port 18080 must be free. Neither command changes the site on port 8080.

```sh
node --test tests/release/canary.test.mjs
node tests/release/trial.mjs "$P7_PACKAGES" "$CANDIDATE_PACKAGES" "$CACHE82" \
  "$STOP_EVIDENCE" "$CANDIDATE_CHECKOUT" "$CACHE85" --rehearse-stop
node tests/release/trial.mjs "$P7_PACKAGES" "$CANDIDATE_PACKAGES" "$CACHE82" \
  "$ROLLOUT_EVIDENCE" "$CANDIDATE_CHECKOUT" "$CACHE85" --canary
```

- The stop drill changes one unit in a copy of the measured wallet total at 5%. It succeeds only when the comparison rejects the discrepancy, the active release and all 20 test cohorts return to the previous runtime, their existing sessions still work, and MySQL and Redis pass their health checks.
- The full run sends five requests per cohort at each of 0%, 5%, 25%, 50% and 100%. The trial gateway routes a fixed test header inside the disposable setup. An extra probe checks that unknown cohorts stay on the baseline until the final step. Never use client-provided headers for public rollout decisions. Login, session continuity, role checks and the legacy entry pages must match the expected responses. A deliberate 403 for a non-admin is a successful check.
- Each step runs a single generation of Horizon, checks one synthetic email in the array mailer, records one 500-unit credit, rejects the repeated receipt and verifies the 700-unit pending order. Worker tests run on the baseline at 0% and the candidate thereafter. Both queues must report a valid wait from dispatch until reservation. Each local wait must stay within the greater of five seconds and three times the respective baseline, and below 30 seconds. These development limits include cold starts. Derive separate budgets from representative measurements on the target.
- Inspect `package-upgrade/canary.json` in each evidence directory. An unexpected response, discrepancy, missing job or excessive wait stops further steps. Automatic rollback inside this rehearsal only changes routing and the active code. Database state is never rewound. The entire test project is removed after the run.

For a real switch, confirm the approved revision, host, baseline observation window and rollback owner. Check a current restorable backup, the target-specific payment, mail, proxy and security checks and asset permissions. Keep the UI defaults stable. Assign cohorts at a trusted gateway. Keep writes with one compatible processor and never start a second scheduler or Horizon generation. Drain or reconcile pending work before moving writers. Review login failures, HTTP errors, queue waits, real delivery outcomes, receipts and wallet totals before increasing traffic. On a stop, pause writes, drain workers, restore the previous runtime with its own cached settings, reconcile receipts and verify sessions before resuming.
