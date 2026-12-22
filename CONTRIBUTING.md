# Contributing to this V2Board fork

[Local setup in Persian](docker/README.fa.md) · [Panel guide in Persian](frontend/README.fa.md) · [English quick start](readme.md)

Start from `develop` at [TheMeti2004/v2board](https://github.com/TheMeti2004/v2board). Target a small pull request at `develop`. Keep `master` for reviewed releases. Include the routes, old and new screenshots using synthetic data, commands run, known differences and a rollback step. Keep real admin paths, tokens, network captures, account details and environment files private.

## Checks before merging

Run the [independent matrix and selected package checks](docs/p12-readiness.md)
on the exact candidate before handoff. Preserve the source revision, separate
trusted records, environment, timings, pass and failure counts and skips.
Repeat after a merge. Use synthetic data for all public evidence.

Check `backend`, `php85` and `build` for the PR revision and again after merging. Record skipped, cancelled or pending steps separately. Run `node scripts/test-php85.mjs development` and `node scripts/test-php85.mjs production` to reproduce each clean install and live Composer audit. The cache holds only package archives. A registry error requires a fresh run.

Run `node --test tests/backend/audit.test.mjs tests/release/canary.test.mjs tests/release/targets.test.mjs tests/backend/layout.test.mjs` to check the dependency and rollout decisions. The frontend job runs the full browser suite and verifies both package formats. Only a manual dispatch with the clean matrix disabled and the repository variable `RETAIN_REVIEWED_PACKAGES` set to `true` retains those files for seven days.

## Build and test

Use the exact Node version in [frontend/.nvmrc](frontend/.nvmrc), npm, Chrome and Docker Compose. The [local Docker guide in Persian](docker/README.fa.md) sets up PHP, MySQL and Redis. Use a separate test account for each role.

P9 uses the root Composer files and `v2board-p9:php85`. Run `node scripts/test-php85.mjs` to build the PHP image and check both clean installations, PHPUnit and the PHP-FPM health response. Both daily commands create a fresh project with its own packages, internal network, MySQL and Redis. They work before setting up a local panel. They need Docker and network access to download the locked archives. The browser run also needs free loopback ports 18080 through 18082.

```sh
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix frontend test
node --test tests/admin-i18n.test.js
node frontend/tests/e2e/run.mjs --backend
npm --prefix frontend run test:e2e
```

On Windows with PowerShell 7.4+, run `node tests/backend/compose.mjs` from the checkout root to rehearse startup and shutdown. It uses a temporary checkout, a random loopback port and fresh data volumes. Run Docker suites one at a time when rebuilding the same image.

The build checks TypeScript and creates two entry points, shared files and a manifest under `public/build/v2board`. Leave these generated files out of commits. The browser command builds again, starts isolated services on loopback port 18080, validates the environment before seeding, runs Playwright and removes the temporary project. Reserve that port for one test run at a time. The ordinary local app on port 8080 writes to its own development database. See the [frontend guide](frontend/README.fa.md) and [release rehearsal](docs/release.md).

## Verify installation changes

Run the following from the repository root in PowerShell 7.4+ with Docker Desktop, Node and local Git history including [the P8 merge](docs/p9-baseline.md). The installation test downloads production dependencies from the root lock and then exercises the installer offline. It needs no personal backup.

```powershell
docker compose --env-file .env.example -f compose.yaml build app
node tests/backend/install.mjs
node tests/backend/compose.mjs
pwsh -NoProfile -File tests/backend/transition-local.test.ps1
```

Keep Composer and PHPUnit settings at the root and build from `docker/Dockerfile`. The [verification stack](tests/php85/compose.yaml) checks development and production installs. Preserve the Laravel 8 session and queue fixtures in [the backend tests](tests/backend) and exercise the [release matrix](docs/release.md) for deployment changes. Old image IDs, packages and locks belong to the pinned P8 recovery inputs. Run Docker suites sequentially.

## Change a screen

Use the [panel mode table](readme.md) and check which script loaded in the
browser. Test both the administrator and default customer theme. A local
`preview` needs the query before the hash. An activated `new` entry needs
the release inventory and pin. Revert one panel with `legacy` and refresh
the configuration and workers. For an application upgrade or rollback use
the [release procedure](docs/release.md).

1. Check the Laravel route, controller and request validation. Keep server-side authorization and amounts authoritative. Match the current layout, navigation and language behavior.
2. Edit the appropriate folder under `frontend/src/admin/pages` or `frontend/src/user/pages`. Update the route map and the matching Blade bootstrap allowlist together if you add a route. Keep the default theme boundary. Keep shared API code under `frontend/src/shared`.
3. Test the direct link, refresh, browser back, expired session, empty and failed responses, keyboard operation and mobile layout. Exercise pending writes and lost responses with the isolated stack. Never submit a real payment in tests.
4. Check both panels with independent language settings. Compare 1440, 768, 390 and 320 pixel widths. Add regression tests for changes in behavior. See the [P10 UI baseline](docs/p10-baseline.md) for the initial findings and the checks for each fix.

## Translate

The [language and time contract](docs/p11-preferences.md) covers `en-US`, `fa-IR`, `zh-CN` and `ru-RU`. English is required in both policies. Check RTL, placeholder names and API error translations in all four languages. Run the separate viewport matrix against an unmodified seed before release.

The two panels share editable dictionaries with their respective legacy entries. Vite imports them into the new bundles. Rebuild after dictionary edits.

- For the administrator, read [admin i18n](docs/admin-i18n.md). Update `public/assets/admin/i18n.js`, register the dictionary in `public/assets/admin/i18n/`, import it in `frontend/src/admin/main.tsx` and list the legacy file in `resources/views/admin.blade.php`. Cover supplemental messages under `frontend/src/admin/locales` and individual pages. Preserve the independent preference key.
- For the default customer theme, add the dictionary under `public/theme/default/assets/i18n/`, the import in `frontend/src/user/main.tsx`, the locale lists in the default dashboard Blade template and user loader, and language handling in `frontend/src/user/i18n.ts`. Preserve the order of language-specific arrays. Check per-page messages, the API language header, language cookie, RTL rules and server translations. A custom theme owns its translations.
- Preserve named placeholders, handle missing translations and test switching in both directions. Extend locale coverage in `frontend/tests/e2e` and add a translation regression test. Avoid editing minified bundles.

Check [asset provenance](docs/assets.md) before adding or redistributing third-party files.

## Report a bug

Open an issue on this fork for a reproducible defect. Include the commit,
installation method, browser, viewport, panel mode, observed entry, role,
language and time zone. Give numbered steps with synthetic data, the
expected result and what happened. Mention whether a reload or switching
to the original entry changed the result. Redact screenshots and use a
private channel for sensitive reports.
