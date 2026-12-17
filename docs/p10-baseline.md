# P10 UI regression baseline

P10.0 recorded the initial behavior at commit `ad97863b` on `develop`.
The default UI, theme, languages, time zone and billing behavior are unchanged.

## Reproduce

Run from the repository root with the [project prerequisites](../CONTRIBUTING.md#build-and-test).
Use the repository runner. It checks the test stack identity, signs in to synthetic
accounts and removes the isolated Compose project when finished. Keep ports
18080–18082 free. The local installation on port 8080 is separate.

```sh
npm --prefix frontend run test:e2e -- p10-baseline.spec.ts p10-accessibility.spec.ts --reporter=list
```

As of P10.6 the baseline runs every assertion by default. There are no
expected failures. The quick subscription check lives in the accessibility
suite so screenshots, video and traces are disabled for the whole file.

The initial full run on Chrome had 135 passing pre-existing cases. Of the 27
new cases, 13 met their acceptance criteria and 14 reproduced the nine findings
below. Playwright counts expected failures as successful outcomes in its default
summary. Keep these numbers as a historical reference, never as a quota.

## Evidence and scope

The initial Chrome audit covered 19 admin routes in three languages and 16
customer routes in seven languages. Two UIs and four viewport sizes gave 1,352
layout measurements from 338 page loads. Entry routes can share their destination.
The full document was wider than the viewport by more than one CSS pixel in
30 legacy cases and zero preview cases. Local clipping can occur in either UI.

The [focused suite](../frontend/tests/e2e/p10-baseline.spec.ts) samples these
findings with the existing clock, seeded data and same-origin isolation.
It complements the existing layout suites. It does not rerun every audit
combination or depend on a particular screenshot, font rasterization or real
customer data.

The viewport sizes are 1440 × 900, 768 × 1024, 390 × 844 and 320 × 700 CSS pixels.
The settings matrix covers 132 tab selections across two widths, three locales
and both UIs. It uses hit testing after the transition finishes so an off-screen
form cannot pass on the strength of a visible tab label.

| ID | Case and acceptance rule | Initial observation | Follow-up |
| --- | --- | --- | --- |
| F01 | A14. Click all eleven settings tabs at 390 and 1440 in Persian, English and Simplified Chinese. Check the selected pane for a hittable control. | Legacy Persian loses all controls after the Site tab. Preview and both other locales work. | P10.1 |
| F04 | A14. Use the forward arrow for the current text direction twice from Site. Check tab order and the edges of the selected tab. | At 390, legacy Persian selects APP and Telegram. In Preview, Subscriptions extends past the strip at 320 in Persian and English. | P10.1 |
| F02 | A07. Check each label's text rectangles against the corresponding icon at 1440. | The three English headings intersect icons in both UIs. | P10.2 |
| F03 | A07. Supply a large synthetic revenue via the read response and check its visible bounds. | Preview clips the leading digits of 9876543.21 in Persian at 390. | P10.2 |
| F09 | A07. Measure the document independently of the card scroller. | Legacy overflows at 768, 390 and 320. Preview fits at all four widths. | P10.3 |
| F05 | A05. Hit-test the status header at 390 in Persian. | The fixed action column intercepts the center of the header in Preview. | P10.3 |
| F06 | U01. Verify Persian text, document language and direction. | Legacy has no language and computes left-to-right. Preview passes. | P10.4 |
| F07 | U11. Read the amount of the seeded completed order at 390. | Both lists omit the fixture currency CNY. | P10.5 |
| F14 | U05. Open quick subscription with Enter and close it with Escape. | Preview returns focus to the body instead of the trigger. | P10.6 |

## P10.1 settings tabs

F01 and F04 now run as ordinary assertions in both modes. Keep these checks
when updating the legacy admin assets or the React settings page.

- Click all 11 tabs in both UIs and all three languages at 390 and 1440.
  Hit-test the first visible control in the active pane. The pane should
  retain its text direction and the tab should fit between the scroll buttons.
- At 320, cycle forward and back with the keyboard, including Home, End and
  wraparound. Resize from desktop to mobile with the last tab selected.
- In Persian, test the scroll buttons with touch, Enter and Space. Leave the
  page and come back to verify that navigation still works after a remount.
- In Preview, dismiss the confirmation for both tab and language changes.
  Preserve the selected tab, draft text and saved locale. Navigation alone
  must not send a write. The legacy form still autosaves field edits.

The legacy [adapter](../public/assets/admin/settings-tabs.js) runs only on
the system settings route. The slider uses LTR coordinates while its Persian
forms and tab titles remain RTL. The [React page](../frontend/src/admin/pages/SystemSettings/index.tsx)
renders a single pane. In both UIs the strip scrolls independently of the page.

## P10.2 dashboard metrics

F02 and F03 now run as ordinary assertions in both modes. The [shared
stylesheet](../public/assets/admin/dashboard-stats.css) gives each icon its
own space beside the title. Narrow containers use rows for the daily figures
and allow monthly items to wrap. Numbers retain their reading order in Persian.
The [React dashboard](../frontend/src/admin/pages/Dashboard/index.tsx) uses the
same layout as the legacy page without fixed label widths.

- Run the A07 metric checks in both UIs in English, Persian and Simplified
  Chinese at 1440, 992, 768, 577, 576, 390 and 320 CSS pixels.
- For each of those combinations, substitute three synthetic amounts in
  read responses, from zero to 14 integer digits plus two decimals. Check
  CNY, USDT and تومان. These 126 cases never change the stored currency or
  create payments.
- Measure the rendered text, number and icon rectangles within each item.
  Keep the digits together, the unit visible and both summary bars free of
  horizontal scrolling. Check document overflow separately under F09.

The legacy dashboard registers a resize handler before all five charts are
ready. Resizing during initial loading can call `resize` on an undefined
chart. The layout tests wait for all five charts before changing widths and
still report uncaught errors throughout the run. The issue during initial
loading remains open.

## P10.3 narrow tables and horizontal scrolling

F05 and F09 now use ordinary assertions. The [shared table styles](../public/assets/tables.css)
keep the ID, email or subject, status and actions in view on narrow screens.
In ticket lists the priority is also visible. Dates and other columns remain
in the scrollable table. The [legacy adapter](../public/assets/legacy-tables.js)
adds the same list classes as React and puts overflowing tables in the tab
order. It leaves arrow key handling to the browser.

- F05 checks both the header and the first row at 320, 390 and 768 CSS pixels.
  Hit-test the status, priority and actions in English and Persian. Focus the
  table, use the arrow keys in both directions and check the last data column
  at the end of the scroll range. Open and dismiss the user menu in Preview.
- F09 checks the document independently of its scrollable regions. Cover
  dashboard rows, group actions and the invitation header. Include the legacy
  theme alert and the dashboard entry redirect in the full layout audit.
  The existing CSP block on the legacy theme image is tracked separately.
- On the A19 server list, compare the inset at both ends of the toolbar in
  English, Persian and Simplified Chinese. Check the gap around the search
  field and the second row on narrow devices. Typing and clearing the search
  field should not save a new order.
- F10 checks a 24 × 24 CSS pixel hit area on plan handles, switches and ticket
  links. The switch retains its visual size. In the customer Preview, tap
  Close and cancel the confirmation. No write should be sent. A10 and U15
  substitute one open ticket in the list response because workflow tests
  close the seeded ticket. The actual close operation is covered separately.

Run the focused checks with the following command.

```sh
npm --prefix frontend run build
node frontend/tests/e2e/run.mjs p10-baseline.spec.ts --grep "F05|F09|F10"
```

## P10.4 customer language and forms

- F06 checks the document language and direction in both UIs. Switch from
  English to Persian, reload, sign in and open usage from the mobile sidebar.
  The email address must still read left to right. At 320 pixels the account
  menu and both actions must remain visible and clickable. The seven customer locales
  and their selection order remain independent of admin language settings.
- F11 checks shared customer labels and interpolation parameters in the
  dictionaries loaded by both UIs. The plan name and ticket subject fixtures
  deliberately include Chinese words that also appear in the interface.
  Only the status and capacity labels should be translated. Include U15 to
  check the ticket status and the pinned actions at 320, 390 and 768 pixels.
- F12 fills registration, recovery and profile password fields in all seven
  locales. Check visible, distinct labels, focus, an associated inline error
  and its removal after editing. A mismatch must never send a request.
- F13 checks login hints, password errors, dashboard descriptions and the
  coupon placeholder in light and dark mode. Check at least 4.5 to 1 contrast
  against the rendered solid backgrounds, including focused inputs.

Run the dictionary checks and the focused browser checks from the repository root.

```sh
npm --prefix frontend test
npm --prefix frontend run build
node frontend/tests/e2e/run.mjs p10-baseline.spec.ts --grep "F06|F11|F12|F13|U15"
```

## P10.5 purchase and orders

The [commerce checks](../frontend/tests/e2e/p10-commerce.spec.ts) use the
isolated test accounts. The test intercepts the browser's order mutations.
No live gateway, card, email or provider credentials are needed.

- F07 compares the same order in the table and mobile list at 320, 768 and
  1440 pixels and checks the detail at 320. Test CNY and EUR, a zero amount and a fractional
  amount with a stored fee. Use the original invoice and the site's currency
  settings. A pending order has no selected payment method in the list, so
  checkout shows the amount before fees separately from the payable total
  when the selected method adds a fee.
- F08 checks the unpaid order number and the consequences of confirming.
  Focus should start on the return action. Even a brief automatic focus on
  the cancellation action is a failure. Verify that Escape, Enter on the
  initial selection and clicking the return button leave the order intact.
  Test Tab and Shift+Tab between the two actions. In both UIs, test a status
  change while the dialog is open, a double click, a delayed cancellation
  and a missing response. Read the order again before submitting a replacement.
- Check that editing a verified coupon invalidates the discount. Verify
  billing period limits, the zero floor and half-cent rounding. For example,
  5% off €12.50 gives a €0.63 reduction and an €11.87 estimate. The
  final invoice accounts for any personal discount or wallet balance.
  Test payment success, refusal
  and an unknown outcome independently. A read after a lost response must
  never replay checkout.

The [legacy adapter](../public/theme/default/assets/legacy-commerce.js) reads
the bundled Dva store and uses its configuration, order list and coupon
actions. The adapter checks the current unpaid order before passing a
single confirmation to the original handler. The legacy bundle still owns
all order writes and gateway requests. Recheck
these selectors and store fields when replacing the default theme.

Run the browser runner directly so npm's shell on Windows does not
interpret the pipes in the filter. Include F13 for the coupon input in
both light and dark themes.

```sh
npm --prefix frontend run build
node frontend/tests/e2e/run.mjs p10-baseline.spec.ts p10-commerce.spec.ts --grep "F07|F08|P10.5|F13"
```

## P10.6 navigation, focus and dialogs

Run the [keyboard suite](../frontend/tests/e2e/p10-accessibility.spec.ts)
with synthetic accounts. It uses its own open ticket because earlier
workflows can close the seeded ticket. The legacy confirmation test
intercepts the close request and checks the ticket ID and request count.
Other browser writes are blocked.

```sh
npm --prefix frontend run test:e2e -- p10-accessibility.spec.ts --reporter=list
```

- F14. Open quick subscription using Enter or Space. Tab and Shift+Tab
  stay inside the dialog. Escape from the QR view returns to its trigger.
  Dismiss the outer dialog with Escape or its close button. Tab should
  move from the original shortcut to the next one. Do not record the
  subscription address, image or QR code.
- F15. Enter an admin or customer conversation directly. With a long
  subject, the arrow stays visible at the start of the header. Check its
  direction and accessible name. Follow the link by keyboard and pointer.
  The admin preview keeps the list filters.
- F16. On the admin preview, select dark mode, reload and verify the
  preference. It uses the same cookie as the original header. Open the
  account disclosure, cancel sign-out with an unsaved settings draft,
  then confirm it. Return to the protected URL and verify the login screen.
  This ends the local session and leaves the server's token policy unchanged.
- Confirm that Cancel has initial focus, the dialog announces the ticket
  and both Escape and Cancel leave the ticket open. In a plan drawer open
  the nested group dialog, then dismiss each layer and check the corresponding
  opener. Also check the mobile sidebar, account disclosure and skip control.
  In the legacy customer language menu check the arrow keys, Home, End,
  Escape and Enter.

The [native dialog helper](../frontend/src/shared/dialog.ts) closes dialogs
while they are still connected to the document. The
[legacy adapter](../public/assets/legacy-accessibility.js) adds keyboard
support to the existing controls. Recheck these selectors if the original
bundle changes.

### Accessibility checks

The preview uses native dialogs in 13 source files and had local focus
rules in 15 stylesheets. Keep the existing layout and use the shared
[focus styles](../public/assets/accessibility.css) for the controls below.
The measurements are samples from Chrome with the default theme.
Selected WCAG 2.2 AA criteria guide the review. The other criteria were
not evaluated.

| Area | Check and evidence |
| --- | --- |
| Contrast | For the admin ticket confirmation, the red button text went from 3.27 to 6.23 in light mode. It measured 6.84 in dark mode. Cancel measured 6.88 and 4.87 respectively. The normal text target is 4.5 to 1. |
| Visible focus | The sign-out action had a 15.75 to 1 contrast between the two focus edges in light mode and 6.98 to 1 in dark mode. The indicator target is 3 to 1. |
| Keyboard | Check both tab directions and dismissal in a dialog. Test the next Tab on the dashboard and the two successive returns from a nested group dialog. |
| Names and descriptions | Check the reply field when replies are allowed, and the number and subject in the ticket confirmation. |
| Text alternatives | Icon buttons expose localized names. The arrow is decorative and its link includes the destination and subject. |
| Targets | At the four baseline widths, the admin theme and account controls measured at least 34 by 38 and 54 by 38 CSS pixels. The back link is at least 28 pixels high. Measure the whole control against the 24 by 24 target. |
| Structure | Check the skip control, the main region, the chat log and the language and direction of the document. |

With the test proxy's content security policy, the legacy admin bundled
DarkReader tries to load a blob script that the browser blocks. Chrome also
reports a Canvas readback warning. Both were reproduced with the P10.0
baseline files. The style changes still apply. Keep the policy in place
and recheck this when updating the legacy runtime.

## P10.7 final review

### F17 default theme image

The original admin catalog sets an inline Unsplash URL independently of
the image in the default theme manifest. Changing the manifest alone
still caused an external request. In the mobile layout the light action
buttons were almost invisible when the photo was unavailable.

The catalog now uses the [local SVG](../public/theme/default/assets/images/preview.svg)
and the existing blue base color. The [admin stylesheet](../public/assets/admin/i18n.css)
overrides the bundled inline photo before loading it. Keep the selector in
sync with the original catalog. The preview skips DarkReader image analysis
for this illustration. The browser policy and the customer background URL
setting are unchanged. Only the built-in schema strings are translated.

Run the seven F17 browser cases with the default proxy policy.

```sh
npm --prefix frontend run test:e2e -- p10-baseline.spec.ts --grep=F17 --reporter=list
```

1. In both admin versions, open theme settings in Persian, English and
   Simplified Chinese. Check the theme name, the disabled active state and
   the visible customization button at 1440 and 320 pixels. The image
   should decode locally without an external request.
2. Press Enter to edit. Verify the five fields and their labels, then
   press Escape. Focus should return to the opener. The POST to
   `theme/getThemeConfig` only reads values. No save or activation is needed.
3. Repeat in dark mode. As a separate fault test, block the SVG itself.
   Expect an image error during this test. All 12 combinations of language,
   version and light or dark mode retained the five controls and focus
   return with the file blocked.

In the Persian 390-pixel sample the legacy customization button measured
138 by 31 CSS pixels. Text contrast went from 1.03 to 13.51 in light mode.
It measured 8.69 in dark mode. These samples use the rendered button surface
and the computed foreground. They do not measure every point in the gradient.

### Layout and interaction evidence

The final review repeated the initial matrix with synthetic accounts and
the same clock. Images and account state stay outside Git.

| Chrome check | Result |
| --- | --- |
| 338 loads, both interfaces | Each returned HTTP 200, loaded the intended bundle and had a title and content. No unhandled errors, failed HTTP responses, console warnings or framework overlays in the default light matrix. |
| 1,352 layouts | Document overflow above one CSS pixel fell from 30 cases to zero. Wide tables and the settings tab strip retain their own horizontal scrolling. |
| 794 matching screenshot pairs | Pixel sampling flagged changes for inspection. The largest was the Persian checkout at 768 pixels, where the order summary moved to the left for RTL. Password recovery gained separate visible labels. Theme actions became readable with the original card layout. |
| 70 Persian route and UI combinations | At 640 CSS pixels and simulated 2× visual zoom, Chrome exposed named controls or headings in the accessibility tree. No page errors or document overflow at the layout width. |

Review the two admin dark-mode warnings above separately. A title can
still truncate in a narrow header. A DOM scan also flagged controls for
manual naming checks, including original table switches and search icons.
Confirm these with a screen reader and check touch interaction on physical
hardware before claiming broader accessibility coverage.

### Integration and recovery

- Keep the legacy entry as the default. Exercise both `?ui=legacy` and
  `?ui=preview` on an isolated installation. Rebuild both frontend entries
  together with their shared assets.
- Run the full frontend suite with `--forbid-only`, both PHP installation
  profiles, and the [release checks](release.md). Verify the three CI jobs
  on the pull request targeting `develop`.
- Returning from preview to the original interface only switches entries.
  To revert shared CSS, scripts and templates as well, restore the previous
  verified package as a unit and refresh the view cache using the release
  procedure. P10 has no database migration. Keep the installation's
  settings, uploaded files and data intact.

## Fix workflow

1. Reproduce the targeted ID and confirm the failing measurement.
2. Keep the current design. Fix the smallest relevant component and add any
   boundary cases that are specific to the fix.
3. Re-run the targeted check, then run the default browser suite.
   Compare the same synthetic screen before and after the change. Keep screenshots
   and other generated files out of the repository.

This baseline does not test a live payment gateway, physical mobile hardware
or a screen reader.
