# PhotoBox booth operations

## Commission the iPad

1. Open the protected Preview in Safari on the booth iPad. Sign in with the operator's Vercel account, then use Add to Home Screen with Open as Web App. Open the PhotoBox icon and check the connection before a shift. [Apple iPad web-app guide](https://support.apple.com/en-ca/guide/ipad/ipad8f1f7a29/ipados)
2. Hold the iPad in portrait. Complete one guest flow and confirm that the Start, checkout, camera, and editor controls fit the available screen. Scan the QR from a separate phone and open the downloaded JPG.
3. Allow the front camera, take the two to four poses indicated by the selected frame, try a retake, then export both print formats. Confirm that the images and filters persist across editor tabs.
4. Connect the iPad and Canon SELPHY CP1500 to the same Wi-Fi network. Load the Postcard cassette and compatible ink/paper set such as KP-108IN. Select Canon SELPHY CP1500 in the iPad print dialog and use the Postcard format, 100 × 148 mm after removing the perforated tabs. PhotoBox positions the full frame artwork at least 4 mm inside the edges of the 4R page. AirPrint controls the final paper and printer selection. Keep one page per sheet because PhotoBox already lays out either one large frame or two small copies. In the Home Screen web app, confirming print opens the iPad share sheet with the exact same high-resolution 4R JPG used by the QR download for that edit. Choose Print if iPadOS offers it. PhotoBox returns to the start screen when iPadOS reports that the image was handed off. Canceling sharing keeps the editor open. If the print flow does not return automatically, use Kembali ke menu awal in the top-right header of the results screen. The share sheet does not report the selected action or confirm that paper was printed. In Safari, confirming opens AirPrint and PhotoBox returns to the start screen after the print dialog closes. If printing or sharing cannot open, the recovery dialog keeps the result available. Check the first physical print for orientation, edges, face crops, and the cut gap. [Canon CP1500 specifications](https://cam.start.canon/en/P001/manual/html/UG-07_Reference_0070.html) [Canon compatible media](https://support.usa.canon.com/kb/index?cat=5539C001&id=ART180921&page=content) [Apple AirPrint guide](https://support.apple.com/en-gb/109349)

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

While the merchant review is pending, set the comma-separated `PHOTOBOX_ACCESS_CODES` variable in the backend Sandbox environment to replace checkout with reusable operator passwords. Remove it and redeploy to restore the QRIS checkout. Each visit from the kiosk home requires the password again, even when a previous code-access session is still open in the backend. Access sessions have zero value and are excluded from payment metrics.

The Sandbox temporarily allows JPG downloads for an existing session regardless of payment status, with a 24-hour link issued on request. The QR delivers the original uploaded JPEG up to 2767 × 4096 px. The editor crops each camera frame directly into the final sheet and prefers a lower output size before heavily compressing the JPG.

The Vercel runtime selects the payment mode from its environment. Preview payments are tested only in the Midtrans simulator. A production deployment needs its own QRIS credentials and a physically tested iPad and printer before accepting customers.

## Acceptance status

- On the protected Vercel Preview, Midtrans Sandbox settled a Rp35,000 order and a Rp30,000 voucher order. Neon recorded both sessions as completed. The hosted backend handled canceled and expired QRIS orders.
- Browser automation validates the portrait editor, print dimensions, offline recovery, retaking a pose in the same studio, and publishing the four JPGs to a test adapter.
- Physical iPad camera, Safari Home Screen behavior, the booth printer, a separate phone scanning the kiosk QR, and production QRIS await their corresponding device or account.
