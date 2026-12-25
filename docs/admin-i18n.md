# Admin panel translations

The admin and customer switches are independent. In `preview`, request
`?ui=preview#/dashboard` on the private admin path in local or testing.
In `new`, a verified release uses the rebuilt entry on supported routes.
`?ui=legacy#/dashboard` requests the original entry. See the
[mode and fallback checks](release.md#p12-panel-checks).

The theme editor translates the built-in default theme's label keys.
Preserve the stored keys and values in
[config.json](../public/theme/default/config.json). Customer text comes
from the default theme dictionaries and React pages. A custom theme owns
its template and translations. Changing the admin language does not
translate plan names, articles or customer content.

The admin panel defaults to English. With the four-language picker enabled, the login and header menus save the selection in `v2board.admin.language.v1`. The earlier picker uses `v2board.admin.locale`. The preference applies to everyone using the same browser profile and site. The customer panel keeps its own language preference.

## Editing labels

- Edit the values in `public/assets/admin/i18n/{en-US,fa-IR,ru-RU}.js`. Keep the original Simplified Chinese keys, including spaces used around icons and other inline text. Update `frontend/src/admin/locales/ru-RU.ts` when adding a Preview-only `tr` prompt, plan message or gateway label.
- The legacy Umi bundle uses `window.adminI18n.t()`. Its original React source is absent. The rebuilt React entry in `frontend/src/admin/main.tsx` imports the same source dictionaries. Run `npm --prefix frontend run build` after edits. Keep the legacy picker, label lookups and component locale bindings intact when updating older assets.
- Keep API values and user content unchanged. For example, the user and order filters send `模糊` to Laravel in every language. Only the displayed option is translated.
- The admin preview and enabled Legacy picker send the selected language to Laravel. See the [API language contract](p11-preferences.md#api-language). Dates remain Gregorian.

## Checking changes

Run `node --test tests/admin-i18n.test.js` from the repository root. This uses built-in Node modules and requires no package installation.

In the local admin panel, switch languages on the plans page and refresh. Check that the selected language persists, existing plan names remain unchanged and the actions menu stays accessible when scrolling horizontally. Open the plan form on a narrow screen and check all price inputs. In the users page, filter by part of an email and then clear the filter.
