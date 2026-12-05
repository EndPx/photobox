# PhotoBox booth operations

## Commission the iPad

1. Open the protected Preview in Safari on the booth iPad. Sign in with the operator's Vercel account, then use Add to Home Screen with Open as Web App. Open the PhotoBox icon and check the connection before a shift. [Apple iPad web-app guide](https://support.apple.com/en-ca/guide/ipad/ipad8f1f7a29/ipados)
2. Hold the iPad in portrait. Complete one guest flow and confirm that the Start, QRIS, camera, editor, and finish controls fit the available screen. Scan the QR from a separate phone and open the downloaded JPG.
3. Allow the front camera, take four portrait poses, try a retake, then export both print formats. Confirm that the images and filters persist across editor tabs.
4. Connect the target iPad and AirPrint printer to the booth network. Print a 100 × 148 mm sheet from the editor and check the paper edges, face crops, orientation, and cut gap. Set the paper size and borderless option on the actual printer when supported. [Apple AirPrint guide](https://support.apple.com/en-gb/109349)

## Delivery and recovery

| Situation | Operator action |
| --- | --- |
| Payment QR is pending | Open the QRIS dialog and choose **Cek status pembayaran**. Its countdown uses the expiry returned by Midtrans. Use the admin ledger to inspect the order reference if the customer reports payment. |
| Kiosk reloads after payment | Choose **Lanjutkan sesi** on the same iPad. A verified order can reopen capture. Local photos that were not saved must be taken again. |
| The kiosk has no activity for 10 minutes | It returns to the welcome screen and clears temporary photos. Use **Lanjutkan sesi** to recover an open or already-paid checkout. |
| Camera pauses when the app goes to the background | Reopen PhotoBox, choose **Aktifkan kamera**, and continue the remaining poses. |
| QRIS is canceled or expired | Start another QRIS after the kiosk reports the terminal status. The camera stays locked for that order. |
| Printer is unavailable | Use **QR unduhan** to download the print-ready JPG. |
| Customer wants a digital copy | Use **QR unduhan** after editing. The QR downloads one JPG of the edited print sheet. Confirm it opens on a separate phone. |
| Cloudinary is unavailable | Use **Cetak foto**. The studio can retry the upload with the same JPG. |

## Preview and production

| Environment | Database | Midtrans | Cloudinary |
| --- | --- | --- | --- |
| Vercel Preview | Isolated Neon Sandbox branch | `MIDTRANS_SANDBOX_SERVER_KEY` | Authenticated Sandbox JPG |
| Vercel Production | Separate Neon production database or branch | `MIDTRANS_PRODUCTION_SERVER_KEY` for a merchant with QRIS enabled | Authenticated production JPG |

Apply the migrations listed in the [database design](database.md). Grant the runtime role only the table operations it needs. Supply `DATABASE_URL`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD` in the matching Vercel environment. Supply the Cloudinary connection variables after applying the photo album migration. Keep the keys in the backend environment and use an eligible Vercel plan for commercial traffic.

The Sandbox temporarily allows JPG downloads for an existing session regardless of payment status, with a 24-hour link issued on request. The Sandbox checkout and completion rules still apply.

The Vercel runtime selects the payment mode from its environment. Preview payments are tested only in the Midtrans simulator. A production deployment needs its own QRIS credentials and a physically tested iPad and printer before accepting customers.

## Acceptance status

- On the protected Vercel Preview, Midtrans Sandbox settled a Rp35,000 order and a Rp30,000 voucher order. Neon recorded both sessions as completed. The hosted backend handled canceled and expired QRIS orders.
- Browser automation validates the portrait editor, print dimensions, offline recovery, retaking a pose in the same studio, and publishing the four JPGs to a test adapter.
- Physical iPad camera, Safari Home Screen behavior, the booth printer, a separate phone scanning the kiosk QR, and production QRIS await their corresponding device or account.
