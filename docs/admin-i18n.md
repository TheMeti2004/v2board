# Admin panel translations

The admin panel defaults to English. With the four-language picker enabled, the login and header menus save the selection in `v2board.admin.language.v1`. The earlier picker uses `v2board.admin.locale`. The preference applies to everyone using the same browser profile and site. The customer panel keeps its own language preference.

## Editing labels

- Edit the values in `public/assets/admin/i18n/{en-US,fa-IR,ru-RU}.js`. Keep the original Simplified Chinese keys, including spaces used around icons and other inline text. Update `frontend/src/admin/locales/ru-RU.ts` when adding a Preview-only `tr` prompt, plan message or gateway label.
- The legacy Umi bundle uses `window.adminI18n.t()`. Its original React source is absent. The rebuilt React entry in `frontend/src/admin/main.tsx` imports the same source dictionaries. Run `npm --prefix frontend run build` after edits. Keep the legacy picker, label lookups and component locale bindings intact when updating older assets.
- Keep API values and user content unchanged. For example, the user and order filters send `模糊` to Laravel in every language. Only the displayed option is translated.
- The admin preview and enabled Legacy picker send the selected language to Laravel. See the [API language contract](p11-preferences.md#api-language). Dates remain Gregorian.

## Checking changes

Run `node --test tests/admin-i18n.test.js` from the repository root. This uses built-in Node modules and requires no package installation.

In the local admin panel, switch languages on the plans page and refresh. Check that the selected language persists, existing plan names remain unchanged and the actions menu stays accessible when scrolling horizontally. Open the plan form on a narrow screen and check all price inputs. In the users page, filter by part of an email and then clear the filter.
