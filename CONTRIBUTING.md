# Contributing to this V2Board fork

Start from `develop` at [TheMeti2004/v2board](https://github.com/TheMeti2004/v2board). Target a small pull request at `develop`. Keep `master` for reviewed releases. Include the routes, old and new screenshots using synthetic data, commands run, known differences and a rollback step. Keep real admin paths, tokens, network captures, account details and environment files private.

## Build and test

Use the exact Node version in [frontend/.nvmrc](frontend/.nvmrc), npm, Chrome and Docker Compose. The [local Docker guide in Persian](docker/README.fa.md) sets up PHP, MySQL and Redis. The browser suite uses the local image `v2board-local:dev` and reads the `v2board-local_vendor` volume. Use a separate test account for each role.

```sh
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix frontend test
node --test tests/admin-i18n.test.js
docker compose exec -T app vendor/bin/phpunit
npm --prefix frontend run test:e2e
```

The build checks TypeScript and creates two entry points, shared files and a manifest under `public/build/v2board`. Leave these generated files out of commits. The browser command builds again, starts isolated services on loopback port 18080, validates the environment before seeding, runs Playwright and removes the temporary project. Reserve that port for one test run at a time. The ordinary local app on port 8080 writes to its own development database. See the [frontend guide](frontend/README.fa.md) and [release rehearsal](docs/release.md).

## Change a screen

1. Check the Laravel route, controller and request validation. Keep server-side authorization and amounts authoritative. Match the current layout, navigation and language behavior.
2. Edit the appropriate folder under `frontend/src/admin/pages` or `frontend/src/user/pages`. Update the route map and the matching Blade bootstrap allowlist together if you add a route. Keep the default theme boundary. Keep shared API code under `frontend/src/shared`.
3. Test the direct link, refresh, browser back, expired session, empty and failed responses, keyboard operation and mobile layout. Exercise pending writes and lost responses with the isolated stack. Never submit a real payment in tests.
4. Check both panels with independent language settings. Compare 1440, 768 and 390 pixel widths. Add regression tests for changes in behavior.

## Translate

The two panels share editable dictionaries with their respective legacy entries. Vite imports them into the new bundles. Rebuild after dictionary edits.

- For the administrator, read [admin i18n](docs/admin-i18n.md). Update `public/assets/admin/i18n.js`, register the dictionary in `public/assets/admin/i18n/`, import it in `frontend/src/admin/main.tsx` and list the legacy file in `resources/views/admin.blade.php`. Cover supplemental messages under `frontend/src/admin/locales` and individual pages. Preserve the independent preference key.
- For the default customer theme, add the dictionary under `public/theme/default/assets/i18n/`, the import in `frontend/src/user/main.tsx`, the locale lists in the default dashboard Blade template and user loader, and language handling in `frontend/src/user/i18n.ts`. Preserve the order of language-specific arrays. Check per-page messages, the API language header, language cookie, RTL rules and server translations. A custom theme owns its translations.
- Preserve named placeholders, handle missing translations and test switching in both directions. Extend locale coverage in `frontend/tests/e2e` and add a translation regression test. Avoid editing minified bundles.

Check [asset provenance](docs/assets.md) before adding or redistributing third-party files. Report defects with synthetic reproduction steps, the commit, browser, viewport, role and locale. Use a private channel for sensitive reports.
