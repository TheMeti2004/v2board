# P12.5 customer journeys and offline payment evidence

Run this check on an isolated copy of the release candidate. Keep the ports,
database, Redis, test recipients and screenshots separate from the local site.
The first run below builds the two React entries. Each subsequent Docker run
starts with new temporary storage. Use the same build throughout.

```sh
# Start in the repository root with the locked frontend dependencies installed.
npm --prefix frontend test
npm --prefix frontend run build
cd frontend
P11_MATRIX=1 P12_USER_ROUTES=1 node tests/e2e/run.mjs p11-matrix.spec.ts --grep=P11.9.user --workers=2
P12_USER=1 node tests/e2e/run.mjs p12-user.spec.ts
node tests/e2e/run.mjs customer- commerce- p10-commerce.spec.ts p11-account.spec.ts p11-notifications.spec.ts p11-time.spec.ts z-customer-order.spec.ts zz-commerce.spec.ts
node tests/e2e/run.mjs --backend
```

In PowerShell set each switch with `$env:NAME = '1'` only for the corresponding
command, then use `Remove-Item Env:NAME`. Leave `P12_ADMIN` unset. Set
`P125_CAPTURE` to an absolute, private directory outside the checkout for the
optional customer screenshots. Keep credentials, order references and invite
codes out of published artifacts.

## Customer checks

The working tree based on `e58b6dc3` was exercised with Chrome, Laravel 13,
PHP 8.5, disposable MySQL and Redis. Repeat on the chosen release revision.
This is source-level evidence. Verified package activation and independent
rollback have a [separate drill](release.md#p12-panel-checks).

The [route check](../frontend/tests/e2e/p11-matrix.spec.ts) loads the original
and rebuilt interfaces in English, Persian, Simplified Chinese and Russian.
It checks each final URL, title, interface marker and script before and after a
reload. After reload it checks direction, language, viewport, content, overlays,
horizontal overflow and console failures at 1440, 768, 390 and 320 CSS pixels.
The 16 routes give 128 reloads and 512 viewport observations.

| Routes | Additional interaction or data check |
| --- | --- |
| Root, login, register, forgetpassword | Register and sign in. Use a pre-seeded verification code to reset another disposable password, sign in with the new value and reload. |
| Dashboard, profile | Check subscription state, a single 4.25 gift credit despite another redemption attempt and a pending 12.34 top-up after reload. |
| Node, traffic | Check access and the node list. Read a real synthetic usage row before and after reload. Upload 1,048,576 bytes plus download 2,097,152 bytes at rate 1 gives 3 MiB. |
| Plan list and plan detail | Inspect available periods, restricted offers, edited coupons, wallet use, membership and previous order confirmation. |
| Order list and order detail | Reconcile server status, totals, cancellation, recovery after a lost response and the late result of a QR checkout. |
| Invite and knowledge | Generate exactly one code, reload and compare the list. Read a saved article and reload its list. |
| Ticket list and ticket thread | Open a conversation, reply from another session, preserve the draft after failure, reload the reply and close the thread. |

## Reconciliation

- **T02–T03**. Two tabs keep Russian admin and Persian user preferences
  separate. A late preference read from the previous identity cannot replace
  the new owner's settings. Verify save, cancellation, reset and logout in
  [account tests](../frontend/tests/e2e/p11-account.spec.ts).
- **T06**. Both interfaces initially displayed 111110.98 CNY for a 123456.65
  plan with a 10% coupon, 10% membership and a wallet balance of 45.00.
  The saved invoice required 98720.32. The two percentages share the original
  price. Round the combined discount once to 24691.33 and apply 45.00 from
  the wallet. Both estimates now match the invoice. The legacy coupon line
  rounds to 12345.67 and the membership line takes the remaining 12345.66.
  Two clicks cause one save. Cancellation returns exactly 45.00 once, with
  unchanged plan and expiry. Before cancellation, previewing a replacement
  without the coupon includes the 45.00 hold only for a single pending order.
  The estimate is 111065.98 and reading it preserves the pending order and
  zero available balance. Plan switches can receive additional prorated
  credit on the server. Confirm the final invoice and any method fee there.
- **T07**. After a lost checkout response, refresh and check the order.
  The client issues status reads and retains one checkout write. A success
  hint on a redirect alone cannot mark an order paid.
- **T08**. The [integration test](../tests/backend/integration.php) races
  payment and cancellation, acknowledges a duplicate receipt and records a
  late receipt for manual reconciliation. A cancelled order keeps its refund.
  To exercise interruption, reserve the Redis job after a 500-unit deposit
  is marked paid, leave the balance unchanged, run `check:order`, then release
  the original delivery. Drain both jobs and replay the receipt. The balance
  increases by exactly 529 minor units including the fixture bonus. There
  are no failed jobs at this checkpoint. This exercises an interrupted worker
  with Redis intact.
- **T09**. Repeat calendar, leap day, month end, 24/48-hour, ambiguous time
  and nonexistent time cases. Changing display time leaves paid amounts,
  stored timestamps and the operating calendar unchanged.
- **T10**. The [Redis mail drill](../tests/backend/compatibility.php) fails
  the first Persian delivery, sends the Russian message, explicitly requeues
  the first payload and consumes one older payload. Verify four attempts,
  one sanitized error and three messages in memory, including the original
  recipient, language, body and time on replay. The job still logs a delivery
  failure and requires explicit replay. Check both email themes and five
  templates in all four languages. Telegram uses test doubles. External SMTP
  and Telegram delivery remain unverified.

## Gateway register

The [PHP inventory test](../tests/Feature/PaymentFlowTest.php) compares the
admin list with the 16 files, renders each settings form, reads synthetic
values from disabled configurations and checks that switching methods restores
defaults. The [CLI check](../tests/e2e/payments.php) treats PHP deprecations
and warnings as failures. Eleven adapters previously created a dynamic
configuration property. They now declare it explicitly.

| Driver | Internal check | Provider sandbox | Unverified |
| --- | --- | --- | --- |
| AlipayF2F | Form passed | Not run | Provider checkout and callbacks |
| BEasyPaymentUSDT | Form passed | Not run | Provider checkout and callbacks |
| BTCPay | Form passed | Not run | Provider checkout and callbacks |
| Coinbase | Form passed | Not run | Provider checkout and callbacks |
| CoinPayments | Form passed | Not run | Provider checkout and callbacks |
| EPay | Form passed | Not run | Provider checkout and callbacks |
| EPayQrcode | Form passed | Not run | Provider checkout and callbacks |
| Epusdt | Form passed | Not run | Provider checkout and callbacks |
| Paytaro | Form passed | Not run | Provider checkout and callbacks |
| PaytaroQR | Form passed, separate page below | Not run | Provider checkout and callbacks |
| StripeALL | Form passed | Not run | Provider checkout and callbacks |
| StripeAlipay | Form passed | Not run | Provider checkout and callbacks |
| StripeCheckout | Form passed | Not run | Provider checkout and callbacks |
| StripeCredit | Form passed, simulated card UI | Not run | Provider checkout and callbacks |
| StripeWepay | Form passed | Not run | Provider checkout and callbacks |
| WechatPayNative | Form passed | Not run | Provider checkout and callbacks |

The common checkout tests use synthetic redirects, QR content, tokens, refusals
and receipts. No provider account was supplied or connected. No real charge,
callback from a provider, settlement or external message was attempted. If a
priority provider and an authorized sandbox become available, record the
provider, build, currency, test result, callback, replay and balance evidence
separately. Never use live credentials in the fixtures.

### PaytaroQR standalone page

The default [Docker Nginx](../docker/nginx.conf) only executes `index.php`.
A redirect to `/paytaro-qr/pay.php` on that configuration returns 404.
Keep this path out of rollout until the deployment supports the standalone
handler and a provider sandbox round trip has been verified. This check
does not enable the handler on the local site.

The [test router](../tests/e2e/router.php) instead loads the real PHP page
with a fixed internal Nginx upstream. On PHP 8.5 the obsolete response header
variable and cURL cleanup produced warning output before the HTTP headers.
The compatibility fix restores the status codes and JSON. Repeat the invalid
and missing invoice cases (400 and 404) and the successful status response
with cURL and the HTTP stream fallback. The [browser run](../frontend/tests/e2e/p12-user.spec.ts)
renders a synthetic QR and amount at 390 pixels. The first status is unknown,
the second indicates success. On return the panel still shows the server's
unpaid 12.34 CNY invoice. This standalone widget retains its own Chinese text
and [asset review hold](assets.md).
