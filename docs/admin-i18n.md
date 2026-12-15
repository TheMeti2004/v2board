# Admin panel translations

The admin panel defaults to English. The language picker on the login screen and in the header saves the selection in `v2board.admin.locale` in browser storage. The preference applies to everyone using the same browser profile and site. The customer panel keeps its own language preference.

## Editing labels

- Edit the values in `public/assets/admin/i18n/en-US.js` and `public/assets/admin/i18n/fa-IR.js`. Keep the original Chinese keys, including spaces used around icons and other inline text.
- The admin panel ships as a compiled Umi bundle. Its React source is absent from this checkout. Static labels in `public/assets/admin/umi.js` call `window.adminI18n.t()`. Replacing the bundle during an upstream update requires reapplying these calls, the language pickers and the component locale bindings.
- Keep API values and user content unchanged. For example, the user and order filters send `模糊` to Laravel in every language. Only the displayed option is translated.
- The Persian UI uses English for Laravel requests and translates recognized responses in the browser. New server messages can still appear in the original language. Dates remain Gregorian.

## Checking changes

Run `node --test tests/admin-i18n.test.js` from the repository root. This uses built-in Node modules and requires no package installation.

In the local admin panel, switch languages on the plans page and refresh. Check that the selected language persists, existing plan names remain unchanged and the actions menu stays accessible when scrolling horizontally. Open the plan form on a narrow screen and check all price inputs. In the users page, filter by part of an email and then clear the filter.
