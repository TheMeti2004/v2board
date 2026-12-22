# P12.6 language, mobile and keyboard checks

Run these checks in an isolated checkout of the proposed release, with
synthetic users, an empty Docker project and a free loopback port 18080.
The regular and populated profiles need separate runs. Use the same build
and pinned Playwright version for both. The runner starts and removes its
own database and Redis volumes. Keep browser caches and optional evidence
in private directories outside the checkout.

## Repeat the checks

Use the locked frontend dependencies and an installed Chrome. From the
repository root, using a POSIX shell, run the following commands.

```sh
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix frontend test
cd frontend
npx --no-install playwright install firefox webkit
P11_MATRIX=1 node tests/e2e/run.mjs p11-matrix.spec.ts p10-baseline.spec.ts --grep="P11.9|F17|F13|F09.A19|F10.A01|F02.F03" --workers=4
P12_BROWSERS=1 node tests/e2e/run.mjs p10-accessibility.spec.ts p11-language.spec.ts p11-notifications.spec.ts p11-time.spec.ts commerce-payment.spec.ts commerce-plans.spec.ts p10-commerce.spec.ts --grep="P10.6|F14|F15|payment.status.after.gateway.response.unknown|renew.a.hidden|lost.checkout.response|legacy.lost.payment|four.languages|Persian.invoice|registration,.recovery|closing.ticket|nested.plan|F16.admin.theme|mobile.navigation|renders.five|user.order.ignores|subscription.duration" --workers=3
P12_BROWSERS=1 P12_ADMIN=full node tests/e2e/run.mjs p12-accessibility.spec.ts p12-controls.spec.ts --grep="P12.6|login,.account,.dark" --workers=3
```

On Windows set each switch with `$env:NAME = '1'` or
`$env:P12_ADMIN = 'full'` and remove it after the corresponding command
with `Remove-Item Env:NAME`. Quote the grep expression. Use the Node runner
directly to keep the pipes inside the regular expression. The default
browser remains installed Chrome. Opt in with `P12_BROWSERS=1` for the
three projects. These selections use isolated reads and mocked payment
responses. Keep scenarios that change shared state in their own serial run.

Set `P119_CAPTURE` for the route run or `P126_CAPTURE` for the populated
run to a private, empty directory. Screenshots include synthetic identities.
Do not capture subscription data, account links, payment credentials or
QR codes. Record the revision and preserve evidence outside the release.

## What was checked

The working tree based on `e58b6dc3` was tested on Windows with Chrome
159.0.8154.108, Playwright Firefox 162.0 and WebKit 27.2. Repeat on the
chosen commit before promotion. The target profile enables panel language
selection. Fresh installation switches and existing site preferences remain
as described in the [activation drill](release.md#p12-panel-checks).

The final local runs on 19 December 2026 passed all 244 selected browser
tests without skips. The first run contained 16 matrix tests and 27 Chrome
regressions for toolbar layout, touch targets, dashboard amounts, theme
artwork and hint contrast. The remaining runs passed 165 standard and 36
populated cases across the three engines. The 1,120 layout combinations
are observations inside the matrix tests. The original theme console
diagnostic and the pending human checks are separate from these totals.

- [Route matrix](../frontend/tests/e2e/p11-matrix.spec.ts) — 19 administrator
  and 16 customer entries in both interfaces, four languages and four
  viewport widths (320, 390, 768 and 1440). Chrome exercised 280 page loads
  and 1,120 layout combinations. Check the URL, bundle, title, direction,
  content, console, overlays, horizontal overflow and bounds of visible
  header titles. Authentication forms and standalone conversations have
  different headers.
- [Language](../frontend/tests/e2e/p11-language.spec.ts) — a clean browser
  with Chinese as its locale starts with English. Switch and reload both
  panels. Check RTL Persian and LTR English, Russian and Simplified Chinese.
  Verify Persian invoice identifiers and amounts stay LTR and Russian
  registration, recovery and purchase controls remain usable.
- [Notifications](../frontend/tests/e2e/p11-notifications.spec.ts) — five
  messages in two template families and four languages, rendered at mobile
  and desktop widths. Verify the leading zero of the code, the synthetic
  link, greeting and exact expiry with offset. No delivery to a mailbox.
- [Time](../frontend/tests/e2e/p11-time.spec.ts) and
  [payments](../frontend/tests/e2e/p10-commerce.spec.ts) — verify order
  totals, currencies, the displayed expiry and a distinct operational day.
  Simulate a lost checkout response. Check the four localized warnings in
  Preview, one attempted checkout, no second payment on reload and recovery
  by reading the status. Check the original Persian flow separately.
- [Keyboard](../frontend/tests/e2e/p10-accessibility.spec.ts) — account
  menu, skip link, mobile navigation, subscription and QR dialogs, ticket
  return link, close confirmation and nested plan drawer. Check forward and
  reverse Tab, Escape, cancellation and restoration of the opener.
- [Populated profile](../frontend/tests/e2e/p12-accessibility.spec.ts) — check
  the search name, focus outline, Enter and the result message. Test
  registration errors in both interfaces and the filtered administrator
  confirmation in Preview for each language. Select one synthetic user,
  verify the question and count, start on Cancel and return to Actions with
  Escape. A request guard rejects any attempted write.

## Findings and retest criteria

| Area | Finding and verification |
| --- | --- |
| Header and toolbar | At 320px the original Russian node title required 144px in 91px. Allow wrapping inside the header. Check the first row stays below the toolbar after it wraps. |
| Search and switch names | Give the original knowledge search and icon buttons localized names. Identify table switches by action and record in plans, nodes, notices, knowledge, payments and coupons. Recheck after filtering and clearing. The mobile node list uses separate markup. |
| Contrast and targets | Check rendered light search placeholders at 4.5:1 or higher. On white, the new placeholder color computes to 6.12:1 and the unchecked switch track to 4.28:1. The two light focus edges have 15.75:1 contrast. Sample at nine points in a 24 × 24 CSS pixel square for the search button and switches. These are selected surfaces only. |
| Keyboard | WebKit skipped links in account menus, dashboard shortcuts and direct ticket conversations. Explicitly include these in natural Tab order. Focus the trigger before opening a ticket dialog so click cancellation has the same return target as Escape. |
| Account synchronization | With delayed loading, the original customer helper could miss DOM readiness. Start it immediately on an already parsed document. Recheck both the inline mismatch description and the empty search result with account sync enabled. |
| Preview dark theme | Skip DarkReader color processing on the layout-only dashboard stylesheet. This avoids deprecated Firefox container-query reads. Keep theme persistence and console assertions enabled. |
| Original dark theme | The [P10 warning](p10-baseline.md) remains. On the admin dashboard, enable dark mode, reload and open theme settings. Chrome, Firefox and WebKit reject the original bundle's blob script. Chrome also reports Canvas readbacks. The theme still applies. Track until the old runtime is replaced or fixed. CSP and the compiled bundles remain unchanged. |

For a diagnostic run, keep the console open across reloads. A successful
theme toggle checks the visible behavior only. Count the blocked script as
an unresolved warning even when the toggle and logout tests pass.

## Human review still required

Coordinate each review outside this repository. Use a disposable site
with synthetic identities. Record only the role, date, exact revision,
device, OS, browser or reader version, result and a redacted evidence link.
Each pending cell blocks a readiness claim for that scope.

| Reviewer or device | Scope | Date and revision | Result and evidence |
| --- | --- | --- | --- |
| English reviewer | Both panels, en-US | Pending | Pending |
| Persian reviewer | Both panels, fa-IR | Pending | Pending |
| Simplified Chinese reviewer | Both panels, zh-CN | Pending | Pending |
| Russian reviewer | Both panels, ru-RU | Pending | Pending |
| Test administrator | State the expiry and effect of a filtered operation | Pending | Pending |
| Test customer | State the expiry and effect of a renewal or uncertain payment | Pending | Pending |
| Android and Chrome | Physical device, touch and keyboard | Pending | Pending |
| iOS and Safari | Physical device, touch and keyboard | Pending | Pending |
| NVDA or VoiceOver operator | Actual spoken output and focus return | Pending | Pending |

1. On a clean profile open login and recovery with a different browser locale.
   Select the assigned language. Check required fields, password mismatch,
   email verification, direction and persistence on reload. Confirm the
   wording makes the next action clear.
2. Review a plan, price, currency, renewal and expiry. Compare both UI
   entries and an expiry message. Ask the administrator and customer
   separately to explain the exact date, time and zone in their own words.
   Use the same instant, for example 18 December 2026 at 21:00 UTC and
   19 December at 00:30 in Asia/Tehran. Record any difference in meaning.
3. Simulate a missing payment response. Ask the customer what they would do
   before another payment. Verify the amount, warning and status action
   agree. Use synthetic responses only.
4. Ask the administrator to explain the filter, affected count across pages
   and consequence of confirmation. Cancel. Check that the selected users
   and account state are unchanged. Review the account messages.
5. On each phone use portrait and landscape, open the software keyboard,
   type a search and credentials, correct an error, dismiss the keyboard
   and cancel a dialog. Check the focused field and submit action remain
   visible, reachable and free of adjacent touch targets.
6. With a screen reader, announce search, row name, action and switch state.
   Traverse the language and account menus, subscription, ticket and bulk
   dialogs. Confirm the spoken question, initial focus on cancellation,
   containment and return after Escape or dismissal. Record the observed
   words and any discrepancy. Automated accessible-name checks do not
   establish spoken output or full conformance.
