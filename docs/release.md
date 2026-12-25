# Build, stage and roll back a release

This runbook targets Linux with a local filesystem supporting atomic rename and symlinks. The root lock targets Laravel 13. The tested setup uses PHP 8.5.x, Composer 2, MySQL 8.4 and Redis 7. The Composer constraint `^8.5` also permits later minor versions of PHP 8. Use 8.5 for CLI, FPM and workers until each newer version has passed the same checks. See [the image recipe](../docker/Dockerfile) and [the extension checks](../tests/php85/runtime.php). PDO SQLite is required for development tests. Serve the resolved `public` directory of the selected release. Use a separate deployment account and a trusted copy of the verifier. Keep packages and the shared directory outside the web root.

The two panels still default to `legacy`. Preparing a candidate, changing a panel setting, publishing a release and deleting the fallback are separate decisions. Review [the outstanding asset and dependency items](assets.md) first. Do not run `init.sh` or the upstream updater on an existing installation. Release activation makes no schema changes. Keep account sync disabled on existing installations until the separate [schema 001 rehearsal and upgrade](p11-preferences.md#schema-001-and-rollback) is complete.

Run `node scripts/test-php85.mjs` before packaging. This verifies both dependency sets in fresh containers, including health checks through PHP-FPM. Also run `node scripts/check-npm-audit.mjs` and the [two-archive inventory](assets.md) before considering distribution. Keep the P8 checkout and its images, dependencies and caches separate.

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

The Frontend workflow verifies both formats. Only a manual run with the clean matrix disabled and repository variable `RETAIN_REVIEWED_PACKAGES=true` retains the candidate as a workflow artifact. Keep this disabled until the contents are approved for redistribution. No workflow deploys a version.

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

<a id="p12-rollback"></a>

## P12 rollback to merged P11

Use this rehearsal for existing P11 installations with schema 001. Keep the P11
and P9 exercises below for older sources. The trial uses disposable MySQL, Redis
and FPM services and synthetic accounts. Never point it at a live install.
Keep all output private, including screenshots and trusted records.

1. Build the merged P11 revision `e58b6dc32a17ff32266ec92d43b447abd781e69e` in
   its own clean checkout using step 1. Keep its directory and independent build
   record as `P11` and `P11_RECORD`. The unmerged feature tip and the pre-P11
   calendar backport cannot stand in for the merge.
2. Build the committed candidate separately. Use the actual candidate checkout
   to run the commands below. Its HEAD must descend from the merge. The same
   lock and JS chunks may appear on both sides, but the revision, inventory
   pin and both archive hashes must distinguish the two releases. Validate the
   [asset register](assets.md) separately. Rebuild and repeat after any merge.
3. Prepare the browser prerequisites, pinned PHP 8.5 image, PHP 8.2 negative
   test image and Composer cache directories described below. Each cache must
   contain a `files` subdirectory. A shared read-only download cache is fine
   for identical locks. Never share installed vendor trees. Reserve loopback
   18081 for UTC and 18082 for Shanghai. Create a new private `EVIDENCE` parent.

```sh
set -eu
node --test tests/release/targets.test.mjs
node tests/backend/install.mjs
node tests/release/trial.mjs "$P11" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" "$EVIDENCE/utc" p12-utc matrix both "$P11_RECORD"
node tests/release/trial.mjs "$P11" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" "$EVIDENCE/shanghai" p12-shanghai matrix both "$P11_RECORD"
```

The installer test separately checks a backup restored into a disposable
pre-001 database. The preview leaves 28 tables, applying the change twice leaves
29, and an incompatible table must stop the upgrade with its original data intact.
In the P12 rehearsal the previous release already has 001. Every switch requires
a successful read-only `001 ready` check. Do not repair a pending or incompatible
installation as part of activation.

For each zone inspect both `package-p12-<zone>/package.json` and
`git-p12-<zone>/git.json` inside the corresponding evidence directory.
The first uses two full archives. The second uses each Git export with its own
matching overlay. Require all four results from the same pair of trusted records.

- Confirm both installed revisions, digests and the expected operational clock.
  The trial verifies the serving FPM pool and the shared settings after each
  switch. The UTC site has installation markers. The Shanghai site predates them.
- Check 35 routes, ticket reads during pool changes, the retained authenticated
  tab and the refusal list. A wrong pin, incompatible calendar or damaged
  rollback source must leave the candidate serving requests.
- Within each run require one unchanged preference digest from P11 through the
  upgrade, refused rollback, successful rollback and return. The synthetic user
  chooses Persian and Asia/Tehran before switching. A different user creates
  and cancels an order on P12. The same open tab must read the same order from
  both releases. Compare its four digests within that run. Order numbers vary
  between independent fixtures.
- Check the four ledger checkpoints. Each intentionally processes one new
  500-unit test deposit exactly once. Pending amount stays at 700, paid total
  ends at 3000, wallet at 2000 and one cancelled browser order remains.
  Do not restore an old database snapshot to undo a release switch.

<a id="p12-switch"></a>

## P12 private switch rehearsal

Use the two independent records, caches and isolated runner from the
[P11 rollback exercise](#p12-rollback). Choose an empty
private directory for `EVIDENCE`. Run each profile on its own disposable
database. Reserve 18081 for fresh and UTC, and 18082 for both Shanghai
profiles and the two traffic runs. Never include a live environment file,
database, mail transport or payment provider.

```sh
set -eu
node --test tests/release/switches.test.mjs tests/release/canary.test.mjs
for profile in fresh utc shanghai older
do
  node tests/release/trial.mjs "$P11" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" \
    "$EVIDENCE/$profile" "p12-$profile" --switch both "$P11_RECORD"
done
node tests/release/trial.mjs "$P11" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" \
  "$EVIDENCE/progressive" p12-shanghai --canary package "$P11_RECORD"
node tests/release/trial.mjs "$P11" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" \
  "$EVIDENCE/stop" p12-shanghai --rehearse-stop package "$P11_RECORD"
node tests/release/switches.mjs "$EVIDENCE" "$P11_RECORD" "$RECORD"
```

Each profile runs once with the complete archives and once with Git exports
and their own matching asset archives. Fresh installs use the real installer
and opt into the three preference flags after installation. Existing sites
start on merged P11 with either the UTC marker or the original Shanghai
calendar. The older case starts with the pre-001 schema from `f41ff8d8`,
tests a restore, and uses merged P11 to preview and apply 001 twice before
activation. Keep the historical P11 runtime rehearsal as separate evidence.

The test restores each dump on a second MySQL service and compares a repeat
dump. It also compares copies of the shared settings and public overrides.
Only hashes survive teardown. The older case adds a pre-001 copy. The two
normal copies cover the initial state and the state before rollback. Keep the
live test database and Redis in place through both version changes. Back up
real uploads and Redis separately before any deployment.

On the candidate, verify both legacy interfaces, the new admin alone, both
legacy interfaces again, the new customer interface alone and finally both
new interfaces. Chrome reloads the same authenticated plan tabs without UI
overrides. Check the visible control and loaded scripts as well as HTML.
Each checkpoint drains a synthetic 500-unit deposit and records the worker
counts, queue remainder, usage, expiry and schedule. The scheduler sample
checks one running process between minute boundaries. It does not exercise a
full daily cycle. Roll back to merged P11 with its own assets, configuration
cache and FPM pool. Require both legacy entries, a working retained order tab,
the original session, unchanged preferences and receipts. Return to the
candidate and repeat the checks. Never revert data to undo a UI switch.

The traffic exercise is separate. Only the Shanghai upgrade package supports
these P12 percentages. Keep the legacy interfaces on both pools. Verify 20
synthetic cohorts at 0, 5, 25, 50 and 100 percent, including account roles,
health, email and deposit reconciliation. In the stop run only the copy of the
5 percent wallet measurement changes by one unit. Require an immediate return
to merged P11 for all 20 original sessions with the original ledger intact.
Any unexpected error still fails the run. Keep manual and distribution holds
open even when all automated checks pass.

<a id="p12-panel-checks"></a>

## P12 interface selection and recovery

Use the [repeatable source and package checks](p12-readiness.md) to test
one selected format on a fresh install and through a P11 rollback.

A setting alone cannot confirm which UI was served. Keep the installer and the
live site's flags unchanged during this exercise. Use the same isolated builder,
trusted records and dependencies as the P12 rollback rehearsal. With a new
private output parent and the candidate checked out, run these two commands.

```sh
node tests/release/trial.mjs "$P11" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" "$EVIDENCE/fresh" p12-fresh --panels package "$P11_RECORD"
node tests/release/trial.mjs "$P11" "$OUT" "$OLD_CACHE" "$NEW_CACHE" "$RECORD" "$EVIDENCE/existing" p12-shanghai --panels git "$P11_RECORD"
```

The fresh profile uses the real installer and verifies the unchanged defaults.
Only after a successful read-only check for schema 001 does the disposable site
enable all three features in its test cache. English, Persian, Simplified Chinese
and Russian are available. The upgrade starts on merged P11 with a Shanghai
calendar, language and display enabled and account synchronization disabled.
The switch must preserve the site's decisions. An existing UTC site can also be
tested with `p12-utc --panels`. Use `both` for both formats of each profile.

| Configured mode | Ordinary supported route | Explicit preview in local or testing | Explicit legacy |
| --- | --- | --- | --- |
| `legacy` | Original | Original | Original |
| `preview` | Original | Rebuilt when available | Original |
| `new` | Verified rebuilt entry | Verified rebuilt entry | Original |

The query parameter precedes the hash. For example, `/?ui=preview#/plan`
requests a local preview and `/?ui=legacy#/plan` requests the original user
page. Production ignores preview requests in preview mode. Custom themes keep
their own template. Unsupported hash routes may still need the original UI.

The test-only CLI reads the effective settings and checks the entry, CSS, shared
chunks and original bundles in an activated release. Its fault operations are
restricted to the disposable candidate. The browser independently checks actual
network resources, visible controls, the destination, language, title and layout
on direct navigation and reload. Each private `panels.json` contains the mode,
query type, file checks and observed UI without credentials or administrator
paths. Treat a mismatch as a failure even on HTTP 200.

- A damaged panel entry or stylesheet affects that panel alone. A damaged shared
  dependency can require both panels to use the original UI. A packaged preview
  observes the release pin. An unpackaged local preview checks file availability
  and has no independent integrity record.
- When a new entry cannot be fetched at startup the browser can switch once to
  the original entry. If the original is also unavailable, a localized message
  and keyboard-accessible retry remain. The loader never replays a form or
  retries a payment. Fix the assets before retrying. Do not retry an uncertain
  payment without checking the order first.
- Automatic theme initialization and site saves must retain the deployed frontend
  modes and preference flags. Make intentional changes through the deployment
  configuration, rebuild the cache explicitly and verify both entries again.
  The custom theme check exercises its first request and then opens the admin
  panel with the same configuration.

Run `frontend/tests/e2e/p12-recovery.spec.ts` with the normal browser suite to
exercise network failures with account sync disabled. Full package corruption
tests run only inside the private release exercise.

## P12.4 administrator checks

Use the [browser prerequisites](../CONTRIBUTING.md) and a private checkout. The
build replaces assets under `public/build`. Keep the running site's checkout and
its data separate. Run one project at a time on loopback port 18080. Set
`P124_CAPTURE` to an empty private directory outside the repository to keep
screenshots and per-interface JSON records. The variable is optional.

```sh
P12_ADMIN=empty npm --prefix frontend run test:e2e -- p12-admin.spec.ts
P12_ADMIN=full npm --prefix frontend run test:e2e -- p12-admin.spec.ts p12-controls.spec.ts p12-admin-money.spec.ts
```

In PowerShell set `$env:P12_ADMIN` for each run and remove it with
`Remove-Item Env:P12_ADMIN` before using the standard seed. Both commands
create disposable MySQL, Redis and Laravel services. The alternate seed is
for these specs only. Run the normal browser suite separately for group and
plan changes, nodes, routing, payment configuration, themes, queues, settings
tabs, filtering across pages, lost replies and independent panel recovery.

The route check covers both the original and rebuilt scripts. Each pass
checks 19 routes at 1440, 768, 390 and 320 CSS pixels. It verifies the loaded
script, rendered interface, route, title, content, overlays, horizontal overflow
and browser errors. It blocks mutations while recording pages. Use the
[package drill above](#p12-panel-checks) for activation and
rollback with verified release files.

| Surface | Empty fixture | Full fixture |
| --- | --- | --- |
| Login, root, dashboard | Empty email, default currency and no order history | Filled email, EUR and synthetic activity |
| System settings and theme | Default settings and installed theme | Named site and installed theme |
| Plans, groups, users and orders | No plans, groups or orders. The admin remains signed in, so Laravel receives a filter matching nobody. | Three plans, two groups, two admins, seven customers and a completed order |
| Notices, knowledge, tickets and thread | No posts, empty open inbox, closed ticket without messages | Notice, article, open ticket and question |
| Coupons and gift cards | Empty tables | Fixed amounts and validity windows with seconds |
| Payments, routing and nodes | Empty tables | Disabled gateway, rule and inactive node with a reserved hostname |
| Queue | Idle test service | Simulated workload for the six configured Horizon queues |

Two independent administrator sessions edit the same language policy. The
second save must preserve the newer policy and the stale draft until reload.
The rebuilt bulk workflow checks a cancelled preview, membership changes,
cross-admin consent, customer denials, double clicks and replay. Verify exact
member IDs before and after each operation. The original interface retains
its earlier confirmation flow. Run `workflows.spec.ts` with the normal seed
to repeat the [baseline](p12-baseline.md) filtered cancellation check.
The original queue monitor can leave an unknown
custom queue name blank. The rebuilt monitor displays the name. The workload
fixture covers the names in `config/horizon.php`.

Prices and commissions use the site's current display unit. Changing the
display setting does not convert balances or reconstruct historical currencies.
Reopen a saved plan, coupon, gift card and order. Compare minor units, validity
timestamps and cancellation status with the API. Read the ticket reply after
reload and again in the original panel. These checks use synthetic accounts,
no live payment and no external delivery.

## P12 customer checks

Use the [customer and payment drill](p12-payments.md) for all 16 routes,
wallet and coupon reconciliation, the gateway inventory, standalone QR,
Redis redelivery and per-recipient message checks. Run the special seed
separately from ordinary workflows. Keep provider sandbox approval and
deployment support for the standalone page as separate evidence.

## P12.6 languages and accessibility

Run the [browser and accessibility checks](p12-accessibility.md) on the
candidate. Keep the four language reviews, administrator and customer
explanations, phone checks and screen-reader results separate from automation.
Record outstanding items before making any public readiness claim.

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
