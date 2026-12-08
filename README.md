<p align="center">
  <img src="apps/kiosk/icon-192.png" width="104" height="104" alt="Simpang Samping Obor emblem">
</p>

<h1 align="center">Simpang Samping Obor Photobox</h1>

<p align="center">A self-service iPad photobooth with QRIS checkout, a three-pose print editor, and a separate operator panel.</p>

<p align="center">
  <img src="docs/images/kiosk-portrait.png" width="330" alt="Portrait kiosk with two Tugu Obor frames and the start button">
  <img src="docs/images/editor-demo.png" width="330" alt="Portrait print editor showing the Special Day frame with sample illustrations">
</p>

<p align="center"><em>Portrait browser captures. The editor shows the same licensed stock poses used on the welcome screen.</em></p>

The welcome frames use stock photography by Mikhail Nilov on Pexels. [Pose 1](https://www.pexels.com/photo/8669537/) · [Pose 2](https://www.pexels.com/photo/8669609/) · [Pose 3](https://www.pexels.com/photo/8669536/) · [Pexels license](https://www.pexels.com/license/)

## Run locally

Install Node.js 24 with npm. From the repository root, run:

```sh
npm ci
npm run dev
```

Open [the kiosk](http://localhost:4173/) or [the admin panel](http://localhost:4173/kasir). The kiosk starts in Midtrans Sandbox mode. Add `MIDTRANS_SANDBOX_SERVER_KEY` to the backend environment before starting checkout. Tap the welcome screen or choose **Tap to Start**, optionally enter a voucher, and select **Tampilkan QRIS**. Settle the test payment with the [official Midtrans simulator](https://docs.midtrans.com/docs/testing-payment-on-sandbox).

To create the backend environment on a fresh Windows checkout:

```powershell
if (-not (Test-Path apps/api/.env)) { Copy-Item apps/api/.env.example apps/api/.env }
```

Fill in `ADMIN_USERNAME` and a unique `ADMIN_PASSWORD` of at least 16 characters in that file, then restart the local server. Keep all credentials in the backend environment. The local preview uses an in-memory database and photo store that reset when it restarts.

## Guest and operator flow

| Guest | Operator |
| --- | --- |
| A session costs Rp35,000. An active voucher reduces it to Rp30,000. | Enter a custom code of 3–12 letters or digits. Keep up to five active, reusable Rp5,000 vouchers. Disable a code before issuing a replacement if all slots are filled. |
| After QRIS confirmation, take two to four portrait poses depending on the frame on the iPad and edit them in the same studio. Switch between frame sizes after taking photos. Smaller frames use the first poses and retain the extras. Larger frames let guests capture any missing poses. | Review confirmed transaction counts within the active Midtrans environment by day, calendar week, month, or all time. Sandbox totals are labeled as test values. Reporting uses Tabalong time (WITA). |
| Pick a frame, apply one of eight filters, adjust color and exposure across the sheet, or crop and zoom per pose. Print one large frame or two smaller copies on a 100 × 148 mm sheet. | Review the payment environment and configure countdown timing. Hosted payment mode follows the Vercel environment. |
| Scan a QR to download one print-ready JPG of the edited result. | See recent sessions and refresh a pending Midtrans status. |

## Repository map

| Path | Responsibility |
| --- | --- |
| [apps/kiosk](apps/kiosk) | Payment-to-capture flow, iPad editor, print canvas, and PWA |
| [apps/admin](apps/admin) | Operator login, voucher controls, and transaction reporting |
| [apps/api](apps/api) | Server-side pricing, order settlement, admin sessions, photo links, and SQL migrations |
| [packages/browser](packages/browser) | Shared browser code and styles |
| [tests](tests) | Local checkout, provider simulation, and model tests |
| [DESIGN.md](DESIGN.md) | Brand, editor layout, and tablet interaction rules |

## Sandbox, PWA, and hosting

Set `MIDTRANS_SANDBOX_SERVER_KEY` in `apps/api/.env` to connect the Sandbox account. Use the Midtrans simulator for this environment. The API verifies Midtrans order ID, payment type, IDR amount, and status before unlocking the camera. Local automated checks use a simulated provider.

The kiosk is designed for portrait iPad use and ships an app manifest and service worker. Use HTTPS on iPad, then open Safari's share menu and choose **Add to Home Screen**. Checkout and photo delivery require an internet connection. Test the printer from the target iPad using 100 × 148 mm paper.

For cross-device photo delivery, deploy the kiosk to a publicly reachable HTTPS origin with private object storage. The download token expires within 24 hours of payment. Set object lifecycle deletion on the storage side as well. Local preview links are intended for the browser running the preview.

For the GitHub-backed Vercel deployment, import this repository at its root and keep the build and routes in [vercel.json](vercel.json). The build emits the kiosk and admin as static assets and the payment API runs in a Node.js function on the same origin.

Use a separate Neon branch and database connection URL for Sandbox. The [database design and ERD](docs/database.md) specify all PostgreSQL keys and relationships. Apply the schema to a fresh branch by running `node apps/api/postgres/migrate.mjs` with that branch's `DATABASE_URL` in the backend environment. If the branch already has the initial schema, run `node apps/api/postgres/migrate.mjs 0002_remove_legacy_vouchers.sql` to apply only the cleanup migration. Add `DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `MIDTRANS_SANDBOX_SERVER_KEY` to the Vercel Preview environment. Use a commercial Vercel plan for the paid booth.

The studio opens the print dialog from the edited sheet. For **QR unduhan**, apply the album migration and set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in the backend environment. The QR downloads one JPG up to 2767 × 4096 px of the edited print sheet via a signed Cloudinary link. In production, the link expires 24 hours after payment. Sandbox temporarily issues links for existing sessions even without a confirmed payment. The Sandbox can use a short test-admin password inside Vercel Authentication. Production requires a password of at least 16 characters.

## Sandbox preview and launch checklist

The Vercel project deploys the `sandbox-preview` branch from GitHub. Access requires Vercel Authentication. Start a test payment from the kiosk and complete it only in the [Midtrans Sandbox simulator](https://docs.midtrans.com/docs/testing-payment-on-sandbox).

On 29 November 2026, the hosted backend issued a Rp35,000 Sandbox QRIS, rejected session completion while the payment was pending, accepted the confirmed Midtrans settlement, and recorded the session as completed in Neon. The kiosk, admin page, and portrait manifest also returned successfully from the same deployment.

On 30 November 2026, the hosted flow also completed a Rp30,000 voucher payment and handled canceled and expired QRIS orders. The QA voucher was deactivated after the check.

Use the [booth operations guide](docs/operations.md) for iPad installation, printer acceptance, recovery steps, and production setup.

## Checks

```sh
npm test
```

The build packages the applications and the tests verify local behavior. The protected Preview has verified Midtrans Sandbox settlement. Physical camera, QR scan, and printer acceptance are listed in the operations guide.
