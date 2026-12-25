# Panel language and display time

[راهنمای فارسی](p11-preferences.fa.md)

Laravel defaults all three switches to off. Enable the language picker with `PANEL_LANGUAGE_ENABLED=true` in an isolated environment. The browser tests exercise the switch in both states without changing the local installation. Keep the switches off on live systems until the corresponding screens, translations and compatibility tests are complete.

## Startup

`App\Support\PanelPreferences::forPanel()` builds version 1 from an explicit list of public fields. Each Blade entry puts its own policy in `window.settings.preferences` before loading `/assets/panel-preferences.js`. The guest config endpoint includes the same customer policy at `data.preferences`. Existing response fields stay in place. Never pass the entire site or account configuration to either entry.

The registry contains English (`en-US`), Persian (`fa-IR`, RTL), Simplified Chinese (`zh-CN`) and Russian (`ru-RU`). Each panel has a separate enabled list and default under `v2board.panel_preferences.admin` or `v2board.panel_preferences.user`. A missing list enables all four codes. Invalid lists fall back to English alone. English must always be available. Look up labels by code independently of menu order.

Only the fresh Artisan installer and fresh Docker setup write `PANEL_INSTALL_VERSION=1` to a newly created environment file. Preserve this value when moving the installation. Keep it out of the example environment. A missing or unrecognized value keeps upgrade behavior. Reading a policy never migrates configuration, account data or timestamps.

<a id="operational-calendar"></a>

## Operational calendar

The calendar determines the start of a reporting day, a subscription anniversary and scheduled work. Changing a display preference, language, account or feature switch leaves that calendar and all stored Unix timestamps unchanged. In the admin settings the operational zone is read-only.

| Installation state | Operational time zone |
| --- | --- |
| Upgrade without a version, or an earlier version 1 file without a calendar | `Asia/Shanghai` |
| Fresh installation with `PANEL_INSTALL_VERSION=1` and `PANEL_OPERATIONAL_TIMEZONE=Asia/Shanghai` | `Asia/Shanghai` |
| Fresh installation with `PANEL_INSTALL_VERSION=1` and `PANEL_OPERATIONAL_TIMEZONE=UTC` | `UTC` |

Both fresh installers and `init.sh` default to `UTC`. Prepare a compatible rollback build before installation. To explicitly provision a new site for the Shanghai calendar, use `php artisan v2board:install --operational-timezone=Asia/Shanghai` or `./docker/setup.ps1 -Fresh -OperationalTimeZone Asia/Shanghai`. The two installers accept only these exact zone names. Keep the two installation fields out of inherited environment overrides and `.env.example`. Preserve the original shared environment during upgrades and restores, including absent fields. Never add, remove or change a calendar on an existing site to change how dates look. A business-calendar migration requires separate reconciliation and approval.

Daily jobs run at 00:00 for traffic and log resets, 00:10 for yesterday's statistics, 11:30 for reminders and 22:30 for renewal checks in the operational zone. Each report covers a half-open interval from one local midnight to the next. At 16:00 UTC on 29 February 2028 a Shanghai site has already reached 1 March. A UTC site still has eight hours left in February. This changes monthly renewal dates as well as today's totals.

### Verify and roll back

1. Keep the trusted [release verifier](../scripts/release.php) and [calendar check](../scripts/release-calendar.php) together. The activator compares the shared installation settings with the candidate and active configuration caches before replacing the current symlink. Resolve any mismatch while the existing release remains active.
2. Use the same cached configuration for PHP-FPM, Artisan, Horizon and the scheduler. Follow the [release runbook](release.md) to drain workers and restart long-lived processes. Check the guest configuration field `data.preferences.operationalTimeZone`, the scheduler and the last closed reporting day.
3. For UTC, prepare a reviewed rollback build before installation. The [calendar backport](p11-calendar-backport.patch) applies to `f41ff8d809dc0c8d1a6ca26fedd443f62d22eccc`. In a clean, separate checkout of that revision, use `git apply --check` and `git apply` with the absolute patch path. Review and commit the one configuration change, then build, verify and rehearse that revision as a separate release. Keep its own verified assets, lock and cache. Switching directly to the unmodified Shanghai-only build would move the day boundary.
4. Run `node tests/backend/install.mjs` with the baseline commit available locally, PowerShell 7.4+, Docker and the local `v2board-p9:php85` image. It creates private temporary databases and compares fixed-clock replays of the original, candidate and backported code. It checks PHP-FPM, cached and uncached settings, a Redis worker, competing schedulers, leap dates, month-end, the 25-day reset rule, the 48-hour renewal threshold, repeated payments, traffic rankings and daily reports. The UTC backport exercise checks application behavior. Record a separate package deployment rehearsal before live use.

## Independent switches

| Environment variable | Effect when enabled during testing | Effect when disabled |
| --- | --- | --- |
| `PANEL_LANGUAGE_ENABLED` | Resolve the effective language and accept explicit guest selections | Use the existing picker and language rules |
| `PANEL_DISPLAY_TIME_ENABLED` | Enable the display time editor and named-zone formatting | Return `null` to keep existing date rendering |
| `PANEL_ACCOUNT_PREFERENCES_ENABLED` | Load and edit preferences for the signed-in account and current panel | Hide the editor and skip account requests |

Each switch requires a boolean true in Laravel configuration. Disable a switch and refresh cached configuration through the normal deployment process to roll it back. Switching off leaves stored guest choices intact. The public policy contains no account records. Private reads use a separate authenticated endpoint.

## Browser API

- `window.panelPreferences?.language(translatedCodes, account)` returns the effective locale, direction, menu names and mode. Omit the first argument to inspect all enabled languages. A caller may supply the codes its UI has translated. With the language switch off the result is `null`.
- `chooseLanguage(code)` accepts an enabled language, `auto` or `site`. Only an explicit action writes `v2board.admin.language.v1` or `v2board.user.language.v1`. A failed save returns false. Loading the new resolver never writes to storage. The P10 UI still maintains its own compatibility cache when it handles language selection.
- A matching account's valid language wins. A missing account field leaves the guest choice in effect. A null language means use the site default. By default the resolver uses the active in-memory snapshot. It never writes account values to browser storage.
- Only `auto` inspects browser languages. Match complete enabled codes in order. A missing match uses the panel default, then English. On upgrades without a new selection, try the customer's `i18n` cookie, then `umi_locale`. Admin reads only `v2board.admin.locale`. A stored `site` reset prevents old values from returning.
- `display(account)` resolves a named time zone, Gregorian calendar, date order (`YMD`, `DMY`, `MDY`) and hour cycle (`h23`, `h12`). Site options live under `v2board.panel_preferences.display`. Fresh defaults are UTC, YMD and h23. Upgrades without an explicit valid site or personal time zone return `null` to retain each screen's prior behavior. The operational time zone and stored instants are independent of these settings.

## Panel integration

With the language switch on, both React and Legacy use the same per-panel menu and saved choice. Switching versions keeps the route and language. Older customer dictionaries remain available for rollback. The customer Blade entry loads the enabled dictionary scripts for Legacy. Preview bundles the dictionaries and selects messages by locale code. Rebuild Preview after changing a dictionary.

`public/assets/legacy-language.js` runs before both original Umi entries. It adapts the bundled picker, React Intl provider, component messages and same-origin API request helper. Its module IDs depend on the bundled webpack version. When replacing either bundle, run `npm --prefix frontend run test:e2e -- p11-language.spec.ts p11-preferences.spec.ts p11-baseline.spec.ts` and check both login screens, actual sign-in, logout, article languages and automatic fallback. The isolated test router can enable the language switch per request. Production routes ignore that test header.

Article creation uses the **customer** enabled languages even when the administrator has a different picker. Existing articles may keep their own stored language. This rule also applies during UI rollback. Changing a panel language never rewrites article text, plan names or other user content.

## Personal language and time

Enable `PANEL_ACCOUNT_PREFERENCES_ENABLED=true` together with language, display time or both after the schema check below. In either UI open **Language and time** from the admin account menu or the customer profile. A signed-in language picker opens a draft when synchronization is available. Preview the current instant and a sample expiry before saving. Changing a draft or cancelling sends no write. Upgraded sites that retain legacy rendering need a valid site or personal zone before format overrides take effect.

A signed-in page waits for a bounded, authenticated read before initializing its locale and clock. A confirmed save reloads the current page. Other devices pick up the change at login or reload. Each panel keeps its own values even for the same administrator. Guest choices stay local. Switching accounts discards in-memory state and ignores late replies from the previous session. If the read fails, the page still opens with guest and site defaults. Reload settings in the editor to recover. Never automatically resubmit a write after losing a response.

### Authenticated API

Use `/api/v1/user/preferences` for the customer panel and `/api/v1/{admin-path}/preferences` for the admin panel. Each endpoint takes the owner and permissions from the authenticated session and the panel from the route. No user ID or panel selector is needed. Responses with personal data are private and uncached.

| Request or response | Behaviour |
| --- | --- |
| `GET` | Returns `data.panel`, an opaque `data.version` and the saved fields for enabled features. A read never creates a row. |
| `POST` | Send a JSON body with the last read `version` and at least one changed field. Use an enabled language code, an IANA zone, a supported date order or hour cycle. Empty strings are invalid. The server merges only those fields and returns the new state. |
| Omitted field | Leaves an existing choice untouched. A never-set language permits the guest choice. |
| Explicit JSON `null` | Resets one field to the site setting. For language this overrides even an older guest selection. Reset all sends a null for each visible option. |
| `409` | The version is stale or belongs to a different owner or panel. Keep the draft and ask before replacing it with a fresh read. |
| `403` or `422` | Access or the feature is unavailable, or the submitted fields are invalid. No write takes place. |
| Missing table | `GET` returns `200` with `data: null`. A write returns `503`. Neither request installs anything. |

A partial change can update the zone and reset the language in one request.

```json
{
  "version": "<version from GET>",
  "language": null,
  "display": { "timeZone": "Asia/Tehran" }
}
```

<a id="schema-001-and-rollback"></a>

### Schema 001 and rollback

Fresh installations create 29 tables. The composite primary key of `v2_user_preference` limits each owner to one row per panel. The foreign key removes those rows when the owner is deleted. MySQL needs `REFERENCES` on the owner table in addition to table creation privileges.

For an existing installation with 28 tables, keep account sync off while deploying the compatible application. Never repeat installation or replay `database/update.sql`.

1. Make a private backup and verify that it restores into a separate database. Check the target connection and record the original counts and representative account values.
2. On the restored copy, run `php artisan v2board:preferences-upgrade` to print the database and check the schema without writing. Stop on any mismatch.
3. Run `php artisan v2board:preferences-upgrade --apply` on the copy. It applies only [001](../database/upgrades/001_user_preferences.sql) if missing and checks the columns, key and owner relationship. Verify the extra table, existing balances and expiration times. Save a sample preference and repeat the command to verify it survives.
4. Only after approval for the target database, repeat the backup, target check, upgrade and verification there. Enable the required switches, refresh the Laravel configuration cache and reload the application processes using the deployment procedure.
5. For rollback, disable the account switch and refresh configuration and processes again. Keep the table and all saved values. Re-enabling the switch restores access.

The isolated installer test rehearses this with synthetic data. The browser suite covers both React and Legacy, including separate sessions, concurrent writes, reset, interrupted responses and login changes. The Legacy menu adapter depends on the pinned Umi modules. Re-run the suite after replacing either bundle.

## Time semantics

With `PANEL_DISPLAY_TIME_ENABLED=true`, the Site tab offers the server's named time zones, three Gregorian date orders and 12/24-hour clocks. The language switch is independent. A draft previews the current instant and a sample expiry 30 days later. The legacy display option on upgrades retains the previous per-screen behaviour until the administrator chooses a zone. The browser disables any server zone unsupported by its Intl implementation.

| Data | Rule |
| --- | --- |
| Subscription expiry, orders, validity ranges, invite and commission history, notices, knowledge updates, ticket threads and last online | Render the Unix instant in the selected zone. A repeated hour includes the UTC offset. Date-only summaries keep their date precision. |
| Admin reports, today and monthly totals, traffic history and charts | Keep the server's operational zone. The chart receives server date labels, not instants. Traffic days use the operational zone even if a customer views orders in a different zone. |
| Wallet, payment and subscription calculations | Preserve amounts, status, remaining duration and reset-day counts. Changing display settings never changes the server, scheduler or a stored expiration. |
| CSV and integration payloads | Keep existing columns, timestamps, filenames and third-party formats. |
| Account creation and expiry, date filters, coupon and gift-card validity | Keep original seconds in the draft. Convert an edited wall time using the zone captured by the input. Reject skipped hours and require an explicit offset for a new repeated time. The Today shortcut uses two filters, inclusive start and exclusive next day. |

`public/assets/panel-time.js` uses Gregorian Intl parts in an explicit zone. The inverse tests candidate offsets on either side of the date and verifies the full round trip, including seconds. Native date inputs use the browser's control layout. The adjacent zone and offset selector identify the intended instant. `public/assets/admin/time-field.js` receives the host React runtime. `public/assets/legacy-time.js` adapts only the listed webpack page imports. It leaves Date, vendor files, the global Moment formatter and API serializers untouched. Re-run the time suite after replacing either Umi bundle. Disabling the switch returns to the previous display without rewriting the saved policy.

## Editing site languages

With the language switch enabled, open **System settings → Site → Language and time** in either admin UI. Each panel has an independent set of languages and a default. English stays enabled. Turning off the default selects English in the draft. The preview shows a sample in the selected language and direction. The operational time zone is read-only.

Both entries keep this draft separate from other fields. Legacy continues to autosave ordinary site fields. Only the section’s save button submits language and time changes. A successful save updates new page loads. A valid personal selection still takes priority. Cancel discards the draft without sending a write.

Both endpoints use the existing authenticated admin routes under `/api/v1/{admin-path}/config/`.

| Request | Contract |
| --- | --- |
| `GET fetch?key=panel_preferences` | Returns `data.panel_preferences` with `admin`, `user`, an optional `display` object when enabled, an opaque `version` and the read-only `operationalTimeZone`. |
| `POST save` | Send only `panel_preferences` with the last read `version` and the changed `enabled` or `default` fields under `admin` or `user`. With display enabled, the same request accepts `display.timeZone`, `display.dateFormat` and `display.hourCycle`. Upgrades can send `{"timeZone":null}` as the entire display patch to restore legacy behaviour. |
| `409` | Another save changed the preferences. The draft stays visible. Reloading asks for confirmation before replacing it. |
| `422` | The patch or resulting policy is invalid. No settings are written. |
| `403` | An admin session and at least one active feature are required. Keys for disabled features are rejected. |

The version covers both language policies and the enabled display policy. A change to an unrelated setting does not invalidate the draft. Writers for the site and themes share a file lock in the Laravel cache directory. Each writer merges with the latest settings on disk. A temporary config cache is verified before it replaces the previous cache. If rebuilding fails, the previous settings file is restored. The editor confirms each successful POST with a fresh GET and never retries a write automatically.

Run `npm --prefix frontend run test:e2e -- p11-settings.spec.ts settings.spec.ts` to exercise both interfaces against an isolated site. The language tests opt in with a separate test-only cache. No changes to the local installation are required.

<a id="api-language"></a>

## API language

Request localization works independently of the browser picker switch. The application's base and fallback locale is `en-US`. Send one complete enabled code in `Content-Language`. Preview and the enabled Legacy integration also send `X-V2Board-Panel` on same-origin API requests. With the switch off, the old admin bundle requests English for Persian.

| Request | How Laravel selects a language |
| --- | --- |
| Route protected by the admin or user middleware | Use the owning panel's enabled list and default. Ignore a conflicting hint. |
| Shared passport or guest route | Use the optional `X-V2Board-Panel` value `admin` or `user` as a presentation hint only. |
| Unknown panel | Accept codes enabled for both panels. Otherwise use English. |

Missing, malformed, repeated or disabled language values fall back to the selected panel's default. Prefixes and weighted language lists are unsupported. The hint grants no access. Laravel restores the prior locale after every response, including errors. The response carries the effective `Content-Language` and varies by both request headers. A missing JSON message falls back to the English translation of that message.

For example, this request checks the required fields without attempting a login.

```sh
curl -i -X POST http://127.0.0.1:8080/api/v1/passport/auth/login \
  -H 'Accept: application/json' -H 'Content-Language: ru-RU' \
  -H 'X-V2Board-Panel: user' -H 'Content-Type: application/json' -d '{}'
```

The response has status 422 and the existing `message` and `errors` fields. The error for `email` is `Введите адрес электронной почты.`. Keep field names, status codes, order identifiers, data, filter operators and request values unchanged in every language.

### Error handling

For registered failures, `X-V2Board-Error` identifies the failure independently of its translated text. See [the shared error keys](../resources/panel-errors.json). Validation uses `validation_failed`, `email_invalid`, `password_short` or `verification_invalid`. With `withdraw_minimum`, `X-V2Board-Limit` carries the configured amount. Only explicitly allowed cross-origin clients can read the extra headers.

Treat `payment_unknown` and unrecognized gateway failures as uncertain. Query the order status before allowing another checkout. Only a known refusal such as `card_declined` can clear the pending attempt immediately. Older responses without codes still use the compatibility checks. Notification acknowledgments and numeric payment states retain their existing formats.

Update all four JSON catalogs together. Preserve replacement names such as `:app_name` and keep both `period` and `cycle` aliases. Framework validation rules live in each locale's `validation.php`. The frontend tests compare message keys, replacement names, validation rules and literal PHP lookups.

## Email, notifications and queue workers

The built-in `default` and `classic` email themes each support `mailLogin`, `verify`, `remindExpire`, `remindTraffic` and `notify`. The two layouts and their shared body live under `resources/views/partials/mail-*.blade.php`. The original entry names stay available to the job and the admin template selector. Custom themes continue to receive their existing template variables. Add translations to the four `resources/lang/<locale>/notifications.php` catalogs together.

| Surface | Recipient and behaviour |
| --- | --- |
| Guest verification | Use the language validated by the request middleware. The code and the five-minute lifetime are unchanged. The login-link template is tested with a synthetic URL. It has no active sender in the current passport routes. |
| Subscription and traffic reminders | Use the customer's saved language and clock. The expiry email includes the actual instant. The existing 24-hour window, 95% threshold and traffic reminder cooldown remain in place. |
| Ticket reply and bulk email | Resolve the customer independently of the sender. Localize system text only. Keep the original subject and message supplied by the administrator. The built-in themes display free text with escaped markup and line breaks. |
| Test email and delivery reports | The admin account's saved language takes priority. With no saved choice, the current validated UI language can be used. The existing test button shows localized success or failure. The Legacy dialog gets a translated public error. The delivery log keeps the subject, template, recipient and generic failure marker without transport exceptions, message bodies or credentials. |
| Telegram | Admin and staff alerts use the admin panel policy per recipient. They include ticket, payment, server and traffic reset events. Direct account commands use the linked user's policy. Bot command descriptions use the customer panel default. New notifications queue already localized plain text, keeping ticket numbers and authored punctuation intact. Legacy jobs keep their original parse mode. |
| Panel notices and tickets | Author-provided subjects, articles, notices and replies stay in their original language. Interface labels and timestamps use the active panel language and clock. |

A background job has no access to the browser's guest setting. Personal overrides require the account switch and the corresponding language or time switch. Missing rows, resets, disabled languages and installations without schema 001 use the panel policy. Defaults are English and UTC. The mail clock uses the selected Gregorian date order and hour cycle, the zone name and the offset at the original instant. Server scheduling and stored timestamps stay unchanged.

`MailService::message` creates the subject and records four scalar presentation values before dispatch. `SendEmailJob` restores this snapshot, renders the body and restores the worker's previous locale in a `finally` block. An older payload keeps its original subject and uses the customer panel default for missing presentation data. Refresh cached configuration and restart long-lived workers through the normal deployment procedure after changing application code or settings. An existing snapshot stays authoritative even if a language is subsequently disabled.

The disposable backend test uses a real Redis worker with an in-memory mailbox. It simulates a failed first delivery, a different recipient, an explicit replay of the failed job and a Laravel 8 payload. This checks isolation and reproducibility. It does not add automatic retries or guarantee exactly-once delivery. Confirm delivery status before any manual replay. No production SMTP or Telegram credentials are required.

## Local checks

Run from the repository root with the project's Node dependencies, Docker and Chrome available.

```sh
node tests/backend/install.mjs
node frontend/tests/e2e/run.mjs --backend
node --test tests/admin-i18n.test.js
npm --prefix frontend test
npm --prefix frontend run test:e2e -- p11-preferences.spec.ts p11-baseline.spec.ts p11-language.spec.ts p11-settings.spec.ts p11-time.spec.ts p11-account.spec.ts p11-notifications.spec.ts customer-layout.spec.ts customer-auth.spec.ts commerce-payment.spec.ts
```

The isolated router enables language, time and account sync independently using test-only headers. Some browser fixtures also substitute a zone or a sample timestamp in a response. The settings tests save, read back and restore the policy on the disposable stack. The repeated-hour regression is a required passing test.

Run the viewport matrix on its own temporary seed. On PowerShell set `$env:P11_MATRIX='1'` for this command instead of the shell prefix. Clear it afterwards. A full pass checks 280 route loads at four widths each. Each of the 16 tests covers a panel, interface and language combination. The test verifies the route, bundle, page marker, document language, direction, overflow and browser errors. Set `P119_CAPTURE` to an external directory to record sample Persian login screens.

```sh
P11_MATRIX=1 npm --prefix frontend run test:e2e -- p11-matrix.spec.ts --workers=2
```

### Example API requests

Use the enabled language code and the authenticated panel. The user token belongs to the current session. Read the latest version before changing a setting.

```http
GET /api/v1/user/preferences HTTP/1.1
Accept: application/json
Content-Language: fa-IR
X-V2Board-Panel: user
Authorization: <session token>

POST /api/v1/user/preferences HTTP/1.1
Accept: application/json
Content-Type: application/json
Content-Language: fa-IR
X-V2Board-Panel: user
Authorization: <session token>

{"version":"<version from GET>","language":"fa-IR","display":{"timeZone":"Asia/Tehran","hourCycle":"h23"}}
```

Read again after a successful write and verify both fields. The administrator uses the configured private admin prefix and a separate version.
