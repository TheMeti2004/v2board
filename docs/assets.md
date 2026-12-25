# Asset and dependency inventory

## P12.1 decision

**Internal rehearsal only.** At revision `e58b6dc32a17ff32266ec92d43b447abd781e69e` on
19 December 2026 the full archive contained 770 source files, seven generated
files and `release.json`. All 778 files were classified. The standalone overlay
contained exactly the eight generated and inventory files shared with the full
archive. Inspection used the separate P12.0 build record and both original
archives. Supplementary notices added during P12.1 will first ship with the
source of a subsequent build. Keep the two matching source and overlay parts together.

The release maintainer owns the review. A recorded row describes the available
evidence. A hold requires additional evidence before retaining a package on this
public fork. External rows describe services, whose scripts are fetched separately.
None of these labels grants permission. Never upload an unresolved package, a
vendor tree or a private rehearsal report. Do not remove inherited files until both
panel entries and rollback have been tested.

## Delivery register

Paths below are relative to the project root. `A` is `public/assets/admin` and
`U` is `public/theme/default/assets`. The user theme declares 1.7.5 in
`public/theme/default/config.json`. A theme version does not identify its bundled
libraries. For unversioned material the release revision and the per-file SHA-256
in the report identify the exact copy reviewed. Root notice means [LICENSE](../LICENSE),
MIT, copyright 2019 Tokumeikoi. Inherited groups remain under review even where
that notice is present. The checker reads the first two columns of this table.

| Group | Decision | Paths and version or evidence | Notice and next action |
| --- | --- | --- | --- |
| project | recorded | Root license, contribution guides and `docs/` at the release revision | Keep root notice. Review all new documentation assets. |
| application | recorded | PHP under `app/`, bootstrap, configuration, routes, database, HTTP entry and server files | Root notice. See separate payment, template and Composer rows. |
| tooling | recorded | Root setup files, scripts, Docker, workflows, Vite and test configuration | Root notice. Docker images and installers fetched at setup are separate inputs. |
| tests | recorded | `tests/` and `frontend/tests/`, including data fixtures | Project source, root notice. No runtime dependency trees included. |
| templates | recorded | `resources/views`, older JS and Sass scaffolding, including inactive imports | Root notice. Vite uses the two TypeScript entries, not the old scaffold. |
| rules | hold | Seven files under `resources/rules`, inherited client configurations including changes in `4187826d` | Root notice only. Confirm authorship and source of copied rule sets before reuse. |
| panel-source | recorded | Shared CSS and JS under `public/assets`, A and U adapters, theme configuration and Blade entry | Root notice. Includes P10 layout fixes and P11 preference scripts. Recheck both fallback entries on changes. |
| legacy-css | hold | A and U each contain `umi.css`, `components.chunk.css` and four theme variants, 12 files | User CSS names normalize.css 7.0.0. Admin components embed rmel-iconfont EOT and TTF. Both Umi styles contain inline SVGs. Obtain the theme, editor and embedded asset source and notices. |
| legacy-js | hold | A and U each contain `umi.js`, `components.async.js`, `vendors.async.js`. Compiled snapshots include version strings for React DOM 16.14.0 and Moment 2.29.4 | Six opaque bundles include icons, code and image data. Obtain original sources, exact dependency lists, build records and third-party notices for both panels. Rebuilt React notices do not cover these versions. |
| fontawesome | recorded | A and U `static/fa-*`, 30 files. Font Awesome Free 5.10.2, three families and five formats | Keep embedded credits, [upstream policy](notices/font-awesome-free.txt) and [font license](notices/font-awesome-ofl.txt). See comparison below. Preserve brand restrictions. |
| simpleline | recorded | A and U `static/Simple-Line-Icons.*`, 10 files. Reference 2.4.1 matches all five formats | Keep [MIT notice](notices/simple-line-icons.txt). Historical installation version is unproven. |
| logos | hold | 14 PNGs in U `images/icon/`, including Clash variants, Hiddify, NekoBox, QuantumultX, Shadowrocket, Sing-box, Stash, Surfboard and Surge. History includes `4864989f` and `9ca74329` | No per-image authorization located. Collect origin, version, brand policy and attribution for each named file in the report. |
| artwork | recorded | U `images/preview.svg` from `691014e4` | Project gradient illustration, root notice. |
| admin-text | recorded | A `i18n/{en-US,fa-IR,ru-RU}.js`, project history `991f2d20` to `09e91dc9` | Root notice. Original Chinese strings inside Umi are covered by the legacy review. |
| user-text | hold | Eight U `i18n/*.js` files, including inherited translations in `9aa248ee` and P11 changes in `09e91dc9` | Identify inherited contributors and original terms. A language hidden from the menu still ships. |
| react-text | recorded | Admin locales, message and label modules, gateway text and user i18n in `frontend/src` | Project additions, root notice. Shared legacy dictionaries keep their separate decisions. |
| server-text | recorded | `resources/lang` JSON, validation and notifications for four locales plus `resources/panel-errors.json` | Root notice and P11 history. |
| react-source | recorded | Remaining `frontend/src` TypeScript and JSX from this fork, including inline labels | Root notice. Separate dependency and runtime service rows apply. |
| react-css | recorded | 30 source stylesheets in `frontend/src` at baseline | Project styles, root notice. Pages still use inherited styles. |
| paytaro | hold | `public/paytaro-qr/{widget.js,pay.php}` and `app/Payments/Paytaro{,QR}.php`, history `77dca737` and `aa87ceef` | Widget header names 1.0.0 and embeds minified qrcode-generator 1.4.4. Keep [Arase notice](notices/qrcode-generator.txt). Obtain provider terms for wrapper, PHP and adapter files and verify embedded source. |
| gateways | recorded | 14 other `app/Payments` drivers plus `library/AlipayF2F.php`, local rewrite `36f87bd6` and update `1813fdca` | Project source and root notice. Provider operation and sandbox testing are separate P12.5 work. |
| remote | external | `frontend/src/user/pages/OrderDetail/stripe.ts` loads Stripe.js v3 and `layout/Verification.tsx` requests Google reCAPTCHA API on demand | External scripts are outside both archives. Verify terms and configuration before enabling. PHP counterparts follow the production lock. |
| npm | recorded | `frontend/package.json` and v3 lock, 132 package entries | See runtime, optional native and build-only split below. No installed npm tree shipped. |
| composer | hold | Root `composer.json` and `composer.lock`, 88 production plus 28 development packages | Keep installed notices intact. Obtain the missing Sentinel notice before clearance. |
| notices | recorded | Five `docs/notices/*.txt` supplements in P12.1 source | Ship with full source or matched Git checkout. Never rely on the overlay alone. |
| npm-notices | recorded | `frontend-licenses.txt` in both archives | Six package texts checked byte for byte. Also keep the separate [Nayuki notice](notices/qrcodegen.txt) with the source. |
| build | recorded | `public/build/v2board` hashed admin, user, shared JS and two CSS files | Generated by locked Vite from project source. Preserve project, library and nested notices. |
| inventory | recorded | `release.json` and `public/build/v2board/manifest.json` | Generated by the package script and Vite. Verify with a separate trusted build record. |

## Evidence and outstanding requests

- We compared both static directories against registry tarballs from
  [Font Awesome Free 5.10.2](https://www.npmjs.com/package/@fortawesome/fontawesome-free/v/5.10.2) and
  [Simple Line Icons 2.4.1](https://www.npmjs.com/package/simple-line-icons/v/2.4.1).
  In each panel 16 binary files matched exactly. For each of the four SVG fonts
  we compared parsed elements in order, all attribute values including path data,
  and text with collapsed formatting whitespace. All matched. Do not label the
  SVG files byte-identical. Simple Line Icons 2.5.5 differs at the glyph named
  `drawer` versus `drawar` in the shipped SVG. Matching 2.4.1 identifies a
  compatible source, not a unique historical version. See the [Font Awesome policy](https://fontawesome.com/license/free)
  and [OFL text](https://openfontlicense.org/documents/OFL.txt). The supplemental
  OFL copyright line comes from the shipped TTF name records. Preserve the SVG
  comments, including the CC BY 4.0 link, and record formatting changes.
- The six installed npm texts in package order were React 19.3.1, React DOM 19.3.1,
  scheduler 0.28.0, qrcode.react 4.2.0, Dark Reader 4.9.135 and Malevic 0.20.3.
  qrcode.react declares ISC and the other five declare MIT. Its own license
  references a nested [Project Nayuki MIT text](https://github.com/zpao/qrcode.react/blob/v4.2.0/src/third-party/qrcodegen/LICENSE)
  which the six texts omit. The separate copy in this change has Git blob
  `4f9a9faadf46c10308b6a96c56704d112748159d`. The two optional Rollup 4.66.0
  platform binaries declared by Dark Reader are not JS entry points. The other
  124 lock entries are development dependencies. Recheck actual output whenever
  build tools or imports change. The six texts alone cannot identify code in Umi.
- The Paytaro header credits [Kazuhiko Arase](https://github.com/kazuhikoarase/qrcode-generator/blob/master/LICENSE).
  We preserved the upstream MIT text, Git blob `150770c0fc2994865ccdbef6662735cc083e780d`.
  The generator attribution does not cover the widget or payment integration.
  Request the exact installer version, embedding recipe and redistribution terms
  from the provider. No payment endpoint was contacted.
- In isolated installs with scripts and plugins disabled, `composer licenses --format=json`
  with and without `--no-dev` matched all locked names, versions and license arrays.
  Both installs had identical notice digests for the production packages.
  87 of 88 production and all 28 development packages had a top-level license,
  copyright or notice file. [laravel/sentinel v1.1.0](https://github.com/laravel/sentinel/tree/972d9885d9d14312a118e9565c4e6ecc5e751ea1)
  declares MIT but the installed distribution lacks a standalone notice. Request
  the exact copyright and license from the maintainer. Preserve both Mockery files.
  Keep multi-license declarations for nette/schema and nette/utils intact.
  The production lock includes Laravel v13.47.0, stripe/stripe-php v14.10.1 and
  google/recaptcha 1.5.2. Preserve notices inside installed packages and keep any
  historical rollback vendor tree and evidence separate.
- For each remaining hold, send the upstream maintainer or rights holder the
  paths and hashes from the private inventory, asking for the matching release,
  source, author, license, attribution, modification history and permission to
  redistribute in both delivery formats. Record a durable source or agreement
  before changing a decision. A missing reply leaves the hold in place.

| Reference tarball | SHA-256 |
| --- | --- |
| `@fortawesome/fontawesome-free@5.10.2` | `dd3641116a616266c729b93fe9afc2bd776b76ffae3c49b0e4fabca430f46e12` |
| `simple-line-icons@2.4.1` | `ff31044ad8cb28b9dd8a3c11ee57e87770887cd7e3d1b64f4774cb9e76cd2813` |
| `qrcode-generator@1.4.4` | `ab6ed47d378877441deae95972e07b2716c26545a735a23aa6b9d442b33026ed` |

The P12.5 Paytaro fingerprint includes the PHP 8.5 compatibility changes in
`pay.php` and `PaytaroQR.php`. The widget and the hosted checkout adapter are
unchanged. The [offline exercise](p12-payments.md) leaves the hold in place.

## Reproduce the review

Use the pinned Node version and a clean checkout. Build the [two formats](release.md)
from the same revision into a new private directory. Use the independent trusted
record for both archive hashes and the release pin before extracting. In the
example, `REV`, `OUT` and `RECORD` are from that build. Use a new directory for
each run. Never extract untrusted archives with this example.

```sh
set -eu
npm --prefix frontend ci --no-audit
node --test tests/release/assets.test.mjs
node scripts/check-npm-audit.mjs
node scripts/check-composer-audit.mjs production
node scripts/check-composer-audit.mjs development
node --input-type=module - "$RECORD" "$REV" "$OUT" <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const [record,rev,out] = process.argv.slice(2)
const r = JSON.parse(readFileSync(record))
assert.equal(r.revision,rev)
assert.equal(r.pin,readFileSync(out+'/release.sha256','utf8').trim())
for (const [suffix,sha] of [['',r.full],['-assets',r.assets]]) {
  const data = readFileSync(out+'/v2board-'+rev+suffix+'.tar.gz')
  assert.equal(createHash('sha256').update(data).digest('hex'),sha)
}
JS
mkdir "$OUT/full" "$OUT/overlay"
tar -xzf "$OUT/v2board-$REV.tar.gz" -C "$OUT/full"
tar -xzf "$OUT/v2board-$REV-assets.tar.gz" -C "$OUT/overlay"
node scripts/check-assets.mjs "$OUT/full" "$OUT/overlay" "$REV" "$(cat "$OUT/release.sha256")" --report="$OUT/inventory.json"
```

The report lists each path, hash, group, decision, overlay membership and the
two lock inventories with versions, sources and declared licenses. The checker
compares both extracted trees to the pin, including file additions, and rejects
unknown groups. [Reviewed fingerprints](asset-evidence.json) hash the JSON array
of sorted `[path, sha256]` pairs per group using UTF-8. Review differences against
source material before updating a fingerprint. The historical P11 run reports
an extra hold for missing supplements. Its record cannot qualify a P12 build.

Append `--public` to the inventory command to require clearance. It must fail
while any hold remains. The frontend workflow checks the full npm lock and both
formats during ordinary runs and requires clearance before optional retention.
The backend workflow audits both Composer scopes separately. The local checks
on 19 December returned zero reported npm advisories and passed both Composer
audits. These are point-in-time registry results. A failed request, incomplete
response or missing result never counts as success. Recheck before each candidate.
