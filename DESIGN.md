# PhotoBox Design System

## Atmosphere

A compact print studio with dark oxblood upholstery and warm paper surfaces. The actual scrapbook frame is the focal point. The portrait hero uses the existing shop artwork edge to edge behind two overlapping frame designs. The same edge-to-edge artwork stays fixed behind the welcome, payment, studio, and finish screens. The editor has a dark print preview beside paper-colored controls.

## Color

| Role | Color |
| --- | --- |
| Booth shell | #360b0e |
| Proofing tray | #240c11 |
| Control paper | #fff8ef |
| Hairline | #e0cbbd |
| Paper ink | #362022 |
| Selected and primary | #831d25 |
| Light shell text | #fff0de |

## Typography

Use the existing Georgia display face for the studio identity and headings. Use system sans-serif for instructions, controls, and numbers. Keep headings compact during each paid step.

## Layout

Portrait is the primary iPad orientation. Keep navigation, the primary action, and the current task in the viewport. The editor has a stable print preview and one visible tool group. The admin uses a full-height oxblood sidebar, a paper-colored workspace, a prominent transaction summary, and a scrollable ledger. On narrow phones the same navigation opens as a drawer. Narrow phones may scroll vertically.

## Primitives

Use primary, secondary, and quiet buttons with visible focus, disabled states, and explicit selected states. The three editor tabs switch tools without moving the preview. Filter tiles show recognizable examples. A code row groups its value with copy and disable actions. A single studio layout contains the camera and editor modes. The camera preview is dark and the paper-colored control panel groups the poses, countdown choice, and capture actions. Retake preserves the prior poses until replacements are captured. A QR dialog downloads one JPG of the edited print sheet. Each frame fills its photo opening with a two-by-two grid of portrait crops separated by thin horizontal and vertical lines. The camera viewfinder uses the selected frame's crop ratio.

## Motion

The welcome screen reveals the two frame illustrations in sequence, then lets them float gently at different speeds. Its Start button is available immediately. Use the countdown and capture flash as feedback. Respect reduced motion.

## Accessibility

Use labeled controls, live status updates, and touch targets of at least 44 pixels for the kiosk. Keep both orientations usable and allow page reflow at smaller widths.

## Verification scope

Tablet layouts are checked in an emulated browser. Safari camera behavior and the physical print path require an iPad and printer.

The studio opens directly below the kiosk header. After the last pose, the same three-zone workbench automatically presents editing tools, the print sheet, and delivery actions. The scrapbook frames the cream workbench, and the camera shutter stays directly beneath the viewfinder.

The camera settings show selectable thumbnails with a shared camera still for comparison. The selected effect applies immediately to the live viewfinder. Frame and filter choices use single horizontal thumbnail rows, with arrow controls when the row overflows and smooth scrolling unless reduced motion is enabled. The print and QR actions sit below the pose strip and are available once the sheet has rendered.

The camera uses a fixed 100 × 148 mm paper preview for both print formats and positions the strips with the print renderer’s layout. The print editor supports frameless sheets, swapping poses by drag or two taps, and replacing a missing pose without leaving the paid session.
