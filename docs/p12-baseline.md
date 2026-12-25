# P12.0 · First-use and upgrade baseline

Reference revision `e58b6dc32a17ff32266ec92d43b447abd781e69e` on develop, 19 December 2026.
The local and remote refs agreed. The package was built from the committed files
with Node 26.13.0. No local site configuration, real account, gateway or data
volume is an input. The UI switches and deployment defaults are unchanged.

## Replay

Use the [contribution prerequisites](../CONTRIBUTING.md) and an empty, private output
location **outside** the checkout. The install drill uses Windows, PowerShell 7.4+
and Docker Desktop in Linux container mode. Reserve loopback port 18080 and run
the suites sequentially. The runner needs the existing `v2board-p9:php85`,
`mysql:8.4`, `redis:7-alpine` and `nginx:stable-alpine` images. Build the PHP
image using the repository Dockerfile when preparing the test machine.

```powershell
# In an isolated checkout with the baseline harness available.
npm.cmd --prefix frontend ci
node tests/backend/install.mjs
node --test tests/baseline/summarize.test.mjs

$rev = git rev-parse HEAD
$out = Join-Path $env:TEMP ("v2board-p12-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out | Out-Null
node scripts/package.mjs $rev "$out/package" "$out/record.json"
node tests/baseline/run.mjs "$out/package" "$out/record.json" "$out/results"
node tests/baseline/summarize.mjs "$out/results"
```

The package builder uses **committed HEAD**. To replay this exact revision, build
it from a detached checkout of the reference SHA and run the harness from the
P12 checkout with the resulting directory and record. Only use trusted local
builds. The fourth optional runner argument selects a single profile for diagnosis.
A partial run cannot be submitted as a complete baseline. An optional
`V2BOARD_COMPOSER_FILES` points at Composer's cached **files** directory and
disables network downloads for the test dependency container. Leave it unset
to download locked dependency archives. The benchmark never rebuilds Docker images.

Each profile uses a new project ID, an internal network for PHP and the data
stores, temporary MySQL and Redis filesystems, a private package volume and
random test-only credentials. The gateway binds to loopback. The browser only
allows requests to the matching synthetic service after the run identifier is
checked. The worker runs a calendar probe before and after the measurements.
Only that profile's project is stopped and removed. Keep the output private.
It contains guest captures, synthetic plan screens, run metadata, state digests
and individual samples. Only aggregate observations belong in Git.

## Inputs and observed state

The official installer drill exercises Artisan, Docker and `init.sh` separately.
It checked first administrator authentication, repeated installation, date and
ledger boundaries, the additive upgrade on a restored copy, replay and rejection
of an incompatible table. The two fresh databases each had 29 tables and one admin.

For comparable UI timings the four browser fixtures boot the **same P11 application**
with eight synthetic accounts, three plans, one completed and one pending order.
They model starting states. No previous production database is imported. A release
switch between two application versions belongs to P12.2 and P12.8.

| Fixture | Schema 001 at entry | Operational clock | Language, display, account | Guest menu sizes, admin / user | Signed-in admin / user |
| --- | --- | --- | --- | --- | --- |
| fresh | ready, 29 tables | UTC | off | 3 / 7 | English / English |
| p11-utc | ready, 29 tables | UTC | on | 4 / 4 | Russian / Persian |
| p11-shanghai | ready, 29 tables | Asia/Shanghai | on | 4 / 4 | Russian / Persian |
| pre-001 | pending, 28 tables | Asia/Shanghai | off | 3 / 7 | English / English |

A separate 390 × 844 check of the bare guest entry on fresh and P11 Shanghai
confirmed the same menu counts. The user login displayed Persian right-to-left
after switching languages. This spot check is outside the desktop timing sample.

For both P11 profiles the runner saves two independent preferences via the real
API and reads them back before the first navigation. The effective display zone
is Asia/Tehran for both signed-in accounts. The guest uses the site default.
Turning off display preferences leaves the old rendering rules in effect.
The clock probe checks that 2028-02-29 16:00 UTC stays on 29 February in UTC
and becomes 1 March at midnight in Shanghai. Check the actual Redis worker
response and zero remaining jobs, independently of the browser display.

The old database uses `database/install.sql` from `f41ff8d8`. Only after the
browser run, apply the additive command twice inside this disposable project.
Expect 29 tables and the same user, order and preference fingerprint. All
other profiles use read-only schema checks.

## Measurement protocol

- Chrome 159.0.8154.108, 1440 × 900, UTC browser, English locale, reduced motion,
  loopback Nginx and the isolated PHP test server. One fresh browser context per
  navigation, browser caching disabled by interception and service workers blocked.
  A cold sample resets browser state. Server processes and OS caches stay warm.
- Five rounds alternate entry order. The test service allows Preview so the bare
  URL loads Legacy and adding `?ui=preview` loads the rebuilt entry. Check the
  actual script request, route, visible marker, title, direction and content.
  These numbers do not characterize the activated `new` deployment mode.
- Record navigation start through the route marker, load, fonts and two animation
  frames. Dashboard checks wait for the chart state. Purchase requires the plan
  name and payment requires the pending checkout plus the offline method.
  No checkout is submitted. Bytes are Resource Timing encoded body sizes for
  JS and CSS present by readiness, excluding fonts, HTML and response headers.
- On the user list, filter to the same one synthetic customer using the old
  referral filter or the new email filter. Open bulk ban, inspect the preview
  count where supported and cancel. Block attempted bulk writes and compare
  the final ledger. Filter-to-dismiss timings include different UI interactions
  and are recorded separately from initial readiness.
- Summarize five samples per route, profile and interface. The reader rejects
  missing rounds, mixed revisions or browsers, unexpected fallbacks, changed
  calendars, incorrect account language or time, incomplete cancellations
  and changes to the measured ledger. HTTP/network failures, console notices
  or horizontal document overflow above one CSS pixel fail the summary.

## Recorded measurements

360 valid navigations in 72 groups. All 40 bulk confirmations were dismissed.
All groups passed the route, bundle, title, direction, visible marker and
non-empty page checks. No failed requests, browser warnings or errors,
framework overlays or unexpected page overflow were observed in this run.

Each cell gives the median milliseconds for **Legacy / Preview**. Compare the
two entries within a fixture. The profiles use different account and language
states and were run one after another.

| Page | Fresh | P11 UTC | P11 Shanghai | Before 001 |
| --- | ---: | ---: | ---: | ---: |
| admin/login | 308 / 211 | 418 / 224 | 402 / 212 | 319 / 208 |
| user/login | 277 / 206 | 317 / 209 | 331 / 206 | 248 / 186 |
| admin/dashboard | 662 / 503 | 635 / 522 | 651 / 512 | 519 / 444 |
| user/dashboard | 395 / 307 | 473 / 301 | 464 / 305 | 378 / 302 |
| user/purchase | 365 / 311 | 465 / 413 | 460 / 408 | 340 / 289 |
| user/payment | 409 / 309 | 476 / 330 | 461 / 395 | 353 / 298 |
| user/profile | 334 / 306 | 425 / 302 | 408 / 312 | 310 / 291 |
| admin/settings | 435 / 421 | 674 / 439 | 565 / 422 | 417 / 345 |
| admin/users | 535 / 429 | 605 / 451 | 577 / 471 | 428 / 418 |
| Filter and cancel, separate from user list load | 1508 / 366 | 1507 / 358 | 1501 / 363 | 1499 / 350 |

Median script and stylesheet body sizes in bytes were constant across the
sampled pages of each panel within the same feature state.

| Panel and switches | Legacy JS | Preview JS | Legacy CSS | Preview CSS |
| --- | ---: | ---: | ---: | ---: |
| Admin, off | 6,547,005 | 840,044 | 968,131 | 984,197 |
| User, off | 3,673,683 | 677,383 | 834,685 | 850,412 |
| Admin, on | 6,594,046 | 887,085 | 970,036 | 986,102 |
| User, on | 3,654,391 | 709,346 | 836,590 | 852,317 |

Preview used less JavaScript and slightly more CSS in all four comparisons.
Readiness medians were lower for Preview in all 36 page/profile pairs.
Timings include local test server and browser overhead. Use a matching machine
and repeat noisy comparisons before treating a change as a regression.

## Differences and next checks

Priority describes impact on the proposed P12 rollout. A baseline can pass
while reproducing an intentional compatibility difference. Tests of future
defaults should assert the intended new policy separately.

| ID and priority | Reproduction | Target and current observation | Linked check and follow-up |
| --- | --- | --- | --- |
| B01 · high for fresh installs | Open both login menus with all feature switches off. Compare with a P11 profile. | The target menu has four languages. The observed admin menu has three and the user menu seven with the switches off. Russian is absent in both. The enabled profiles show the four target choices. | Both login cases in `panels.mjs`, profile counts in `summarize.mjs`. Revisit fresh defaults in P12.3 and translation coverage in P12.6. Preserve existing choices on upgrade. |
| B02 · high for rollout | Open the bare URL and repeat with the preview parameter. Inspect loaded scripts. | The target trial should reach its selected UI without a query string. In this test setup bare URLs load Umi even with all P11 features enabled. Explicit Preview loads the rebuilt entry. | Every navigation checks the bundle and route. P12.3 should verify activated packages and independent fallback. |
| B03 · high for rollback | Compare the starting schema and preference rows in the three upgrade fixtures against the assumptions in `tests/release/step.sh` and `trial.mjs`. | Both P11 fixtures already have 001 and two saved choices. The older upgrade exercise expects a pending table and a P10 calendar backport. The baseline verifies the state difference only. | `run.mjs` schema and ledger checks. Add the P11-to-candidate switch and return drill in P12.2, keeping historical drills intact. |
| B04 · medium for admin parity | Apply a single-member filter, open bulk ban and cancel in both interfaces. | Both leave the member unchanged. Preview uses a server-counted scope. The original interface uses its own confirmation with a different filter path. Timing alone cannot establish equivalent protection. | `cancelPreview`, `cancelLegacy` and the ledger probe. Test stale selections and one-use consent in P12.4. |
| B05 · low for performance | Compare CSS body sizes at matching switches. | Preview adds 16,066 bytes on admin and 15,727 on user pages while substantially reducing script sizes. | Repeat resource measurements after asset work in P12.1. Check both fallback interfaces before removing any resource. |

The pending checkout intentionally uses an offline display-only method.
The test neither submits a payment nor evaluates live provider callbacks.
These checks do not certify every route, production throughput, physical
mobile devices, screen readers, human translation quality or redistribution
rights. Keep these separate review items open.
