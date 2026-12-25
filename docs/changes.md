# Unreleased changes

## P12 release candidate

- Updated the locked `league/commonmark` dependency from 2.10.13 to 2.11.1
  for [GHSA-3jp3-hwvj-8g9p](https://github.com/thephpleague/commonmark/security/advisories/GHSA-3jp3-hwvj-8g9p).
  Install dependencies from the new root lock. The preserved P11 package
  uses the earlier version and is for isolated rollback testing only.

- The original admin and customer entries remain the defaults. Verify
  each rebuilt panel independently and return to the original entry when
  needed. Custom customer themes keep their own template.
- A packaged preview checks the same files as an activated entry. A missing
  dependency can trigger a panel-specific fallback or a manual retry. Saving
  settings and initializing a theme preserve the active interface choices.
- Admin order totals and confirmation dialogs use the configured currency.
  Customer estimates combine coupon and membership discounts, available
  wallet funds and the held balance returned on a pending order replacement.
  The server remains authoritative for the order and any plan change credit.
- Payment adapters and the standalone QR status request have PHP 8.5
  compatibility fixes. Keep standalone PaytaroQR out of rollout on the
  default Nginx configuration. See the [offline payment checks](p12-payments.md).
- Narrow titles wrap, table actions have localized names, and keyboard
  focus returns after cancelling a ticket. The original customer forms
  also initialize when account synchronization delays startup.
- Run the [clean matrix and selected package checks](p12-readiness.md)
  and the [private switch rehearsal](release.md#p12-switch).
  Device and language reviews, provider checks and asset clearance remain
  separate from automated browser results.

### Recommended rollout

| Panel | Decision | Scope |
| --- | --- | --- |
| Admin | Ready for limited testing | Try the rebuilt interface on a private copy. Confirm currency, filter scope and cancellation with a test administrator. |
| Customer | Ready for limited testing | Use the default theme with test accounts and simulated payments. Review local time, renewal, expiry and uncertain payment messages. |

Keep both selectors on `legacy` by default. Change one at a time in the
private environment and return it to `legacy` before testing the other.
No database migration is needed for an existing P11 database with schema
001 ready. Keep the existing operational calendar. Do not retain public
packages until the [asset register](assets.md) is cleared.

## P11 language and time

- Both panels support English, Persian, Simplified Chinese and Russian in the original and rebuilt interfaces. English is the default. The admin can restrict the languages and choose a different default for each panel. Existing custom themes retain their own assets.
- Language, display time and account sync have independent rollout switches. Site defaults and personal choices affect rendering, API messages and recipient-specific notifications. Existing UTC timestamps, balances and billing dates retain their meaning.
- New installations default to UTC. Existing installations retain the original calendar, including version 1 environments without an explicit calendar. Prepare a calendar-compatible rollback before enabling a fresh UTC installation.
- New sites include the account preferences table. For existing sites, restore a backup separately and rehearse [schema 001](p11-preferences.md#schema-001-and-rollback) before enabling sync. Rolling back leaves the table intact.

See the [English guide](p11-preferences.md) and [Persian guide](p11-preferences.fa.md) for the controls, API and rollback checks.

## Installation and upgrades

- Raised the minimum Guzzle version to 7.19.1 for [GHSA-jxpx-53gf-mvvw](https://github.com/guzzle/guzzle/security/advisories/GHSA-jxpx-53gf-mvvw). Reinstall dependencies from the updated root lock before restarting PHP workers. The archived P8 recovery files retain their original fingerprints.

- The default backend now uses Laravel 13, PHP 8.5 and a single root Composer lock. Both clean install checks build the same Dockerfile. Local Compose starts Horizon and the scheduler after application health checks.
- The [new local installation](../docker/README.fa.md#fresh) requires explicit initialization. Existing installations must [identify the P8 runtime](../docker/README.fa.md#transition) before switching. Both P8 layouts share a Git revision and have separate dependency and image records.
- The fresh installer checks for an empty database and creates one administrator. The P8-to-P9 upgrade preserves the schema. Historical SQL replay is disabled.
- The P8 runtime files live in the [pinned recovery version](p9-baseline.md). Session, Redis and queued job compatibility checks remain part of the backend suite.
- Activation now checks worker access through parent directories and requires a separate compiled view directory for each release. The Linux rehearsal switches to a verified standby PHP-FPM master while old requests drain. The local preview guide builds configuration as the web worker.

## Panels and release tooling

- Introduced a source build for 19 admin routes and 16 default-theme user routes. The original UI remains the default. Each panel can be rolled back separately.
- Kept the two language preferences independent. Rebuilt entries now include the editable translation dictionaries. The source UI still uses the inherited CSS and fonts.
- Added browser coverage for roles, deep links, filters, customer orders, account balance, invitations and tickets. Payment providers are simulated. The production gateway callback, standalone PaytaroQR PHP page, live notifications and real mobile hardware need separate testing.
- Added a pinned PHP dependency graph, Git-based packaging, per-file checks, two delivery formats and a Linux release switch. The switch leaves database rows and schema untouched. The rehearsal checks both delivery formats for fresh installations and both P8 configurations.
- The dashboard reads queue status from the same authorized panel endpoint as the queue screen. The default theme and a selected custom theme keep distinct view paths when the configuration is initialized.
- An activated admin panel can preview and confirm filtered bulk operations. Local preview restrictions and single-use confirmations remain in place. The first settings save can create a missing configuration file.
- Only a pending order can transition to processing. Verified receipts arriving after cancellation generate a warning for manual reconciliation. The original cancellation and wallet refund remain intact.
- Combined coupon and membership discounts are rounded once and capped at the plan price. Deposit details and wallet credits use the same decimal conversion and highest eligible bonus.
- The admin account menu and dark-mode controls still differ from the original. User ticket threads stay in the same tab, article formatting is restricted, and minor visual differences remain. Custom user themes continue to own their UI.
- Keep the fallback and prior release throughout monitoring. Review the [release procedure](release.md) and [open provenance items](assets.md) before distribution.
