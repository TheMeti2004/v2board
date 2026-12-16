# Asset and dependency inventory

The backend upgrade leaves the inherited frontend files and their open review items in place. Passing the install and browser tests cannot establish the provenance of those files.

This inventory records what the checked-in files and lockfiles say. It does not establish redistribution rights for every inherited asset. Public distribution is pending review of the unresolved items below.

| Material | Local evidence | Status |
| --- | --- | --- |
| Application | Root LICENSE, copyright 2019 Tokumeikoi | MIT notice retained |
| React and React DOM 19.3.1, scheduler 0.28.0 | frontend/package-lock.json and installed LICENSE files | MIT |
| Dark Reader 4.9.135 and Malevic 0.20.3 | Same lockfile and LICENSE files | MIT |
| qrcode.react 4.2.0 | Package LICENSE | ISC |
| Font Awesome Free 5.10.2 | SVG headers in both static directories | Headers identify icons as CC BY 4.0, fonts as SIL OFL 1.1 and code as MIT. Verify the notices for each shipped format. |
| Simple Line Icons | Simple-Line-Icons files in both static directories | Confirm the exact upstream version, license and notices |
| Inherited styles, JS bundles and theme variants | public/assets/admin and public/theme/default/assets | Styles are reused. The legacy application remains available. Trace the source and terms of the bundled libraries and theme before redistribution. |
| Client logos, images and translations | public/theme/default/assets/images and i18n directories | Confirm source, brand permissions and notices for redistributing each set |
| PaytaroQR and Stripe | public/paytaro-qr, the order detail Stripe loader and composer.lock | Legacy widget provenance needs review. Stripe.js is loaded externally when requested. Provider agreements and live gateway behavior need separate validation. |
| PHP dependencies | composer.lock and package notices installed by Composer | Review production packages with `composer licenses --no-dev`. The Laravel 13 lock uses Symfony Mailer. Retain the package notices for each release, including a separately archived P8 fallback. |

The packaging command writes the six listed JavaScript package license texts to `frontend-licenses.txt` alongside the code. Review that list whenever imports or the lock change. The full archive carries the source, legacy assets, repository LICENSE, lockfiles, release inventory and hashed frontend build. The Git overlay carries only the release inventory, frontend notices and build. Neither contains installed package trees.

Before publishing, trace each inherited file to its upstream distribution, record permitted uses, retain any required license texts and notices, and replace or omit assets for which authority cannot be confirmed. Verify the result in both the current and fallback interfaces. Keep visibility limited during this review, including CI artifacts.
