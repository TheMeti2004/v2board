# V2Board

This fork of V2Board includes a Laravel 13 API, a customer panel and an
administrator panel. The original interface remains the default for each
panel. The rebuilt React interfaces are available for private evaluation.

[راهنمای نصب فارسی](docker/README.fa.md) · [راهنمای فرانت‌اند](frontend/README.fa.md) · [زبان و زمان](docs/p11-preferences.fa.md)

Use **`develop`** for development and target pull requests at that branch.
`master` is reserved for reviewed releases. Check the revision printed by Git
against the version you intend to test. Work in progress on a feature branch
may be ahead of both branches.

## Start a new Windows development site

Use Git, PowerShell 7.4+ and Docker Desktop with Linux containers. Reserve
loopback port 8080. Docker provides PHP 8.5, Composer 2, MySQL 8.4 and Redis 7.
Keep the site private. For existing data, use the upgrade instructions below.

Run one command at a time in a **new directory**. Stop on any error. If
you already have a checkout of the candidate, start at the revision check
inside that checkout. Do not reuse the project name or volumes of an
existing installation.

```powershell
git clone --branch develop https://github.com/TheMeti2004/v2board.git
Set-Location v2board
git rev-parse HEAD
./docker/setup.ps1 -Fresh
docker compose config -q
docker compose build app
docker compose up -d --wait mysql redis
docker compose run --rm --no-deps prepare
docker compose run --rm --no-deps app php docker/local-admin.php --fresh
docker compose up -d --wait
docker compose exec app php artisan horizon:status
docker compose exec app php artisan schedule:list
Invoke-RestMethod http://127.0.0.1:8080/api/v1/health
```

Check that `data.checks.mysql` and `data.checks.redis` are true. Visit
[customer login](http://127.0.0.1:8080/#/login). Open the private administrator
URL in `.local-admin.txt`, sign in and change the initial password. Keep the
file private. The installer creates 29 tables and one administrator. If setup
stops partway through, preserve the files and volumes for recovery. Never
repeat fresh installation against a populated database.

Use `docker compose stop` to pause and `docker compose up -d --wait` to
resume. Preserve the volumes and application key. See the
[local setup guide](docker/README.fa.md#fresh) for details.

## Choose a panel

Set `ADMIN_UI` and `USER_UI` independently in the site's `.env`. These
examples use supported customer routes with the default theme.

| Mode | Ordinary URL | Explicit URL |
| --- | --- | --- |
| `legacy` | Original | Preview requests still open the original panel |
| `preview` | Original | `/?ui=preview#/plan` requests the rebuilt panel in local or testing environments |
| `new` | Rebuilt when the activated release passes verification | `/?ui=legacy#/plan` opens the original panel |

For a local preview, install the Node version in [frontend/.nvmrc](frontend/.nvmrc),
run `npm --prefix frontend ci` and `npm --prefix frontend run build`, then
set the desired panel to `preview`. A local build alone cannot activate
`new`. Apply changed settings in this Docker installation with

```powershell
docker compose exec -T --user www-data app php artisan config:cache
docker compose restart app horizon scheduler
```

Keep the private admin path and put `?ui=preview` before `#/dashboard`.
Check the browser Network tab for a JS entry under `/build/v2board/admin/`
or `/build/v2board/user/`. The original entry loads `umi.js`. Unsupported
routes can fall back. Custom customer themes keep their own template.
See [panel selection and recovery](docs/release.md#p12-panel-checks).

Fresh sites use UTC. Preserve the operational calendar on upgrade. Language,
display time and account sync start disabled. Set `PANEL_LANGUAGE_ENABLED=true`
to try the four-language policy with English as default, Persian, Simplified
Chinese and Russian. Refresh configuration as above. Read the
[preferences guide](docs/p11-preferences.md) before enabling account sync.

## Upgrade and recover

- Back up the database, Redis, settings, application key, uploads and custom
  themes. Keep the exact working release, runtime and asset versions. Restore
  a copy and rehearse the return before changing the site.
- For an existing Windows site follow the [Compose transition](docker/README.fa.md#transition).
  For Linux follow the [package and Git installation guide](docs/release.md).
  Existing sites need a [schema 001 check](docs/p11-preferences.md#schema-001-and-rollback)
  before account sync. Avoid the upstream updater and fresh installer.
- To return a single panel to the original interface, set its mode to
  `legacy` and refresh configuration and workers. Saved changes persist.
  For a failed application upgrade use the previous verified release and
  its matching assets. Check health, sessions, orders, clock and queue.

## Status and feedback

Read the [change notes](docs/changes.md), [asset restrictions](docs/assets.md)
and [outstanding device and language checks](docs/p12-accessibility.md).
Payments in tests use simulations. See [provider limitations](docs/p12-payments.md).
A successful local run does not authorize distribution or deployment.

[Contribute or report a bug](CONTRIBUTING.md) with the revision, environment,
panel, steps and a synthetic example. Keep secrets and personal data private.

## Project references

[Original project](https://v2board.com) · [Modified V2bX](https://github.com/wyx2685/V2bX) · [v2node](https://github.com/wyx2685/v2node) · [Community](https://t.me/unofficialV2board)

Thanks to [JetBrains](https://www.jetbrains.com/) for the upstream open source license.
